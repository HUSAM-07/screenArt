// Scene -> SVG string. Pure (no DOM), so it runs in the Worker (rasterised by
// resvg) and could equally run in the browser for an "export SVG" feature.
//
// Coordinates: the background is drawn in output px (scene.width x height);
// everything else is drawn in reference px (1000-wide canvas, see unit()) inside
// one scale(u) group, which is how layoutItem/frameInsets express geometry.
import { FRAME_LOOKS, MACBOOK_DECK, SHADOWS, STYLE_LOOKS, type FrameLook } from "./visuals";
import {
  REFERENCE_WIDTH,
  layoutItem,
  tiltMatrix,
  unit,
  type Background,
  type ItemLayout,
  type MockupItem,
  type Scene,
  type TextItem,
 drawOrder } from "./scene";

export interface SvgImage {
  /** Any href resvg/a browser can load: a data: URL, or an https URL resolved by the caller. */
  dataUrl: string;
  /** Natural pixel size (overrides item.naturalWidth/Height for layout). */
  w: number;
  h: number;
}

export interface RenderSvgOptions {
  /** Keyed by MockupItem.src (or Background image src). */
  images: Record<string, SvgImage>;
  /** Per item id: colour used for the "adaptive" shadow (defaults to a neutral dark tint). */
  adaptiveColors?: Record<string, string>;
}

export const FONT_FAMILIES: Record<TextItem["font"], string> = {
  inter: "Inter",
  serif: "Instrument Serif",
  mono: "JetBrains Mono",
};

const ADAPTIVE_FALLBACK = "#1e1b4b";

// ---------------------------------------------------------------------------
// Small helpers

const XML_INVALID = /[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g;
export function escapeXml(s: string): string {
  return String(s)
    .replace(XML_INVALID, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Colours go into attributes; allow only plain CSS colour syntax. */
function color(c: string | undefined, fallback = "#000000"): string {
  if (!c) return fallback;
  const s = c.trim();
  if (/^#[0-9a-f]{3,8}$/i.test(s)) return s;
  if (/^(rgb|rgba|hsl|hsla)\([0-9.,%\s/+-]+\)$/i.test(s)) return s;
  if (/^[a-z]{3,20}$/i.test(s)) return s;
  return fallback;
}

const n = (v: number) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : 0);

/** Rounded rect path with per-corner radii [tl, tr, br, bl]. */
function rrect(x: number, y: number, w: number, h: number, r: number | [number, number, number, number]): string {
  const max = Math.min(w, h) / 2;
  const [tl, tr, br, bl] = (typeof r === "number" ? [r, r, r, r] : r).map((v) => Math.max(0, Math.min(v, max)));
  return (
    `M${n(x + tl)},${n(y)}H${n(x + w - tr)}` +
    (tr ? `A${n(tr)},${n(tr)} 0 0 1 ${n(x + w)},${n(y + tr)}` : "") +
    `V${n(y + h - br)}` +
    (br ? `A${n(br)},${n(br)} 0 0 1 ${n(x + w - br)},${n(y + h)}` : "") +
    `H${n(x + bl)}` +
    (bl ? `A${n(bl)},${n(bl)} 0 0 1 ${n(x)},${n(y + h - bl)}` : "") +
    `V${n(y + tl)}` +
    (tl ? `A${n(tl)},${n(tl)} 0 0 1 ${n(x + tl)},${n(y)}` : "") +
    "Z"
  );
}

/** Parse #rgb/#rrggbb(aa) into [r,g,b] 0..255, or undefined. */
export function hexToRgb(hex: string): [number, number, number] | undefined {
  const m = /^#([0-9a-f]{3,8})$/i.exec(hex.trim());
  if (!m) return undefined;
  let h = m[1];
  if (h.length === 3 || h.length === 4) h = [...h.slice(0, 3)].map((c) => c + c).join("");
  if (h.length < 6) return undefined;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** Relative luminance 0..1 of a hex colour (0.5 when unknown). */
export function luminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0.5;
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Approximate average luminance of a background (for picking text colour). */
export function backgroundLuminance(bg: Background): number {
  switch (bg.type) {
    case "solid":
      return luminance(bg.color);
    case "linear":
      return bg.stops.reduce((s, c) => s + luminance(c), 0) / Math.max(1, bg.stops.length);
    case "mesh":
      return (luminance(bg.base) + bg.blobs.reduce((s, b) => s + luminance(b.color), 0)) / (1 + bg.blobs.length);
    default:
      return 0.2;
  }
}

class Ids {
  private i = 0;
  next(p: string) {
    return `${p}${(this.i++).toString(36)}`;
  }
}

// ---------------------------------------------------------------------------

export function renderSceneSvg(scene: Scene, opts: RenderSvgOptions): string {
  const W = scene.width;
  const H = scene.height;
  const u = unit(scene);
  const refW = REFERENCE_WIDTH;
  const refH = H / u;
  const ids = new Ids();
  const defs: string[] = [];
  const body: string[] = [];

  body.push(renderBackground(scene.background, W, H, opts, ids, defs));

  if (scene.noise > 0) {
    const id = ids.next("noise");
    // Grain in output px so it stays fine regardless of canvas size.
    defs.push(
      `<filter id="${id}" x="0" y="0" width="${W}" height="${H}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">` +
        `<feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" stitchTiles="stitch"/>` +
        `<feColorMatrix type="matrix" values="1 0 0 0 0  1 0 0 0 0  1 0 0 0 0  0 0 0 0 1"/>` +
        `<feComponentTransfer><feFuncR type="linear" slope="3.2" intercept="-1.1"/><feFuncG type="linear" slope="3.2" intercept="-1.1"/><feFuncB type="linear" slope="3.2" intercept="-1.1"/></feComponentTransfer>` +
        `</filter>`,
    );
    body.push(
      `<rect width="${W}" height="${H}" filter="url(#${id})" opacity="${n((scene.noise / 100) * 0.4)}" style="mix-blend-mode:overlay"/>`,
    );
  }

  const fg: string[] = [];
  for (const item of drawOrder(scene.items)) {
    if (item.hidden) continue;
    fg.push(renderItem(item, scene, opts, ids, defs));
  }
  for (const t of scene.texts) fg.push(renderText(t, refW, refH));
  if (scene.watermark) {
    fg.push(
      `<text x="${n(refW - 22)}" y="${n(refH - 20)}" text-anchor="end" font-family="Inter" font-size="13" font-weight="500" fill="#ffffff" fill-opacity="0.6" letter-spacing="0.1">${escapeXml(scene.watermark)}</text>`,
    );
  }
  body.push(`<g transform="scale(${n(u)})">${fg.join("")}</g>`);

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<defs>${defs.join("")}</defs>` +
    body.join("") +
    `</svg>`
  );
}

// ---------------------------------------------------------------------------
// Background

function renderBackground(bg: Background, W: number, H: number, opts: RenderSvgOptions, ids: Ids, defs: string[]): string {
  switch (bg.type) {
    case "transparent":
      return "";
    case "solid":
      return `<rect width="${W}" height="${H}" fill="${color(bg.color)}"/>`;
    case "linear": {
      // CSS semantics: 0deg points up, 90deg right; the gradient line spans the box's projection.
      const a = (bg.angle * Math.PI) / 180;
      const dx = Math.sin(a);
      const dy = -Math.cos(a);
      const half = (Math.abs(W * dx) + Math.abs(H * dy)) / 2;
      const id = ids.next("lg");
      const stops = bg.stops.length ? bg.stops : ["#000000"];
      const s = stops
        .map((c, i) => `<stop offset="${stops.length > 1 ? n(i / (stops.length - 1)) : 0}" stop-color="${color(c)}"/>`)
        .join("");
      defs.push(
        `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(W / 2 - dx * half)}" y1="${n(H / 2 - dy * half)}" x2="${n(W / 2 + dx * half)}" y2="${n(H / 2 + dy * half)}">${s}</linearGradient>`,
      );
      return `<rect width="${W}" height="${H}" fill="url(#${id})"/>`;
    }
    case "mesh": {
      const parts = [`<rect width="${W}" height="${H}" fill="${color(bg.base)}"/>`];
      const m = Math.max(W, H);
      for (const b of bg.blobs) {
        const id = ids.next("rg");
        const c = color(b.color);
        // color -> transparent with an eased falloff so blobs melt into each other.
        defs.push(
          `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${n(b.x * W)}" cy="${n(b.y * H)}" r="${n(Math.max(1, b.r * m))}">` +
            `<stop offset="0" stop-color="${c}" stop-opacity="1"/>` +
            `<stop offset="0.35" stop-color="${c}" stop-opacity="0.72"/>` +
            `<stop offset="0.7" stop-color="${c}" stop-opacity="0.24"/>` +
            `<stop offset="1" stop-color="${c}" stop-opacity="0"/>` +
            `</radialGradient>`,
        );
        parts.push(`<rect width="${W}" height="${H}" fill="url(#${id})"/>`);
      }
      return parts.join("");
    }
    case "image": {
      const img = opts.images[bg.src];
      if (!img) return `<rect width="${W}" height="${H}" fill="#111114"/>`;
      const blur = Math.max(0, bg.blur) * unit({ width: W });
      const parts = [`<rect width="${W}" height="${H}" fill="#111114"/>`];
      if (blur > 0) {
        const id = ids.next("bgblur");
        const clip = ids.next("bgclip");
        defs.push(
          `<filter id="${id}" filterUnits="userSpaceOnUse" x="${-blur * 3}" y="${-blur * 3}" width="${W + blur * 6}" height="${H + blur * 6}"><feGaussianBlur stdDeviation="${n(blur / 2)}"/></filter>`,
          `<clipPath id="${clip}"><rect width="${W}" height="${H}"/></clipPath>`,
        );
        // Over-size the image so the blurred edges don't fade to transparent.
        const pad = blur * 1.5;
        parts.push(
          `<g clip-path="url(#${clip})"><image href="${escapeXml(img.dataUrl)}" x="${n(-pad)}" y="${n(-pad)}" width="${n(W + pad * 2)}" height="${n(H + pad * 2)}" preserveAspectRatio="xMidYMid slice" filter="url(#${id})"/></g>`,
        );
      } else {
        parts.push(`<image href="${escapeXml(img.dataUrl)}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/>`);
      }
      return parts.join("");
    }
  }
}

// ---------------------------------------------------------------------------
// Items

function renderItem(raw: MockupItem, scene: Scene, opts: RenderSvgOptions, ids: Ids, defs: string[]): string {
  const img = raw.src ? opts.images[raw.src] : undefined;
  const item = img && img.w > 0 && img.h > 0 ? { ...raw, naturalWidth: img.w, naturalHeight: img.h } : raw;
  const L = layoutItem(item, scene);
  const ox = L.cx - L.outerW / 2;
  const oy = L.cy - L.outerH / 2;

  // Silhouettes (local coords) used for the shadow.
  const silhouettes: string[] = [rrect(0, 0, L.outerW, L.outerH, outerCorners(item, L))];
  if (item.frame === "macbook") silhouettes.push(macbookDeckPath(L));

  const shadow = renderShadow(item, L, silhouettes, opts, ids, defs);
  const chrome = renderChrome(item, L, img, ids, defs);

  // Tilt about the item's visual centre (macbook: lid + deck together).
  const [a, b, c, d] = tiltMatrix(item.tilt);
  const Cx = item.x * REFERENCE_WIDTH;
  const Cy = L.cy + L.baseH / 2;
  const e = Cx - (a * Cx + c * Cy);
  const f = Cy - (b * Cx + d * Cy);
  const isIdentity = Math.abs(a - 1) < 1e-6 && Math.abs(b) < 1e-6 && Math.abs(c) < 1e-6 && Math.abs(d - 1) < 1e-6;
  const tilt = isIdentity ? "" : ` transform="matrix(${n(a)} ${n(b)} ${n(c)} ${n(d)} ${n(e)} ${n(f)})"`;

  return `<g${tilt}><g transform="translate(${n(ox)} ${n(oy)})">${shadow}${chrome}</g></g>`;
}

function outerCorners(item: MockupItem, L: ItemLayout): [number, number, number, number] {
  const R = L.insets.outerRadius;
  if (item.frame === "macbook") return [R, R, R * 0.25, R * 0.25];
  return [R, R, R, R];
}

function renderShadow(item: MockupItem, L: ItemLayout, silhouettes: string[], opts: RenderSvgOptions, ids: Ids, defs: string[]): string {
  const layers = SHADOWS[item.shadow.kind] ?? [];
  const op = Math.max(0, Math.min(100, item.shadow.opacity)) / 100;
  if (!layers.length || op <= 0) return "";
  const fill = item.shadow.kind === "adaptive" ? color(opts.adaptiveColors?.[item.id], ADAPTIVE_FALLBACK) : "#000000";
  const out: string[] = [];

  // Translucent styles shouldn't show their own shadow through the ring (CSS box-shadow is outside-only).
  let mask = "";
  if (item.frame === "none" && item.style.startsWith("glass")) {
    const id = ids.next("smask");
    const big = Math.max(L.outerW, L.outerH) * 2;
    defs.push(
      `<mask id="${id}" maskUnits="userSpaceOnUse" x="${n(-big)}" y="${n(-big)}" width="${n(L.outerW + big * 2)}" height="${n(L.outerH + big * 2)}">` +
        `<rect x="${n(-big)}" y="${n(-big)}" width="${n(L.outerW + big * 2)}" height="${n(L.outerH + big * 2)}" fill="#fff"/>` +
        silhouettes.map((p) => `<path d="${p}" fill="#000"/>`).join("") +
        `</mask>`,
    );
    mask = ` mask="url(#${id})"`;
  }

  for (const layer of layers) {
    const alpha = layer.alpha * op;
    if (alpha <= 0) continue;
    const std = layer.blur / 2;
    const s = layer.spread;
    const pad = std * 3 + Math.abs(s) + 4;
    const id = ids.next("sh");
    const w = L.outerW + (item.frame === "macbook" ? L.outerW * 0.2 : 0);
    const x0 = (L.outerW - w) / 2;
    defs.push(
      `<filter id="${id}" filterUnits="userSpaceOnUse" x="${n(x0 - pad + layer.dx)}" y="${n(-pad + layer.dy)}" width="${n(w + pad * 2)}" height="${n(L.outerH + L.baseH + pad * 2)}" color-interpolation-filters="sRGB">` +
        `<feGaussianBlur stdDeviation="${n(std)}"/></filter>`,
    );
    const shapes =
      `<path d="${rrect(-s, -s, L.outerW + s * 2, L.outerH + s * 2, outerCorners(item, L).map((r) => Math.max(0, r + s)) as [number, number, number, number])}"/>` +
      silhouettes
        .slice(1)
        .map((p) => `<path d="${p}"/>`)
        .join("");
    out.push(
      `<g filter="url(#${id})" fill="${fill}" fill-opacity="${n(alpha)}" transform="translate(${n(layer.dx)} ${n(layer.dy)})">${shapes}</g>`,
    );
  }
  return mask ? `<g${mask}>${out.join("")}</g>` : out.join("");
}

// ---------------------------------------------------------------------------
// Frame chrome

function renderChrome(item: MockupItem, L: ItemLayout, img: SvgImage | undefined, ids: Ids, defs: string[]): string {
  switch (item.frame) {
    case "browser-light":
    case "browser-dark":
      return browserFrame(item, L, img, FRAME_LOOKS[item.frame]!, ids, defs, true);
    case "macos-light":
    case "macos-dark":
      return browserFrame(item, L, img, FRAME_LOOKS[item.frame]!, ids, defs, false);
    case "iphone":
      return phoneFrame(item, L, img, ids, defs);
    case "ipad":
      return tabletFrame(item, L, img, ids, defs);
    case "macbook":
      return laptopFrame(item, L, img, ids, defs);
    default:
      return bareFrame(item, L, img, ids, defs);
  }
}

/** The screenshot (or placeholder) clipped to a path, in local coords. */
function screen(L: ItemLayout, img: SvgImage | undefined, clipD: string, ids: Ids, defs: string[], dark = true): string {
  const id = ids.next("clip");
  defs.push(`<clipPath id="${id}"><path d="${clipD}"/></clipPath>`);
  const { contentX: x, contentY: y, contentW: w, contentH: h } = L;
  if (img) {
    return `<g clip-path="url(#${id})"><rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${dark ? "#0b0b0c" : "#ffffff"}"/><image href="${escapeXml(img.dataUrl)}" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" preserveAspectRatio="xMidYMid slice"/></g>`;
  }
  return `<g clip-path="url(#${id})">${placeholder(x, y, w, h, ids, defs)}</g>`;
}

function placeholder(x: number, y: number, w: number, h: number, ids: Ids, defs: string[]): string {
  const g = ids.next("ph");
  defs.push(
    `<linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#202024"/><stop offset="1" stop-color="#151518"/></linearGradient>`,
  );
  const fs = Math.max(8, Math.min(34, Math.min(w, h * 1.6) * 0.04));
  const s = fs * 2.2; // icon size
  const cx = x + w / 2;
  const cy = y + h / 2;
  const ix = cx - s / 2;
  const iy = cy - s * 0.95;
  const sw = Math.max(1, fs * 0.11);
  const icon =
    `<g fill="none" stroke="#ffffff" stroke-opacity="0.38" stroke-width="${n(sw)}" stroke-linecap="round" stroke-linejoin="round">` +
    `<rect x="${n(ix)}" y="${n(iy)}" width="${n(s)}" height="${n(s * 0.8)}" rx="${n(s * 0.16)}"/>` +
    `<circle cx="${n(ix + s * 0.32)}" cy="${n(iy + s * 0.28)}" r="${n(s * 0.08)}"/>` +
    `<path d="M${n(ix + s * 0.08)},${n(iy + s * 0.68)} L${n(ix + s * 0.38)},${n(iy + s * 0.42)} L${n(ix + s * 0.62)},${n(iy + s * 0.62)} L${n(ix + s * 0.74)},${n(iy + s * 0.52)} L${n(ix + s * 0.92)},${n(iy + s * 0.68)}"/>` +
    `</g>`;
  return (
    `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="url(#${g})"/>` +
    icon +
    `<text x="${n(cx)}" y="${n(cy + fs * 0.9)}" text-anchor="middle" font-family="Inter" font-size="${n(fs)}" font-weight="500" fill="#ffffff" fill-opacity="0.5">Drop or Paste</text>`
  );
}

function bareFrame(item: MockupItem, L: ItemLayout, img: SvgImage | undefined, ids: Ids, defs: string[]): string {
  const look = STYLE_LOOKS[item.style] ?? STYLE_LOOKS.default;
  const R = L.insets.outerRadius;
  const out: string[] = [];
  const outer = rrect(0, 0, L.outerW, L.outerH, R);
  if (look.ringFill !== "transparent") {
    out.push(`<path d="${outer}" fill="${look.ringFill}"/>`);
    if (item.style.startsWith("glass")) {
      // Subtle top-down sheen so the glass ring reads as a surface, not a flat tint.
      const g = ids.next("sheen");
      defs.push(
        `<linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="${item.style === "glass-light" ? 0.28 : 0.1}"/><stop offset="0.5" stop-color="#ffffff" stop-opacity="0"/></linearGradient>`,
      );
      out.push(`<path d="${outer}" fill="url(#${g})"/>`);
    }
  }
  const cr = L.contentRadius;
  const inner = rrect(L.contentX, L.contentY, L.contentW, L.contentH, cr);
  out.push(screen(L, img, inner, ids, defs));
  if (look.innerStroke !== "transparent") {
    const wIn = item.style.startsWith("inset") ? 3 : 1;
    out.push(
      `<path d="${rrect(L.contentX + wIn / 2, L.contentY + wIn / 2, L.contentW - wIn, L.contentH - wIn, Math.max(0, cr - wIn / 2))}" fill="none" stroke="${look.innerStroke}" stroke-width="${wIn}"/>`,
    );
  }
  if (look.stroke !== "transparent") {
    out.push(`<path d="${rrect(0.5, 0.5, L.outerW - 1, L.outerH - 1, Math.max(0, R - 0.5))}" fill="none" stroke="${look.stroke}" stroke-width="1"/>`);
  }
  return out.join("");
}

function dots(x: number, cy: number, r: number, gap: number, look: FrameLook): string {
  return look.dots
    .map(
      (c, i) =>
        `<circle cx="${n(x + i * gap)}" cy="${n(cy)}" r="${n(r)}" fill="${c}"/><circle cx="${n(x + i * gap)}" cy="${n(cy)}" r="${n(r - 0.25)}" fill="none" stroke="#000000" stroke-opacity="0.12" stroke-width="0.5"/>`,
    )
    .join("");
}

/** Browser window (URL field) or plain macOS window (centred title). */
function browserFrame(
  item: MockupItem,
  L: ItemLayout,
  img: SvgImage | undefined,
  look: FrameLook,
  ids: Ids,
  defs: string[],
  withUrl: boolean,
): string {
  const W = L.outerW;
  const H = L.outerH;
  const R = L.insets.outerRadius;
  const bar = L.insets.top;
  const dark = item.frame.endsWith("dark");
  const out: string[] = [];
  out.push(`<path d="${rrect(0, 0, W, H, R)}" fill="${look.body}"/>`);
  // Content: square top edge under the bar, rounded bottom corners matching the window.
  out.push(screen(L, img, rrect(0, bar, W, H - bar, [0, 0, R, R]), ids, defs, dark));
  out.push(`<rect x="0" y="${n(bar - 0.5)}" width="${n(W)}" height="1" fill="${dark ? "#000000" : "#000000"}" fill-opacity="${dark ? 0.5 : 0.09}"/>`);

  const r = withUrl ? 6 : 5.5;
  out.push(dots(withUrl ? 20 : 17, bar / 2, r, withUrl ? 20 : 18, look));

  const label = item.url ?? "";
  if (withUrl) {
    const fs = 12;
    const fh = 24;
    const fw = Math.min(Math.max(W * 0.42, 140), 560, W - 170);
    if (fw > 60) {
      const fx = (W - fw) / 2;
      const fy = (bar - fh) / 2;
      out.push(`<path d="${rrect(fx, fy, fw, fh, 7)}" fill="${look.field}"/>`);
      if (!dark) out.push(`<path d="${rrect(fx + 0.5, fy + 0.5, fw - 1, fh - 1, 6.5)}" fill="none" stroke="#000" stroke-opacity="0.06"/>`);
      const maxChars = Math.floor((fw - 44) / (fs * 0.56));
      const text = label.length > maxChars ? label.slice(0, Math.max(1, maxChars - 1)) + "…" : label;
      const tw = text.length * fs * 0.55;
      const lx = W / 2 - tw / 2 - 9;
      const ly = bar / 2;
      // Lock glyph.
      out.push(
        `<g fill="${look.text}" fill-opacity="0.85"><rect x="${n(lx - 3.6)}" y="${n(ly - 1)}" width="7.2" height="5.6" rx="1.3"/></g>` +
          `<path d="M${n(lx - 2.1)},${n(ly - 1)} v-1.6 a2.1,2.1 0 0 1 4.2,0 v1.6" fill="none" stroke="${look.text}" stroke-opacity="0.85" stroke-width="1.2"/>`,
      );
      out.push(
        `<text x="${n(W / 2 + 4)}" y="${n(ly + fs * 0.36)}" text-anchor="middle" font-family="Inter" font-size="${fs}" font-weight="500" fill="${look.text}">${escapeXml(text)}</text>`,
      );
    }
    if (W > 520) {
      // Back / forward chevrons.
      const cx = 92;
      const cy = bar / 2;
      out.push(
        `<g fill="none" stroke="${look.text}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">` +
          `<path d="M${cx + 3},${n(cy - 5)} l-5,5 l5,5" stroke-opacity="0.7"/>` +
          `<path d="M${cx + 19},${n(cy - 5)} l5,5 l-5,5" stroke-opacity="0.35"/></g>`,
      );
    }
  } else if (label) {
    const fs = 12.5;
    const maxChars = Math.floor((W - 160) / (fs * 0.56));
    const text = label.length > maxChars ? label.slice(0, Math.max(1, maxChars - 1)) + "…" : label;
    if (maxChars > 2) {
      out.push(
        `<text x="${n(W / 2)}" y="${n(bar / 2 + fs * 0.36)}" text-anchor="middle" font-family="Inter" font-size="${fs}" font-weight="600" fill="${look.text}">${escapeXml(text)}</text>`,
      );
    }
  }
  // Top highlight + hairline border.
  if (dark) out.push(`<path d="${rrect(1, 1, W - 2, bar, [R - 1, R - 1, 0, 0])}" fill="none" stroke="#ffffff" stroke-opacity="0.07" stroke-width="1"/>`);
  out.push(`<path d="${rrect(0.5, 0.5, W - 1, H - 1, R - 0.5)}" fill="none" stroke="${look.border}" stroke-width="1"/>`);
  return out.join("");
}

function phoneFrame(_item: MockupItem, L: ItemLayout, img: SvgImage | undefined, ids: Ids, defs: string[]): string {
  const look = FRAME_LOOKS.iphone!;
  const W = L.outerW;
  const H = L.outerH;
  const R = L.insets.outerRadius;
  const b = L.insets.left;
  const edge = Math.max(1.5, b * 0.2);
  const landscape = L.contentW > L.contentH;
  const ti = ids.next("ti");
  defs.push(
    `<linearGradient id="${ti}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9a9aa0"/><stop offset="0.3" stop-color="${look.border}"/><stop offset="0.55" stop-color="#4a4a4f"/><stop offset="0.8" stop-color="${look.border}"/><stop offset="1" stop-color="#a5a5ab"/></linearGradient>`,
  );
  const out: string[] = [];
  // Side buttons (behind the body).
  const btn = (x: number, y: number, w: number, h: number) => `<path d="${rrect(x, y, w, h, Math.min(w, h) / 2)}" fill="url(#${ti})"/>`;
  const bw = edge * 1.6;
  if (!landscape) {
    out.push(btn(-bw * 0.55, H * 0.16, bw, H * 0.045));
    out.push(btn(-bw * 0.55, H * 0.235, bw, H * 0.075));
    out.push(btn(-bw * 0.55, H * 0.33, bw, H * 0.075));
    out.push(btn(W - bw * 0.45, H * 0.26, bw, H * 0.115));
  } else {
    out.push(btn(W * 0.16, -bw * 0.55, W * 0.045, bw));
    out.push(btn(W * 0.235, -bw * 0.55, W * 0.075, bw));
    out.push(btn(W * 0.33, -bw * 0.55, W * 0.075, bw));
    out.push(btn(W * 0.26, H - bw * 0.45, W * 0.115, bw));
  }
  out.push(`<path d="${rrect(0, 0, W, H, R)}" fill="url(#${ti})"/>`);
  out.push(`<path d="${rrect(edge, edge, W - edge * 2, H - edge * 2, R - edge)}" fill="#050506"/>`);
  out.push(`<path d="${rrect(edge * 1.5, edge * 1.5, W - edge * 3, H - edge * 3, R - edge * 1.5)}" fill="none" stroke="${look.body}" stroke-width="${n(edge)}"/>`);
  out.push(screen(L, img, rrect(L.contentX, L.contentY, L.contentW, L.contentH, L.contentRadius), ids, defs));
  // Dynamic island.
  const short = Math.min(L.contentW, L.contentH);
  const iw = short * 0.3;
  const ih = short * 0.088;
  const gap = short * 0.03;
  if (!landscape) {
    const ix = L.contentX + (L.contentW - iw) / 2;
    const iy = L.contentY + gap;
    out.push(`<path d="${rrect(ix, iy, iw, ih, ih / 2)}" fill="#000000"/>`);
    out.push(`<circle cx="${n(ix + iw - ih / 2)}" cy="${n(iy + ih / 2)}" r="${n(ih * 0.2)}" fill="#141826"/>`);
    out.push(`<circle cx="${n(ix + iw - ih / 2 - ih * 0.06)}" cy="${n(iy + ih / 2 - ih * 0.06)}" r="${n(ih * 0.06)}" fill="#3b4560"/>`);
  } else {
    const ix = L.contentX + gap;
    const iy = L.contentY + (L.contentH - iw) / 2;
    out.push(`<path d="${rrect(ix, iy, ih, iw, ih / 2)}" fill="#000000"/>`);
    out.push(`<circle cx="${n(ix + ih / 2)}" cy="${n(iy + ih / 2)}" r="${n(ih * 0.2)}" fill="#141826"/>`);
  }
  out.push(`<path d="${rrect(0.5, 0.5, W - 1, H - 1, R - 0.5)}" fill="none" stroke="#000000" stroke-opacity="0.35" stroke-width="1"/>`);
  return out.join("");
}

function tabletFrame(_item: MockupItem, L: ItemLayout, img: SvgImage | undefined, ids: Ids, defs: string[]): string {
  const look = FRAME_LOOKS.ipad!;
  const W = L.outerW;
  const H = L.outerH;
  const R = L.insets.outerRadius;
  const b = L.insets.left;
  const edge = Math.max(1.5, b * 0.12);
  const al = ids.next("al");
  defs.push(
    `<linearGradient id="${al}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7a7a80"/><stop offset="0.4" stop-color="${look.border}"/><stop offset="1" stop-color="#3c3c40"/></linearGradient>`,
  );
  const landscape = L.contentW > L.contentH;
  const out: string[] = [];
  out.push(`<path d="${rrect(0, 0, W, H, R)}" fill="url(#${al})"/>`);
  out.push(`<path d="${rrect(edge, edge, W - edge * 2, H - edge * 2, R - edge)}" fill="#0a0a0b"/>`);
  out.push(screen(L, img, rrect(L.contentX, L.contentY, L.contentW, L.contentH, L.contentRadius), ids, defs));
  const cr = Math.max(1, b * 0.13);
  const [cx, cy] = landscape ? [W / 2, b / 2 + edge / 2] : [W / 2, b / 2 + edge / 2];
  out.push(`<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(cr)}" fill="#16181f"/><circle cx="${n(cx)}" cy="${n(cy)}" r="${n(cr * 0.45)}" fill="#2a3350"/>`);
  out.push(`<path d="${rrect(0.5, 0.5, W - 1, H - 1, R - 0.5)}" fill="none" stroke="#000000" stroke-opacity="0.35" stroke-width="1"/>`);
  return out.join("");
}

function macbookDeckPath(L: ItemLayout): string {
  const W = L.outerW;
  const dw = W * 1.16;
  const x0 = (W - dw) / 2;
  const y0 = L.outerH;
  const h = L.baseH;
  const r = h * 0.9;
  return (
    `M${n(x0)},${n(y0)}H${n(x0 + dw)}V${n(y0 + h * 0.42)}` +
    `C${n(x0 + dw)},${n(y0 + h * 0.8)} ${n(x0 + dw - r * 0.6)},${n(y0 + h)} ${n(x0 + dw - r * 1.6)},${n(y0 + h)}` +
    `H${n(x0 + r * 1.6)}` +
    `C${n(x0 + r * 0.6)},${n(y0 + h)} ${n(x0)},${n(y0 + h * 0.8)} ${n(x0)},${n(y0 + h * 0.42)}Z`
  );
}

function laptopFrame(item: MockupItem, L: ItemLayout, img: SvgImage | undefined, ids: Ids, defs: string[]): string {
  const look = FRAME_LOOKS.macbook!;
  const W = L.outerW;
  const H = L.outerH;
  const R = L.insets.outerRadius;
  const out: string[] = [];
  const lid = outerCorners(item, L);

  // Deck (base) first so the lid's bottom edge sits on it.
  const dk = ids.next("deck");
  defs.push(
    `<linearGradient id="${dk}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${MACBOOK_DECK.top}"/><stop offset="0.35" stop-color="#b4b5b9"/><stop offset="1" stop-color="${MACBOOK_DECK.bottom}"/></linearGradient>`,
  );
  const dw = W * 1.16;
  const dx0 = (W - dw) / 2;
  out.push(`<path d="${macbookDeckPath(L)}" fill="url(#${dk})"/>`);
  // Edge highlight + thumb notch.
  out.push(`<rect x="${n(dx0)}" y="${n(H)}" width="${n(dw)}" height="${n(Math.max(0.6, L.baseH * 0.06))}" fill="#ffffff" fill-opacity="0.7"/>`);
  const nw = dw * 0.13;
  const nh = L.baseH * 0.34;
  out.push(`<path d="${rrect(W / 2 - nw / 2, H, nw, nh, [0, 0, nh * 0.9, nh * 0.9])}" fill="${MACBOOK_DECK.notch}"/>`);
  out.push(`<path d="${rrect(W / 2 - nw / 2, H, nw, nh, [0, 0, nh * 0.9, nh * 0.9])}" fill="none" stroke="#000" stroke-opacity="0.08" stroke-width="0.6"/>`);

  // Lid.
  out.push(`<path d="${rrect(0, 0, W, H, lid)}" fill="${look.body}"/>`);
  out.push(`<path d="${rrect(0.75, 0.75, W - 1.5, H - 1.5, lid.map((r) => Math.max(0, r - 0.75)) as [number, number, number, number])}" fill="none" stroke="${look.border}" stroke-width="1.5"/>`);
  out.push(screen(L, img, rrect(L.contentX, L.contentY, L.contentW, L.contentH, [L.contentRadius * 2, L.contentRadius * 2, L.contentRadius, L.contentRadius]), ids, defs));
  // Camera notch dipping into the screen.
  const notchW = L.contentW * 0.1;
  const notchH = L.contentY + L.contentH * 0.028;
  const nr = notchH * 0.32;
  out.push(`<path d="${rrect(W / 2 - notchW / 2, 0, notchW, notchH, [0, 0, nr, nr])}" fill="${look.body}"/>`);
  out.push(`<circle cx="${n(W / 2)}" cy="${n(L.contentY * 0.5)}" r="${n(Math.max(0.8, L.contentY * 0.16))}" fill="#1c1d24"/>`);
  // Hinge shadow line where lid meets deck.
  out.push(`<rect x="${n(R)}" y="${n(H - 0.8)}" width="${n(W - R * 2)}" height="1.6" fill="#000" fill-opacity="0.35"/>`);
  return out.join("");
}

// ---------------------------------------------------------------------------
// Text

function renderText(t: TextItem, refW: number, refH: number): string {
  if (!t.text) return "";
  const lines = t.text.split(/\r?\n/);
  const size = Math.max(1, t.size);
  const lineH = size * (t.font === "serif" ? 1.08 : 1.16);
  const x = t.x * refW;
  const y = t.y * refH;
  const anchor = t.align === "left" ? "start" : t.align === "right" ? "end" : "middle";
  const ls = (t.letterSpacing / 100) * size;
  const first = y - ((lines.length - 1) * lineH) / 2 + size * 0.355;
  const family = FONT_FAMILIES[t.font] ?? "Inter";
  const tspans = lines
    .map((line, i) => `<tspan x="${n(x)}" y="${n(first + i * lineH)}">${escapeXml(line) || " "}</tspan>`)
    .join("");
  return `<text text-anchor="${anchor}" font-family="${family}" font-size="${n(size)}" font-weight="${Math.min(800, Math.max(400, Math.round(t.weight / 100) * 100))}" letter-spacing="${n(ls)}" fill="${color(t.color, "#ffffff")}">${tspans}</text>`;
}
