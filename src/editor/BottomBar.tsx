import { useState } from "react";
import { Plus } from "lucide-react";
import { SIZE_PRESETS, type SizePreset } from "@shared/presets";
import { cn, Popover } from "@/components/ui";
import type { Editor } from "@/store";

export function BottomBar({ editor, onAddImage }: { editor: Editor; onAddImage: () => void }) {
  const { scene } = editor;
  const [open, setOpen] = useState(false);
  const current = SIZE_PRESETS.find((s) => s.width === scene.width && s.height === scene.height);
  const ratioLabel = current ? (current.group === "Ratio" ? current.label : `${current.group.split(" ")[0]} ${current.label}`) : `${scene.width}×${scene.height}`;
  const aspect = scene.width / scene.height;

  return (
    <div className="relative mb-1 flex items-center gap-2 glass rounded-[20px] bg-raised/90 p-1.5 shadow-[0_10px_20px_-5px_rgba(0,0,0,0.5)] backdrop-blur-xl">
      <button data-popover-trigger onClick={() => setOpen((o) => !o)} className="flex h-11 items-center gap-2.5 rounded-xl px-3 text-[13px] text-neutral-200 hover:bg-white/[0.06]">
        <span className="rounded-[4px] bg-neutral-500" style={{ width: aspect >= 1 ? 22 : 22 * aspect, height: aspect >= 1 ? 22 / aspect : 22 }} />
        <span className="max-w-[110px] truncate">{ratioLabel}</span>
      </button>
      <Popover open={open} onClose={() => setOpen(false)} className="bottom-[calc(100%+10px)] left-0 w-[360px]">
        <SizePicker
          width={scene.width}
          height={scene.height}
          onPick={(w, h) => editor.setScene({ width: w, height: h })}
          onCustom={(w, h) => editor.setScene({ width: w, height: h }, "customsize")}
        />
      </Popover>

      <div className="h-7 w-px bg-white/10" />

      <div className="flex items-center gap-1.5">
        {scene.items.map((it, i) => (
          <button
            key={it.id}
            onClick={() => editor.select(it.id)}
            title={`Screenshot ${i + 1}`}
            className={cn(
              "relative h-11 w-14 overflow-hidden rounded-xl bg-raised ring-1 ring-white/10 transition",
              editor.selected?.id === it.id && "ring-2 ring-white",
              it.hidden && "opacity-40",
            )}
          >
            {it.src ? <img src={it.src} alt="" className="h-full w-full object-cover" /> : <span className="text-[11px] text-neutral-500">{i + 1}</span>}
          </button>
        ))}
        <button onClick={onAddImage} disabled={scene.items.length >= 3} title="Add another screenshot (up to 3)" className="flex h-11 w-12 items-center justify-center rounded-xl bg-raised text-neutral-300 hover:bg-raised-2 disabled:opacity-30">
          <Plus className="size-5" />
        </button>
      </div>
    </div>
  );
}

function SizePicker({ width, height, onPick, onCustom }: { width: number; height: number; onPick: (w: number, h: number) => void; onCustom: (w: number, h: number) => void }) {
  const groups = Array.from(new Set(SIZE_PRESETS.map((s) => s.group)));
  const active = (s: SizePreset) => s.width === width && s.height === height;
  return (
    <div className="scroll-thin max-h-[62vh] overflow-y-auto">
      <div className="mb-3 flex items-center gap-2">
        <NumberField value={width} onChange={(w) => onCustom(w, height)} />
        <span className="text-neutral-600">×</span>
        <NumberField value={height} onChange={(h) => onCustom(width, h)} />
      </div>
      {groups.map((g) => (
        <div key={g} className="mb-3">
          <div className="mb-2 px-1 text-[12px] font-medium text-neutral-400">{g === "Ratio" ? "Aspect ratio" : g}</div>
          <div className="grid grid-cols-3 gap-2">
            {SIZE_PRESETS.filter((s) => s.group === g).map((s) => {
              const a = s.width / s.height;
              const bw = a >= 1 ? 52 : 52 * a;
              const bh = a >= 1 ? 52 / a : 52;
              return (
                <button key={s.id} onClick={() => onPick(s.width, s.height)} className="flex flex-col items-center gap-1.5 rounded-xl py-2 hover:bg-white/[0.04]">
                  <span className="flex h-[56px] items-center justify-center">
                    <span className={cn("rounded-md bg-raised-2 ring-1 ring-white/10", active(s) && "ring-2 ring-white")} style={{ width: bw, height: Math.max(14, bh) }} />
                  </span>
                  <span className={cn("text-[11px] text-neutral-500", active(s) && "text-white")}>{s.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function NumberField({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      value={draft ?? String(value)}
      onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ""))}
      onBlur={() => {
        const n = Number(draft);
        if (draft !== null && n >= 64 && n <= 8192) onChange(n);
        setDraft(null);
      }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      className="h-9 w-full rounded-xl bg-raised text-center text-[13px] tabular-nums text-neutral-200 outline-none focus:ring-1 focus:ring-white/15"
    />
  );
}
