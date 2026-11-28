// Device catalogue. Every device is drawn in code as SVG, so the editor (DOM)
// and the server renderer (resvg) paint exactly the same frame, at any size,
// in any colour. Geometry is in millimetres (real-world proportions); the
// renderers scale a device's bounds into the item's box.
//
// A device is drawn in two layers around the screenshot:
//   under: body, buttons, bezel (drawn before the screen)
//   over:  dynamic island, notch, camera (drawn on top of the screen)

export type DeviceCategory = "phone" | "tablet" | "laptop" | "desktop" | "watch";

export interface DeviceColor {
  id: string;
  name: string;
  /** Metal / body colour. */
  body: string;
  /** Secondary colour: iMac chin, watch band. */
  accent?: string;
}

export interface Viewport {
  width: number;
  height: number;
  deviceScaleFactor: number;
  mobile: boolean;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}

export interface DeviceArt {
  /** Bounds of everything drawn (body, stand, band), in mm. */
  w: number;
  h: number;
  /** Where the screenshot goes. */
  screen: Rect;
  /** Solid shapes used to cast the shadow. */
  silhouettes: Rect[];
  under: string;
  over: string;
}

interface DeviceDef {
  id: string;
  name: string;
  category: DeviceCategory;
  /** Native screen size in CSS px (portrait for phones/tablets), used for website capture. */
  viewport: Viewport;
  colors: DeviceColor[];
  /** Phones and tablets can be turned on their side. */
  rotatable: boolean;
  build: (c: DeviceColor, p: string) => DeviceArt;
}

// ---------------------------------------------------------------------------
// Colour helpers

function rgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const v = h.length === 3 ? h.split("").map((x) => x + x).join("") : h.padEnd(6, "0").slice(0, 6);
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}
const toHex = (c: number[]) => `#${c.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0")).join("")}`;
/** Mix towards white (t > 0) or black (t < 0). */
export function tint(hex: string, t: number): string {
  const target = t >= 0 ? 255 : 0;
  const a = Math.abs(t);
  return toHex(rgb(hex).map((c) => c + (target - c) * a));
}
const light = (hex: string) => {
  const [r, g, b] = rgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 150;
};

const f = (v: number) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : 0);
const rect = (x: number, y: number, w: number, h: number, r: number, attrs: string) =>
  `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${f(Math.max(0, r))}" ${attrs}/>`;

/** Rounded rect path with separate top / bottom radii. */
function rpath(x: number, y: number, w: number, h: number, rt: number, rb: number): string {
  rt = Math.max(0, Math.min(rt, w / 2, h / 2));
  rb = Math.max(0, Math.min(rb, w / 2, h / 2));
  return (
    `M${f(x + rt)},${f(y)}H${f(x + w - rt)}A${f(rt)},${f(rt)} 0 0 1 ${f(x + w)},${f(y + rt)}` +
    `V${f(y + h - rb)}A${f(rb)},${f(rb)} 0 0 1 ${f(x + w - rb)},${f(y + h)}` +
    `H${f(x + rb)}A${f(rb)},${f(rb)} 0 0 1 ${f(x)},${f(y + h - rb)}V${f(y + rt)}A${f(rt)},${f(rt)} 0 0 1 ${f(x + rt)},${f(y)}Z`
  );
}

/**
 * Polished metal edge seen from the front: a horizontal gradient whose
 * highlight sits inside the visible rim, plus a vertical sheen.
 */
function metal(p: string, c: string, rimFrac: number): string {
  const e = Math.max(0.002, rimFrac);
  const dark = tint(c, light(c) ? -0.38 : -0.55);
  const hi = tint(c, light(c) ? 0.65 : 0.42);
  return (
    `<linearGradient id="${p}-rim" x1="0" y1="0" x2="1" y2="0">` +
    `<stop offset="0" stop-color="${dark}"/><stop offset="${f(e * 0.45)}" stop-color="${hi}"/><stop offset="${f(e)}" stop-color="${c}"/>` +
    `<stop offset="${f(1 - e)}" stop-color="${c}"/><stop offset="${f(1 - e * 0.45)}" stop-color="${hi}"/><stop offset="1" stop-color="${dark}"/></linearGradient>` +
    `<linearGradient id="${p}-sheen" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="#ffffff" stop-opacity="0.35"/><stop offset="0.06" stop-color="#ffffff" stop-opacity="0"/>` +
    `<stop offset="0.94" stop-color="#000000" stop-opacity="0"/><stop offset="1" stop-color="#000000" stop-opacity="0.3"/></linearGradient>` +
    `<linearGradient id="${p}-btn" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${dark}"/><stop offset="0.5" stop-color="${hi}"/><stop offset="1" stop-color="${dark}"/></linearGradient>`
  );
}

const defs = (s: string) => `<defs>${s}</defs>`;

// ---------------------------------------------------------------------------
// Builders

interface PhoneSpec {
  W: number;
  /** Screen width / height. */
  aspect: number;
  R: number;
  rim: number;
  bezel: number;
  cutout: "island" | "punch";
  /** [y fraction of height, length fraction] */
  left: [number, number][];
  right: [number, number][];
}

function phone(s: PhoneSpec) {
  return (c: DeviceColor, p: string): DeviceArt => {
    const inset = s.rim + s.bezel;
    const sw = s.W - inset * 2;
    const sh = sw / s.aspect;
    const H = sh + inset * 2;
    const screen: Rect = { x: inset, y: inset, w: sw, h: sh, r: Math.max(1, s.R - inset * 0.85) };
    const btn = (side: "l" | "r", [y, len]: [number, number]) =>
      rect(side === "l" ? -0.55 : s.W - 0.75, H * y, 1.3, H * len, 0.6, `fill="url(#${p}-btn)"`);
    const under =
      defs(metal(p, c.body, s.rim / s.W)) +
      s.left.map((b) => btn("l", b)).join("") +
      s.right.map((b) => btn("r", b)).join("") +
      rect(0, 0, s.W, H, s.R, `fill="url(#${p}-rim)"`) +
      rect(0, 0, s.W, H, s.R, `fill="url(#${p}-sheen)"`) +
      rect(s.rim * 0.5, s.rim * 0.5, s.W - s.rim, H - s.rim, s.R - s.rim * 0.5, `fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="0.2"`) +
      rect(s.rim, s.rim, s.W - s.rim * 2, H - s.rim * 2, s.R - s.rim, `fill="#050506"`);
    let over = "";
    if (s.cutout === "island") {
      const iw = sw * 0.31;
      const ih = sw * 0.092;
      const iy = inset + sw * 0.03;
      over =
        rect(s.W / 2 - iw / 2, iy, iw, ih, ih / 2, `fill="#000"`) +
        `<circle cx="${f(s.W / 2 + iw * 0.32)}" cy="${f(iy + ih / 2)}" r="${f(ih * 0.2)}" fill="#11131c"/>`;
    } else {
      const r = sw * 0.028;
      over =
        `<circle cx="${f(s.W / 2)}" cy="${f(inset + sw * 0.045)}" r="${f(r)}" fill="#000"/>` +
        `<circle cx="${f(s.W / 2)}" cy="${f(inset + sw * 0.045)}" r="${f(r * 0.45)}" fill="#11131c"/>`;
    }
    return { w: s.W, h: H, screen, silhouettes: [{ x: 0, y: 0, w: s.W, h: H, r: s.R }], under, over };
  };
}

interface TabletSpec {
  W: number;
  aspect: number;
  R: number;
  rim: number;
  bezel: number;
}

function tablet(s: TabletSpec) {
  return (c: DeviceColor, p: string): DeviceArt => {
    const inset = s.rim + s.bezel;
    const sw = s.W - inset * 2;
    const sh = sw / s.aspect;
    const H = sh + inset * 2;
    const screen: Rect = { x: inset, y: inset, w: sw, h: sh, r: Math.max(1, s.R - inset * 0.9) };
    const under =
      defs(metal(p, c.body, s.rim / s.W)) +
      // Top button (portrait top edge, right side) and volume buttons on the right edge.
      rect(s.W * 0.76, -0.5, s.W * 0.09, 1.2, 0.5, `fill="url(#${p}-btn)"`) +
      rect(s.W - 0.7, H * 0.08, 1.2, H * 0.06, 0.5, `fill="url(#${p}-btn)"`) +
      rect(s.W - 0.7, H * 0.15, 1.2, H * 0.06, 0.5, `fill="url(#${p}-btn)"`) +
      rect(0, 0, s.W, H, s.R, `fill="url(#${p}-rim)"`) +
      rect(0, 0, s.W, H, s.R, `fill="url(#${p}-sheen)"`) +
      rect(s.rim, s.rim, s.W - s.rim * 2, H - s.rim * 2, s.R - s.rim, `fill="#050506"`);
    // Front camera sits on the landscape top edge (portrait left edge).
    const over =
      `<circle cx="${f(s.rim + s.bezel / 2)}" cy="${f(H / 2)}" r="${f(s.bezel * 0.16)}" fill="#1b1c22"/>` +
      `<circle cx="${f(s.rim + s.bezel / 2)}" cy="${f(H / 2)}" r="${f(s.bezel * 0.07)}" fill="#2c3550"/>`;
    return { w: s.W, h: H, screen, silhouettes: [{ x: 0, y: 0, w: s.W, h: H, r: s.R }], under, over };
  };
}

interface LaptopSpec {
  /** Lid width. */
  W: number;
  aspect: number;
  R: number;
  rim: number;
  side: number;
  top: number;
  chin: number;
  notch: boolean;
}

function laptop(s: LaptopSpec) {
  return (c: DeviceColor, p: string): DeviceArt => {
    const sw = s.W - (s.rim + s.side) * 2;
    const sh = sw / s.aspect;
    const lidH = s.rim + s.top + sh + s.chin;
    const deckW = s.W * 1.12;
    const deckH = s.W * 0.03;
    const lx = (deckW - s.W) / 2;
    const H = lidH + deckH;
    const screen: Rect = { x: lx + s.rim + s.side, y: s.rim + s.top, w: sw, h: sh, r: s.R * 0.12 };
    const deckTop = tint(c.body, light(c.body) ? 0.25 : 0.18);
    const deckBottom = tint(c.body, -0.45);
    const lip = deckH * 0.42;
    const deck =
      `M0,${f(lidH)}H${f(deckW)}V${f(lidH + lip)}` +
      `C${f(deckW)},${f(H - deckH * 0.1)} ${f(deckW - deckH * 1.6)},${f(H)} ${f(deckW - deckH * 3.2)},${f(H)}` +
      `H${f(deckH * 3.2)}C${f(deckH * 1.6)},${f(H)} 0,${f(H - deckH * 0.1)} 0,${f(lidH + lip)}Z`;
    const under =
      defs(
        metal(p, c.body, s.rim / s.W) +
          `<linearGradient id="${p}-deck" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${tint(deckTop, 0.35)}"/><stop offset="0.12" stop-color="${deckTop}"/><stop offset="0.45" stop-color="${c.body}"/><stop offset="1" stop-color="${deckBottom}"/></linearGradient>` +
          `<linearGradient id="${p}-deckside" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity="0.28"/><stop offset="0.06" stop-color="#000" stop-opacity="0"/><stop offset="0.94" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.28"/></linearGradient>`,
      ) +
      `<path d="${rpath(lx, 0, s.W, lidH, s.R, s.R * 0.15)}" fill="url(#${p}-rim)"/>` +
      `<path d="${rpath(lx, 0, s.W, lidH, s.R, s.R * 0.15)}" fill="url(#${p}-sheen)"/>` +
      `<path d="${rpath(lx + s.rim, s.rim, s.W - s.rim * 2, lidH - s.rim * 0.6, s.R - s.rim, s.R * 0.1)}" fill="#050506"/>` +
      // Hinge shadow at the bottom of the lid.
      rect(lx + s.W * 0.015, lidH - s.chin * 0.42, s.W * 0.97, s.chin * 0.42, 0, `fill="${tint(c.body, -0.7)}" fill-opacity="0.9"`) +
      `<path d="${deck}" fill="url(#${p}-deck)"/>` +
      `<path d="${deck}" fill="url(#${p}-deckside)"/>` +
      // Thumb scoop in the front edge.
      `<path d="${rpath(deckW / 2 - deckW * 0.07, lidH, deckW * 0.14, lip * 0.75, 0, lip * 0.6)}" fill="${tint(c.body, -0.18)}"/>`;
    let over = "";
    if (s.notch) {
      const nw = sw * 0.105;
      const nh = s.top * 0.95 + sh * 0.012;
      over =
        `<path d="${rpath(lx + s.W / 2 - nw / 2, s.rim + s.top - nh + sh * 0.012, nw, nh, 0, nh * 0.35)}" fill="#050506"/>` +
        `<circle cx="${f(lx + s.W / 2)}" cy="${f(s.rim + s.top * 0.55)}" r="${f(s.top * 0.16)}" fill="#1b1c22"/>`;
    } else {
      over = `<circle cx="${f(lx + s.W / 2)}" cy="${f(s.rim + s.top / 2)}" r="${f(s.top * 0.16)}" fill="#1b1c22"/>`;
    }
    return {
      w: deckW,
      h: H,
      screen,
      silhouettes: [
        { x: lx, y: 0, w: s.W, h: lidH, r: s.R },
        { x: 0, y: lidH, w: deckW, h: deckH, r: deckH * 0.5 },
      ],
      under,
      over,
    };
  };
}

interface DesktopSpec {
  W: number;
  aspect: number;
  /** Outer edge thickness. */
  rim: number;
  /** Uniform bezel around the screen. */
  bezel: number;
  /** Coloured chin below the bezel (iMac); 0 for a display. */
  chin: number;
  R: number;
  /** Bezel colour: white on iMac, black on displays. */
  bezelColor: string;
}

/**
 * Front view of a desktop: a thin body with a uniform bezel, an optional
 * coloured chin, and a short stand peeking out underneath.
 */
function desktop(s: DesktopSpec) {
  return (c: DeviceColor, p: string): DeviceArt => {
    const sw = s.W - (s.rim + s.bezel) * 2;
    const sh = sw / s.aspect;
    const bodyH = s.rim * 2 + s.bezel * 2 + sh + s.chin;
    const standW = s.W * 0.25;
    const standH = s.W * 0.13;
    const footH = s.W * 0.008;
    const H = bodyH + standH;
    const face = c.accent ?? c.body;
    const sx = (s.W - standW) / 2;
    const screen: Rect = { x: s.rim + s.bezel, y: s.rim + s.bezel, w: sw, h: sh, r: 0.8 };
    const standTop = tint(face, light(face) ? -0.28 : -0.4);
    const under =
      defs(
        `<linearGradient id="${p}-stand" x1="0" y1="0" x2="0" y2="1">` +
          `<stop offset="0" stop-color="${tint(standTop, -0.35)}"/><stop offset="0.18" stop-color="${standTop}"/>` +
          `<stop offset="0.75" stop-color="${tint(face, 0.12)}"/><stop offset="1" stop-color="${tint(face, 0.3)}"/></linearGradient>` +
          `<linearGradient id="${p}-standside" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity="0.18"/><stop offset="0.12" stop-color="#000" stop-opacity="0"/><stop offset="0.88" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.18"/></linearGradient>` +
          `<linearGradient id="${p}-face" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${tint(face, 0.06)}"/><stop offset="1" stop-color="${tint(face, -0.06)}"/></linearGradient>` +
          `<linearGradient id="${p}-edge" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0.55"/><stop offset="0.02" stop-color="#ffffff" stop-opacity="0"/><stop offset="0.98" stop-color="#000000" stop-opacity="0"/><stop offset="1" stop-color="#000000" stop-opacity="0.25"/></linearGradient>`,
      ) +
      // Stand behind the body, with a slim lighter foot.
      rect(sx, bodyH - 2, standW, standH + 2 - footH, 0, `fill="url(#${p}-stand)"`) +
      rect(sx, bodyH - 2, standW, standH + 2 - footH, 0, `fill="url(#${p}-standside)"`) +
      rect(sx - standW * 0.01, H - footH, standW * 1.02, footH, footH / 2, `fill="${tint(face, 0.35)}"`) +
      // Body: outer edge in the face colour, bezel, chin.
      `<path d="${rpath(0, 0, s.W, bodyH, s.R, s.R)}" fill="url(#${p}-face)"/>` +
      `<path d="${rpath(s.rim, s.rim, s.W - s.rim * 2, bodyH - s.rim * 2 - s.chin, Math.max(0, s.R - s.rim), s.chin > 0 ? 0 : Math.max(0, s.R - s.rim))}" fill="${s.bezelColor}"/>` +
      `<path d="${rpath(0, 0, s.W, bodyH, s.R, s.R)}" fill="url(#${p}-edge)"/>`;
    const over = `<circle cx="${f(s.W / 2)}" cy="${f(s.rim + s.bezel / 2)}" r="${f(s.bezel * 0.14)}" fill="#1b1c22" fill-opacity="0.7"/>`;
    return {
      w: s.W,
      h: H,
      screen,
      silhouettes: [
        { x: 0, y: 0, w: s.W, h: bodyH, r: s.R },
        { x: sx, y: bodyH, w: standW, h: standH, r: 0.5 },
      ],
      under,
      over,
    };
  };
}

interface WatchSpec {
  W: number;
  aspect: number;
  R: number;
  rim: number;
  bezel: number;
  ultra: boolean;
}

function watch(s: WatchSpec) {
  return (c: DeviceColor, p: string): DeviceArt => {
    const inset = s.rim + s.bezel;
    const sw = s.W - inset * 2;
    const sh = sw / s.aspect;
    const caseH = sh + inset * 2;
    const band = caseH * 0.55;
    const bandW = s.W * (s.ultra ? 0.8 : 0.74);
    const H = caseH + band * 2;
    const y0 = band;
    const bx = (s.W - bandW) / 2;
    const bandColor = c.accent ?? "#1f1f21";
    const screen: Rect = { x: inset, y: y0 + inset, w: sw, h: sh, r: Math.max(1, s.R - inset * 0.9) };
    const under =
      defs(
        metal(p, c.body, s.rim / s.W) +
          `<linearGradient id="${p}-band" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${tint(bandColor, -0.25)}"/><stop offset="0.2" stop-color="${bandColor}"/><stop offset="0.8" stop-color="${bandColor}"/><stop offset="1" stop-color="${tint(bandColor, -0.25)}"/></linearGradient>` +
          `<linearGradient id="${p}-bandfade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.35"/><stop offset="0.3" stop-color="#000" stop-opacity="0"/><stop offset="0.7" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.35"/></linearGradient>`,
      ) +
      rect(bx, 0, bandW, H, bandW * 0.12, `fill="url(#${p}-band)"`) +
      rect(bx, 0, bandW, H, bandW * 0.12, `fill="url(#${p}-bandfade)"`) +
      // Digital crown + side button.
      rect(s.W - 0.6, y0 + caseH * 0.24, s.ultra ? 3 : 2.4, caseH * 0.17, 0.9, `fill="url(#${p}-btn)"`) +
      rect(s.W - 0.5, y0 + caseH * 0.55, 1.1, caseH * 0.2, 0.5, `fill="url(#${p}-btn)"`) +
      (s.ultra ? rect(-0.9, y0 + caseH * 0.3, 1.6, caseH * 0.17, 0.6, `fill="#f26b1d"`) : "") +
      rect(0, y0, s.W, caseH, s.R, `fill="url(#${p}-rim)"`) +
      rect(0, y0, s.W, caseH, s.R, `fill="url(#${p}-sheen)"`) +
      rect(s.rim, y0 + s.rim, s.W - s.rim * 2, caseH - s.rim * 2, s.R - s.rim, `fill="#050506"`);
    return {
      w: s.W,
      h: H,
      screen,
      silhouettes: [
        { x: 0, y: y0, w: s.W, h: caseH, r: s.R },
        { x: bx, y: 0, w: bandW, h: H, r: bandW * 0.12 },
      ],
      under,
      over: "",
    };
  };
}

// ---------------------------------------------------------------------------
// Catalogue

const vp = (width: number, height: number, deviceScaleFactor: number, mobile = true): Viewport => ({ width, height, deviceScaleFactor, mobile });

const IPHONE_PRO_BUTTONS = {
  left: [
    [0.17, 0.045],
    [0.25, 0.07],
    [0.335, 0.07],
  ] as [number, number][],
  right: [
    [0.27, 0.1],
    [0.53, 0.08],
  ] as [number, number][],
};

const DEVICES: DeviceDef[] = [
  // Phones
  {
    id: "iphone-17-pro",
    name: "iPhone 17 Pro",
    category: "phone",
    viewport: vp(402, 874, 3),
    rotatable: true,
    colors: [
      { id: "cosmic-orange", name: "Cosmic Orange", body: "#e2763d" },
      { id: "deep-blue", name: "Deep Blue", body: "#3b4a66" },
      { id: "silver", name: "Silver", body: "#d9dadc" },
    ],
    build: phone({ W: 71.9, aspect: 1206 / 2622, R: 12.4, rim: 0.95, bezel: 1.3, cutout: "island", ...IPHONE_PRO_BUTTONS }),
  },
  {
    id: "iphone-17-pro-max",
    name: "iPhone 17 Pro Max",
    category: "phone",
    viewport: vp(440, 956, 3),
    rotatable: true,
    colors: [
      { id: "cosmic-orange", name: "Cosmic Orange", body: "#e2763d" },
      { id: "deep-blue", name: "Deep Blue", body: "#3b4a66" },
      { id: "silver", name: "Silver", body: "#d9dadc" },
    ],
    build: phone({ W: 78, aspect: 1320 / 2868, R: 13.6, rim: 0.95, bezel: 1.3, cutout: "island", ...IPHONE_PRO_BUTTONS }),
  },
  {
    id: "iphone-air",
    name: "iPhone Air",
    category: "phone",
    viewport: vp(420, 912, 3),
    rotatable: true,
    colors: [
      { id: "space-black", name: "Space Black", body: "#2b2b2e" },
      { id: "cloud-white", name: "Cloud White", body: "#efeee9" },
      { id: "light-gold", name: "Light Gold", body: "#e6d7bb" },
      { id: "sky-blue", name: "Sky Blue", body: "#c6d8ea" },
    ],
    build: phone({ W: 74.7, aspect: 1260 / 2736, R: 13, rim: 0.8, bezel: 1.35, cutout: "island", left: [[0.17, 0.045]], right: [[0.25, 0.1], [0.5, 0.08]] }),
  },
  {
    id: "iphone-17",
    name: "iPhone 17",
    category: "phone",
    viewport: vp(402, 874, 3),
    rotatable: true,
    colors: [
      { id: "black", name: "Black", body: "#2c2c2f" },
      { id: "white", name: "White", body: "#f0f0ec" },
      { id: "mist-blue", name: "Mist Blue", body: "#a9bfd6" },
      { id: "sage", name: "Sage", body: "#b6c2a3" },
      { id: "lavender", name: "Lavender", body: "#d1c4e2" },
    ],
    build: phone({ W: 71.5, aspect: 1206 / 2622, R: 12.4, rim: 1.05, bezel: 1.45, cutout: "island", ...IPHONE_PRO_BUTTONS }),
  },
  {
    id: "iphone-16-pro",
    name: "iPhone 16 Pro",
    category: "phone",
    viewport: vp(402, 874, 3),
    rotatable: true,
    colors: [
      { id: "natural", name: "Natural Titanium", body: "#b8b1a7" },
      { id: "desert", name: "Desert Titanium", body: "#c5a888" },
      { id: "black", name: "Black Titanium", body: "#3a3937" },
      { id: "white", name: "White Titanium", body: "#e4e2dd" },
    ],
    build: phone({ W: 71.5, aspect: 1206 / 2622, R: 12.2, rim: 1, bezel: 1.25, cutout: "island", ...IPHONE_PRO_BUTTONS }),
  },
  {
    id: "iphone-16",
    name: "iPhone 16",
    category: "phone",
    viewport: vp(393, 852, 3),
    rotatable: true,
    colors: [
      { id: "ultramarine", name: "Ultramarine", body: "#6d7fdf" },
      { id: "teal", name: "Teal", body: "#a6cfcc" },
      { id: "pink", name: "Pink", body: "#efc3cf" },
      { id: "white", name: "White", body: "#f0f0ec" },
      { id: "black", name: "Black", body: "#2c2c2f" },
    ],
    build: phone({ W: 71.6, aspect: 1179 / 2556, R: 12, rim: 1.1, bezel: 1.9, cutout: "island", ...IPHONE_PRO_BUTTONS }),
  },
  {
    id: "pixel-9-pro",
    name: "Pixel 9 Pro",
    category: "phone",
    viewport: vp(427, 952, 3),
    rotatable: true,
    colors: [
      { id: "obsidian", name: "Obsidian", body: "#2a2b2e" },
      { id: "porcelain", name: "Porcelain", body: "#ebe5da" },
      { id: "hazel", name: "Hazel", body: "#8f9a8b" },
      { id: "rose", name: "Rose Quartz", body: "#e8c4bf" },
    ],
    build: phone({ W: 72, aspect: 1280 / 2856, R: 11, rim: 1.35, bezel: 1.9, cutout: "punch", left: [], right: [[0.24, 0.07], [0.33, 0.12]] }),
  },
  {
    id: "galaxy-s25-ultra",
    name: "Galaxy S25 Ultra",
    category: "phone",
    viewport: vp(412, 891, 3),
    rotatable: true,
    colors: [
      { id: "silverblue", name: "Titanium Silverblue", body: "#9da6b2" },
      { id: "black", name: "Titanium Black", body: "#3a3b3e" },
      { id: "gray", name: "Titanium Gray", body: "#8a8985" },
      { id: "whitesilver", name: "Titanium Whitesilver", body: "#dcdcd7" },
    ],
    build: phone({ W: 77.6, aspect: 1440 / 3120, R: 5, rim: 0.85, bezel: 1.3, cutout: "punch", left: [], right: [[0.2, 0.11], [0.34, 0.06]] }),
  },
  // Tablets
  {
    id: "ipad-pro-13",
    name: "iPad Pro 13″",
    category: "tablet",
    viewport: vp(1032, 1376, 2),
    rotatable: true,
    colors: [
      { id: "space-black", name: "Space Black", body: "#2f2f31" },
      { id: "silver", name: "Silver", body: "#d9dadc" },
    ],
    build: tablet({ W: 215.5, aspect: 2064 / 2752, R: 15, rim: 0.8, bezel: 6.4 }),
  },
  {
    id: "ipad-pro-11",
    name: "iPad Pro 11″",
    category: "tablet",
    viewport: vp(834, 1210, 2),
    rotatable: true,
    colors: [
      { id: "space-black", name: "Space Black", body: "#2f2f31" },
      { id: "silver", name: "Silver", body: "#d9dadc" },
    ],
    build: tablet({ W: 177.5, aspect: 1668 / 2420, R: 14, rim: 0.8, bezel: 6.2 }),
  },
  {
    id: "ipad-air-13",
    name: "iPad Air 13″",
    category: "tablet",
    viewport: vp(1024, 1366, 2),
    rotatable: true,
    colors: [
      { id: "space-gray", name: "Space Gray", body: "#6e6f72" },
      { id: "blue", name: "Blue", body: "#a6b8cb" },
      { id: "purple", name: "Purple", body: "#c3b5d3" },
      { id: "starlight", name: "Starlight", body: "#e5ded1" },
    ],
    build: tablet({ W: 214.9, aspect: 2048 / 2732, R: 15, rim: 0.9, bezel: 9 }),
  },
  {
    id: "ipad-air-11",
    name: "iPad Air 11″",
    category: "tablet",
    viewport: vp(820, 1180, 2),
    rotatable: true,
    colors: [
      { id: "space-gray", name: "Space Gray", body: "#6e6f72" },
      { id: "blue", name: "Blue", body: "#a6b8cb" },
      { id: "purple", name: "Purple", body: "#c3b5d3" },
      { id: "starlight", name: "Starlight", body: "#e5ded1" },
    ],
    build: tablet({ W: 178.5, aspect: 1640 / 2360, R: 14, rim: 0.9, bezel: 9 }),
  },
  // Laptops
  {
    id: "macbook-pro-14",
    name: "MacBook Pro 14″",
    category: "laptop",
    viewport: vp(1512, 982, 2, false),
    rotatable: false,
    colors: [
      { id: "space-black", name: "Space Black", body: "#2d2e30" },
      { id: "silver", name: "Silver", body: "#d6d7d9" },
    ],
    build: laptop({ W: 312.6, aspect: 3024 / 1964, R: 10, rim: 1.3, side: 6.2, top: 7.2, chin: 9.5, notch: true }),
  },
  {
    id: "macbook-pro-16",
    name: "MacBook Pro 16″",
    category: "laptop",
    viewport: vp(1728, 1117, 2, false),
    rotatable: false,
    colors: [
      { id: "space-black", name: "Space Black", body: "#2d2e30" },
      { id: "silver", name: "Silver", body: "#d6d7d9" },
    ],
    build: laptop({ W: 355.7, aspect: 3456 / 2234, R: 10.5, rim: 1.3, side: 6.6, top: 7.6, chin: 10, notch: true }),
  },
  {
    id: "macbook-air-13",
    name: "MacBook Air 13″",
    category: "laptop",
    viewport: vp(1470, 956, 2, false),
    rotatable: false,
    colors: [
      { id: "sky-blue", name: "Sky Blue", body: "#b6c8d8" },
      { id: "midnight", name: "Midnight", body: "#2e3541" },
      { id: "starlight", name: "Starlight", body: "#e2dbce" },
      { id: "silver", name: "Silver", body: "#d6d7d9" },
    ],
    build: laptop({ W: 304.1, aspect: 2560 / 1664, R: 9.5, rim: 1.2, side: 7, top: 8.5, chin: 10.5, notch: true }),
  },
  // Desktops
  {
    id: "imac-24",
    name: "iMac 24″",
    category: "desktop",
    viewport: vp(2240, 1260, 2, false),
    rotatable: false,
    colors: [
      { id: "blue", name: "Blue", body: "#3c6fc2", accent: "#a9c4ea" },
      { id: "green", name: "Green", body: "#3f8c66", accent: "#a8d7bd" },
      { id: "pink", name: "Pink", body: "#d8677f", accent: "#f2bcc6" },
      { id: "purple", name: "Purple", body: "#7f63c0", accent: "#c8b9e8" },
      { id: "orange", name: "Orange", body: "#df7a45", accent: "#f5c3a3" },
      { id: "yellow", name: "Yellow", body: "#d9ac3c", accent: "#f4dc94" },
      { id: "silver", name: "Silver", body: "#c3c4c7", accent: "#e3e4e6" },
    ],
    build: desktop({ W: 547, aspect: 4480 / 2520, rim: 1.4, bezel: 11, chin: 52, R: 7, bezelColor: "#f4f4f2" }),
  },
  {
    id: "studio-display",
    name: "Studio Display",
    category: "desktop",
    viewport: vp(2560, 1440, 2, false),
    rotatable: false,
    colors: [{ id: "silver", name: "Silver", body: "#cfd0d3" }],
    build: desktop({ W: 623, aspect: 5120 / 2880, rim: 1.6, bezel: 14, chin: 0, R: 6, bezelColor: "#050506" }),
  },
  // Watches
  {
    id: "watch-series-46",
    name: "Watch Series 46mm",
    category: "watch",
    viewport: vp(208, 248, 2),
    rotatable: false,
    colors: [
      { id: "jet-black", name: "Jet Black", body: "#232325", accent: "#1d1d1f" },
      { id: "silver", name: "Silver", body: "#d5d6d8", accent: "#e7e4de" },
      { id: "rose-gold", name: "Rose Gold", body: "#e3c1b1", accent: "#d6b0a1" },
    ],
    build: watch({ W: 39, aspect: 416 / 496, R: 10.5, rim: 1.2, bezel: 2.6, ultra: false }),
  },
  {
    id: "watch-ultra",
    name: "Watch Ultra",
    category: "watch",
    viewport: vp(205, 251, 2),
    rotatable: false,
    colors: [
      { id: "natural", name: "Natural Titanium", body: "#b7b2a9", accent: "#e2662b" },
      { id: "black", name: "Black Titanium", body: "#2b2b2c", accent: "#2a2a2b" },
    ],
    build: watch({ W: 44, aspect: 410 / 502, R: 8.5, rim: 2.2, bezel: 2.4, ultra: true }),
  },
];

export const DEVICE_IDS = DEVICES.map((d) => d.id);
const BY_ID = new Map(DEVICES.map((d) => [d.id, d]));

export interface DeviceInfo {
  id: string;
  name: string;
  category: DeviceCategory;
  rotatable: boolean;
  colors: DeviceColor[];
  viewport: Viewport;
}

export const DEVICE_CATALOGUE: DeviceInfo[] = DEVICES.map(({ build: _b, ...info }) => info);

export const DEVICE_CATEGORIES: { id: DeviceCategory; name: string }[] = [
  { id: "phone", name: "Phone" },
  { id: "tablet", name: "Tablet" },
  { id: "laptop", name: "Laptop" },
  { id: "desktop", name: "Desktop" },
  { id: "watch", name: "Watch" },
];

/** Old scene frame ids, mapped to their closest catalogue device. */
export const LEGACY_DEVICES: Record<string, string> = {
  iphone: "iphone-16-pro",
  ipad: "ipad-pro-13",
  macbook: "macbook-pro-14",
};

export const isDevice = (frame: string): boolean => BY_ID.has(frame);
export const deviceInfo = (id: string): DeviceInfo | undefined => BY_ID.get(id);

export function deviceColor(id: string, colorId: string | undefined): DeviceColor | undefined {
  const d = BY_ID.get(id);
  return d && (d.colors.find((c) => c.id === colorId) ?? d.colors[0]);
}

export function deviceViewport(id: string, landscape: boolean): Viewport | undefined {
  const d = BY_ID.get(id);
  if (!d) return undefined;
  const v = d.viewport;
  return landscape && d.rotatable ? { ...v, width: v.height, height: v.width } : v;
}

const cache = new Map<string, DeviceArt>();

/**
 * Draw a device. `prefix` namespaces gradient ids so several devices can share
 * one SVG document. Landscape turns rotatable devices 90° clockwise.
 */
export function deviceArt(id: string, colorId: string | undefined, landscape: boolean, prefix: string): DeviceArt | undefined {
  const d = BY_ID.get(id);
  if (!d) return undefined;
  const color = deviceColor(id, colorId)!;
  const p = `dv-${prefix.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const key = `${id}|${color.id}|${landscape}|${p}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let art = d.build(color, p);
  if (landscape && d.rotatable) art = rotate(art);
  if (cache.size > 200) cache.clear();
  cache.set(key, art);
  return art;
}

/** Rotate 90° clockwise: (x, y) -> (h - y, x). */
function rotate(a: DeviceArt): DeviceArt {
  const r = (q: Rect): Rect => ({ x: a.h - (q.y + q.h), y: q.x, w: q.h, h: q.w, r: q.r });
  const g = (s: string) => `<g transform="translate(${f(a.h)} 0) rotate(90)">${s}</g>`;
  return { w: a.h, h: a.w, screen: r(a.screen), silhouettes: a.silhouettes.map(r), under: g(a.under), over: g(a.over) };
}
