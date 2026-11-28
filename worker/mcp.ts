// Remote MCP server at /mcp. Stateless: a fresh server + transport per request, JSON responses, no Durable Objects.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { DEVICE_CATALOGUE } from "@shared/devices";
import { normalizeFrame } from "@shared/scene";
import { ALL_BACKGROUNDS, FRAME_PRESETS, LAYOUT_PRESETS, SHADOW_PRESETS, SIZE_PRESETS, SOLID_PRESETS, STYLE_PRESETS } from "@shared/presets";
import type { Scene } from "@shared/scene";
import { z } from "zod";
import { MAX_INLINE_IMAGE_BYTES, SITE, UserError, VERSION } from "./config";
import { encodeBase64 } from "./images";
import {
  acquireSource,
  buildScene,
  ingestScene,
  produceMockup,
  sourcesToImages,
  storeImage,
  type Ctx,
  type FlatOptions,
  type MockupResult,
} from "./mockup";
import { frameKind, sceneSchema, shadowKind, styleKind } from "./scene-schema";
import { captureWebsite } from "./screenshot";

export const MCP_TOOLS = ["create_mockup", "compose_mockup", "create_mockup_from_scene", "capture_website", "list_presets"] as const;

const MCP_URL = `${SITE}/mcp`;

const INSTRUCTIONS = `screenArt turns screenshots and live websites into polished, share-ready mockups: gradient/mesh backgrounds, browser/macOS windows, iPhone/iPad/MacBook frames, shadows, 3D-ish tilt and headlines.

Typical flow: create_mockup with website_url (captures the page for you) or image_url, plus background/frame/size. Every result has a public PNG URL and an "open in editor" link the user can tweak by hand.
- 2-3 screenshots side by side: compose_mockup.
- Full control (positions, several texts, custom gradients): create_mockup_from_scene with scene JSON (the same format the editor uses).
- list_presets shows every background, size, frame, style, shadow and layout id.

Good defaults: background "sunset"/"aurora"/"midnight"/"peach", frame "browser-dark" for websites, "iphone-17-pro" for mobile screenshots, "macbook-pro-14" for desktop apps, size "16:9" or "x-post" for social, "ig-story" for stories.`;

const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true } as const;
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

// ---------------------------------------------------------------------------
// Shared parameter schemas

const bgIds = ALL_BACKGROUNDS.map((b) => b.id).join(", ");
const sizeIds = SIZE_PRESETS.map((s) => s.id).join(", ");

const styleParams = {
  frame: frameKind
    .optional()
    .describe(
      `Device or window frame. Windows: none (bare screenshot), browser-light, browser-dark, macos-light, macos-dark. Devices: ${DEVICE_CATALOGUE.map((d) => d.id).join(", ")} (iphone/ipad/macbook also work as aliases). Default: "browser-dark" for website_url, else "none".`,
    ),
  frame_color: z.string().max(40).optional().describe("Device colour id, e.g. cosmic-orange for iphone-17-pro (list_presets shows each device's colours). Default: the device's first colour."),
  landscape: z.boolean().optional().describe("Turn a phone or tablet on its side (website captures use the landscape viewport)."),
  background: z
    .string()
    .max(40)
    .optional()
    .describe(`Background preset id or name (${bgIds}), "transparent", or a hex colour like "#0f172a". Default "sunset".`),
  size: z
    .string()
    .max(40)
    .optional()
    .describe(`Canvas size preset (${sizeIds}) or "WIDTHxHEIGHT" in px, e.g. "1600x900". Default "4:3" (1920x1440); "4:5" for iphone.`),
  style: styleKind.optional().describe("Screenshot treatment when frame is none: default, glass-light, glass-dark, inset-light, inset-dark, outline, bezel."),
  radius: z.number().min(0).max(80).optional().describe("Corner radius (px on a 1000px-wide canvas). Default 14 for bare screenshots, 12 for windows."),
  shadow: shadowKind.optional().describe("Shadow: none, hug (tight), spread (soft, default), float (lifted), adaptive (tinted by the screenshot's colours)."),
  shadow_opacity: z.number().min(0).max(100).optional().describe("Shadow strength 0-100. Default 40."),
  padding: z.number().min(0).max(45).optional().describe("Space around a single mockup as % of the canvas per side (11 = default look). Overrides the layout's size."),
  tilt: z
    .object({
      x: z.number().min(-60).max(60).optional().describe("Rotate around the horizontal axis (degrees)."),
      y: z.number().min(-60).max(60).optional().describe("Rotate around the vertical axis (degrees)."),
      z: z.number().min(-180).max(180).optional().describe("In-plane rotation (degrees)."),
    })
    .optional()
    .describe("3D-style tilt (orthographic). Overrides the layout's tilt."),
  headline: z.string().max(120).optional().describe("Optional headline above the mockup (use \\n for a line break). The mockup moves down to make room."),
  subheadline: z.string().max(200).optional().describe("Optional smaller line under the headline."),
  text_color: z.string().max(40).optional().describe("Headline colour (hex). Default: white or near-black, picked for contrast with the background."),
  font: z.enum(["inter", "serif", "mono"]).optional().describe('Headline font: inter (default), serif (Instrument Serif), mono.'),
  noise: z.number().min(0).max(100).optional().describe("Film-grain overlay 0-100. Default 0."),
  url_text: z.string().max(120).optional().describe("Text shown in the browser URL bar / window title. Default: the captured site's hostname."),
  watermark: z.string().max(60).optional().describe("Small bottom-right watermark text. Default none."),
  scale: z.number().min(1).max(3).optional().describe("Export resolution multiplier (1-3). Default 2 (e.g. 1920x1440 -> 3840x2880). Very large canvases are reduced automatically."),
};

const captureParams = {
  dark_mode: z.boolean().optional().describe("For website_url: capture with prefers-color-scheme: dark."),
  viewport_width: z.number().int().min(320).max(2560).optional().describe("For website_url: browser viewport width in CSS px. Default: the device's native viewport (1440 for windows)."),
  viewport_height: z.number().int().min(320).max(2560).optional().describe("For website_url: viewport height in CSS px. Default: the device's native viewport (900 for windows)."),
};

const sourceParams = {
  image_url: z.string().url().max(2000).optional().describe("Public https URL of a PNG, JPEG or GIF screenshot."),
  image_base64: z.string().max(21_000_000).optional().describe("Screenshot as base64 or a data: URL (PNG/JPEG/GIF, max 15 MB)."),
  website_url: z.string().max(2000).optional().describe("A live web page to screenshot first (e.g. \"https://linear.app\"). Uses a real headless browser."),
};

// ---------------------------------------------------------------------------

function fail(text: string): CallToolResult {
  return { content: [{ type: "text", text }], isError: true };
}

function sceneSummary(scene: Scene): string {
  const bg = scene.background;
  const bgText =
    bg.type === "mesh"
      ? `mesh ${bg.base} + ${bg.blobs.length} blobs`
      : bg.type === "linear"
        ? `linear ${bg.angle}deg ${bg.stops.join(" -> ")}`
        : bg.type === "solid"
          ? `solid ${bg.color}`
          : bg.type;
  const items = scene.items
    .map(
      (it, i) =>
        `  ${i + 1}. frame=${it.frame} style=${it.style} radius=${it.radius} shadow=${it.shadow.kind}/${it.shadow.opacity} at (${it.x.toFixed(2)}, ${it.y.toFixed(2)}) scale=${it.scale.toFixed(2)} tilt=(${it.tilt.rotateX},${it.tilt.rotateY},${it.tilt.rotateZ}) image ${it.naturalWidth}x${it.naturalHeight}`,
    )
    .join("\n");
  const texts = scene.texts.map((t) => `  - "${t.text}" (${t.font} ${t.weight} ${t.size}px)`).join("\n");
  return [`Canvas ${scene.width}x${scene.height}, background ${bgText}${scene.noise ? `, noise ${scene.noise}` : ""}`, "Items:", items, texts ? `Texts:\n${texts}` : ""]
    .filter(Boolean)
    .join("\n");
}

function mockupResult(r: MockupResult, note?: string): CallToolResult {
  const kb = (r.png.byteLength / 1024).toFixed(0);
  const inline = r.png.byteLength <= MAX_INLINE_IMAGE_BYTES;
  const lines = [
    `Mockup ready: ${r.width}x${r.height} PNG (${kb} KB, ${+r.scale.toFixed(2)}x).`,
    `PNG: ${r.pngUrl}`,
    `Open in editor: ${r.editorUrl}`,
    note,
    inline ? undefined : r.preview ? "(Inline image is a reduced preview; the PNG link is full resolution.)" : "(Image too large to inline; use the PNG link.)",
  ].filter(Boolean);
  lines.push("", sceneSummary(r.scene));
  const content: CallToolResult["content"] = [];
  const shown = inline ? r.png : r.preview;
  if (shown) content.push({ type: "image", data: encodeBase64(shown), mimeType: "image/png" });
  content.push({ type: "text", text: lines.join("\n") });
  return {
    content,
    structuredContent: {
      id: r.id,
      png_url: r.pngUrl,
      editor_url: r.editorUrl,
      width: r.width,
      height: r.height,
      scale: r.scale,
      bytes: r.png.byteLength,
      scene: r.scene as unknown as Record<string, unknown>,
    },
  };
}

async function guarded(fn: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof UserError) return fail(err.message);
    console.error("mcp tool error", err);
    return fail(`Rendering failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

function flat(a: Record<string, unknown>): FlatOptions {
  return a as FlatOptions;
}

function createServer(ctx: Ctx): McpServer {
  const server = new McpServer(
    { name: "screenart", title: "screenArt — screenshot mockups", version: VERSION, websiteUrl: SITE },
    { instructions: INSTRUCTIONS, capabilities: { tools: {} } },
  );

  server.registerTool(
    "create_mockup",
    {
      title: "Create a mockup",
      description:
        "Turn one screenshot (image_url or image_base64) or a live website (website_url, captured in a headless browser) into a polished mockup: background, device/browser frame, shadow, optional tilt and headline. Returns the PNG (inline when small), a public PNG URL and an editor link.",
      inputSchema: { ...sourceParams, ...captureParams, layout: z.string().max(40).optional().describe(`Single-item layout: ${LAYOUT_PRESETS.filter((l) => l.count === 1).map((l) => l.id).join(", ")}. Default center.`), ...styleParams },
      annotations: WRITE,
    },
    async (args) =>
      guarded(async () => {
        const frame = args.frame ?? (args.website_url ? "browser-dark" : "none");
        const source = await acquireSource(ctx, args, {
          frame,
          landscape: args.landscape,
          dark: args.dark_mode,
          width: args.viewport_width,
          height: args.viewport_height,
        });
        const scene = buildScene([source], flat(args), frame);
        const r = await produceMockup(ctx, scene, { scale: args.scale, images: sourcesToImages([source]), previewUnder: MAX_INLINE_IMAGE_BYTES });
        return mockupResult(r, args.website_url ? `Captured ${args.website_url} (${source.img.w}x${source.img.h}). Screenshot: ${source.src}` : undefined);
      }),
  );

  server.registerTool(
    "compose_mockup",
    {
      title: "Compose 2-3 screenshots",
      description:
        "Place 2 or 3 screenshots (or websites) together in one mockup using a multi-item layout: duo (side by side), duo-stack (overlapping), duo-fan (fanned), trio (three, outer ones turned). All share the frame, background and style options.",
      inputSchema: {
        images: z
          .array(
            z.object({
              ...sourceParams,
              frame: frameKind.optional().describe("Override the frame for this image only."),
              url_text: z.string().max(120).optional(),
            }),
          )
          .min(2)
          .max(3)
          .describe("2-3 sources, each with exactly one of image_url, image_base64 or website_url."),
        layout: z.string().max(40).optional().describe("duo, duo-stack, duo-fan (2 images) or trio (3 images). Default duo / trio."),
        ...captureParams,
        ...styleParams,
      },
      annotations: WRITE,
    },
    async (args) =>
      guarded(async () => {
        const defaultFrame = args.frame ?? (args.images.some((i) => i.website_url) ? "browser-dark" : "none");
        const sources = await Promise.all(
          args.images.map((input, i) =>
            acquireSource(ctx, input, { frame: input.frame ?? defaultFrame, landscape: args.landscape, dark: args.dark_mode, width: args.viewport_width, height: args.viewport_height }, `Image ${i + 1}`),
          ),
        );
        const scene = buildScene(sources, flat(args), defaultFrame);
        args.images.forEach((input, i) => {
          if (input.frame) scene.items[i].frame = normalizeFrame(input.frame);
          if (input.url_text) scene.items[i].url = input.url_text;
        });
        const r = await produceMockup(ctx, scene, { scale: args.scale, images: sourcesToImages(sources), previewUnder: MAX_INLINE_IMAGE_BYTES });
        return mockupResult(r);
      }),
  );

  server.registerTool(
    "create_mockup_from_scene",
    {
      title: "Render a scene",
      description:
        "Render full scene JSON (the editor's format) for complete control: canvas size, background (solid / linear / mesh / image), up to 8 items with their own src, frame, position (x,y as 0-1 fractions of the canvas, centre), scale, tilt, shadow, and up to 12 text items. Lengths (radius, text size) are px on a 1000px-wide reference canvas. Missing fields get defaults; item.src may be an https or data: URL (\"\" draws a placeholder).",
      inputSchema: {
        scene: sceneSchema,
        scale: styleParams.scale,
      },
      annotations: WRITE,
    },
    async ({ scene: input, scale }) =>
      guarded(async () => {
        const { scene, images } = await ingestScene(ctx, input);
        const r = await produceMockup(ctx, scene, { scale, images, previewUnder: MAX_INLINE_IMAGE_BYTES });
        return mockupResult(r);
      }),
  );

  server.registerTool(
    "capture_website",
    {
      title: "Screenshot a website",
      description:
        "Capture a live web page in a headless browser (viewport only, not full page) and store it. Returns the screenshot URL (usable as image_url in the other tools) and the image inline when small.",
      inputSchema: {
        url: z.string().max(2000).describe('Page to capture, e.g. "https://stripe.com" (scheme optional).'),
        device: z.enum(["desktop", "laptop", "tablet", "phone"]).optional().describe("Viewport preset: desktop 1440x900, laptop 1512x945, tablet 834x1194, phone 393x852 (3x). Default desktop."),
        width: z.number().int().min(320).max(2560).optional().describe("Viewport width in CSS px (overrides device)."),
        height: z.number().int().min(320).max(2560).optional().describe("Viewport height in CSS px (overrides device)."),
        device_scale_factor: z.number().min(1).max(3).optional().describe("Pixel density. Default 3 for phone, 1.5 otherwise."),
        dark_mode: z.boolean().optional().describe("Emulate prefers-color-scheme: dark."),
        delay_ms: z.number().int().min(0).max(5000).optional().describe("Extra wait after load for animations. Default 600."),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async (args) =>
      guarded(async () => {
        const presets = {
          desktop: { width: 1440, height: 900 },
          laptop: { width: 1512, height: 945 },
          tablet: { width: 834, height: 1194 },
          phone: { width: 393, height: 852 },
        } as const;
        const p = presets[args.device ?? "desktop"];
        const shot = await captureWebsite(ctx.env, {
          url: args.url,
          width: args.width ?? p.width,
          height: args.height ?? p.height,
          deviceScaleFactor: args.device_scale_factor,
          dark: args.dark_mode,
          delayMs: args.delay_ms,
        });
        const url = await storeImage(ctx, shot);
        const content: CallToolResult["content"] = [];
        if (shot.bytes.byteLength <= MAX_INLINE_IMAGE_BYTES) content.push({ type: "image", data: encodeBase64(shot.bytes), mimeType: shot.mime });
        content.push({
          type: "text",
          text: `Captured ${shot.url} at ${shot.w}x${shot.h} (${(shot.bytes.byteLength / 1024).toFixed(0)} KB).\nScreenshot: ${url}\nUse it as image_url in create_mockup or compose_mockup.`,
        });
        return { content, structuredContent: { url, source: shot.url, width: shot.w, height: shot.h, bytes: shot.bytes.byteLength } };
      }),
  );

  server.registerTool(
    "list_presets",
    {
      title: "List presets",
      description: "All preset ids: backgrounds, canvas sizes, frames, styles, shadows and layouts (with how many items each layout takes).",
      inputSchema: {},
      annotations: READ_ONLY,
    },
    async () => {
      const data = {
        backgrounds: ALL_BACKGROUNDS.map((b) => ({ id: b.id, name: b.name, type: b.bg.type })),
        solid_colors: SOLID_PRESETS,
        sizes: SIZE_PRESETS.map((s) => ({ id: s.id, name: `${s.group} ${s.label}`, width: s.width, height: s.height })),
        frames: FRAME_PRESETS.map((f) => ({ id: f.id, name: `${f.name} (${f.hint})`, category: f.category })),
        devices: DEVICE_CATALOGUE.map((d) => ({ id: d.id, name: d.name, category: d.category, landscape: d.rotatable, colors: d.colors.map((c) => c.id) })),
        styles: STYLE_PRESETS,
        shadows: SHADOW_PRESETS,
        layouts: LAYOUT_PRESETS.map((l) => ({ id: l.id, name: l.name, items: l.count })),
      };
      const text = [
        `Backgrounds: ${data.backgrounds.map((b) => b.id).join(", ")}, transparent, or any hex colour`,
        `Sizes: ${data.sizes.map((s) => `${s.id} (${s.width}x${s.height})`).join(", ")}, or WIDTHxHEIGHT`,
        `Frames: ${data.frames.map((f) => `${f.id} — ${f.name}`).join("; ")}`,
        `Devices (frame id: colours): ${data.devices.map((d) => `${d.id}: ${d.colors.join("/")}`).join("; ")}`,
        `Styles: ${data.styles.map((s) => s.id).join(", ")}`,
        `Shadows: ${data.shadows.map((s) => s.id).join(", ")}`,
        `Layouts: ${data.layouts.map((l) => `${l.id} (${l.items})`).join(", ")}`,
      ].join("\n");
      return { content: [{ type: "text", text }], structuredContent: data };
    },
  );

  return server;
}

const DESCRIPTION = {
  name: "screenart",
  description: "Remote MCP server (streamable HTTP, stateless). POST JSON-RPC to this URL.",
  url: MCP_URL,
  tools: MCP_TOOLS,
  install: `claude mcp add --transport http screenart ${MCP_URL}`,
  docs: `${SITE}/llms.txt`,
};

export async function handleMcp(request: Request, env: Env, ctx: { waitUntil(promise: Promise<unknown>): void }, origin: string): Promise<Response> {
  if (request.method !== "POST") {
    // Stateless server: no standalone SSE stream (GET) and no sessions to delete (DELETE).
    return Response.json({ ...DESCRIPTION, error: "Method not allowed", status: 405 }, { status: 405, headers: { Allow: "POST" } });
  }
  // The transport insists the client accepts both JSON and SSE; we always answer JSON, so be lenient.
  const headers = new Headers(request.headers);
  const accept = headers.get("accept") ?? "";
  if (!accept.includes("text/event-stream") || !accept.includes("application/json")) {
    headers.set("accept", "application/json, text/event-stream");
  }
  if (!headers.get("content-type")) headers.set("content-type", "application/json");
  const req = new Request(request, { headers });

  const server = createServer({ env, origin });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  const res = await transport.handleRequest(req);
  ctx.waitUntil(server.close());
  return res;
}
