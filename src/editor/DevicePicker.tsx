import { useState, type ReactNode } from "react";
import { AppWindow, LayoutGrid, Laptop, Monitor, Smartphone, Tablet, Watch } from "lucide-react";
import type { FrameKind } from "@shared/scene";
import { DEVICE_CATALOGUE, deviceArt, deviceInfo, type DeviceCategory, type DeviceInfo } from "@shared/devices";
import { cn } from "@/components/ui";
import { wallpaperSvg } from "@/lib/wallpaper";
import { pickPhoto, usePreviewPhotos, type Photo } from "@/lib/photos";

// Device picker laid out like shots.so: category chips, then shelves of large
// cards (title, resolution, live preview, colour variants). A category chip
// switches to a two-column grid.

type Filter = "all" | "frames" | DeviceCategory;

const CHIPS: { id: Filter; name: string; icon: ReactNode }[] = [
  { id: "all", name: "All", icon: <LayoutGrid className="size-[18px]" /> },
  { id: "frames", name: "Frames", icon: <AppWindow className="size-[18px]" /> },
  { id: "phone", name: "Phone", icon: <Smartphone className="size-[18px]" /> },
  { id: "tablet", name: "Tablet", icon: <Tablet className="size-[18px]" /> },
  { id: "laptop", name: "Laptop", icon: <Laptop className="size-[18px]" /> },
  { id: "desktop", name: "Desktop", icon: <Monitor className="size-[18px]" /> },
  { id: "watch", name: "Watch", icon: <Watch className="size-[18px]" /> },
];

const NEW = new Set(["iphone-17-pro", "iphone-17-pro-max", "iphone-air", "iphone-17"]);

const SHELVES: { title: string; filter: Filter; ids: string[] }[] = [
  { title: "Latest iPhones", filter: "phone", ids: ["iphone-17-pro", "iphone-17-pro-max", "iphone-air", "iphone-17"] },
  { title: "Earlier iPhones", filter: "phone", ids: ["iphone-16-pro", "iphone-16"] },
  { title: "Android", filter: "phone", ids: ["pixel-9-pro", "galaxy-s25-ultra"] },
  { title: "iPad", filter: "tablet", ids: DEVICE_CATALOGUE.filter((d) => d.category === "tablet").map((d) => d.id) },
  { title: "MacBook", filter: "laptop", ids: DEVICE_CATALOGUE.filter((d) => d.category === "laptop").map((d) => d.id) },
  { title: "Desktop", filter: "desktop", ids: DEVICE_CATALOGUE.filter((d) => d.category === "desktop").map((d) => d.id) },
  { title: "Watch", filter: "watch", ids: DEVICE_CATALOGUE.filter((d) => d.category === "watch").map((d) => d.id) },
];

interface WindowGroup {
  id: string;
  name: string;
  hint: string;
  frames: FrameKind[];
}
const WINDOW_GROUPS: WindowGroup[] = [
  { id: "screenshot", name: "Screenshot", hint: "Adapts to media", frames: ["none"] },
  { id: "browser", name: "Browser", hint: "Adapts to media", frames: ["browser-light", "browser-dark"] },
  { id: "window", name: "Window", hint: "Adapts to media", frames: ["macos-light", "macos-dark"] },
];

export function DevicePicker({ value, color, onPick }: { value: FrameKind; color: string; onPick: (frame: FrameKind, color?: string) => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const photos = usePreviewPhotos();
  const devices = (ids: string[]) => ids.map((id) => deviceInfo(id)!).filter(Boolean);
  const card = (d: DeviceInfo) => <DeviceCard key={d.id} device={d} active={value === d.id} activeColor={value === d.id ? color : ""} onPick={onPick} />;
  const windows = WINDOW_GROUPS.map((g) => <WindowCard key={g.id} group={g} value={value} onPick={onPick} />);

  return (
    <div className="flex max-h-[min(78vh,820px)] flex-col">
      <div className="no-scrollbar -mx-1 mb-3 flex flex-none gap-1.5 overflow-x-auto px-1 py-0.5">
        {CHIPS.map((c) => {
          const on = filter === c.id;
          return (
            <button
              key={c.id}
              title={c.name}
              onClick={() => setFilter(c.id)}
              className={cn(
                "flex h-9 min-w-10 flex-none items-center justify-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium tracking-[-0.2px] transition-colors",
                on ? "glass bg-raised-2 text-white" : "bg-white/[0.06] text-neutral-300 hover:bg-white/[0.1] hover:text-white",
              )}
            >
              {c.icon}
              {(on || c.id === "all") && <span>{c.name}</span>}
            </button>
          );
        })}
      </div>

      <div className="scroll-thin -mr-2 min-h-0 flex-1 overflow-y-auto pr-2">
        {filter === "all" ? (
          <>
            <Shelf title="Essentials" onSeeAll={() => setFilter("frames")}>
              {windows}
            </Shelf>
            {SHELVES.map((s) => (
              <Shelf key={s.title} title={s.title} onSeeAll={() => setFilter(s.filter)}>
                {devices(s.ids).map(card)}
              </Shelf>
            ))}
          </>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 pb-1">{filter === "frames" ? windows : DEVICE_CATALOGUE.filter((d) => d.category === filter).map(card)}</div>
        )}
      </div>
      {photos.length > 0 && <PhotoCredit photos={photos} />}
    </div>
  );
}

function Shelf({ title, onSeeAll, children }: { title: string; onSeeAll: () => void; children: ReactNode }) {
  return (
    <section className="mb-5 last:mb-1">
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="text-[15px] font-medium tracking-[-0.2px] text-white">{title}</h3>
        <button onClick={onSeeAll} className="h-7 rounded-full bg-white/[0.06] px-3 text-[12.5px] font-medium text-neutral-200 transition-colors hover:bg-white/[0.1]">
          See all
        </button>
      </div>
      <div className="no-scrollbar -mx-1 flex snap-x gap-2.5 overflow-x-auto px-1 pb-1">{children}</div>
    </section>
  );
}

function Card({
  active,
  title,
  sub,
  badge,
  onClick,
  preview,
  variants,
}: {
  active: boolean;
  title: string;
  sub: string;
  badge?: string;
  onClick: () => void;
  preview: ReactNode;
  variants: ReactNode;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onClick()}
      className={cn(
        "relative flex h-[272px] w-[188px] flex-none cursor-pointer snap-start flex-col rounded-[16px] p-3.5 text-left outline-none transition-colors",
        active ? "bg-white/[0.08] ring-1 ring-white/45" : "bg-panel hover:bg-[#1f1f1f]",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[14.5px] font-medium tracking-[-0.2px] text-white">{title}</div>
          <div className="mt-0.5 truncate text-[12px] text-neutral-500">{sub}</div>
        </div>
        {badge && <span className="flex-none rounded-[6px] bg-white px-1.5 py-[1px] text-[10.5px] font-semibold text-black">{badge}</span>}
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center py-3">{preview}</div>
      <div className="flex h-9 items-center gap-1.5">{variants}</div>
    </div>
  );
}

function Variant({ active, title, onClick, children }: { active: boolean; title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      title={title}
      aria-label={title}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        "flex h-9 w-[46px] flex-none items-center justify-center overflow-hidden rounded-[9px] bg-raised ring-1 transition",
        active ? "ring-white/70" : "ring-white/[0.06] hover:ring-white/30",
      )}
    >
      {children}
    </button>
  );
}

const More = ({ n }: { n: number }) => (
  <span className="flex h-9 w-[46px] flex-none items-center justify-center rounded-[9px] text-[12.5px] text-neutral-500 ring-1 ring-white/[0.06]">+{n}</span>
);

function DeviceCard({ device, active, activeColor, onPick }: { device: DeviceInfo; active: boolean; activeColor: string; onPick: (f: FrameKind, c?: string) => void }) {
  const shown = device.colors.slice(0, device.colors.length > 3 ? 2 : 3);
  const current = device.colors.find((c) => c.id === activeColor) ?? device.colors[0];
  return (
    <Card
      active={active}
      title={device.name}
      sub={`${device.viewport.width} / ${device.viewport.height}`}
      badge={NEW.has(device.id) ? "New" : undefined}
      onClick={() => onPick(device.id, active ? current.id : undefined)}
      preview={<DevicePreview id={device.id} color={current.id} />}
      variants={
        <>
          {shown.map((c) => (
            <Variant key={c.id} title={c.name} active={active && current.id === c.id} onClick={() => onPick(device.id, c.id)}>
              <DevicePreview id={device.id} color={c.id} crop />
            </Variant>
          ))}
          {device.colors.length > shown.length && <More n={device.colors.length - shown.length} />}
        </>
      }
    />
  );
}

/**
 * The real device drawing (the same art the canvas and server use) with a
 * colour-matched wallpaper on the screen. `crop` zooms into the top corner so
 * the colour reads in a small swatch.
 */
export function DevicePreview({ id, color, crop }: { id: string; color?: string; crop?: boolean }) {
  const photos = usePreviewPhotos();
  const key = `pv-${id}-${color ?? "d"}${crop ? "-c" : ""}`;
  const art = deviceArt(id, color, false, key);
  if (!art) return null;
  const info = deviceInfo(id)!;
  const c = info.colors.find((x) => x.id === color) ?? info.colors[0];
  const s = art.screen;
  const photo = pickPhoto(photos, c.body, hash(id));
  const wall = photo ? photoSvg(`${key}-wp`, photo, s.x, s.y, s.w, s.h, s.r) : wallpaperSvg(`${key}-wp`, s.x, s.y, s.w, s.h, s.r, c.body);
  const html = art.under + wall + art.over;
  const pad = Math.max(art.w, art.h) * 0.03;
  const view = crop ? `0 0 ${art.w * 0.62} ${art.w * 0.48}` : `${-pad} ${-pad} ${art.w + pad * 2} ${art.h + pad * 2}`;
  return (
    <svg
      viewBox={view}
      preserveAspectRatio={crop ? "xMinYMin slice" : "xMidYMid meet"}
      className={cn("h-full w-full", !crop && "drop-shadow-[0_8px_14px_rgba(0,0,0,0.45)]")}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

const hash = (s: string) => [...s].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
const esc = (u: string) => u.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/** A photo filling the screen rect (cover, centred), clipped to its corners. */
function photoSvg(id: string, p: Photo, x: number, y: number, w: number, h: number, r: number): string {
  return (
    `<defs><clipPath id="${id}-clip"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/></clipPath></defs>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${p.color}"/>` +
    `<image href="${esc(p.preview)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id}-clip)"/>`
  );
}

/** Unsplash requires crediting photographers wherever their photos are shown. */
function PhotoCredit({ photos }: { photos: Photo[] }) {
  const shown = photos.slice(0, 2);
  return (
    <p className="mt-2 flex-none truncate px-1 text-[11px] text-neutral-500">
      Photos by{" "}
      {shown.map((p, i) => (
        <span key={p.id}>
          {i > 0 && ", "}
          <a href={p.authorUrl} target="_blank" rel="noreferrer" className="hover:text-neutral-300">
            {p.author}
          </a>
        </span>
      ))}{" "}
      and others on{" "}
      <a href="https://unsplash.com/?utm_source=screenart&utm_medium=referral" target="_blank" rel="noreferrer" className="hover:text-neutral-300">
        Unsplash
      </a>
    </p>
  );
}

function WindowCard({ group, value, onPick }: { group: WindowGroup; value: FrameKind; onPick: (f: FrameKind) => void }) {
  const active = group.frames.includes(value);
  return (
    <Card
      active={active}
      title={group.name}
      sub={group.hint}
      onClick={() => onPick(active ? value : group.frames[0])}
      preview={<WindowPreview frame={active ? value : group.frames[0]} />}
      variants={
        group.frames.length > 1 ? (
          group.frames.map((f) => (
            <Variant key={f} title={f.endsWith("dark") ? "Dark" : "Light"} active={value === f} onClick={() => onPick(f)}>
              <WindowPreview frame={f} mini />
            </Variant>
          ))
        ) : (
          <span className="text-[11.5px] text-neutral-500">Style, border and shadow in the panel</span>
        )
      }
    />
  );
}

const FALLBACK = "linear-gradient(140deg, #ffb37a 0%, #ff5fa2 45%, #7a5cff 100%)";

function WindowPreview({ frame, mini }: { frame: FrameKind; mini?: boolean }) {
  const photo = pickPhoto(usePreviewPhotos(), "#e0a070", hash(frame));
  const SCREEN = photo ? `center / cover no-repeat url("${photo.preview}"), ${photo.color}` : FALLBACK;
  const dark = frame.endsWith("dark");
  if (frame === "none") return <div className="aspect-[4/3] w-[78%] rounded-[6px] shadow-[0_8px_14px_rgba(0,0,0,0.45)]" style={{ background: SCREEN }} />;
  return (
    <div
      className={cn("overflow-hidden shadow-[0_8px_14px_rgba(0,0,0,0.45)]", mini ? "w-[40px] rounded-[3px]" : "w-[92%] rounded-[6px]")}
      style={{ background: dark ? "#232326" : "#f3f3f4" }}
    >
      <div className={cn("flex items-center gap-[2px]", mini ? "h-1.5 px-0.5" : "h-3.5 gap-[3px] px-1.5")}>
        {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
          <span key={c} className={cn("rounded-full", mini ? "size-[2px]" : "size-[5px]")} style={{ background: c }} />
        ))}
        {frame.startsWith("browser") && !mini && <span className="ml-auto mr-auto h-[6px] w-[45%] rounded-[2px]" style={{ background: dark ? "#141416" : "#fff" }} />}
      </div>
      <div className={mini ? "h-5" : "aspect-[16/10]"} style={{ background: SCREEN }} />
    </div>
  );
}
