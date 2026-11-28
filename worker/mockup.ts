// High-level mockup operations shared by the MCP tools and the REST API:
// acquire source images, build scenes from flat options, render + store.
import { ALL_BACKGROUNDS, LAYOUT_PRESETS, SIZE_PRESETS, findBackground, findSize, type LayoutPreset } from "@shared/presets";
import { backgroundLuminance } from "@shared/render-svg";
import {
  normalizeFrame,
  REFERENCE_WIDTH,
  defaultItem,
  defaultText,
  normalizeScene,
  uid,
  type Background,
  type FrameKind,
  type MockupItem,
  type Scene,
  type ShadowKind,
  type StyleKind,
  type TextItem,
} from "@shared/scene";
import { UserError } from "./config";
import { EXT, decodeImageData, loadImage, toLoadedImage, type LoadedImage } from "./images";
import { loadSceneImages, renderPng } from "./render";
import { captureWebsite, viewportForFrame } from "./screenshot";
import { deviceInfo } from "@shared/devices";
import { editorUrl, fileUrl, isOwnFileUrl, newId, putRenderFile, putScene } from "./storage";
import type { SceneInput } from "./scene-schema";

export interface Ctx {
  env: Env;
  origin: string;
}

// ---------------------------------------------------------------------------
// Sources

export interface SourceInput {
  image_url?: string;
  image_base64?: string;
  website_url?: string;
}

export interface Source {
  /** Public URL of the stored copy (used as item.src). */
  src: string;
  img: LoadedImage;
  /** Text for the browser bar (hostname for website captures). */
  urlText?: string;
}

export interface CaptureParams {
  frame?: FrameKind;
  landscape?: boolean;
  dark?: boolean;
  width?: number;
  height?: number;
  deviceScaleFactor?: number;
}

/** Store image bytes under renders/ and return the public URL. */
export async function storeImage(ctx: Ctx, img: LoadedImage, name = `${newId()}-src`): Promise<string> {
  const file = `${name}.${EXT[img.mime]}`;
  await putRenderFile(ctx.env, file, img.bytes, img.mime);
  return fileUrl(ctx.origin, file);
}

export async function acquireSource(ctx: Ctx, input: SourceInput, capture: CaptureParams = {}, label = "Image"): Promise<Source> {
  const given = [input.image_url, input.image_base64, input.website_url].filter(Boolean).length;
  if (given === 0) throw new UserError(`${label}: provide one of image_url, image_base64 or website_url.`);
  if (given > 1) throw new UserError(`${label}: provide only one of image_url, image_base64 or website_url.`);

  if (input.website_url) {
    const vp = viewportForFrame(capture.frame, capture.landscape);
    const shot = await captureWebsite(ctx.env, {
      url: input.website_url,
      width: capture.width ?? vp.width,
      height: capture.height ?? vp.height,
      deviceScaleFactor: capture.deviceScaleFactor ?? vp.deviceScaleFactor,
      dark: capture.dark,
    });
    const src = await storeImage(ctx, shot);
    return { src, img: shot, urlText: new URL(shot.url).hostname.replace(/^www\./, "") };
  }
  if (input.image_base64) {
    const img = toLoadedImage(decodeImageData(input.image_base64), label);
    return { src: await storeImage(ctx, img), img };
  }
  const url = input.image_url!;
  const img = await loadImage(url, ctx.env, ctx.origin, label);
  // Keep our own files as-is; copy everything else so the scene stays reproducible and CORS-friendly for the editor.
  const src = isOwnFileUrl(url, ctx.origin) ? url : await storeImage(ctx, img);
  return { src, img };
}

// ---------------------------------------------------------------------------
// Flat options -> Scene

export interface FlatOptions {
  frame?: FrameKind;
  frame_color?: string;
  landscape?: boolean;
  background?: string;
  size?: string;
  layout?: string;
  style?: StyleKind;
  radius?: number;
  shadow?: ShadowKind;
  shadow_opacity?: number;
  padding?: number;
  tilt?: { x?: number; y?: number; z?: number };
  headline?: string;
  subheadline?: string;
  text_color?: string;
  font?: TextItem["font"];
  noise?: number;
  url_text?: string;
  watermark?: string;
}

export function resolveBackground(id: string | undefined): Background {
  const bg = findBackground((id ?? "sunset").trim());
  if (!bg) {
    throw new UserError(
      `Unknown background "${id}". Use a preset (${ALL_BACKGROUNDS.map((b) => b.id).join(", ")}), "transparent", or a hex colour like "#0f172a".`,
    );
  }
  return bg;
}

export function resolveSize(id: string | undefined, frame: FrameKind | undefined, count: number): { width: number; height: number } {
  const cat = deviceInfo(normalizeFrame(frame))?.category;
  const fallback = (cat === "phone" || cat === "watch") && count === 1 ? "4:5" : count >= 2 ? "16:9" : "4:3";
  const key = (id ?? fallback).trim();
  const m = /^(\d{2,5})\s*[x×]\s*(\d{2,5})$/i.exec(key);
  if (m) return { width: clampInt(Number(m[1]), 64, 8192), height: clampInt(Number(m[2]), 64, 8192) };
  const preset = findSize(key);
  if (!preset) throw new UserError(`Unknown size "${id}". Use "WIDTHxHEIGHT" or a preset: ${SIZE_PRESETS.map((s) => s.id).join(", ")}.`);
  return { width: preset.width, height: preset.height };
}

export function resolveLayout(id: string | undefined, count: number): LayoutPreset {
  const fallback = count === 1 ? "center" : count === 2 ? "duo" : "trio";
  const key = (id ?? fallback).trim().toLowerCase();
  const layout = LAYOUT_PRESETS.find((l) => l.id === key || l.name.toLowerCase() === key);
  if (!layout) throw new UserError(`Unknown layout "${id}". Options: ${LAYOUT_PRESETS.map((l) => `${l.id} (${l.count} item${l.count > 1 ? "s" : ""})`).join(", ")}.`);
  if (layout.count !== count) {
    const fit = LAYOUT_PRESETS.filter((l) => l.count === count).map((l) => l.id);
    throw new UserError(`Layout "${layout.id}" is for ${layout.count} item(s) but ${count} were given. Use one of: ${fit.join(", ")}.`);
  }
  return layout;
}

export function buildScene(sources: Source[], o: FlatOptions, defaultFrame: FrameKind): Scene {
  const frame = normalizeFrame(o.frame ?? defaultFrame);
  const device = deviceInfo(frame);
  const { width, height } = resolveSize(o.size, frame, sources.length);
  const layout = resolveLayout(o.layout, sources.length);
  const background = resolveBackground(o.background);

  const items: MockupItem[] = sources.map((s, i) => {
    const slot = layout.slots[i];
    const item = defaultItem({
      src: s.src,
      naturalWidth: s.img.w,
      naturalHeight: s.img.h,
      frame,
      frameColor: o.frame_color ?? "",
      landscape: o.landscape ?? false,
      url: o.url_text ?? s.urlText ?? "screenart.shipwith.si",
      style: o.style ?? "default",
      radius: o.radius ?? (frame === "none" ? 14 : 12),
      shadow: { kind: o.shadow ?? (device ? "float" : "spread"), opacity: o.shadow_opacity ?? 40 },
      x: slot.x,
      y: slot.y,
      scale: slot.scale,
      tilt: { ...slot.tilt },
    });
    if (o.padding !== undefined && sources.length === 1) item.scale = clamp(1 - (2 * o.padding) / 100, 0.15, 1.2);
    if (o.tilt) {
      item.tilt = {
        rotateX: clamp(o.tilt.x ?? item.tilt.rotateX, -60, 60),
        rotateY: clamp(o.tilt.y ?? item.tilt.rotateY, -60, 60),
        rotateZ: clamp(o.tilt.z ?? item.tilt.rotateZ, -180, 180),
      };
    }
    return item;
  });

  // Multi-item layout slots are sized for landscape screenshots; tall ones (phones) end up
  // height-bound and tiny, so grow them while keeping the slot centres.
  if (items.length > 1 && o.padding === undefined && sources.every((s) => s.img.h > s.img.w * 1.2)) {
    const boost = Math.min(1.7, 0.92 / Math.max(...items.map((i) => i.scale)));
    for (const item of items) item.scale = Math.round(item.scale * boost * 1000) / 1000;
  }

  const scene = normalizeScene({ width, height, background, noise: o.noise ?? 0, items, texts: [], watermark: o.watermark ?? "" });
  if (o.headline || o.subheadline) addHeadline(scene, o, layout);
  return scene;
}

/** Put headline/subheadline at the top and fit the items into the space below. */
function addHeadline(scene: Scene, o: FlatOptions, layout: LayoutPreset): void {
  const refH = (scene.height / scene.width) * REFERENCE_WIDTH;
  const dark = backgroundLuminance(scene.background) > 0.42;
  const color = o.text_color ?? (scene.background.type === "transparent" ? "#0b0b0f" : dark ? "#0b0b0f" : "#ffffff");
  const subColor = o.text_color ?? (dark ? "rgba(11,11,15,0.66)" : "rgba(255,255,255,0.78)");
  const font = o.font ?? "inter";

  const hs = Math.round(clamp(refH * 0.07, 30, 64));
  const ss = Math.round(hs * 0.46);
  let cursor = Math.max(refH * 0.07, 34);
  const texts: TextItem[] = [];
  if (o.headline) {
    const lines = o.headline.split(/\r?\n/).length;
    const h = hs * 1.16 * lines;
    texts.push(
      defaultText({
        id: uid("t"),
        text: o.headline,
        x: 0.5,
        y: (cursor + h / 2) / refH,
        size: hs,
        weight: font === "serif" ? 400 : 700,
        color,
        font,
        letterSpacing: font === "inter" ? -3 : -1,
      }),
    );
    cursor += h + hs * 0.28;
  }
  if (o.subheadline) {
    const lines = o.subheadline.split(/\r?\n/).length;
    const h = ss * 1.16 * lines;
    texts.push(
      defaultText({ id: uid("t"), text: o.subheadline, x: 0.5, y: (cursor + h / 2) / refH, size: ss, weight: 500, color: subColor, font: "inter", letterSpacing: -1 }),
    );
    cursor += h;
  }
  const bandBottom = cursor + refH * 0.05;
  scene.texts.push(...texts);

  const bleed = layout.id.startsWith("bleed");
  for (const item of scene.items) {
    if (bleed) {
      item.y = Math.min(1.2, item.y + (bandBottom / refH) * 0.5);
      continue;
    }
    // Map the item's vertical position from [0,1] into [band, bottom margin].
    const top = bandBottom / refH;
    const bottom = 0.95;
    const avail = bottom - top;
    item.y = top + item.y * avail;
    item.scale = Math.min(item.scale, avail * 0.98);
  }
}

// ---------------------------------------------------------------------------
// Arbitrary scene JSON -> stored scene with stable image URLs

export async function ingestScene(ctx: Ctx, input: SceneInput | undefined): Promise<{ scene: Scene; images: Map<string, LoadedImage> }> {
  const scene = normalizeScene(input as Partial<Scene>);
  const images = new Map<string, LoadedImage>();
  const copied = new Map<string, string>();
  const persist = async (src: string, label: string): Promise<string> => {
    if (!src || isOwnFileUrl(src, ctx.origin)) return src;
    const done = copied.get(src);
    if (done) return done;
    const img = await loadImage(src, ctx.env, ctx.origin, label);
    const url = await storeImage(ctx, img);
    copied.set(src, url);
    images.set(url, img);
    return url;
  };
  await Promise.all(
    scene.items.map(async (item, i) => {
      item.src = await persist(item.src, `Item ${i + 1} image`);
      const img = images.get(item.src);
      if (img) {
        item.naturalWidth = img.w;
        item.naturalHeight = img.h;
      }
    }),
  );
  if (scene.background.type === "image") scene.background.src = await persist(scene.background.src, "Background image");
  return { scene, images };
}

// ---------------------------------------------------------------------------
// Render + store

export interface MockupResult {
  id: string;
  /** Smaller PNG for inlining when the full render is too big (MCP). */
  preview?: Uint8Array;
  pngUrl: string;
  editorUrl: string;
  png: Uint8Array;
  width: number;
  height: number;
  scale: number;
  scene: Scene;
}

export async function produceMockup(
  ctx: Ctx,
  scene: Scene,
  opts: { scale?: number; images?: Map<string, LoadedImage>; previewUnder?: number } = {},
): Promise<MockupResult> {
  const id = newId();
  const images = await loadSceneImages(scene, ctx.env, ctx.origin, opts.images);
  const out = await renderPng(scene, { env: ctx.env, origin: ctx.origin, scale: opts.scale ?? 2, images });
  const stored = Promise.all([putRenderFile(ctx.env, `${id}.png`, out.png, "image/png"), putScene(ctx.env, id, scene)]);
  let preview: Uint8Array | undefined;
  if (opts.previewUnder && out.png.byteLength > opts.previewUnder) {
    // ~1200px on the long side keeps the inline image small enough for a model to look at.
    const s = Math.min(1, 1200 / Math.max(scene.width, scene.height));
    preview = (await renderPng(scene, { env: ctx.env, origin: ctx.origin, scale: s, images })).png;
    if (preview.byteLength > opts.previewUnder) preview = undefined;
  }
  await stored;
  return {
    id,
    preview,
    pngUrl: fileUrl(ctx.origin, `${id}.png`),
    editorUrl: editorUrl(ctx.origin, id),
    png: out.png,
    width: out.width,
    height: out.height,
    scale: out.scale,
    scene,
  };
}

export function sourcesToImages(sources: Source[]): Map<string, LoadedImage> {
  return new Map(sources.map((s) => [s.src, s.img]));
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const clampInt = (v: number, lo: number, hi: number) => Math.round(clamp(v, lo, hi));
