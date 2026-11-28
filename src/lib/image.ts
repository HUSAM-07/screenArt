// Image helpers: read files, measure them, and pull colours out of them for
// the "Magic" background and the adaptive shadow.

export interface LoadedImage {
  src: string;
  width: number;
  height: number;
}

const MAX_EDGE = 4096;

export async function fileToImage(file: Blob): Promise<LoadedImage> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImg(url);
    let { naturalWidth: w, naturalHeight: h } = img;
    // Downscale giant images so the editor stays fast and exports stay sane.
    const k = Math.min(1, MAX_EDGE / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * k);
    canvas.height = Math.round(h * k);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const type = file.type === "image/jpeg" ? "image/jpeg" : "image/png";
    w = canvas.width;
    h = canvas.height;
    return { src: canvas.toDataURL(type, 0.95), width: w, height: h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load image"));
    img.src = src;
  });
}

type RGB = [number, number, number];

const toHex = ([r, g, b]: RGB) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

function rgbToHsl([r, g, b]: RGB): RGB {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb([h, s, l]: RGB): RGB {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

async function samplePixels(src: string, size = 48): Promise<RGB[]> {
  const img = await loadImg(src);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;
  const out: RGB[] = [];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 128) out.push([data[i], data[i + 1], data[i + 2]]);
  return out;
}

/**
 * A 5-colour palette for a mesh background: bucket pixels by hue, favour
 * saturated buckets, then lift them into a pleasant lightness band so the
 * background never looks muddy.
 */
export async function extractPalette(src: string): Promise<string[]> {
  const px = await samplePixels(src);
  if (!px.length) return ["#222222", "#444444", "#666666", "#333333", "#555555"];
  const buckets = new Map<number, { n: number; sum: RGB; sat: number }>();
  for (const p of px) {
    const [h, s, l] = rgbToHsl(p);
    const key = s < 0.12 || l < 0.08 || l > 0.94 ? -1 : Math.floor(h * 12);
    const b = buckets.get(key) ?? { n: 0, sum: [0, 0, 0], sat: 0 };
    b.n++;
    b.sum = [b.sum[0] + p[0], b.sum[1] + p[1], b.sum[2] + p[2]];
    b.sat += s;
    buckets.set(key, b);
  }
  const ranked = [...buckets.entries()]
    .map(([key, b]) => ({ key, rgb: b.sum.map((v) => v / b.n) as RGB, score: b.n * (key === -1 ? 0.25 : 0.5 + b.sat / b.n) }))
    .sort((a, b) => b.score - a.score);

  const vivid = (h: number, s: number, l: number) => toHex(hslToRgb([((h % 1) + 1) % 1, s, l]));
  const colored = ranked.filter((r) => r.key !== -1);
  // Grayscale screenshots: a tasteful monochrome mesh.
  if (!colored.length) return ["#1f1f22", "#3a3a40", "#18181b", "#52525b", "#27272a"];
  if (colored.length >= 3) {
    return [...colored, ...colored].slice(0, 5).map(({ rgb }) => {
      const [h, sat] = rgbToHsl(rgb);
      return vivid(h, Math.min(0.92, Math.max(0.6, sat * 1.3 + 0.1)), 0.55);
    });
  }
  // One or two accent hues (typical of UI screenshots): build an analogous
  // palette around the strongest accent so the mesh still feels designed.
  const [h] = rgbToHsl(colored[0].rgb);
  const h2 = colored[1] ? rgbToHsl(colored[1].rgb)[0] : h + 0.09;
  return [vivid(h, 0.78, 0.52), vivid(h + 0.06, 0.85, 0.6), vivid(h2, 0.8, 0.5), vivid(h - 0.08, 0.75, 0.42), vivid(h2 + 0.05, 0.7, 0.62)];
}

/** Dominant saturated colour, darkened, for an "adaptive" coloured shadow. */
export async function adaptiveShadowColor(src: string): Promise<string> {
  const [first] = await extractPalette(src);
  const [h, s] = rgbToHsl(hexToRgb(first));
  return toHex(hslToRgb([h, Math.min(1, s + 0.1), 0.35]));
}

export function hexToRgb(hex: string): RGB {
  const m = hex.replace("#", "");
  const full = m.length === 3 ? m.split("").map((c) => c + c).join("") : m.slice(0, 6);
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgba(hex: string, a: number) {
  if (hex.startsWith("rgba") || hex.startsWith("rgb")) return hex;
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/** Pull the first image out of a clipboard/drag DataTransfer. */
export function imageFromTransfer(dt: DataTransfer | null): File | null {
  if (!dt) return null;
  for (const item of Array.from(dt.items ?? [])) {
    if (item.kind === "file" && item.type.startsWith("image/")) return item.getAsFile();
  }
  for (const f of Array.from(dt.files ?? [])) if (f.type.startsWith("image/")) return f;
  return null;
}
