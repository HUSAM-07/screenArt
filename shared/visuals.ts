// Visual constants shared by the DOM renderer (editor) and the SVG renderer
// (server). All lengths are reference px on a 1000px-wide canvas.
import type { FrameKind, ShadowKind, StyleKind } from "./scene";

export interface ShadowLayer {
  dx: number;
  dy: number;
  blur: number; // CSS blur radius (SVG stdDeviation = blur / 2)
  spread: number;
  alpha: number; // multiplied by item.shadow.opacity / 100
}

export const SHADOWS: Record<ShadowKind, ShadowLayer[]> = {
  none: [],
  spread: [
    { dx: 0, dy: 20, blur: 60, spread: 0, alpha: 0.9 },
    { dx: 0, dy: 6, blur: 16, spread: 0, alpha: 0.35 },
  ],
  hug: [
    { dx: 0, dy: 3, blur: 8, spread: 0, alpha: 0.9 },
    { dx: 0, dy: 1, blur: 2, spread: 0, alpha: 0.5 },
  ],
  float: [
    { dx: 0, dy: 50, blur: 90, spread: -10, alpha: 1 },
    { dx: 0, dy: 12, blur: 24, spread: 0, alpha: 0.3 },
  ],
  // "adaptive" uses the screenshot's dominant colour instead of black.
  adaptive: [
    { dx: 0, dy: 24, blur: 70, spread: 0, alpha: 1 },
    { dx: 0, dy: 6, blur: 18, spread: 0, alpha: 0.4 },
  ],
};

export interface StyleLook {
  /** Fill of the frame ring around the screenshot (styleBorder thickness). */
  ringFill: string;
  /** 1px hairline stroke drawn on the outer edge. */
  stroke: string;
  /** Inner hairline drawn on top of the screenshot edge. */
  innerStroke: string;
}

export const STYLE_LOOKS: Record<StyleKind, StyleLook> = {
  default: { ringFill: "transparent", stroke: "transparent", innerStroke: "rgba(255,255,255,0.08)" },
  "glass-light": { ringFill: "rgba(255,255,255,0.32)", stroke: "rgba(255,255,255,0.55)", innerStroke: "rgba(0,0,0,0.06)" },
  "glass-dark": { ringFill: "rgba(20,20,22,0.42)", stroke: "rgba(255,255,255,0.18)", innerStroke: "rgba(255,255,255,0.08)" },
  "inset-light": { ringFill: "transparent", stroke: "transparent", innerStroke: "rgba(255,255,255,0.7)" },
  "inset-dark": { ringFill: "transparent", stroke: "transparent", innerStroke: "rgba(0,0,0,0.55)" },
  outline: { ringFill: "rgba(255,255,255,0.9)", stroke: "rgba(255,255,255,0.9)", innerStroke: "transparent" },
  bezel: { ringFill: "#0b0b0c", stroke: "#3a3a3d", innerStroke: "rgba(255,255,255,0.06)" },
};

export interface FrameLook {
  body: string; // frame/bar fill
  border: string;
  text: string; // url / title text
  field: string; // url field fill
  dots: [string, string, string];
}

const DOTS: [string, string, string] = ["#ff5f57", "#febc2e", "#28c840"];

export const FRAME_LOOKS: Partial<Record<FrameKind, FrameLook>> = {
  "browser-light": { body: "#f3f3f4", border: "rgba(0,0,0,0.08)", text: "#6b6b70", field: "#ffffff", dots: DOTS },
  "browser-dark": { body: "#232326", border: "rgba(255,255,255,0.08)", text: "#a1a1aa", field: "#141416", dots: DOTS },
  "macos-light": { body: "#ececed", border: "rgba(0,0,0,0.08)", text: "#4b4b50", field: "transparent", dots: DOTS },
  "macos-dark": { body: "#2a2a2d", border: "rgba(255,255,255,0.08)", text: "#d4d4d8", field: "transparent", dots: DOTS },
  iphone: { body: "#1c1c1e", border: "#6e6e73", text: "", field: "#000000", dots: DOTS },
  ipad: { body: "#1c1c1e", border: "#5a5a5f", text: "", field: "#000000", dots: DOTS },
  macbook: { body: "#0d0d0f", border: "#2c2c30", text: "", field: "#000000", dots: DOTS },
};

/** Macbook base (deck) colours. */
export const MACBOOK_DECK = { top: "#c9cacd", bottom: "#8e8f93", notch: "#a7a8ac" };
