import { forwardRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { drawOrder, layoutItem, REFERENCE_WIDTH, type Background, type MockupItem, type Scene, type TextItem } from "@shared/scene";
import { FRAME_LOOKS, MACBOOK_DECK, SHADOWS, STYLE_LOOKS } from "@shared/visuals";
import { rgba } from "@/lib/image";

// Renders a Scene to DOM at the 1000px reference width. Callers scale it with
// a CSS transform for display, and export captures it at any resolution.

export interface SceneViewProps {
  scene: Scene;
  adaptive?: Record<string, string>;
  selectedId?: string | null;
  interactive?: boolean;
  onItemPointerDown?: (item: MockupItem, e: ReactPointerEvent) => void;
  onTextPointerDown?: (text: TextItem, e: ReactPointerEvent) => void;
  onPlaceholderClick?: (item: MockupItem) => void;
  /** Hide placeholder copy (layout thumbnails). */
  compact?: boolean;
}

export const refHeight = (scene: Pick<Scene, "width" | "height">) => (scene.height / scene.width) * REFERENCE_WIDTH;

export const SceneView = forwardRef<HTMLDivElement, SceneViewProps>(function SceneView(
  { scene, adaptive, selectedId, interactive, onItemPointerDown, onTextPointerDown, onPlaceholderClick, compact },
  ref,
) {
  const H = refHeight(scene);
  return (
    <div
      ref={ref}
      style={{ width: REFERENCE_WIDTH, height: H, position: "relative", overflow: "hidden", ...backgroundStyle(scene.background, H) }}
    >
      {scene.background.type === "image" && (
        <img
          src={scene.background.src}
          alt=""
          draggable={false}
          style={{ position: "absolute", inset: -scene.background.blur * 2, width: `calc(100% + ${scene.background.blur * 4}px)`, height: `calc(100% + ${scene.background.blur * 4}px)`, objectFit: "cover", filter: scene.background.blur ? `blur(${scene.background.blur}px)` : undefined }}
        />
      )}
      {drawOrder(scene.items).map((item) =>
        item.hidden ? null : (
          <ItemView
            key={item.id}
            item={item}
            scene={scene}
            adaptiveColor={adaptive?.[item.id]}
            selected={interactive && selectedId === item.id && scene.items.length > 1}
            interactive={interactive}
            compact={compact}
            onPointerDown={onItemPointerDown}
            onPlaceholderClick={onPlaceholderClick}
          />
        ),
      )}
      {scene.texts.map((t) => (
        <TextView key={t.id} text={t} interactive={interactive} onPointerDown={onTextPointerDown} />
      ))}
      {scene.watermark && (
        <div style={{ position: "absolute", right: 22, bottom: 16, fontSize: 14, fontWeight: 600, color: "rgba(255,255,255,0.6)", letterSpacing: "-0.01em" }}>
          {scene.watermark}
        </div>
      )}
      {scene.noise > 0 && <Noise amount={scene.noise} />}
    </div>
  );
});

export function backgroundStyle(bg: Background, H: number): CSSProperties {
  const maxSide = Math.max(REFERENCE_WIDTH, H);
  switch (bg.type) {
    case "transparent":
      return { background: "transparent" };
    case "solid":
      return { background: bg.color };
    case "linear":
      return { background: `linear-gradient(${bg.angle}deg, ${bg.stops.join(", ")})` };
    case "mesh":
      return {
        backgroundColor: bg.base,
        backgroundImage: bg.blobs
          .map((b) => `radial-gradient(circle ${Math.round(b.r * maxSide)}px at ${b.x * 100}% ${b.y * 100}%, ${b.color}, ${rgba(b.color, 0)})`)
          .join(", "),
      };
    case "image":
      return { background: "#111" };
  }
}

function Noise({ amount }: { amount: number }) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 1 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>`;
  return (
    <div
      style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: amount / 100 * 0.5, mixBlendMode: "overlay", backgroundImage: `url("data:image/svg+xml;utf8,${svg}")` }}
    />
  );
}

function shadowCss(item: MockupItem, color: string | undefined) {
  const layers = SHADOWS[item.shadow.kind];
  if (!layers.length) return undefined;
  const base = item.shadow.kind === "adaptive" && color ? color : "#000000";
  return layers.map((l) => `${l.dx}px ${l.dy}px ${l.blur}px ${l.spread}px ${rgba(base, Math.min(1, (l.alpha * item.shadow.opacity) / 100))}`).join(", ");
}

interface ItemViewProps {
  item: MockupItem;
  scene: Scene;
  adaptiveColor?: string;
  selected?: boolean;
  interactive?: boolean;
  compact?: boolean;
  onPointerDown?: SceneViewProps["onItemPointerDown"];
  onPlaceholderClick?: SceneViewProps["onPlaceholderClick"];
}

function ItemView({ item, scene, adaptiveColor, selected, interactive, compact, onPointerDown, onPlaceholderClick }: ItemViewProps) {
  const L = layoutItem(item, scene);
  const { rotateX, rotateY, rotateZ } = item.tilt;
  const tilted = rotateX || rotateY || rotateZ;
  const shadow = shadowCss(item, adaptiveColor);
  const isDevice = item.frame === "iphone" || item.frame === "ipad" || item.frame === "macbook";
  const look = FRAME_LOOKS[item.frame];
  const style = STYLE_LOOKS[item.style];

  const outer: CSSProperties = {
    position: "absolute",
    left: L.cx - L.outerW / 2,
    top: L.cy - L.outerH / 2,
    width: L.outerW,
    height: L.outerH,
    transform: tilted ? `perspective(${Math.max(L.outerW, L.outerH) * 3}px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) rotateZ(${rotateZ}deg)` : undefined,
    transformStyle: "preserve-3d",
    cursor: interactive ? "grab" : undefined,
    touchAction: "none",
  };

  const body: CSSProperties = {
    position: "absolute",
    inset: 0,
    borderRadius: L.insets.outerRadius,
    boxShadow: shadow,
    background: look ? look.body : style.ringFill,
    outline: selected ? "2px solid rgba(59,130,246,0.9)" : undefined,
    outlineOffset: 6,
  };
  if (!look && (item.style === "glass-light" || item.style === "glass-dark")) {
    body.backdropFilter = "blur(12px) saturate(1.4)";
  }

  return (
    <div style={outer} onPointerDown={interactive && onPointerDown ? (e) => onPointerDown(item, e) : undefined}>
      {item.frame === "macbook" && <MacbookDeck width={L.outerW} height={L.baseH} top={L.outerH} />}
      <div style={body}>
        {/* Device edge highlights */}
        {isDevice && look && (
          <div style={{ position: "absolute", inset: 0, borderRadius: L.insets.outerRadius, boxShadow: `inset 0 0 0 ${Math.max(1.5, L.contentW * 0.006)}px ${look.border}, inset 0 0 0 ${Math.max(3, L.contentW * 0.012)}px #000` }} />
        )}
        {!look && style.stroke !== "transparent" && (
          <div style={{ position: "absolute", inset: 0, borderRadius: L.insets.outerRadius, boxShadow: `inset 0 0 0 1px ${style.stroke}` }} />
        )}
        {(item.frame.startsWith("browser") || item.frame.startsWith("macos")) && look && <WindowBar item={item} height={L.insets.top} look={look} />}
        {look && !isDevice && <div style={{ position: "absolute", inset: 0, borderRadius: L.insets.outerRadius, boxShadow: `inset 0 0 0 1px ${look.border}`, pointerEvents: "none", zIndex: 2 }} />}
        <div
          style={{ position: "absolute", left: L.contentX, top: L.contentY, width: L.contentW, height: L.contentH, borderRadius: look && !isDevice ? `0 0 ${L.insets.outerRadius}px ${L.insets.outerRadius}px` : L.contentRadius, overflow: "hidden", background: "#0f0f10" }}
        >
          {item.src ? (
            <img src={item.src} alt="" draggable={false} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
          ) : (
            <Placeholder compact={compact} onClick={onPlaceholderClick ? () => onPlaceholderClick(item) : undefined} w={L.contentW} />
          )}
          {!look && style.innerStroke !== "transparent" && (
            <div style={{ position: "absolute", inset: 0, borderRadius: L.contentRadius, boxShadow: `inset 0 0 0 ${item.style.startsWith("inset") ? 2.5 : 1}px ${style.innerStroke}`, pointerEvents: "none" }} />
          )}
        </div>
        {item.frame === "iphone" && (
          <div style={{ position: "absolute", left: "50%", top: L.contentY + L.contentW * 0.03, width: L.contentW * 0.31, height: L.contentW * 0.092, transform: "translateX(-50%)", borderRadius: 999, background: "#000" }} />
        )}
        {item.frame === "ipad" && (
          <div style={{ position: "absolute", left: "50%", top: L.insets.top / 2, width: L.insets.top * 0.28, height: L.insets.top * 0.28, transform: "translate(-50%,-50%)", borderRadius: 999, background: "#2a2a2e" }} />
        )}
        {item.frame === "macbook" && (
          <div style={{ position: "absolute", left: "50%", top: 0, width: L.contentW * 0.11, height: L.insets.top * 0.95, transform: "translateX(-50%)", borderRadius: `0 0 ${L.insets.top * 0.4}px ${L.insets.top * 0.4}px`, background: look?.body }} />
        )}
      </div>
    </div>
  );
}

function WindowBar({ item, height, look }: { item: MockupItem; height: number; look: NonNullable<(typeof FRAME_LOOKS)["browser-light"]> }) {
  const isBrowser = item.frame.startsWith("browser");
  const dot = 11;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: 0, height, display: "flex", alignItems: "center", padding: "0 14px", gap: 7, borderBottom: `1px solid ${look.border}` }}>
      {look.dots.map((c) => (
        <span key={c} style={{ width: dot, height: dot, borderRadius: 99, background: c, flex: "none" }} />
      ))}
      <div style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%,-50%)", width: isBrowser ? "46%" : "auto", height: isBrowser ? 22 : "auto", borderRadius: 7, background: look.field, display: "flex", alignItems: "center", justifyContent: "center", gap: 5, color: look.text, fontSize: 11.5, fontWeight: isBrowser ? 450 : 600, whiteSpace: "nowrap", overflow: "hidden" }}>
        {isBrowser && (
          <svg width="9" height="10" viewBox="0 0 9 10" fill="none" style={{ flex: "none", opacity: 0.8 }}>
            <rect x="0.5" y="4" width="8" height="5.5" rx="1.2" fill="currentColor" />
            <path d="M2.3 4V3a2.2 2.2 0 0 1 4.4 0v1" stroke="currentColor" strokeWidth="1.1" />
          </svg>
        )}
        <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{item.url}</span>
      </div>
    </div>
  );
}

function MacbookDeck({ width, height, top }: { width: number; height: number; top: number }) {
  const deckW = width * 1.16;
  return (
    <div style={{ position: "absolute", left: (width - deckW) / 2, top, width: deckW, height, transform: "translateZ(0)" }}>
      <div style={{ position: "absolute", inset: 0, borderRadius: `${height * 0.12}px ${height * 0.12}px ${height * 0.9}px ${height * 0.9}px / ${height * 0.12}px ${height * 0.12}px ${height * 0.5}px ${height * 0.5}px`, background: `linear-gradient(180deg, ${MACBOOK_DECK.top} 0%, ${MACBOOK_DECK.top} 30%, ${MACBOOK_DECK.bottom} 100%)`, boxShadow: "0 18px 30px rgba(0,0,0,0.35)" }} />
      <div style={{ position: "absolute", left: "50%", top: 0, width: deckW * 0.14, height: height * 0.32, transform: "translateX(-50%)", borderRadius: `0 0 ${height * 0.3}px ${height * 0.3}px`, background: MACBOOK_DECK.notch }} />
    </div>
  );
}

function Placeholder({ compact, onClick, w }: { compact?: boolean; onClick?: () => void; w: number }) {
  const k = Math.min(1, w / 540);
  return (
    <div
      onClick={onClick}
      onPointerDown={(e) => onClick && e.stopPropagation()}
      style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14 * k, background: "#0f0f10", cursor: onClick ? "pointer" : undefined, color: "#6b6b6b" }}
    >
      <div style={{ position: "relative", width: 120 * k, height: 70 * k }}>
        <svg viewBox="0 0 120 70" width={120 * k} height={70 * k}>
          <rect x="4" y="8" width="52" height="46" rx="9" fill="#3a3a3a" transform="rotate(-8 30 31)" />
          <circle cx="22" cy="24" r="5" fill="#5a5a5a" />
          <path d="M10 48 L26 34 L36 42 L46 32 L54 44" stroke="#5a5a5a" strokeWidth="5" fill="none" strokeLinejoin="round" />
          <rect x="66" y="18" width="40" height="32" rx="7" fill="#3a3a3a" transform="rotate(6 86 34)" />
          <path d="M104 26 L116 20 L116 46 L104 40Z" fill="#3a3a3a" />
        </svg>
        <div style={{ position: "absolute", left: "50%", top: "62%", width: 34 * k, height: 34 * k, transform: "translate(-50%,-50%)", borderRadius: 99, background: "#f5f5f5", display: "flex", alignItems: "center", justifyContent: "center", color: "#111", fontSize: 26 * k, fontWeight: 300, lineHeight: 1 }}>+</div>
      </div>
      {!compact && (
        <>
          <div style={{ fontSize: 32 * k, fontWeight: 500, color: "#7a7a7a", letterSpacing: "-0.01em" }}>Drop or Paste</div>
          <div style={{ fontSize: 17 * k, color: "#5c5c5c", marginTop: -6 * k }}>Images & Screenshots</div>
        </>
      )}
    </div>
  );
}

const FONTS: Record<TextItem["font"], string> = {
  inter: "'Inter Variable', Inter, ui-sans-serif, system-ui, sans-serif",
  serif: "'Instrument Serif', 'Times New Roman', Georgia, serif",
  mono: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
};

function TextView({ text, interactive, onPointerDown }: { text: TextItem; interactive?: boolean; onPointerDown?: SceneViewProps["onTextPointerDown"] }) {
  const translate = text.align === "left" ? "0" : text.align === "right" ? "-100%" : "-50%";
  return (
    <div
      onPointerDown={interactive && onPointerDown ? (e) => onPointerDown(text, e) : undefined}
      style={{
        position: "absolute",
        left: `${text.x * 100}%`,
        top: `${text.y * 100}%`,
        transform: `translate(${translate}, -50%)`,
        fontFamily: FONTS[text.font],
        fontSize: text.size,
        fontWeight: text.weight,
        color: text.color,
        textAlign: text.align,
        letterSpacing: `${text.letterSpacing / 100}em`,
        lineHeight: 1.08,
        whiteSpace: "pre",
        cursor: interactive ? "move" : undefined,
        touchAction: "none",
      }}
    >
      {text.text}
    </div>
  );
}
