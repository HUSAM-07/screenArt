// Worker entry: render API, scene storage, public files, MCP and llms.txt.
// Only the run_worker_first paths in wrangler.jsonc reach this code; everything else is served by ASSETS.
import { normalizeScene, type Scene } from "@shared/scene";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { MAX_IMAGE_BYTES, UserError, originOf, type AppEnv } from "./config";
import { toLoadedImage } from "./images";
import { llmsTxt, mcpDiscovery } from "./llms";
import { handleMcp } from "./mcp";
import { ingestScene, storeImage } from "./mockup";
import { renderPng } from "./render";
import { sceneSchema } from "./scene-schema";
import { captureWebsite } from "./screenshot";
import { unsplashRoutes } from "./unsplash";
import { CONTENT_TYPES, FILE_RE, SCENE_ID_RE, editorUrl, getRenderFile, getScene, newId, putScene } from "./storage";

const app = new Hono<AppEnv>();

app.use(
  "/api/*",
  cors({ origin: "*", allowMethods: ["GET", "POST", "OPTIONS"], allowHeaders: ["content-type"], maxAge: 86400 }),
);
for (const path of ["/r/*", "/llms.txt", "/.well-known/*"]) {
  app.use(path, cors({ origin: "*", allowMethods: ["GET", "HEAD", "OPTIONS"], maxAge: 86400 }));
}
app.use(
  "/mcp",
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "DELETE", "OPTIONS"],
    allowHeaders: ["content-type", "accept", "authorization", "mcp-session-id", "mcp-protocol-version", "last-event-id"],
    exposeHeaders: ["mcp-session-id", "mcp-protocol-version"],
    maxAge: 86400,
  }),
);

const tooLarge = () => {
  throw new UserError("Request body too large.", 413);
};
// Scenes may carry data: URL screenshots, so allow a little over the image cap.
const jsonLimit = bodyLimit({ maxSize: 32 * 1024 * 1024, onError: tooLarge });

async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new UserError("Body must be JSON.");
  }
}

/** Accepts `{ scene: {...} }` or a bare scene object. */
function parseSceneBody(body: unknown): z.infer<typeof sceneSchema> {
  const raw = body && typeof body === "object" && "scene" in body ? (body as { scene: unknown }).scene : body;
  return sceneSchema.parse(raw ?? {});
}

// ---------------------------------------------------------------------------
// Render API

const renderBody = z.object({
  scale: z.number().min(0.25).max(4).optional(),
  adaptiveColors: z.record(z.string(), z.string().max(64)).optional(),
});

app.post("/api/render", jsonLimit, async (c) => {
  const body = await readJson(c.req.raw);
  const scene = normalizeScene(parseSceneBody(body) as Partial<Scene>);
  const opts = renderBody.parse(body);
  const out = await renderPng(scene, { env: c.env, origin: originOf(c.req.raw), scale: opts.scale ?? 2, adaptiveColors: opts.adaptiveColors });
  return new Response(out.png, {
    headers: {
      "content-type": "image/png",
      "cache-control": "no-store",
      "x-render-width": String(out.width),
      "x-render-height": String(out.height),
      "x-render-scale": String(+out.scale.toFixed(3)),
    },
  });
});

// ---------------------------------------------------------------------------
// Scenes (editor share links)

app.post("/api/scenes", jsonLimit, async (c) => {
  const origin = originOf(c.req.raw);
  const input = parseSceneBody(await readJson(c.req.raw));
  const { scene } = await ingestScene({ env: c.env, origin }, input);
  const id = newId();
  await putScene(c.env, id, scene);
  return c.json({ id, editor_url: editorUrl(origin, id), scene_url: `${origin}/api/scenes/${id}`, scene }, 201);
});

app.get("/api/scenes/:id", async (c) => {
  const id = c.req.param("id");
  if (!SCENE_ID_RE.test(id)) return c.json({ error: "Invalid scene id", status: 400 }, 400);
  const scene = await getScene(c.env, id);
  if (!scene) return c.json({ error: "Scene not found", status: 404 }, 404);
  // Scenes are immutable once stored.
  return c.json(scene, 200, { "cache-control": "public, max-age=31536000, immutable" });
});

// ---------------------------------------------------------------------------
// Uploads + website capture (used by the editor)

app.post("/api/uploads", bodyLimit({ maxSize: MAX_IMAGE_BYTES, onError: tooLarge }), async (c) => {
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  const img = toLoadedImage(bytes, "Upload");
  const url = await storeImage({ env: c.env, origin: originOf(c.req.raw) }, img);
  return c.json({ url, width: img.w, height: img.h, mime: img.mime }, 201);
});

const captureBody = z.object({
  url: z.string().min(1).max(2000),
  width: z.number().int().min(320).max(2560).optional(),
  height: z.number().int().min(320).max(2560).optional(),
  deviceScaleFactor: z.number().min(1).max(3).optional(),
  dark: z.boolean().optional(),
  delayMs: z.number().int().min(0).max(5000).optional(),
});

app.post("/api/capture", async (c) => {
  const opts = captureBody.parse(await readJson(c.req.raw));
  const shot = await captureWebsite(c.env, opts);
  const url = await storeImage({ env: c.env, origin: originOf(c.req.raw) }, shot);
  return c.json({ url, width: shot.w, height: shot.h, source: shot.url }, 201);
});

app.route("/api/unsplash", unsplashRoutes);

// ---------------------------------------------------------------------------
// Public files

app.on(["GET", "HEAD"], "/r/:file", async (c) => {
  const file = c.req.param("file");
  if (!FILE_RE.test(file)) return c.text("Not found", 404);
  const obj = await getRenderFile(c.env, file);
  if (!obj) return c.text("Not found", 404);
  const ext = file.split(".").pop()!;
  const headers = new Headers({
    "content-type": obj.httpMetadata?.contentType ?? CONTENT_TYPES[ext] ?? "application/octet-stream",
    "cache-control": "public, max-age=31536000, immutable",
    etag: obj.httpEtag,
    "content-length": String(obj.size),
  });
  if (c.req.header("if-none-match") === obj.httpEtag) return new Response(null, { status: 304, headers });
  return new Response(c.req.method === "HEAD" ? null : obj.body, { headers });
});

// ---------------------------------------------------------------------------
// MCP + discovery

app.all("/mcp", (c) => handleMcp(c.req.raw, c.env, c.executionCtx, originOf(c.req.raw)));

app.get("/llms.txt", (c) => c.text(llmsTxt(originOf(c.req.raw))));
app.get("/.well-known/mcp.json", (c) => c.json(mcpDiscovery(originOf(c.req.raw))));
app.get("/.well-known/mcp", (c) => c.json(mcpDiscovery(originOf(c.req.raw))));

app.notFound((c) => {
  if (c.req.path.startsWith("/api/")) return c.json({ error: `No route for ${c.req.method} ${c.req.path}`, status: 404 }, 404);
  return c.env.ASSETS.fetch(c.req.raw);
});

app.onError((err, c) => {
  if (err instanceof UserError) return c.json({ error: err.message, status: err.status }, err.status);
  if (err instanceof z.ZodError) {
    const issues = err.issues.slice(0, 8).map((i) => `${i.path.join(".") || "body"}: ${i.message}`);
    return c.json({ error: `Invalid request: ${issues.join("; ")}`, status: 400 }, 400);
  }
  if (err instanceof HTTPException) return c.json({ error: err.message || "Request failed", status: err.status }, err.status);
  console.error("unhandled", c.req.method, c.req.path, err);
  return c.json({ error: "Internal error", status: 500 }, 500);
});

export default app satisfies ExportedHandler<Env>;
