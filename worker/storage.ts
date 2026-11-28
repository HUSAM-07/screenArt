// R2 layout:
//   renders/<file>        public files served at /r/<file> (mockup PNGs, uploaded/captured source images)
//   scenes/<id>.json      scene JSON for the editor (?scene=<id>)
import type { Scene } from "@shared/scene";
import { SITE } from "./config";

const ID_ALPHABET = "0123456789abcdefghijkmnpqrstuvwxyz"; // no l/o, URL-safe

export function newId(len = 12): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  let s = "";
  for (const b of bytes) s += ID_ALPHABET[b % ID_ALPHABET.length];
  return s;
}

export const FILE_RE = /^[a-z0-9][a-z0-9_-]{2,80}\.(png|jpg|jpeg|gif|webp)$/;
export const SCENE_ID_RE = /^[a-z0-9]{6,32}$/;

export const CONTENT_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

export const fileUrl = (origin: string, file: string) => `${origin}/r/${file}`;
export const editorUrl = (origin: string, id: string) => `${origin}/?scene=${id}`;

/** If src points at one of our /r/ files (this origin, production, or relative), return the file name. */
export function isOwnFileUrl(src: string, origin: string): string | undefined {
  let path: string | undefined;
  if (src.startsWith("/r/")) path = src;
  else {
    for (const o of [origin, SITE]) {
      if (src.startsWith(`${o}/r/`)) path = src.slice(o.length);
    }
  }
  if (!path) return undefined;
  const file = path.slice(3).split(/[?#]/)[0];
  return FILE_RE.test(file) ? file : undefined;
}

export async function putRenderFile(env: Env, file: string, bytes: Uint8Array | ArrayBuffer, contentType: string): Promise<void> {
  await env.RENDERS.put(`renders/${file}`, bytes, {
    httpMetadata: { contentType, cacheControl: "public, max-age=31536000, immutable" },
  });
}

export function getRenderFile(env: Env, file: string): Promise<R2ObjectBody | null> {
  return env.RENDERS.get(`renders/${file}`);
}

export async function putScene(env: Env, id: string, scene: Scene): Promise<void> {
  await env.RENDERS.put(`scenes/${id}.json`, JSON.stringify(scene), {
    httpMetadata: { contentType: "application/json; charset=utf-8" },
  });
}

export async function getScene(env: Env, id: string): Promise<Scene | null> {
  const obj = await env.RENDERS.get(`scenes/${id}.json`);
  return obj ? ((await obj.json()) as Scene) : null;
}
