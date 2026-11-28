import type { Context } from "hono";

export const SITE = "https://screenart.shipwith.si";
export const VERSION = "0.1.0";

export type AppEnv = { Bindings: Env };
export type AppContext = Context<AppEnv>;

/** Public origin for links we hand out: the request's own origin (so local dev links work), else SITE. */
export function originOf(request: Request): string {
  try {
    const u = new URL(request.url);
    if (u.protocol === "http:" || u.protocol === "https:") return u.origin;
  } catch {
    /* fall through */
  }
  return SITE;
}

/** Input images (remote fetches, uploads, data URLs). */
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
/** Decoded source images beyond this are rejected (resvg holds them as RGBA). */
export const MAX_IMAGE_PIXELS = 50_000_000;
/** Output raster cap. Workers have 128 MB; a 16.7 MP RGBA pixmap is ~67 MB. */
export const MAX_OUTPUT_PIXELS = 4096 * 4096;
export const MAX_OUTPUT_SIDE = 8192;
/** Inline the PNG in MCP results only below this size (base64 inflates by 4/3). */
export const MAX_INLINE_IMAGE_BYTES = 1_500_000;
export const FETCH_TIMEOUT_MS = 12_000;

/** Errors whose message is safe to show to callers (4xx). */
export class UserError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 413 | 415 | 422 | 502 | 503 = 400,
  ) {
    super(message);
  }
}
