// Scene -> PNG on the Worker: shared/render-svg.ts builds the SVG, resvg-wasm rasterises it.
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import resvgWasm from "@resvg/resvg-wasm/index_bg.wasm";
import { renderSceneSvg, type SvgImage } from "@shared/render-svg";
import type { Scene } from "@shared/scene";
import { MAX_OUTPUT_PIXELS, MAX_OUTPUT_SIDE, UserError } from "./config";
import interBold from "./fonts/Inter-Bold.ttf.bin";
import interExtraBold from "./fonts/Inter-ExtraBold.ttf.bin";
import interMedium from "./fonts/Inter-Medium.ttf.bin";
import interRegular from "./fonts/Inter-Regular.ttf.bin";
import interSemiBold from "./fonts/Inter-SemiBold.ttf.bin";
import instrumentSerif from "./fonts/InstrumentSerif-Regular.ttf.bin";
import jetbrainsMono from "./fonts/JetBrainsMono-Medium.ttf.bin";
import { loadImage, type LoadedImage } from "./images";

let ready: Promise<void> | undefined;
function init(): Promise<void> {
  ready ??= initWasm(resvgWasm).catch((err) => {
    // The wasm module outlives this module instance under dev HMR.
    if (err instanceof Error && /already initialized/i.test(err.message)) return;
    ready = undefined;
    throw err;
  });
  return ready;
}

const FONTS = [interRegular, interMedium, interSemiBold, interBold, interExtraBold, instrumentSerif, jetbrainsMono].map(
  (b) => new Uint8Array(b),
);

const FONT_OPTIONS = {
  fontBuffers: FONTS,
  defaultFontFamily: "Inter",
  sansSerifFamily: "Inter",
  serifFamily: "Instrument Serif",
  monospaceFamily: "JetBrains Mono",
};

/** resvg resolves non-data hrefs through resolveImage(); these placeholder URLs never hit the network. */
const hrefFor = (i: number) => `https://img.screenart.invalid/${i}`;

export interface RenderOptions {
  /** Export multiplier (1-4). Reduced automatically to stay under the output pixel cap. */
  scale?: number;
  env: Env;
  origin: string;
  /** Already-loaded images keyed by src (skips refetching). */
  images?: Map<string, LoadedImage>;
  /** Per item id adaptive-shadow colour; computed from the screenshot when absent. */
  adaptiveColors?: Record<string, string>;
}

export interface RenderResult {
  png: Uint8Array;
  width: number;
  height: number;
  scale: number;
}

/** Load every image a scene references (deduped, in parallel). */
export async function loadSceneImages(scene: Scene, env: Env, origin: string, known?: Map<string, LoadedImage>): Promise<Map<string, LoadedImage>> {
  const out = new Map<string, LoadedImage>(known);
  const srcs = new Map<string, string>();
  scene.items.forEach((it, i) => {
    if (it.src && !it.hidden && !out.has(it.src)) srcs.set(it.src, `Item ${i + 1} image`);
  });
  if (scene.background.type === "image" && scene.background.src && !out.has(scene.background.src)) {
    srcs.set(scene.background.src, "Background image");
  }
  if (srcs.size > 8) throw new UserError("A scene can reference at most 8 distinct images.");
  await Promise.all(
    [...srcs].map(async ([src, label]) => {
      out.set(src, await loadImage(src, env, origin, label));
    }),
  );
  return out;
}

export async function renderPng(scene: Scene, opts: RenderOptions): Promise<RenderResult> {
  await init();
  const images = await loadSceneImages(scene, opts.env, opts.origin, opts.images);

  // Clamp the export scale so the raster stays within memory limits.
  const want = Math.min(4, Math.max(0.25, opts.scale ?? 2));
  const scale = Math.min(
    want,
    Math.sqrt(MAX_OUTPUT_PIXELS / (scene.width * scene.height)),
    MAX_OUTPUT_SIDE / scene.width,
    MAX_OUTPUT_SIDE / scene.height,
  );

  const hrefs = new Map<string, LoadedImage>();
  const svgImages: Record<string, SvgImage> = {};
  let i = 0;
  for (const [src, img] of images) {
    const href = hrefFor(i++);
    hrefs.set(href, img);
    svgImages[src] = { dataUrl: href, w: img.w, h: img.h };
  }

  const adaptiveColors: Record<string, string> = { ...opts.adaptiveColors };
  for (const item of scene.items) {
    if (item.shadow.kind !== "adaptive" || adaptiveColors[item.id] || !item.src) continue;
    const img = images.get(item.src);
    if (img) adaptiveColors[item.id] = shadowTint(averageColor(img));
  }

  const svg = renderSceneSvg(scene, { images: svgImages, adaptiveColors });
  const png = rasterise(svg, hrefs, scale);
  return { png, width: Math.round(scene.width * scale), height: Math.round(scene.height * scale), scale };
}

function rasterise(svg: string, hrefs: Map<string, LoadedImage>, zoom: number): Uint8Array {
  const resvg = new Resvg(svg, {
    font: FONT_OPTIONS,
    fitTo: { mode: "zoom", value: zoom },
    shapeRendering: 2,
    textRendering: 1,
    imageRendering: 0,
  });
  try {
    for (const href of resvg.imagesToResolve() as string[]) {
      const img = hrefs.get(href);
      if (img) resvg.resolveImage(href, img.bytes);
    }
    const rendered = resvg.render();
    try {
      return rendered.asPng();
    } finally {
      rendered.free();
    }
  } finally {
    resvg.free();
  }
}

/** Average colour of an image, by letting resvg downsample it to a few pixels. */
function averageColor(img: LoadedImage): [number, number, number] {
  const href = hrefFor(0);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><image href="${href}" width="8" height="8" preserveAspectRatio="none"/></svg>`;
  const resvg = new Resvg(svg, { font: { fontBuffers: [] } });
  try {
    resvg.resolveImage(href, img.bytes);
    const rendered = resvg.render();
    const px = rendered.pixels;
    rendered.free();
    let r = 0,
      g = 0,
      b = 0,
      a = 0;
    for (let p = 0; p < px.length; p += 4) {
      const w = px[p + 3] / 255;
      // pixels are premultiplied
      r += px[p];
      g += px[p + 1];
      b += px[p + 2];
      a += w;
    }
    if (a < 0.01) return [30, 27, 75];
    return [r / a, g / a, b / a];
  } catch {
    return [30, 27, 75];
  } finally {
    resvg.free();
  }
}

/** Turn an average colour into a deep, saturated shadow tint. */
function shadowTint([r, g, b]: [number, number, number]): string {
  const R = r / 255,
    G = g / 255,
    B = b / 255;
  const max = Math.max(R, G, B),
    min = Math.min(R, G, B);
  let h = 0;
  const l = (max + min) / 2;
  const d = max - min;
  let s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d !== 0) {
    if (max === R) h = ((G - B) / d) % 6;
    else if (max === G) h = (B - R) / d + 2;
    else h = (R - G) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  s = Math.min(1, s * 1.35);
  const L = Math.min(0.42, Math.max(0.16, l * 0.6));
  const c = (1 - Math.abs(2 * L - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = L - c / 2;
  const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  const hex = (v: number) =>
    Math.round(Math.min(1, Math.max(0, v + m)) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${hex(r1)}${hex(g1)}${hex(b1)}`;
}
