import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MockupItem, TextItem } from "@shared/scene";
import { REFERENCE_WIDTH } from "@shared/scene";
import { refHeight, SceneView } from "@/render/SceneView";
import type { Editor } from "@/store";

interface Props {
  editor: Editor;
  adaptive: Record<string, string>;
  onPickImage: (itemId: string) => void;
  dragOver: boolean;
}

/** The centre stage: fits the scene to the available space and handles dragging. */
export function Canvas({ editor, adaptive, onPickImage, dragOver }: Props) {
  const { scene } = editor;
  const wrap = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 800, h: 600 });

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const H = refHeight(scene);
  const k = Math.min(box.w / REFERENCE_WIDTH, box.h / H);

  // Dragging: pointer delta in screen px -> fraction of canvas.
  const drag = useRef<null | { kind: "item" | "text"; id: string; sx: number; sy: number; ox: number; oy: number; moved: boolean }>(null);
  const editorRef = useRef(editor);
  editorRef.current = editor;

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dx = (e.clientX - d.sx) / (REFERENCE_WIDTH * k);
      const dy = (e.clientY - d.sy) / (H * k);
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 3) return;
      d.moved = true;
      // Snap to centre lines.
      let x = d.ox + dx, y = d.oy + dy;
      if (Math.abs(x - 0.5) < 0.012) x = 0.5;
      if (Math.abs(y - 0.5) < 0.012) y = 0.5;
      const ed = editorRef.current;
      if (d.kind === "item") ed.updateItem(d.id, { x, y }, "drag");
      else ed.updateText(d.id, { x, y }, "drag");
    };
    const up = () => {
      drag.current = null;
      document.body.style.cursor = "";
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [k, H]);

  const startItem = (item: MockupItem, e: React.PointerEvent) => {
    editor.select(item.id);
    drag.current = { kind: "item", id: item.id, sx: e.clientX, sy: e.clientY, ox: item.x, oy: item.y, moved: false };
    document.body.style.cursor = "grabbing";
  };
  const startText = (t: TextItem, e: React.PointerEvent) => {
    e.stopPropagation();
    editor.selectText(t.id);
    drag.current = { kind: "text", id: t.id, sx: e.clientX, sy: e.clientY, ox: t.x, oy: t.y, moved: false };
  };

  return (
    <div ref={wrap} className="relative flex min-h-0 flex-1 items-center justify-center">
      <div
        className={scene.background.type === "transparent" ? "checker" : undefined}
        style={{ width: REFERENCE_WIDTH * k, height: H * k, borderRadius: 14, overflow: "hidden", boxShadow: "0 0 0 1px rgba(255,255,255,0.06)" }}
      >
        <div style={{ transform: `scale(${k})`, transformOrigin: "0 0", width: REFERENCE_WIDTH, height: H }}>
          <SceneView
            scene={scene}
            adaptive={adaptive}
            selectedId={editor.selected?.id}
            interactive
            onItemPointerDown={startItem}
            onTextPointerDown={startText}
            onPlaceholderClick={(item) => onPickImage(item.id)}
          />
        </div>
      </div>
      {dragOver && (
        <div className="pointer-events-none absolute inset-4 flex items-center justify-center rounded-3xl border-2 border-dashed border-white/30 bg-black/40 text-lg font-medium text-white/80 backdrop-blur-sm">
          Drop to add your screenshot
        </div>
      )}
    </div>
  );
}
