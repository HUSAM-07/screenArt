// Original abstract "ribbon" wallpaper used on device screens in the picker
// previews (an SVG fragment, so it can sit inside a device drawing).

export function hexToHsl(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const hue = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [hue * 60, s, l];
}

const hsl = (h: number, s: number, l: number) => `hsl(${((h % 360) + 360) % 360} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;

/**
 * Wallpaper filling (x, y, w, h). Colourful devices get a wallpaper in their own
 * hue (like Apple's colour-matched wallpapers); neutral ones get a violet-blue one.
 */
export function wallpaperSvg(id: string, x: number, y: number, w: number, h: number, r: number, tintHex: string): string {
  const [hue0, sat] = hexToHsl(tintHex);
  const hue = sat < 0.18 ? 255 : hue0;
  const dark = hsl(hue + 10, 0.6, 0.12);
  const mid = hsl(hue, 0.75, 0.45);
  const hi = hsl(hue - 15, 0.9, 0.72);
  const pop = hsl(hue + 40, 0.85, 0.6);
  const s = Math.max(w, h);
  const band = (k: number, c1: string, c2: string, width: number, op: number) => {
    const y0 = y + h * k;
    return (
      `<path d="M${x - s * 0.2},${y0 + h * 0.25} C${x + w * 0.25},${y0 - h * 0.35} ${x + w * 0.6},${y0 + h * 0.45} ${x + w * 1.2},${y0 - h * 0.15}" ` +
      `fill="none" stroke="url(#${id}-${c1}${c2})" stroke-width="${s * width}" stroke-linecap="round" opacity="${op}"/>`
    );
  };
  const grad = (a: string, b: string, name: string) =>
    `<linearGradient id="${id}-${name}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
  return (
    `<defs>` +
    `<clipPath id="${id}-clip"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/></clipPath>` +
    `<radialGradient id="${id}-bg" cx="0.3" cy="0.2" r="1.1"><stop offset="0" stop-color="${mid}"/><stop offset="1" stop-color="${dark}"/></radialGradient>` +
    grad(hi, mid, "ab") +
    grad(pop, hi, "cd") +
    grad(mid, dark, "ef") +
    `<filter id="${id}-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${s * 0.012}"/></filter>` +
    `</defs>` +
    `<g clip-path="url(#${id}-clip)">` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#${id}-bg)"/>` +
    `<g filter="url(#${id}-soft)">` +
    band(0.2, "a", "b", 0.22, 0.9) +
    band(0.48, "c", "d", 0.14, 0.85) +
    band(0.78, "e", "f", 0.3, 0.9) +
    `</g></g>`
  );
}
