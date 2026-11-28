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
}

let request: Promise<Photo[]> | null = null;

function load(): Promise<Photo[]> {
  request ??= fetch("/api/unsplash/search?category=wallpaper")
    .then((r) => (r.ok ? r.json() : { photos: [] }))
    .then((d: { photos: Photo[] }) => d.photos)
    .catch(() => []);
  return request;
}

/** Preview photos, or [] while loading / when Unsplash isn't configured. */
export function usePreviewPhotos(): Photo[] {
  const [photos, setPhotos] = useState<Photo[]>([]);
  useEffect(() => {
    let live = true;
    load().then((p) => live && setPhotos(p));
    return () => {
      live = false;
    };
  }, []);
  return photos;
}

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
