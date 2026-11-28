import { useMemo, useRef, useState } from "react";
import { Check, Copy, Download, Loader2, RotateCcw, Share2, Upload, ZoomIn, Orbit } from "lucide-react";
import type { Scene } from "@shared/scene";
import { REFERENCE_WIDTH } from "@shared/scene";
import { applyLayout, LAYOUT_PRESETS } from "@shared/presets";
import { refHeight, SceneView } from "@/render/SceneView";
import { cn, PillSlider, Popover, Segmented } from "@/components/ui";
import type { ExportFormat } from "@/lib/export";
import type { Editor } from "@/store";

interface Props {
  editor: Editor;
  adaptive: Record<string, string>;
  onExport: (format: ExportFormat, quality: number, action: "download" | "copy") => Promise<void>;
  onShare: () => Promise<void>;
}

export function RightPanel({ editor, adaptive, onExport, onShare }: Props) {
  const [mode, setMode] = useState<"zoom" | "tilt">("zoom");
  const [exportOpen, setExportOpen] = useState(false);
  const item = editor.selected;
  const { scene } = editor;

  return (
    <aside className="glass flex w-[232px] flex-none flex-col overflow-hidden rounded-[20px] bg-panel">
      <div className="relative flex items-center gap-2 px-3 pt-3">
        <ShareButton onShare={onShare} />
        <button
          data-popover-trigger
          onClick={() => setExportOpen((o) => !o)}
          className="ml-auto flex h-9 items-center gap-2 rounded-xl bg-white px-3.5 text-[13px] font-semibold text-black transition hover:bg-neutral-200"
        >
          <Upload className="size-4" strokeWidth={2.2} /> Export
        </button>
        <Popover open={exportOpen} onClose={() => setExportOpen(false)} className="right-3 top-[52px] w-[260px]">
          <ExportMenu scene={scene} onExport={onExport} />
        </Popover>
      </div>

      <div className="px-3 pt-3">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { id: "zoom", label: <span className="flex items-center gap-1.5"><ZoomIn className="size-3.5" /> Zoom</span> },
            { id: "tilt", label: <span className="flex items-center gap-1.5"><Orbit className="size-3.5" /> Tilt</span> },
          ]}
        />
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto pb-4">
        {item && mode === "zoom" && (
          <div className="px-3 pt-3">
            <PositionPad scene={scene} x={item.x} y={item.y} onChange={(x, y) => editor.updateItem(item.id, { x, y }, "pad")} />
            <PillSlider className="mt-2" label="Zoom" value={Math.round(item.scale * 100)} min={10} max={150} onChange={(v) => editor.updateItem(item.id, { scale: v / 100 }, "scale")} format={(v) => `${Math.round(v)}%`} />
            <button onClick={() => editor.updateItem(item.id, { x: 0.5, y: 0.5, scale: 0.78 })} className="mt-2 flex h-8 w-full items-center justify-center gap-1.5 rounded-xl text-[12px] text-neutral-400 hover:bg-raised hover:text-neutral-200">
              <RotateCcw className="size-3.5" /> Re-centre
            </button>
          </div>
        )}
        {item && mode === "tilt" && (
          <div className="px-3 pt-3">
            <TiltPad rx={item.tilt.rotateX} ry={item.tilt.rotateY} onChange={(rx, ry) => editor.updateItem(item.id, { tilt: { ...item.tilt, rotateX: rx, rotateY: ry } }, "tiltpad")} />
            <PillSlider className="mt-2" label="Tilt X" value={item.tilt.rotateX} min={-60} max={60} onChange={(v) => editor.updateItem(item.id, { tilt: { ...item.tilt, rotateX: v } }, "rx")} format={(v) => `${Math.round(v)}°`} />
            <PillSlider className="mt-2" label="Tilt Y" value={item.tilt.rotateY} min={-60} max={60} onChange={(v) => editor.updateItem(item.id, { tilt: { ...item.tilt, rotateY: v } }, "ry")} format={(v) => `${Math.round(v)}°`} />
            <PillSlider className="mt-2" label="Rotate" value={item.tilt.rotateZ} min={-180} max={180} onChange={(v) => editor.updateItem(item.id, { tilt: { ...item.tilt, rotateZ: v } }, "rz")} format={(v) => `${Math.round(v)}°`} />
            <button onClick={() => editor.updateItem(item.id, { tilt: { rotateX: 0, rotateY: 0, rotateZ: 0 } })} className="mt-2 flex h-8 w-full items-center justify-center gap-1.5 rounded-xl text-[12px] text-neutral-400 hover:bg-raised hover:text-neutral-200">
              <RotateCcw className="size-3.5" /> Reset tilt
            </button>
          </div>
        )}

        <Layouts editor={editor} adaptive={adaptive} />
      </div>
    </aside>
  );
}

function ShareButton({ onShare }: { onShare: () => Promise<void> }) {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  return (
    <button
      title="Copy a share link that opens this mockup in screenArt"
      onClick={async () => {
        setState("busy");
        try {
          await onShare();
          setState("done");
          setTimeout(() => setState("idle"), 1600);
        } catch {
          setState("idle");
        }
      }}
      className="flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-[12.5px] text-neutral-300 hover:bg-white/[0.07] hover:text-white"
    >
      {state === "busy" ? <Loader2 className="size-4 animate-spin" /> : state === "done" ? <Check className="size-4 text-emerald-400" /> : <Share2 className="size-4" />}
      {state === "done" ? "Copied" : "Share"}
    </button>
  );
}

function ExportMenu({ scene, onExport }: { scene: Scene; onExport: Props["onExport"] }) {
  const [format, setFormat] = useState<ExportFormat>("png");
  const [quality, setQuality] = useState(2);
  const [busy, setBusy] = useState<null | "download" | "copy">(null);
  const [done, setDone] = useState<null | "download" | "copy">(null);
  const run = async (action: "download" | "copy") => {
    setBusy(action);
    try {
      await onExport(format, quality, action);
      setDone(action);
      setTimeout(() => setDone(null), 1500);
    } finally {
      setBusy(null);
    }
  };
  const label = (q: number) => {
    const w = scene.width * q;
    return w >= 5500 ? "6K" : w >= 3500 ? "4K" : w >= 2400 ? "2.5K" : "FHD";
  };
  return (
    <div>
      <div className="mb-2 text-[12px] font-medium text-neutral-400">Format</div>
      <Segmented
        value={format}
        onChange={setFormat}
        options={[
          { id: "png", label: "PNG" },
          { id: "jpeg", label: "JPEG" },
          { id: "webp", label: "WebP" },
        ]}
      />
      <div className="mb-2 mt-4 text-[12px] font-medium text-neutral-400">Quality</div>
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-raised p-1">
        {[1, 2, 3].map((q) => (
          <button key={q} onClick={() => setQuality(q)} className={cn("rounded-lg py-1.5 text-center", quality === q ? "bg-raised-2 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]" : "text-neutral-400 hover:text-neutral-200")}>
            <div className="text-[14px] font-semibold">{q}×</div>
            <div className="text-[10px] text-neutral-500">{label(q)}</div>
          </button>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between rounded-xl bg-raised px-3 py-2 text-[11.5px]">
        <span className="text-neutral-500">Output</span>
        <span className="tabular-nums text-neutral-300">
          {scene.width * quality} × {scene.height * quality}
        </span>
      </div>
      <button onClick={() => run("copy")} disabled={!!busy} className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-raised-2 text-[13px] font-medium text-white hover:bg-[#2e2e2e] disabled:opacity-60">
        {busy === "copy" ? <Loader2 className="size-4 animate-spin" /> : done === "copy" ? <Check className="size-4 text-emerald-400" /> : <Copy className="size-4" />} Copy to clipboard
      </button>
      <button onClick={() => run("download")} disabled={!!busy} className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-white text-[13px] font-semibold text-black hover:bg-neutral-200 disabled:opacity-60">
        {busy === "download" ? <Loader2 className="size-4 animate-spin" /> : done === "download" ? <Check className="size-4 text-emerald-600" /> : <Download className="size-4" />} Download
      </button>
      <div className="mt-2 text-center text-[10.5px] text-neutral-600">⌘C copy · ⌘S download</div>
    </div>
  );
}

/** Mini canvas: drag the dot to move the mockup. */
function PositionPad({ scene, x, y, onChange }: { scene: Scene; x: number; y: number; onChange: (x: number, y: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const aspect = scene.width / scene.height;
  const handle = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const nx = Math.min(1.1, Math.max(-0.1, (e.clientX - r.left) / r.width));
    const ny = Math.min(1.1, Math.max(-0.1, (e.clientY - r.top) / r.height));
    onChange(Math.abs(nx - 0.5) < 0.03 ? 0.5 : nx, Math.abs(ny - 0.5) < 0.03 ? 0.5 : ny);
  };
  return (
    <div
      ref={ref}
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        handle(e);
      }}
      onPointerMove={(e) => e.buttons === 1 && handle(e)}
      className="relative w-full cursor-crosshair overflow-hidden rounded-xl bg-raised"
      style={{ aspectRatio: Math.max(0.6, Math.min(2, aspect)) }}
    >
      <div className="absolute left-1/2 top-0 h-full w-px bg-white/[0.06]" />
      <div className="absolute left-0 top-1/2 h-px w-full bg-white/[0.06]" />
      <div className="absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_4px_rgba(255,255,255,0.15)]" style={{ left: `${x * 100}%`, top: `${y * 100}%` }} />
      <span className="pointer-events-none absolute bottom-1.5 left-2 text-[10px] text-neutral-500">Drag to position</span>
    </div>
  );
}

/** 2D pad mapping to rotateX / rotateY. */
function TiltPad({ rx, ry, onChange }: { rx: number; ry: number; onChange: (rx: number, ry: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const handle = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const nx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * 2 - 1;
    const ny = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) * 2 - 1;
    onChange(Math.round(-ny * 50), Math.round(nx * 50));
  };
  return (
    <div
      ref={ref}
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        handle(e);
      }}
      onPointerMove={(e) => e.buttons === 1 && handle(e)}
      className="relative flex aspect-[1.4] w-full cursor-grab items-center justify-center overflow-hidden rounded-xl bg-raised [perspective:420px]"
    >
      <div className="h-[46%] w-[52%] rounded-lg bg-gradient-to-br from-orange-400 via-pink-500 to-violet-600 shadow-xl shadow-black/50 transition-transform duration-75" style={{ transform: `rotateX(${rx}deg) rotateY(${ry}deg)` }} />
      <span className="pointer-events-none absolute bottom-1.5 left-2 text-[10px] text-neutral-500">Drag to tilt</span>
    </div>
  );
}

function Layouts({ editor, adaptive }: { editor: Editor; adaptive: Record<string, string> }) {
  const { scene } = editor;
  const count = scene.items.length;
  const options = useMemo(() => LAYOUT_PRESETS.filter((l) => l.count === Math.min(3, count)), [count]);
  const thumbW = 206;
  const k = thumbW / REFERENCE_WIDTH;
  const H = refHeight(scene);
  const isActive = (id: string) => {
    const l = LAYOUT_PRESETS.find((x) => x.id === id)!;
    return scene.items.every((it, i) => {
      const s = l.slots[i % l.slots.length];
      return Math.abs(it.x - s.x) < 0.001 && Math.abs(it.y - s.y) < 0.001 && Math.abs(it.scale - s.scale) < 0.001 && it.tilt.rotateX === s.tilt.rotateX && it.tilt.rotateY === s.tilt.rotateY && it.tilt.rotateZ === s.tilt.rotateZ;
    });
  };
  return (
    <div className="px-3 pt-5">
      <div className="mb-2.5 text-[13px] font-medium text-neutral-400">Layouts</div>
      <div className="flex flex-col gap-2.5">
        {options.map((l) => {
          const preview = { ...scene, items: applyLayout(scene.items, l), texts: scene.texts };
          return (
            <button
              key={l.id}
              title={l.name}
              onClick={() => editor.setScene({ items: applyLayout(scene.items, l) })}
              className={cn("group relative overflow-hidden rounded-[14px] ring-1 ring-white/5 transition hover:ring-white/25", isActive(l.id) && "ring-2 ring-white")}
              style={{ width: thumbW, height: H * k }}
            >
              <div className="pointer-events-none" style={{ transform: `scale(${k})`, transformOrigin: "0 0", width: REFERENCE_WIDTH, height: H }}>
                <SceneView scene={preview} adaptive={adaptive} compact />
              </div>
              <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] text-white/85 opacity-0 backdrop-blur transition group-hover:opacity-100">{l.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
