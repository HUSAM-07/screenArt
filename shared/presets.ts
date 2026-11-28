import type { Background, FrameKind, MockupItem, ShadowKind, StyleKind, Tilt } from "./scene";

// ---------------------------------------------------------------------------
// Backgrounds

export interface BackgroundPreset {
  id: string;
  name: string;
  bg: Background;
}

const mesh = (id: string, name: string, base: string, c: [string, string, string, string]): BackgroundPreset => ({
  id,
  name,
  bg: {
    type: "mesh",
    base,
    blobs: [
      { x: 0, y: 0, r: 0.75, color: c[0] },
      { x: 1, y: 0.05, r: 0.6, color: c[1] },
      { x: 1, y: 1, r: 0.8, color: c[2] },
      { x: 0.05, y: 1, r: 0.6, color: c[3] },
    ],
  },
});

export const MESH_PRESETS: BackgroundPreset[] = [
  mesh("sunset", "Sunset", "#ff2d6f", ["#ff7a1a", "#ff1a8c", "#7b2bff", "#ff2d55"]),
  mesh("aurora", "Aurora", "#0b1d3a", ["#00c2a8", "#2563eb", "#7c3aed", "#0ea5e9"]),
  mesh("peach", "Peach", "#ffb199", ["#ffd6a5", "#ff8fab", "#ffc6ff", "#fdffb6"]),
  mesh("lagoon", "Lagoon", "#0ea5e9", ["#22d3ee", "#a7f3d0", "#3b82f6", "#14b8a6"]),
  mesh("ember", "Ember", "#1a0505", ["#ff4d00", "#7f1d1d", "#f59e0b", "#450a0a"]),
  mesh("lilac", "Lilac", "#c4b5fd", ["#f0abfc", "#a5b4fc", "#fbcfe8", "#ddd6fe"]),
  mesh("forest", "Forest", "#052e16", ["#16a34a", "#065f46", "#84cc16", "#022c22"]),
  mesh("midnight", "Midnight", "#020617", ["#1e3a8a", "#312e81", "#0f172a", "#4c1d95"]),
  mesh("citrus", "Citrus", "#facc15", ["#fde047", "#fb923c", "#a3e635", "#f97316"]),
  mesh("candy", "Candy", "#f472b6", ["#60a5fa", "#f9a8d4", "#c084fc", "#fda4af"]),
  mesh("mint", "Mint", "#d1fae5", ["#a7f3d0", "#bae6fd", "#6ee7b7", "#e0f2fe"]),
  mesh("noir", "Noir", "#0a0a0a", ["#262626", "#171717", "#404040", "#0a0a0a"]),
];

const linear = (id: string, name: string, angle: number, stops: string[]): BackgroundPreset => ({
  id,
  name,
  bg: { type: "linear", angle, stops },
});

export const LINEAR_PRESETS: BackgroundPreset[] = [
  linear("l-blaze", "Blaze", 135, ["#f97316", "#db2777", "#7c3aed"]),
  linear("l-ocean", "Ocean", 135, ["#06b6d4", "#3b82f6", "#6366f1"]),
  linear("l-rose", "Rose", 160, ["#fecdd3", "#fda4af", "#f9a8d4"]),
  linear("l-sky", "Sky", 180, ["#e0f2fe", "#bae6fd", "#7dd3fc"]),
  linear("l-grape", "Grape", 135, ["#4c1d95", "#7e22ce", "#db2777"]),
  linear("l-lime", "Lime", 135, ["#bef264", "#34d399", "#22d3ee"]),
  linear("l-steel", "Steel", 180, ["#334155", "#0f172a"]),
  linear("l-sand", "Sand", 160, ["#fef3c7", "#fed7aa", "#fecaca"]),
];

export const SOLID_PRESETS: string[] = [
  "#000000",
  "#ffffff",
  "#e5e7eb",
  "#111827",
  "#f5f5f4",
  "#fef3c7",
  "#dbeafe",
  "#fce7f3",
  "#dcfce7",
  "#ede9fe",
  "#ff5a1f",
  "#2563eb",
];

export const ALL_BACKGROUNDS: BackgroundPreset[] = [...MESH_PRESETS, ...LINEAR_PRESETS];

export function findBackground(id: string): Background | undefined {
  const p = ALL_BACKGROUNDS.find((b) => b.id === id || b.name.toLowerCase() === id.toLowerCase());
  if (p) return p.bg;
  if (id === "transparent") return { type: "transparent" };
  if (/^#[0-9a-f]{3,8}$/i.test(id)) return { type: "solid", color: id };
  return undefined;
}

/**
 * "Magic" background: build a mesh gradient from colours sampled out of the
 * screenshot itself, so the background always matches the content.
 */
export function magicBackground(palette: string[]): Background {
  const c = [...palette];
  while (c.length < 5) c.push(c[c.length - 1] ?? "#888888");
  return {
    type: "mesh",
    base: c[0],
    blobs: [
      { x: 0, y: 0, r: 0.8, color: c[1] },
      { x: 1, y: 0.1, r: 0.65, color: c[2] },
      { x: 1, y: 1, r: 0.8, color: c[3] },
      { x: 0, y: 1, r: 0.65, color: c[4] },
    ],
  };
}

// ---------------------------------------------------------------------------
// Canvas sizes

export interface SizePreset {
  id: string;
  label: string;
  group: "Ratio" | "Instagram" | "X / Twitter" | "LinkedIn" | "YouTube" | "Dribbble" | "Product Hunt" | "App Store";
  width: number;
  height: number;
}

export const SIZE_PRESETS: SizePreset[] = [
  { id: "16:9", label: "16:9", group: "Ratio", width: 1920, height: 1080 },
  { id: "3:2", label: "3:2", group: "Ratio", width: 1920, height: 1280 },
  { id: "4:3", label: "4:3", group: "Ratio", width: 1920, height: 1440 },
  { id: "5:4", label: "5:4", group: "Ratio", width: 1800, height: 1440 },
  { id: "1:1", label: "1:1", group: "Ratio", width: 1440, height: 1440 },
  { id: "4:5", label: "4:5", group: "Ratio", width: 1440, height: 1800 },
  { id: "3:4", label: "3:4", group: "Ratio", width: 1440, height: 1920 },
  { id: "2:3", label: "2:3", group: "Ratio", width: 1280, height: 1920 },
  { id: "9:16", label: "9:16", group: "Ratio", width: 1080, height: 1920 },
  { id: "ig-post", label: "Post", group: "Instagram", width: 1080, height: 1350 },
  { id: "ig-square", label: "Square", group: "Instagram", width: 1080, height: 1080 },
  { id: "ig-story", label: "Story", group: "Instagram", width: 1080, height: 1920 },
  { id: "x-post", label: "Post", group: "X / Twitter", width: 1600, height: 900 },
  { id: "x-header", label: "Header", group: "X / Twitter", width: 1500, height: 500 },
  { id: "li-post", label: "Post", group: "LinkedIn", width: 1200, height: 1200 },
  { id: "li-banner", label: "Banner", group: "LinkedIn", width: 1584, height: 396 },
  { id: "yt-thumb", label: "Thumbnail", group: "YouTube", width: 1280, height: 720 },
  { id: "dribbble", label: "Shot", group: "Dribbble", width: 1600, height: 1200 },
  { id: "ph-gallery", label: "Gallery", group: "Product Hunt", width: 1270, height: 760 },
  { id: "app-iphone", label: "iPhone 6.9\"", group: "App Store", width: 1320, height: 2868 },
];

export function findSize(id: string): SizePreset | undefined {
  return SIZE_PRESETS.find((s) => s.id === id || `${s.group} ${s.label}`.toLowerCase() === id.toLowerCase());
}

// ---------------------------------------------------------------------------
// Frames (devices), styles, shadows

export interface FramePreset {
  id: FrameKind;
  name: string;
  hint: string;
  category: "Essentials" | "Phones" | "Tablets" | "Laptops";
}

export const FRAME_PRESETS: FramePreset[] = [
  { id: "none", name: "Screenshot", hint: "Adapts to media", category: "Essentials" },
  { id: "browser-light", name: "Browser", hint: "Light", category: "Essentials" },
  { id: "browser-dark", name: "Browser", hint: "Dark", category: "Essentials" },
  { id: "macos-light", name: "Window", hint: "Light", category: "Essentials" },
  { id: "macos-dark", name: "Window", hint: "Dark", category: "Essentials" },
  { id: "iphone", name: "iPhone", hint: "Pro, titanium", category: "Phones" },
  { id: "ipad", name: "iPad", hint: "Pro, space black", category: "Tablets" },
  { id: "macbook", name: "MacBook", hint: "Pro, space black", category: "Laptops" },
];

export const STYLE_PRESETS: { id: StyleKind; name: string }[] = [
  { id: "default", name: "Default" },
  { id: "glass-light", name: "Glass Light" },
  { id: "glass-dark", name: "Glass Dark" },
  { id: "inset-light", name: "Inset Light" },
  { id: "inset-dark", name: "Inset Dark" },
  { id: "outline", name: "Outline" },
  { id: "bezel", name: "Bezel" },
];

export const SHADOW_PRESETS: { id: ShadowKind; name: string }[] = [
  { id: "none", name: "None" },
  { id: "spread", name: "Spread" },
  { id: "hug", name: "Hug" },
  { id: "float", name: "Float" },
  { id: "adaptive", name: "Adaptive" },
];

// ---------------------------------------------------------------------------
// Layouts: position + tilt presets for 1, 2 or 3 items.

export interface LayoutPreset {
  id: string;
  name: string;
  count: 1 | 2 | 3;
  slots: { x: number; y: number; scale: number; tilt: Tilt }[];
}

const t = (rotateX = 0, rotateY = 0, rotateZ = 0): Tilt => ({ rotateX, rotateY, rotateZ });

export const LAYOUT_PRESETS: LayoutPreset[] = [
  { id: "center", name: "Centered", count: 1, slots: [{ x: 0.5, y: 0.5, scale: 0.78, tilt: t() }] },
  { id: "tilt-left", name: "Tilt left", count: 1, slots: [{ x: 0.5, y: 0.5, scale: 0.76, tilt: t(0, 0, -6) }] },
  { id: "perspective", name: "Perspective", count: 1, slots: [{ x: 0.5, y: 0.52, scale: 0.8, tilt: t(32, 0, 0) }] },
  { id: "iso-left", name: "Isometric", count: 1, slots: [{ x: 0.5, y: 0.5, scale: 0.78, tilt: t(45, 0, -35) }] },
  { id: "iso-right", name: "Isometric right", count: 1, slots: [{ x: 0.5, y: 0.5, scale: 0.78, tilt: t(45, 0, 35) }] },
  { id: "turn-right", name: "Turn right", count: 1, slots: [{ x: 0.5, y: 0.5, scale: 0.8, tilt: t(0, -28, 0) }] },
  { id: "bleed-bottom", name: "Bleed bottom", count: 1, slots: [{ x: 0.5, y: 0.7, scale: 0.9, tilt: t() }] },
  { id: "bleed-right", name: "Bleed right", count: 1, slots: [{ x: 0.66, y: 0.56, scale: 0.95, tilt: t() }] },
  {
    id: "duo-device",
    name: "Device duo",
    count: 2,
    slots: [
      { x: 0.79, y: 0.6, scale: 0.5, tilt: t() },
      { x: 0.43, y: 0.47, scale: 0.74, tilt: t() },
    ],
  },
  {
    id: "duo",
    name: "Side by side",
    count: 2,
    slots: [
      { x: 0.29, y: 0.5, scale: 0.42, tilt: t() },
      { x: 0.71, y: 0.5, scale: 0.42, tilt: t() },
    ],
  },
  {
    id: "duo-stack",
    name: "Stacked",
    count: 2,
    slots: [
      { x: 0.42, y: 0.44, scale: 0.62, tilt: t() },
      { x: 0.62, y: 0.6, scale: 0.62, tilt: t() },
    ],
  },
  {
    id: "duo-fan",
    name: "Fan",
    count: 2,
    slots: [
      { x: 0.36, y: 0.52, scale: 0.5, tilt: t(0, 0, -8) },
      { x: 0.64, y: 0.48, scale: 0.5, tilt: t(0, 0, 8) },
    ],
  },
  {
    id: "trio",
    name: "Trio",
    count: 3,
    slots: [
      { x: 0.22, y: 0.54, scale: 0.34, tilt: t(0, 18, 0) },
      { x: 0.5, y: 0.5, scale: 0.4, tilt: t() },
      { x: 0.78, y: 0.54, scale: 0.34, tilt: t(0, -18, 0) },
    ],
  },
];

export function applyLayout(items: MockupItem[], layout: LayoutPreset): MockupItem[] {
  return items.map((item, i) => {
    const slot = layout.slots[i % layout.slots.length];
    return { ...item, x: slot.x, y: slot.y, scale: slot.scale, tilt: { ...slot.tilt } };
  });
}
