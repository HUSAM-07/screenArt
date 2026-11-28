// Loading source images for the renderer: remote URLs (SSRF-guarded), data:
// URLs and our own R2-hosted files, plus header sniffing for type + size.
import { FETCH_TIMEOUT_MS, MAX_IMAGE_BYTES, MAX_IMAGE_PIXELS, UserError } from "./config";
import { getRenderFile, isOwnFileUrl } from "./storage";

export type ImageMime = "image/png" | "image/jpeg" | "image/gif" | "image/webp";

export interface LoadedImage {
  bytes: Uint8Array;
  mime: ImageMime;
  w: number;
  h: number;
}

export const EXT: Record<ImageMime, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" };

// ---------------------------------------------------------------------------
// Sniffing

const u16be = (b: Uint8Array, o: number) => (b[o] << 8) | b[o + 1];
const u16le = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u24le = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);
const u32be = (b: Uint8Array, o: number) => ((b[o] << 24) >>> 0) + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]);
const ascii = (b: Uint8Array, o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));

/** Detect PNG/JPEG/GIF/WebP and read the pixel size from the header. */
export function sniffImage(b: Uint8Array): { mime: ImageMime; w: number; h: number } | undefined {
  if (b.length < 16) return undefined;
  // PNG: signature + IHDR
  if (b[0] === 0x89 && ascii(b, 1, 3) === "PNG" && b.length >= 24) {
    return { mime: "image/png", w: u32be(b, 16), h: u32be(b, 20) };
  }
  // GIF
  if (ascii(b, 0, 4) === "GIF8") return { mime: "image/gif", w: u16le(b, 6), h: u16le(b, 8) };
  // WebP (RIFF....WEBP)
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP" && b.length >= 30) {
    const chunk = ascii(b, 12, 4);
    if (chunk === "VP8X") return { mime: "image/webp", w: u24le(b, 24) + 1, h: u24le(b, 27) + 1 };
    if (chunk === "VP8L") {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return { mime: "image/webp", w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === "VP8 ") return { mime: "image/webp", w: u16le(b, 26) & 0x3fff, h: u16le(b, 28) & 0x3fff };
    return { mime: "image/webp", w: 0, h: 0 };
  }
  // JPEG: walk segments to the first SOFn
  if (b[0] === 0xff && b[1] === 0xd8) {
    let o = 2;
    while (o + 9 < b.length) {
      if (b[o] !== 0xff) {
        o++;
        continue;
      }
      const marker = b[o + 1];
      if (marker === 0xff) {
        o++;
        continue;
      }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        o += 2;
        continue;
      }
      const len = u16be(b, o + 2);
      const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSof) return { mime: "image/jpeg", w: u16be(b, o + 7), h: u16be(b, o + 5) };
      o += 2 + len;
    }
    return { mime: "image/jpeg", w: 0, h: 0 };
  }
  return undefined;
}

/** Validate bytes as a renderable image (resvg: PNG, JPEG, GIF). */
export function toLoadedImage(bytes: Uint8Array, label: string): LoadedImage {
  const info = sniffImage(bytes);
  if (!info) throw new UserError(`${label}: not a PNG, JPEG, GIF or WebP image.`, 415);
  if (info.mime === "image/webp") {
    throw new UserError(`${label}: WebP images aren't supported by the server renderer yet. Convert to PNG or JPEG and try again.`, 415);
  }
  if (!info.w || !info.h) throw new UserError(`${label}: could not read the image dimensions.`, 415);
  if (info.w * info.h > MAX_IMAGE_PIXELS) {
    throw new UserError(`${label}: image is ${info.w}x${info.h}; the limit is ${Math.round(MAX_IMAGE_PIXELS / 1e6)} megapixels.`, 413);
  }
  return { bytes, ...info };
}

// ---------------------------------------------------------------------------
// Data URLs / base64

export function decodeBase64(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if ((clean.length * 3) / 4 > MAX_IMAGE_BYTES) throw new UserError(`Image is larger than ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`, 413);
  let bin: string;
  try {
    bin = atob(clean);
  } catch {
    throw new UserError("Invalid base64 image data.");
  }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function encodeBase64(bytes: Uint8Array): string {
  let s = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) s += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(s);
}

/** Accepts a data: URL or bare base64. */
export function decodeImageData(input: string): Uint8Array {
  const s = input.trim();
  if (s.startsWith("data:")) {
    const comma = s.indexOf(",");
    if (comma < 0 || !/;base64$/i.test(s.slice(0, comma))) throw new UserError("Only base64 data: URLs are supported for images.");
    return decodeBase64(s.slice(comma + 1));
  }
  return decodeBase64(s);
}

// ---------------------------------------------------------------------------
// Remote fetches (SSRF guarded)

const PRIVATE_HOST =
  /^(localhost|.*\.localhost|.*\.local|.*\.internal|.*\.lan|.*\.home\.arpa|metadata\.google\.internal|0\.0\.0\.0|\[?::1?\]?)$/i;

function isPrivateIPv4(host: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  );
}

function isPrivateIPv6(host: string): boolean {
  if (!host.startsWith("[")) return false;
  const h = host.slice(1, -1).toLowerCase();
  return h === "::" || h === "::1" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80") || h.startsWith("::ffff:");
}

/** Throws unless the URL is plain http(s) to a public-looking host. */
export function assertPublicUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UserError(`Not a valid URL: ${raw.slice(0, 200)}`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new UserError(`Only http(s) URLs are allowed (got ${url.protocol}).`);
  if (url.username || url.password) throw new UserError("URLs with credentials are not allowed.");
  const host = url.hostname;
  if (PRIVATE_HOST.test(host) || isPrivateIPv4(host) || isPrivateIPv6(host) || !host.includes(".")) {
    throw new UserError(`Refusing to fetch private or local address: ${host}`);
  }
  return url;
}

/** Fetch a public URL with a timeout, manual redirect checks and a byte cap. */
export async function fetchPublic(raw: string, maxBytes = MAX_IMAGE_BYTES): Promise<{ bytes: Uint8Array; contentType: string }> {
  let url = assertPublicUrl(raw);
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  let res: Response | undefined;
  for (let hop = 0; hop < 5; hop++) {
    try {
      res = await fetch(url.toString(), {
        redirect: "manual",
        signal,
        headers: { "user-agent": "screenArt/1.0 (+https://screenart.shipwith.si)", accept: "image/png,image/jpeg,image/gif,image/*;q=0.8,*/*;q=0.5" },
      });
    } catch (err) {
      const timeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
      throw new UserError(timeout ? `Timed out fetching ${url.hostname}.` : `Could not fetch ${url.toString().slice(0, 200)}.`, 502);
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = assertPublicUrl(new URL(res.headers.get("location")!, url).toString());
      continue;
    }
    break;
  }
  if (!res || (res.status >= 300 && res.status < 400)) throw new UserError(`Too many redirects fetching ${raw.slice(0, 200)}.`, 502);
  if (!res.ok) throw new UserError(`Fetching ${url.hostname} failed with HTTP ${res.status}.`, 502);
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new UserError(`Image at ${url.hostname} is ${(len / 1048576).toFixed(1)} MB; the limit is ${maxBytes / 1048576} MB.`, 413);

  const reader = res.body?.getReader();
  if (!reader) return { bytes: new Uint8Array(), contentType: res.headers.get("content-type") ?? "" };
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new UserError(`Image at ${url.hostname} is larger than ${maxBytes / 1048576} MB.`, 413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    bytes.set(c, o);
    o += c.byteLength;
  }
  return { bytes, contentType: res.headers.get("content-type") ?? "" };
}

/** Resolve any scene image src (https URL, data: URL, or one of our /r/ files) to bytes. */
export async function loadImage(src: string, env: Env, origin: string, label = "Image"): Promise<LoadedImage> {
  if (src.startsWith("data:")) return toLoadedImage(decodeImageData(src), label);
  const own = isOwnFileUrl(src, origin);
  if (own) {
    const obj = await getRenderFile(env, own);
    if (!obj) throw new UserError(`${label}: ${src} was not found.`, 404);
    return toLoadedImage(new Uint8Array(await obj.arrayBuffer()), label);
  }
  const { bytes } = await fetchPublic(src);
  return toLoadedImage(bytes, label);
}
