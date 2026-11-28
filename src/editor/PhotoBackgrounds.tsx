import { useState } from "react";
import { cn, Section } from "@/components/ui";
import { PHOTO_CATEGORIES, pickedPhotos, trackPhotoUse, usePhotos, type PhotoCategory } from "@/lib/photos";

const UNSPLASH = "https://unsplash.com/?utm_source=screenart&utm_medium=referral";

/** Unsplash photo backgrounds by category, credited per Unsplash's guidelines. */
export function PhotoBackgrounds({ current, onPick }: { current: string | null; onPick: (src: string) => void }) {
  const [category, setCategory] = useState<PhotoCategory>("earth");
  const [shown, setShown] = useState(9);
  const { photos: all, loading, failed, hasMore, loadMore } = usePhotos(category);
  // Start compact so the rest of the Slide tab stays in reach; grow by 12.
  const photos = all.slice(0, shown);
  const more = () => {
    setShown((n) => n + 12);
    if (shown + 12 > all.length && hasMore) loadMore();
  };
  const credit = current ? pickedPhotos.get(current) : undefined;

  return (
    <Section title="Photos">
      <div className="no-scrollbar -mx-0.5 mb-2.5 flex gap-1 overflow-x-auto px-0.5">
        {PHOTO_CATEGORIES.map((c) => (
          <button
            key={c.id}
            onClick={() => {
              setCategory(c.id);
              setShown(9);
            }}
            className={cn(
              "h-7 flex-none rounded-full px-3 text-[12px] font-medium tracking-[-0.2px] transition-colors",
              category === c.id ? "glass bg-raised-2 text-white" : "bg-white/[0.06] text-neutral-400 hover:text-white",
            )}
          >
            {c.name}
          </button>
        ))}
      </div>

      {failed && !photos.length ? (
        <p className="text-[11.5px] leading-snug text-neutral-500">Photos are unavailable right now. Try again in a little while.</p>
      ) : (
        <div className="grid grid-cols-3 gap-1.5">
          {photos.map((p) => (
            <button
              key={p.id}
              title={`Photo by ${p.author} on Unsplash`}
              onClick={() => {
                pickedPhotos.set(p.full, p);
                trackPhotoUse(p);
                onPick(p.full);
              }}
              className={cn(
                "relative aspect-[4/3] overflow-hidden rounded-[10px] ring-1 ring-white/10 transition hover:scale-[1.04]",
                current === p.full && "ring-2 ring-white ring-offset-2 ring-offset-panel",
              )}
              style={{ background: p.color }}
            >
              <img src={p.thumb} alt="" loading="lazy" draggable={false} className="absolute inset-0 size-full object-cover" />
            </button>
          ))}
          {loading &&
            Array.from({ length: photos.length ? Math.min(3, shown - photos.length) : 9 }, (_, i) => <div key={`s${i}`} className="aspect-[4/3] animate-pulse rounded-[10px] bg-white/[0.06]" />)}
        </div>
      )}

      {(all.length > shown || hasMore) && !loading && (
        <button onClick={more} className="mt-2 h-8 w-full rounded-full bg-white/[0.06] text-[12px] text-neutral-300 hover:bg-white/[0.1] hover:text-white">
          More photos
        </button>
      )}

      <p className="mt-2 truncate text-[11px] text-neutral-500">
        {credit ? (
          <>
            Photo by{" "}
            <a href={credit.authorUrl} target="_blank" rel="noreferrer" className="text-neutral-400 hover:text-white">
              {credit.author}
            </a>{" "}
            on{" "}
          </>
        ) : (
          "Photos from "
        )}
        <a href={credit?.photoUrl ?? UNSPLASH} target="_blank" rel="noreferrer" className="text-neutral-400 hover:text-white">
          Unsplash
        </a>
      </p>
    </Section>
  );
}
