import { useEffect, useRef, type ReactNode } from "react";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { createPortal } from "react-dom";

export const cn = (...a: Parameters<typeof clsx>) => twMerge(clsx(...a));

export function Section({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("px-4 pt-5", className)}>
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="text-[13px] font-medium text-neutral-400">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** shots.so-style pill slider: label on the left, value on the right, the fill is the track. */
export function PillSlider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  format = (v) => String(Math.round(v)),
  className,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  className?: string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className={cn("relative h-9 overflow-hidden rounded-[9px] bg-raised", className)} onDoubleClick={() => onChange(min <= 0 && max >= 0 ? 0 : min)}>
      <div className="pointer-events-none absolute inset-y-0 left-0 bg-white/[0.07]" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
      <div className="pointer-events-none absolute inset-0 flex items-center justify-between px-3 text-[12px]">
        <span className="text-neutral-400">{label}</span>
        <span className="tabular-nums text-neutral-300">{format(value)}</span>
      </div>
      <input type="range" className="pill-range absolute inset-0 opacity-0" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, className }: { value: T; options: { id: T; label: ReactNode; icon?: ReactNode }[]; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cn("flex gap-0.5 rounded-[12px] bg-raised p-[3px]", className)}>
      {options.map((o) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            "flex flex-1 flex-col items-center justify-center gap-1 rounded-[9px] px-2 py-1.5 text-[11.5px] font-medium tracking-[-0.2px] text-neutral-500 transition-colors hover:text-neutral-200",
            value === o.id && "glass bg-white/[0.12] text-white shadow-[0_3px_6px_-3px_rgba(0,0,0,0.24)]",
          )}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Tile({ active, label, onClick, children, className, title }: { active?: boolean; label?: string; onClick?: () => void; children: ReactNode; className?: string; title?: string }) {
  return (
    <button onClick={onClick} title={title ?? label} className={cn("group flex flex-col items-center gap-1.5", className)}>
      <div
        className={cn(
          "relative aspect-[1.2] w-full overflow-hidden rounded-[12px] ring-1 ring-white/5 transition-all group-hover:ring-white/20",
          active && "ring-2 ring-white/90 ring-offset-2 ring-offset-panel group-hover:ring-white",
        )}
      >
        {children}
      </div>
      {label && <span className={cn("max-w-full truncate text-[11px] text-neutral-500", active && "text-neutral-100")}>{label}</span>}
    </button>
  );
}

export function IconButton({ onClick, children, title, disabled, className, active }: { onClick?: () => void; children: ReactNode; title: string; disabled?: boolean; className?: string; active?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      disabled={disabled}
      className={cn(
        "flex h-9 min-w-9 items-center justify-center rounded-xl text-neutral-300 transition-colors hover:bg-white/[0.07] hover:text-white disabled:opacity-30 disabled:hover:bg-transparent",
        active && "bg-white/[0.08] text-white",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Lightweight anchored popover that closes on outside click / Escape. */
export function Popover({
  open,
  onClose,
  children,
  className,
  fixedAt,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  /** Render in a portal at fixed viewport coords (escapes scroll containers). */
  fixedAt?: { left: number; top: number } | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest("[data-popover-trigger]")) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);
  if (!open) return null;
  const node = (
    <div
      ref={ref}
      style={fixedAt ? { position: "fixed", left: fixedAt.left, top: fixedAt.top } : undefined}
      className={cn("glass pop-in absolute z-50 rounded-[20px] bg-raised/95 p-3 shadow-[0_10px_20px_-5px_rgba(0,0,0,0.5)] backdrop-blur-xl", className)}
    >
      {children}
    </div>
  );
  return fixedAt ? createPortal(node, document.body) : node;
}

export function ColorInput({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <label className={cn("relative block size-9 cursor-pointer overflow-hidden rounded-xl ring-1 ring-white/10", className)} style={{ background: value }}>
      <input type="color" value={value.slice(0, 7)} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
    </label>
  );
}
