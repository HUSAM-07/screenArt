import { useState, type ReactNode } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ChevronsUpDown,
  Eye,
  EyeOff,
  ImagePlus,
  Layers,
  Monitor,
  Plus,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Type,
  Laptop,
  Watch,
  Globe,
  AppWindow,
  Square,
} from "lucide-react";
import type { Background, FrameKind, MockupItem, ShadowKind, StyleKind, TextItem } from "@shared/scene";
import { FRAME_PRESETS, LINEAR_PRESETS, MESH_PRESETS, SHADOW_PRESETS, SOLID_PRESETS, STYLE_PRESETS, magicBackground } from "@shared/presets";
import { STYLE_LOOKS } from "@shared/visuals";
import { DEVICE_CATALOGUE, DEVICE_CATEGORIES, deviceArt, deviceColor, deviceInfo, type DeviceCategory } from "@shared/devices";
import { backgroundStyle } from "@/render/SceneView";
import { cn, ColorInput, Popover, PillSlider, Section, Segmented, Tile } from "@/components/ui";
import type { Editor } from "@/store";

export type LeftTab = "slide" | "mockup" | "text";

interface Props {
  editor: Editor;
  tab: LeftTab;
  setTab: (t: LeftTab) => void;
  palette: string[] | null;
  onPickImage: (itemId: string) => void;
  onPickBackgroundImage: () => void;
}

export function LeftPanel({ editor, tab, setTab, palette, onPickImage, onPickBackgroundImage }: Props) {
  return (
    <aside className="flex w-[232px] flex-none flex-col overflow-hidden rounded-[22px] bg-panel">
      <div className="px-3 pt-3">
        <Segmented<LeftTab>
          value={tab}
          onChange={setTab}
          options={[
            { id: "slide", label: "Slide", icon: <Layers className="size-4" strokeWidth={1.6} /> },
            { id: "mockup", label: "Mockup", icon: <Monitor className="size-4" strokeWidth={1.6} /> },
            { id: "text", label: "Text", icon: <Type className="size-4" strokeWidth={1.6} /> },
          ]}
        />
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto pb-5">
        {tab === "mockup" && <MockupTab editor={editor} onPickImage={onPickImage} />}
        {tab === "slide" && <SlideTab editor={editor} palette={palette} onPickBackgroundImage={onPickBackgroundImage} />}
        {tab === "text" && <TextTab editor={editor} />}
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Mockup tab

const CATEGORY_ICON: Record<DeviceCategory, ReactNode> = {
  phone: <Smartphone className="size-4" />,
  tablet: <Tablet className="size-4" />,
  laptop: <Laptop className="size-4" />,
  desktop: <Monitor className="size-4" />,
  watch: <Watch className="size-4" />,
};

function frameIcon(frame: FrameKind): ReactNode {
  const d = deviceInfo(frame);
  if (d) return CATEGORY_ICON[d.category];
  if (frame.startsWith("browser")) return <Globe className="size-4" />;
  if (frame.startsWith("macos")) return <AppWindow className="size-4" />;
  return <Square className="size-4" />;
}

/** Name + hint for the current frame (device name + colour, or window preset). */
function frameLabel(item: MockupItem): { name: string; hint: string } {
  const d = deviceInfo(item.frame);
  if (d) return { name: d.name, hint: deviceColor(item.frame, item.frameColor)!.name + (item.landscape && d.rotatable ? " · Landscape" : "") };
  const f = FRAME_PRESETS.find((p) => p.id === item.frame) ?? FRAME_PRESETS[0];
  return { name: f.name, hint: f.hint };
}

function MockupTab({ editor, onPickImage }: { editor: Editor; onPickImage: (id: string) => void }) {
  const item = editor.selected;
  const [deviceAt, setDeviceAt] = useState<{ left: number; top: number } | null>(null);
  const deviceOpen = !!deviceAt;
  const setDeviceOpen = (open: boolean | ((o: boolean) => boolean), el?: HTMLElement) => {
    const next = typeof open === "function" ? open(deviceOpen) : open;
    if (!next || !el) return setDeviceAt(null);
    const r = el.getBoundingClientRect();
    setDeviceAt({ left: r.right + 14, top: Math.max(8, Math.min(r.top - 8, window.innerHeight - 600)) });
  };
  if (!item) return null;
  const frame = frameLabel(item);
  const device = deviceInfo(item.frame);
  const activeColor = device ? deviceColor(item.frame, item.frameColor)!.id : "";
  const hasChrome = item.frame !== "none";
  const set = (patch: Partial<MockupItem>, mk?: string) => editor.updateAllItems(patch, mk);
  const radiusPreset = item.radius <= 2 ? "sharp" : item.radius >= 36 ? "round" : "curved";

  return (
    <>
      <Section title="Device">
        <div className="relative">
          <button
            data-popover-trigger
            onClick={(e) => setDeviceOpen((o) => !o, e.currentTarget)}
            className="flex w-full items-center gap-3 rounded-xl bg-raised px-3 py-2.5 text-left transition-colors hover:bg-raised-2"
          >
            <span className="flex size-8 items-center justify-center rounded-lg bg-white/[0.06] text-neutral-300">{frameIcon(item.frame)}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-white">{frame.name}</span>
              <span className="block truncate text-[11px] text-neutral-500">{frame.hint}</span>
            </span>
            <ChevronsUpDown className="size-4 text-neutral-500" />
          </button>
          <Popover open={deviceOpen} onClose={() => setDeviceOpen(false)} fixedAt={deviceAt} className="w-[468px]">
            <DevicePicker
              value={item.frame}
              color={item.frameColor}
              onPick={(f) => {
                const keep = deviceInfo(f)?.colors.some((c) => c.id === activeColor);
                editor.updateItem(item.id, { frame: f, frameColor: keep ? activeColor : "" });
                setDeviceOpen(false);
              }}
            />
          </Popover>
        </div>
        {device && (
          <div className="mt-2.5 flex items-center gap-3">
            <div className="flex flex-1 flex-wrap gap-1.5">
              {device.colors.map((c) => (
                <button
                  key={c.id}
                  title={c.name}
                  aria-label={c.name}
                  onClick={() => editor.updateItem(item.id, { frameColor: c.id })}
                  className={cn("size-6 rounded-full ring-offset-2 ring-offset-panel transition", activeColor === c.id ? "ring-2 ring-white/80" : "ring-1 ring-white/10 hover:ring-white/40")}
                  style={{ background: `linear-gradient(135deg, ${c.body}, ${c.accent ?? c.body})` }}
                />
              ))}
            </div>
            {device.rotatable && (
              <Segmented
                value={item.landscape ? "landscape" : "portrait"}
                onChange={(v) => editor.updateItem(item.id, { landscape: v === "landscape" })}
                options={[
                  { id: "portrait", label: "", icon: <Smartphone className="size-3.5" /> },
                  { id: "landscape", label: "", icon: <Smartphone className="size-3.5 rotate-90" /> },
                ]}
              />
            )}
          </div>
        )}
        {(item.frame.startsWith("browser") || item.frame.startsWith("macos")) && (
          <input
            value={item.url}
            onChange={(e) => editor.updateItem(item.id, { url: e.target.value }, "url")}
            placeholder={item.frame.startsWith("browser") ? "example.com" : "Window title"}
            className="mt-2 h-9 w-full rounded-xl bg-raised px-3 text-[12.5px] text-neutral-200 outline-none placeholder:text-neutral-600 focus:ring-1 focus:ring-white/15"
          />
        )}
      </Section>

      <Section title="Media">
        <button
          onClick={() => onPickImage(item.id)}
          className="group relative flex h-[92px] w-full items-center justify-center overflow-hidden rounded-xl bg-raised transition-colors hover:bg-raised-2"
        >
          {item.src ? (
            <>
              <img src={item.src} alt="" className="h-full w-full object-cover opacity-90" />
              <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-[12px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">Replace</span>
            </>
          ) : (
            <span className="flex h-[66px] w-[100px] items-center justify-center rounded-lg bg-[#333] text-neutral-300">
              <Plus className="size-5" />
            </span>
          )}
        </button>
      </Section>

      {!hasChrome && (
        <Section title="Style">
          <div className="grid grid-cols-3 gap-x-2 gap-y-2.5">
            {STYLE_PRESETS.map((s) => (
              <Tile key={s.id} label={s.name} active={item.style === s.id} onClick={() => set({ style: s.id })}>
                <StylePreview style={s.id} />
              </Tile>
            ))}
          </div>
        </Section>
      )}

      {(item.frame === "none" || item.frame.startsWith("browser") || item.frame.startsWith("macos")) && (
        <Section title="Border">
          <Segmented
            value={radiusPreset}
            onChange={(v) => set({ radius: v === "sharp" ? 0 : v === "curved" ? 20 : 44 })}
            options={[
              { id: "sharp", label: "Sharp", icon: <CornerIcon r={0} /> },
              { id: "curved", label: "Curved", icon: <CornerIcon r={5} /> },
              { id: "round", label: "Round", icon: <CornerIcon r={10} /> },
            ]}
          />
          <PillSlider className="mt-2" label="Radius" value={item.radius} min={0} max={80} onChange={(v) => set({ radius: v }, "radius")} />
        </Section>
      )}

      <Section title="Shadow">
        <div className="grid grid-cols-5 gap-1.5">
          {SHADOW_PRESETS.map((s) => (
            <Tile key={s.id} label={s.name} active={item.shadow.kind === s.id} onClick={() => set({ shadow: { ...item.shadow, kind: s.id } })}>
              <ShadowPreview kind={s.id} />
            </Tile>
          ))}
        </div>
        <PillSlider className="mt-2" label="Opacity" value={item.shadow.opacity} min={0} max={100} onChange={(v) => set({ shadow: { ...item.shadow, opacity: v } }, "shadowOpacity")} />
      </Section>

      <div className="mx-4 mt-6 grid grid-cols-2 gap-2 border-t border-line pt-5">
        <button
          onClick={() => editor.updateItem(item.id, { hidden: !item.hidden })}
          className="flex h-9 items-center justify-center gap-2 rounded-xl bg-raised text-[13px] text-neutral-200 hover:bg-raised-2"
        >
          {item.hidden ? <Eye className="size-4" /> : <EyeOff className="size-4" />} {item.hidden ? "Show" : "Hide"}
        </button>
        <button
          onClick={() => editor.removeItem(item.id)}
          className="flex h-9 items-center justify-center gap-2 rounded-xl bg-red-500/10 text-[13px] text-red-400 hover:bg-red-500/15"
        >
          <Trash2 className="size-4" /> Delete
        </button>
      </div>
    </>
  );
}

type PickerFilter = "all" | "frames" | DeviceCategory;

function DevicePicker({ value, color, onPick }: { value: FrameKind; color: string; onPick: (f: FrameKind) => void }) {
  const [filter, setFilter] = useState<PickerFilter>(() => deviceInfo(value)?.category ?? "all");
  const filters: { id: PickerFilter; name: string }[] = [{ id: "all", name: "All" }, { id: "frames", name: "Frames" }, ...DEVICE_CATEGORIES];
  const showFrames = filter === "all" || filter === "frames";
  const groups = DEVICE_CATEGORIES.filter((c) => filter === "all" || filter === c.id);
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1">
        {filters.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={cn("h-7 rounded-full px-3 text-[12px] font-medium transition-colors", filter === f.id ? "bg-white text-black" : "bg-raised text-neutral-400 hover:text-white")}
          >
            {f.name}
          </button>
        ))}
      </div>
      <div className="scroll-thin max-h-[62vh] overflow-y-auto pr-1">
        {showFrames && (
          <PickerGroup title="Frames">
            {FRAME_PRESETS.map((f) => (
              <PickerTile key={f.id} active={value === f.id} name={f.name} hint={f.hint} onClick={() => onPick(f.id)}>
                <WindowThumb frame={f.id} />
              </PickerTile>
            ))}
          </PickerGroup>
        )}
        {groups.map((g) => (
          <PickerGroup key={g.id} title={`${g.name}s`}>
            {DEVICE_CATALOGUE.filter((d) => d.category === g.id).map((d) => (
              <PickerTile key={d.id} active={value === d.id} name={d.name} hint={`${d.colors.length} colour${d.colors.length > 1 ? "s" : ""}`} onClick={() => onPick(d.id)}>
                <DeviceThumb id={d.id} color={value === d.id ? color : undefined} />
              </PickerTile>
            ))}
          </PickerGroup>
        ))}
      </div>
    </div>
  );
}

function PickerGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mb-3 last:mb-0">
      <div className="mb-2 px-1 text-[12px] font-medium text-neutral-400">{title}</div>
      <div className="grid grid-cols-3 gap-2">{children}</div>
    </div>
  );
}

function PickerTile({ active, name, hint, onClick, children }: { active: boolean; name: string; hint: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn("flex flex-col items-start gap-2 rounded-xl bg-raised p-2 text-left ring-1 ring-transparent transition hover:bg-raised-2", active && "ring-white/70")}
    >
      <div className="flex h-[84px] w-full items-center justify-center rounded-lg bg-black/30 p-2">{children}</div>
      <span className="min-w-0 px-0.5">
        <span className="block truncate text-[12px] font-medium text-white">{name}</span>
        <span className="block truncate text-[11px] text-neutral-500">{hint}</span>
      </span>
    </button>
  );
}

const THUMB_SCREEN = ["#ff7a1a", "#ff1a8c", "#7b2bff"];

/** The real device drawing (same art as the canvas), with a gradient on the screen. */
function DeviceThumb({ id, color }: { id: string; color?: string }) {
  const art = deviceArt(id, color, false, `thumb-${id}`);
  if (!art) return null;
  const s = art.screen;
  const g = `dv-thumb-${id}-screen`;
  const html =
    art.under +
    `<defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1">${THUMB_SCREEN.map((c, i) => `<stop offset="${i / 2}" stop-color="${c}"/>`).join("")}</linearGradient></defs>` +
    `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="${s.r}" fill="url(#${g})"/>` +
    art.over;
  const pad = Math.max(art.w, art.h) * 0.04;
  return <svg viewBox={`${-pad} ${-pad} ${art.w + pad * 2} ${art.h + pad * 2}`} className="h-full w-full" dangerouslySetInnerHTML={{ __html: html }} />;
}

function WindowThumb({ frame }: { frame: FrameKind }) {
  const screen = `linear-gradient(135deg,${THUMB_SCREEN[0]},${THUMB_SCREEN[1]} 55%,${THUMB_SCREEN[2]})`;
  const dark = frame.endsWith("dark");
  if (frame === "none") return <div className="h-10 w-16 rounded-md shadow-lg" style={{ background: screen }} />;
  return (
    <div className="w-[72px] overflow-hidden rounded-md shadow-lg" style={{ background: dark ? "#232326" : "#f3f3f4" }}>
      <div className="flex h-2.5 items-center gap-[2px] px-1">
        {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
          <span key={c} className="size-[3px] rounded-full" style={{ background: c }} />
        ))}
        {frame.startsWith("browser") && <span className="ml-2 h-[4px] w-7 rounded-sm" style={{ background: dark ? "#141416" : "#fff" }} />}
      </div>
      <div className="h-9" style={{ background: screen }} />
    </div>
  );
}

function StylePreview({ style }: { style: StyleKind }) {
  const look = STYLE_LOOKS[style];
  const ring = style === "glass-light" || style === "glass-dark" ? 5 : style === "bezel" ? 6 : style === "outline" ? 1.5 : 0;
  return (
    <div className="absolute inset-0 bg-gradient-to-br from-neutral-300 to-neutral-500">
      <div
        className="absolute left-[30%] top-[26%] h-[110%] w-[110%] rounded-tl-[14px]"
        style={{ background: look.ringFill, padding: ring, boxShadow: look.stroke !== "transparent" ? `inset 0 0 0 1px ${look.stroke}` : "-4px -4px 12px rgba(0,0,0,0.12)" }}
      >
        <div
          className="h-full w-full rounded-tl-[10px] bg-neutral-100"
          style={{ boxShadow: style.startsWith("inset") ? `inset 2px 2px 0 0 ${look.innerStroke}` : undefined }}
        />
      </div>
    </div>
  );
}

function ShadowPreview({ kind }: { kind: ShadowKind }) {
  const s: Record<ShadowKind, string> = {
    none: "none",
    spread: "0 8px 16px rgba(0,0,0,0.45)",
    hug: "0 2px 3px rgba(0,0,0,0.55)",
    float: "0 14px 18px -4px rgba(0,0,0,0.6)",
    adaptive: "0 8px 16px rgba(255,60,80,0.75)",
  };
  return (
    <div className={cn("absolute inset-0", kind === "adaptive" ? "bg-gradient-to-br from-orange-200 to-rose-300" : "bg-neutral-200")}>
      <div className="absolute left-[22%] top-[18%] h-[52%] w-[56%] rounded-md bg-white" style={{ boxShadow: s[kind] }} />
    </div>
  );
}

function CornerIcon({ r }: { r: number }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
      <path d={`M2 13 V${2 + r} ${r ? `Q2 2 ${2 + r} 2` : ""} H13`} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Slide (background) tab

type BgMode = "transparent" | "color" | "image";

function SlideTab({ editor, palette, onPickBackgroundImage }: { editor: Editor; palette: string[] | null; onPickBackgroundImage: () => void }) {
  const bg = editor.scene.background;
  const mode: BgMode = bg.type === "transparent" ? "transparent" : bg.type === "image" ? "image" : "color";
  const setBg = (b: Background, mk?: string) => editor.setScene({ background: b }, mk);
  const same = (b: Background) => JSON.stringify(b) === JSON.stringify(bg);

  const magic = palette
    ? [0, 1, 2, 3].map((r) => magicBackground([...palette.slice(r), ...palette.slice(0, r)]))
    : [];

  return (
    <>
      <Section title="Background">
        <div className="grid grid-cols-3 gap-2">
          <Tile label="Transparent" active={mode === "transparent"} onClick={() => setBg({ type: "transparent" })}>
            <div className="checker absolute inset-0" />
          </Tile>
          <Tile label="Color" active={mode === "color"} onClick={() => mode !== "color" && setBg(MESH_PRESETS[0].bg)}>
            <div className="absolute inset-0 flex items-center justify-center bg-raised">
              <span className="size-7 rounded-full" style={{ background: "conic-gradient(#ff2d55,#ff9f0a,#ffd60a,#30d158,#0a84ff,#bf5af2,#ff2d55)" }} />
            </div>
          </Tile>
          <Tile label="Image" active={mode === "image"} onClick={onPickBackgroundImage}>
            <div className="absolute inset-0 flex items-center justify-center bg-raised text-neutral-300">
              <ImagePlus className="size-5" />
            </div>
          </Tile>
        </div>
        {bg.type === "image" && (
          <PillSlider className="mt-3" label="Blur" value={bg.blur} min={0} max={60} onChange={(v) => setBg({ ...bg, blur: v }, "bgblur")} />
        )}
      </Section>

      <Section
        title="Magic"
        action={<Sparkles className="size-3.5 text-pink-400" />}
      >
        {magic.length ? (
          <div className="grid grid-cols-4 gap-1.5">
            {magic.map((b, i) => (
              <Swatch key={i} bg={b} active={same(b)} onClick={() => setBg(b)} />
            ))}
          </div>
        ) : (
          <p className="text-[11.5px] leading-snug text-neutral-500">Add a screenshot and we'll build backgrounds from its colours.</p>
        )}
      </Section>

      <Section title="Solid">
        <div className="grid grid-cols-6 gap-1.5">
          {SOLID_PRESETS.map((c) => (
            <Swatch key={c} bg={{ type: "solid", color: c }} active={bg.type === "solid" && bg.color === c} onClick={() => setBg({ type: "solid", color: c })} small />
          ))}
        </div>
        <div className="mt-2 flex items-center gap-2">
          <ColorInput value={bg.type === "solid" ? bg.color : "#7b2bff"} onChange={(c) => setBg({ type: "solid", color: c }, "solid")} />
          <span className="text-[11.5px] text-neutral-500">Custom colour</span>
        </div>
      </Section>

      <Section title="Mesh">
        <div className="grid grid-cols-4 gap-1.5">
          {MESH_PRESETS.map((p) => (
            <Swatch key={p.id} bg={p.bg} active={same(p.bg)} onClick={() => setBg(p.bg)} title={p.name} />
          ))}
        </div>
      </Section>

      <Section title="Gradient">
        <div className="grid grid-cols-4 gap-1.5">
          {LINEAR_PRESETS.map((p) => (
            <Swatch key={p.id} bg={p.bg} active={same(p.bg)} onClick={() => setBg(p.bg)} title={p.name} />
          ))}
        </div>
        {bg.type === "linear" && (
          <PillSlider className="mt-2" label="Angle" value={bg.angle} min={0} max={360} onChange={(v) => setBg({ ...bg, angle: v }, "angle")} format={(v) => `${Math.round(v)}°`} />
        )}
      </Section>

      <Section title="Finish">
        <PillSlider label="Grain" value={editor.scene.noise} min={0} max={100} onChange={(v) => editor.setScene({ noise: v }, "noise")} />
        <input
          value={editor.scene.watermark}
          onChange={(e) => editor.setScene({ watermark: e.target.value }, "watermark")}
          placeholder="Watermark (e.g. @you)"
          className="mt-2 h-9 w-full rounded-xl bg-raised px-3 text-[12.5px] text-neutral-200 outline-none placeholder:text-neutral-600 focus:ring-1 focus:ring-white/15"
        />
      </Section>
    </>
  );
}

function Swatch({ bg, active, onClick, small, title }: { bg: Background; active?: boolean; onClick: () => void; small?: boolean; title?: string }) {
  // Render the background at the 1000px reference size and scale it down, so
  // mesh blobs keep their real proportions in a 40px tile.
  return (
    <button
      onClick={onClick}
      title={title}
      className={cn(
        "relative aspect-square w-full overflow-hidden rounded-[10px] ring-1 ring-white/10 transition hover:scale-[1.04]",
        small && "rounded-full",
        active && "ring-2 ring-white ring-offset-2 ring-offset-panel",
      )}
    >
      <span className="pointer-events-none absolute left-0 top-0 origin-top-left" style={{ width: 1000, height: 1000, transform: "scale(0.045)", ...backgroundStyle(bg, 1000) }} />
    </button>
  );
}

// ---------------------------------------------------------------------------
// Text tab

function TextTab({ editor }: { editor: Editor }) {
  const t = editor.selectedText;
  const set = (patch: Partial<TextItem>, mk?: string) => t && editor.updateText(t.id, patch, mk);
  return (
    <>
      <Section title="Add text">
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => editor.addText({ text: "Ship faster", size: 64, weight: 750, y: 0.12 })} className="h-16 rounded-xl bg-raised text-[17px] font-bold text-white hover:bg-raised-2">
            Heading
          </button>
          <button onClick={() => editor.addText({ text: "The tagline goes here", size: 26, weight: 450, color: "rgba(255,255,255,0.8)", y: 0.2, letterSpacing: -1 })} className="h-16 rounded-xl bg-raised text-[12.5px] text-neutral-300 hover:bg-raised-2">
            Subheading
          </button>
        </div>
      </Section>

      {editor.scene.texts.length > 0 && (
        <Section title="Layers">
          <div className="flex flex-col gap-1">
            {editor.scene.texts.map((x) => (
              <button
                key={x.id}
                onClick={() => editor.selectText(x.id)}
                className={cn("truncate rounded-lg px-3 py-2 text-left text-[12.5px] text-neutral-300 hover:bg-raised", t?.id === x.id && "bg-raised-2 text-white")}
              >
                {x.text || "Empty text"}
              </button>
            ))}
          </div>
        </Section>
      )}

      {t ? (
        <>
          <Section title="Content">
            <textarea
              value={t.text}
              onChange={(e) => set({ text: e.target.value }, "text")}
              rows={2}
              className="w-full resize-none rounded-xl bg-raised px-3 py-2 text-[13px] text-neutral-100 outline-none focus:ring-1 focus:ring-white/15"
            />
          </Section>
          <Section title="Type">
            <Segmented
              value={t.font}
              onChange={(font) => set({ font })}
              options={[
                { id: "inter", label: <span className="font-sans text-[13px]">Sans</span> },
                { id: "serif", label: <span className="font-serif text-[14px] italic">Serif</span> },
                { id: "mono", label: <span className="font-mono text-[12px]">Mono</span> },
              ]}
            />
            <PillSlider className="mt-2" label="Size" value={t.size} min={10} max={180} onChange={(v) => set({ size: v }, "size")} />
            <PillSlider className="mt-2" label="Weight" value={t.weight} min={300} max={900} step={50} onChange={(v) => set({ weight: v }, "weight")} />
            <PillSlider className="mt-2" label="Tracking" value={t.letterSpacing} min={-10} max={20} onChange={(v) => set({ letterSpacing: v }, "ls")} />
            <div className="mt-2 flex gap-2">
              <ColorInput value={t.color.startsWith("#") ? t.color : "#ffffff"} onChange={(c) => set({ color: c }, "color")} />
              <Segmented
                className="flex-1"
                value={t.align}
                onChange={(align) => set({ align })}
                options={[
                  { id: "left", label: <AlignLeft className="size-3.5" /> },
                  { id: "center", label: <AlignCenter className="size-3.5" /> },
                  { id: "right", label: <AlignRight className="size-3.5" /> },
                ]}
              />
            </div>
          </Section>
          <div className="mx-4 mt-5">
            <button onClick={() => editor.removeText(t.id)} className="flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-red-500/10 text-[13px] text-red-400 hover:bg-red-500/15">
              <Trash2 className="size-4" /> Delete text
            </button>
          </div>
        </>
      ) : (
        <p className="px-4 pt-4 text-[11.5px] leading-snug text-neutral-500">Add a heading, then drag it on the canvas to place it.</p>
      )}
    </>
  );
}
