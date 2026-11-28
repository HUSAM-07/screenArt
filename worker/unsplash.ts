// Unsplash proxy: keeps the access key on the server, trims responses to what the
// editor needs, and edge-caches searches (demo keys allow 50 requests/hour).
// Unsplash guidelines followed: hotlink images.unsplash.com URLs, credit the
// photographer with UTM links, and ping download_location when a photo is used.
import { Hono } from "hono";
import { z } from "zod";
import { UserError, type AppEnv } from "./config";

const API = "https://api.unsplash.com";
const UTM = "utm_source=screenart&utm_medium=referral";
const CACHE_SECONDS = 6 * 60 * 60;

/** Curated queries behind the photo background categories in the editor. */
export const PHOTO_CATEGORIES = {
  earth: "aerial landscape nature",
  cosmic: "nebula galaxy space",
  texture: "texture paper abstract",
  architecture: "minimal architecture",
  /** Calm, wallpaper-like scenery for the device previews in the picker. */
  wallpaper: "desert dunes mountains dusk",
} as const;

export interface Photo {
  id: string;
  /** ~400px wide, for the picker grid. */
  thumb: string;
  /** 1080px wide, for device previews. */
  preview: string;
  /** 2560px wide, used as the background source. */
  full: string;
  color: string;
  width: number;
  height: number;
  author: string;
  authorUrl: string;
  photoUrl: string;
  downloadLocation: string;
}

interface RawPhoto {
  id: string;
  width: number;
  height: number;
  color: string | null;
  urls: { raw: string; small: string };
  links: { html: string; download_location: string };
  user: { name: string; links: { html: string } };
}

const toPhoto = (p: RawPhoto): Photo => ({
  id: p.id,
  thumb: p.urls.small,
  preview: `${p.urls.raw}&w=1080&q=80&fm=jpg&fit=max`,
  full: `${p.urls.raw}&w=2560&q=85&fm=jpg&fit=max`,
  color: p.color ?? "#888888",
  width: p.width,
  height: p.height,
  author: p.user.name,
  authorUrl: `${p.user.links.html}?${UTM}`,
  photoUrl: `${p.links.html}?${UTM}`,
  downloadLocation: p.links.download_location,
});

function key(env: Env): string {
  const k = env.UNSPLASH_ACCESS_KEY;
  if (!k) throw new UserError("Photo backgrounds are not configured.", 503);
  return k;
}

async function unsplash(env: Env, path: string): Promise<unknown> {
  const res = await fetch(`${API}${path}`, {
    headers: { Authorization: `Client-ID ${key(env)}`, "Accept-Version": "v1" },
  });
  if (res.status === 403 || res.status === 429) throw new UserError("Photo search is busy, try again shortly.", 503);
  if (!res.ok) throw new UserError("Photo search failed.", 502);
  return res.json();
}

/** Cache a JSON GET at the edge, keyed on the public request URL (never the API key). */
async function cached(req: Request, ctx: { waitUntil(p: Promise<unknown>): void }, produce: () => Promise<unknown>): Promise<Response> {
  const cache = caches.default;
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = new Response(JSON.stringify(await produce()), {
    headers: { "content-type": "application/json", "cache-control": `public, max-age=${CACHE_SECONDS}` },
  });
  ctx.waitUntil(cache.put(req, res.clone()));
  return res;
}

const searchQuery = z.object({
  q: z.string().trim().min(1).max(100).optional(),
  category: z.enum(Object.keys(PHOTO_CATEGORIES) as [keyof typeof PHOTO_CATEGORIES]).optional(),
  page: z.coerce.number().int().min(1).max(20).default(1),
});

export const unsplashRoutes = new Hono<AppEnv>();

unsplashRoutes.get("/search", (c) => {
  const { q, category, page } = searchQuery.parse(c.req.query());
  const query = q ?? (category ? PHOTO_CATEGORIES[category] : undefined);
  if (!query) throw new UserError("Pass q or category.");
  return cached(c.req.raw, c.executionCtx, async () => {
    const params = new URLSearchParams({ query, page: String(page), per_page: "24", content_filter: "high" });
    if (category) params.set("orientation", "landscape");
    const data = (await unsplash(c.env, `/search/photos?${params}`)) as { results: RawPhoto[]; total_pages: number };
    return { photos: data.results.map(toPhoto), page, totalPages: data.total_pages };
  });
});

const downloadBody = z.object({ downloadLocation: z.string().url().max(500) });

/** Required by Unsplash whenever a user picks a photo. */
unsplashRoutes.post("/download", async (c) => {
  const { downloadLocation } = downloadBody.parse(await c.req.json().catch(() => ({})));
  const url = new URL(downloadLocation);
  if (url.origin !== API || !/^\/photos\/[\w-]+\/download$/.test(url.pathname)) throw new UserError("Invalid download location.");
  c.executionCtx.waitUntil(unsplash(c.env, `${url.pathname}${url.search}`).catch(() => undefined));
  return c.body(null, 204);
});
