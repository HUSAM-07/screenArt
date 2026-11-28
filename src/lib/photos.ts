// Unsplash photos used as screen wallpapers in the device picker previews.
// One cached search per session (the worker edge-caches it for 6h too).
import { useEffect, useState } from "react";
import { hexToHsl } from "./wallpaper";

export interface Photo {
  id: string;
  thumb: string;
  preview: string;
  full: string;
  color: string;
  author: string;
  authorUrl: string;
  photoUrl: string;
  downloadLocation: string;
}

export const PHOTO_CATEGORIES = [
  { id: "earth", name: "Earth" },
  { id: "cosmic", name: "Cosmic" },
  { id: "texture", name: "Texture" },
  { id: "architecture", name: "Architecture" },
] as const;
export type PhotoCategory = (typeof PHOTO_CATEGORIES)[number]["id"] | "wallpaper";

interface Page {
  photos: Photo[];
  totalPages: number;
}

// One request per category/page for the whole session; failures aren't kept,
// so a later open retries.
const requests = new Map<string, Promise<Page>>();

function search(category: PhotoCategory, page: number): Promise<Page> {
  const key = `${category}:${page}`;
  let req = requests.get(key);
  if (!req) {
    req = fetch(`/api/unsplash/search?category=${category}&page=${page}`).then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json() as Promise<Page>;
    });
    req.catch(() => requests.delete(key));
    requests.set(key, req);
  }
  return req;
}

export interface PhotoList {
  photos: Photo[];
  loading: boolean;
  failed: boolean;
  hasMore: boolean;
  loadMore: () => void;
}

/** Photos for a category, with "load more" paging. */
export function usePhotos(category: PhotoCategory): PhotoList {
  const [state, setState] = useState({ category, pages: [] as Page[], want: 1, failed: false });
  const current = state.category === category ? state : { category, pages: [], want: 1, failed: false };
  if (current !== state) setState(current);

  useEffect(() => {
    if (current.pages.length >= current.want) return;
    let live = true;
    search(category, current.pages.length + 1)
      .then((p) => live && setState((s) => (s.category === category ? { ...s, pages: [...s.pages, p] } : s)))
      .catch(() => live && setState((s) => (s.category === category ? { ...s, failed: true } : s)));
    return () => {
      live = false;
    };
  }, [category, current.pages.length, current.want]);

  const last = current.pages.at(-1);
  return {
    photos: current.pages.flatMap((p) => p.photos),
    loading: !current.failed && current.pages.length < current.want,
    failed: current.failed,
    hasMore: !!last && current.pages.length < last.totalPages,
    loadMore: () => setState((s) => ({ ...s, want: s.pages.length + 1 })),
  };
}

/** Preview photos, or [] while loading / when Unsplash isn't configured. */
export function usePreviewPhotos(): Photo[] {
  return usePhotos("wallpaper").photos;
}

/** Unsplash asks apps to report each photo a user actually picks. */
export function trackPhotoUse(p: Photo) {
  if (!p.downloadLocation) return;
  void fetch("/api/unsplash/download", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ downloadLocation: p.downloadLocation }),
  }).catch(() => undefined);
}

/** Photos the user picked this session, so the panel can credit the current background. */
export const pickedPhotos = new Map<string, Photo>();

/**
 * The photo whose dominant colour best matches a device colour: nearest hue for
 * colourful finishes, nearest lightness for neutral ones (black, silver...).
 * `salt` spreads different devices across the set so shelves don't repeat.
 */
export function pickPhoto(photos: Photo[], hex: string, salt = 0): Photo | undefined {
  if (!photos.length) return undefined;
  const [h, s, l] = hexToHsl(hex);
  const score = (p: Photo) => {
    const [ph, ps, pl] = hexToHsl(p.color);
    if (s < 0.18) return Math.abs(pl - l) * 2 + ps * 0.3;
    const dh = Math.min(Math.abs(ph - h), 360 - Math.abs(ph - h)) / 180;
    return dh + (ps < 0.1 ? 0.6 : 0);
  };
  const ranked = [...photos].sort((a, b) => score(a) - score(b));
  return ranked[salt % Math.min(4, ranked.length)];
}
