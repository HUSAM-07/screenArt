// Zod schema for (partial) Scene JSON coming from agents / the REST API.
// Every field is optional: normalizeScene() + defaultItem()/defaultText() fill the rest.
import { DEVICE_IDS, LEGACY_DEVICES } from "@shared/devices";
import { WINDOW_FRAMES } from "@shared/scene";
import { z } from "zod";

const colorStr = z.string().max(64).describe('CSS colour, e.g. "#ff2d6f" or "rgba(255,255,255,0.8)".');
const frac = (lo: number, hi: number) => z.number().min(lo).max(hi);

/** Window frames, catalogue devices, and the legacy "iphone" / "ipad" / "macbook" aliases. */
export const frameKind = z.enum([...WINDOW_FRAMES, ...DEVICE_IDS, ...Object.keys(LEGACY_DEVICES)] as [string, ...string[]]);
export const styleKind = z.enum(["default", "glass-light", "glass-dark", "inset-light", "inset-dark", "outline", "bezel"]);
export const shadowKind = z.enum(["none", "spread", "hug", "adaptive", "float"]);

export const backgroundSchema = z
  .discriminatedUnion("type", [
    z.object({ type: z.literal("transparent") }),
    z.object({ type: z.literal("solid"), color: colorStr }),
    z.object({
      type: z.literal("linear"),
      angle: z.number().min(-360).max(720).describe("CSS angle in degrees (0 = to top, 90 = to right, 135 = to bottom-right)."),
      stops: z.array(colorStr).min(1).max(8),
    }),
    z.object({
      type: z.literal("mesh"),
      base: colorStr,
      blobs: z
        .array(
          z.object({
            x: frac(-1, 2).describe("0..1 of canvas width"),
            y: frac(-1, 2).describe("0..1 of canvas height"),
            r: frac(0, 3).describe("radius as a fraction of max(width, height)"),
            color: colorStr,
          }),
        )
        .max(12),
    }),
    z.object({
      type: z.literal("image"),
      src: z.string().max(30_000_000).describe("https URL or data: URL"),
      blur: z.number().min(0).max(200).default(0),
    }),
  ])
  .describe("Canvas background.");

const tiltSchema = z.object({
  rotateX: z.number().min(-90).max(90).default(0),
  rotateY: z.number().min(-90).max(90).default(0),
  rotateZ: z.number().min(-180).max(180).default(0),
});

export const itemSchema = z.object({
  id: z.string().max(64).optional(),
  src: z.string().max(30_000_000).optional().describe('Screenshot: https URL or data: URL (PNG/JPEG/GIF). "" = "Drop or Paste" placeholder.'),
  naturalWidth: z.number().min(1).max(20000).optional().describe("Image pixel width (auto-detected from the image when rendering)."),
  naturalHeight: z.number().min(1).max(20000).optional(),
  frame: frameKind.optional(),
  frameColor: z.string().max(40).optional().describe("Device colour id (see list_presets devices[].colors). Default: the device's first colour."),
  landscape: z.boolean().optional().describe("Turn a phone or tablet on its side."),
  url: z.string().max(200).optional().describe("Text in the browser URL bar / window title."),
  style: styleKind.optional(),
  radius: z.number().min(0).max(200).optional().describe("Corner radius in px on a 1000px-wide reference canvas."),
  shadow: z.object({ kind: shadowKind.default("spread"), opacity: z.number().min(0).max(100).default(40) }).optional(),
  x: frac(-0.5, 1.5).optional().describe("Centre x as a fraction of canvas width."),
  y: frac(-0.5, 1.5).optional().describe("Centre y as a fraction of canvas height."),
  scale: frac(0.05, 1.5).optional().describe("Fraction of the canvas the item may occupy (0.78 = default)."),
  tilt: tiltSchema.optional(),
  hidden: z.boolean().optional(),
});

export const textSchema = z.object({
  id: z.string().max(64).optional(),
  text: z.string().max(500),
  x: frac(-0.5, 1.5).optional(),
  y: frac(-0.5, 1.5).optional(),
  size: z.number().min(4).max(400).optional().describe("Font size in px on a 1000px-wide reference canvas."),
  weight: z.number().min(100).max(900).optional(),
  color: colorStr.optional(),
  align: z.enum(["left", "center", "right"]).optional(),
  font: z.enum(["inter", "serif", "mono"]).optional(),
  letterSpacing: z.number().min(-20).max(50).optional().describe("em * 100, e.g. -2 = -0.02em."),
});

export const sceneSchema = z
  .object({
    version: z.literal(1).optional(),
    width: z.number().int().min(64).max(8192).optional().describe("Canvas width in px at 1x."),
    height: z.number().int().min(64).max(8192).optional(),
    background: backgroundSchema.optional(),
    noise: z.number().min(0).max(100).optional().describe("Film grain 0..100."),
    items: z.array(itemSchema).max(8).optional(),
    texts: z.array(textSchema).max(12).optional(),
    watermark: z.string().max(80).optional(),
  })
  .describe("A screenArt scene (same JSON the editor stores). Missing fields get defaults.");

export type SceneInput = z.infer<typeof sceneSchema>;
