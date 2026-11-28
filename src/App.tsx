import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, Command, Redo2, RotateCcw, Undo2, X } from "lucide-react";
import { defaultScene, normalizeScene, type Scene } from "@shared/scene";
import { SceneView } from "@/render/SceneView";
import { Canvas } from "@/editor/Canvas";
import { LeftPanel, type LeftTab } from "@/editor/LeftPanel";
import { RightPanel } from "@/editor/RightPanel";
import { BottomBar } from "@/editor/BottomBar";
import { IconButton } from "@/components/ui";
import { useEditor } from "@/store";
import { adaptiveShadowColor, extractPalette, fileToImage, imageFromTransfer } from "@/lib/image";
import { copyBlob, download, exportScene, fileName, type ExportFormat } from "@/lib/export";

export default function App() {
  const editor = useEditor();
  const { scene } = editor;
  const [tab, setTab] = useState<LeftTab>("mockup");
  const [toast, setToast] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [dialog, setDialog] = useState<null | "shortcuts" | "agents">(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const bgFileRef = useRef<HTMLInputElement>(null);
  const pickTarget = useRef<string | "new" | null>(null);
  const editorRef = useRef(editor);
  editorRef.current = editor;

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout((notify as unknown as { t?: number }).t);
    (notify as unknown as { t?: number }).t = window.setTimeout(() => setToast(null), 2200);
  }, []);

  // --- Colour intelligence: palette for Magic backgrounds + adaptive shadows
  const firstSrc = scene.items.find((i) => i.src)?.src ?? null;
  const [palette, setPalette] = useState<string[] | null>(null);
  useEffect(() => {
    if (!firstSrc) return setPalette(null);
    let live = true;
    extractPalette(firstSrc).then((p) => live && setPalette(p)).catch(() => {});
    return () => {
      live = false;
    };
  }, [firstSrc]);

  const [adaptive, setAdaptive] = useState<Record<string, string>>({});
  const srcKey = scene.items.map((i) => `${i.id}:${i.src.length}:${i.src.slice(-32)}`).join("|");
  useEffect(() => {
    let live = true;
    Promise.all(scene.items.filter((i) => i.src).map(async (i) => [i.id, await adaptiveShadowColor(i.src)] as const))
      .then((pairs) => live && setAdaptive(Object.fromEntries(pairs)))
      .catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srcKey]);

  // --- Loading images
  const addImageFile = useCallback(
    async (file: Blob, target: string | "new" | null) => {
      try {
        const img = await fileToImage(file);
        const ed = editorRef.current;
        const empty = ed.scene.items.find((i) => !i.src);
        const id = target && target !== "new" ? target : target === "new" ? null : (empty?.id ?? ed.selected?.id ?? null);
        if (id) ed.updateItem(id, { src: img.src, naturalWidth: img.width, naturalHeight: img.height, hidden: false });
        else ed.addItem({ src: img.src, naturalWidth: img.width, naturalHeight: img.height });
      } catch {
        notify("Couldn't read that image");
      }
    },
    [notify],
  );

  const pickImage = (target: string | "new") => {
    pickTarget.current = target;
    fileRef.current?.click();
  };

  // --- Load shared scene (?scene=<id>) from the API
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("scene");
    if (!id) return;
    fetch(`/api/scenes/${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((s: Scene) => {
        editorRef.current.reset(normalizeScene(s));
        history.replaceState(null, "", location.pathname);
        notify("Mockup loaded");
      })
      .catch(() => notify("That share link has expired"));
  }, [notify]);

  // --- Export
  const doExport = useCallback(
    async (format: ExportFormat, quality: number, action: "download" | "copy") => {
      if (!exportRef.current) return;
      try {
        const blob = await exportScene(exportRef.current, editorRef.current.scene, format, quality);
        if (action === "copy") {
          await copyBlob(blob);
          notify("Copied to clipboard");
        } else {
          download(blob, fileName(format));
        }
      } catch (e) {
        console.error(e);
        notify("Export failed. Try a smaller size.");
      }
    },
    [notify],
  );

  // Dev-only hook so export can be checked from automated tests.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as Record<string, unknown>).__screenartExport = async (format: ExportFormat = "png", q = 1) => {
      const blob = await exportScene(exportRef.current!, editorRef.current.scene, format, q);
      return URL.createObjectURL(blob);
    };
  }, []);

  const share = useCallback(async () => {
    const res = await fetch("/api/scenes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(editorRef.current.scene) });
    if (!res.ok) {
      notify("Couldn't create a share link");
      throw new Error("share");
    }
    const { id } = (await res.json()) as { id: string };
    const url = `${location.origin}/?scene=${id}`;
    await navigator.clipboard.writeText(url);
    notify("Share link copied");
  }, [notify]);

  // --- Global paste, drop, shortcuts
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea")) return;
      const f = imageFromTransfer(e.clipboardData);
      if (f) {
        e.preventDefault();
        addImageFile(f, null);
      }
    };
    let depth = 0;
    const onEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      depth++;
      setDragOver(true);
    };
    const onLeave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragOver(false);
    };
    const onOver = (e: DragEvent) => e.preventDefault();
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      depth = 0;
      setDragOver(false);
      const files = Array.from(e.dataTransfer?.files ?? []).filter((f) => f.type.startsWith("image/"));
      files.slice(0, 3).forEach((f, i) => addImageFile(f, i === 0 ? null : "new"));
    };
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest("input, textarea");
      const mod = e.metaKey || e.ctrlKey;
      const ed = editorRef.current;
      if (mod && e.key.toLowerCase() === "z" && !typing) {
        e.preventDefault();
        if (e.shiftKey) ed.redo();
        else ed.undo();
      } else if (mod && e.key.toLowerCase() === "y" && !typing) {
        e.preventDefault();
        ed.redo();
      } else if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        doExport("png", 2, "download");
      } else if (mod && e.key.toLowerCase() === "c" && !typing && !window.getSelection()?.toString()) {
        e.preventDefault();
        doExport("png", 2, "copy");
      } else if (mod && e.key.toLowerCase() === "o") {
        e.preventDefault();
        pickImage(ed.selected?.id ?? "new");
      } else if (mod && e.key === "k") {
        e.preventDefault();
        setDialog((d) => (d === "shortcuts" ? null : "shortcuts"));
      } else if (!typing && !mod && (e.key === "Backspace" || e.key === "Delete")) {
        if (ed.selectedText) ed.removeText(ed.selectedText.id);
        else if (ed.selected && ed.scene.items.length > 1) ed.removeItem(ed.selected.id);
      } else if (!typing && !mod && e.key.startsWith("Arrow") && ed.selected) {
        e.preventDefault();
        const step = e.shiftKey ? 0.05 : 0.01;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        ed.updateItem(ed.selected.id, { x: ed.selected.x + dx, y: ed.selected.y + dy }, "nudge");
      } else if (!typing && !mod && ["1", "2", "3"].includes(e.key)) {
        setTab((["slide", "mockup", "text"] as const)[Number(e.key) - 1]);
      }
    };
    window.addEventListener("paste", onPaste);
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("dragover", onOver);
    window.addEventListener("drop", onDrop);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("keydown", onKey);
    };
  }, [addImageFile, doExport]);

  return (
    <div className="flex h-full gap-2 p-2">
      <div className="flex flex-col gap-2">
        <div className="glass flex h-12 items-center gap-1.5 rounded-[20px] bg-panel px-1.5">
          <a href="/" className="flex h-9 items-center gap-2 rounded-xl px-2 hover:bg-white/[0.05]" title="screenArt">
            <img src="/favicon.svg" alt="" className="size-6" />
            <span className="text-[14px] font-semibold tracking-tight">screenArt</span>
          </a>
          <button
            onClick={() => {
              editor.reset(defaultScene());
              notify("Started over");
            }}
            className="ml-auto flex h-9 items-center gap-1.5 rounded-xl bg-raised px-3 text-[12.5px] text-neutral-200 hover:bg-raised-2"
          >
            <RotateCcw className="size-3.5" /> Start over
          </button>
        </div>
        <LeftPanel
          editor={editor}
          tab={tab}
          setTab={setTab}
          palette={palette}
          onPickImage={(id) => pickImage(id)}
          onPickBackgroundImage={() => bgFileRef.current?.click()}
        />
      </div>

      <main className="relative flex min-w-0 flex-1 flex-col rounded-[20px] bg-stage">
        <div className="flex h-14 items-center gap-1 px-3">
          <button onClick={() => setDialog("agents")} className="flex h-8 items-center gap-1.5 rounded-full bg-gradient-to-r from-orange-500/15 via-pink-500/15 to-violet-500/15 px-3 text-[12px] text-pink-200 ring-1 ring-pink-400/20 transition hover:ring-pink-300/40">
            <Bot className="size-3.5" /> MCP for agents
          </button>
          <div className="ml-auto flex items-center gap-1">
            <IconButton title="Undo (⌘Z)" onClick={editor.undo} disabled={!editor.canUndo}>
              <Undo2 className="size-4" />
            </IconButton>
            <IconButton title="Redo (⇧⌘Z)" onClick={editor.redo} disabled={!editor.canRedo}>
              <Redo2 className="size-4" />
            </IconButton>
            <IconButton title="Shortcuts (⌘K)" onClick={() => setDialog("shortcuts")}>
              <Command className="size-4" />
            </IconButton>
          </div>
        </div>
        <div className="flex min-h-0 flex-1 flex-col px-6 pb-3">
          <Canvas editor={editor} adaptive={adaptive} onPickImage={(id) => pickImage(id)} dragOver={dragOver} />
          <div className="flex justify-center pt-3">
            <BottomBar editor={editor} onAddImage={() => pickImage("new")} />
          </div>
        </div>
      </main>

      <RightPanel editor={editor} adaptive={adaptive} onExport={doExport} onShare={share} />

      {/* Off-screen, unscaled copy of the scene used for pixel-perfect export */}
      <div aria-hidden style={{ position: "fixed", left: -100000, top: 0, pointerEvents: "none" }}>
        <SceneView ref={exportRef} scene={scene} adaptive={adaptive} compact />
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) addImageFile(f, pickTarget.current);
          e.target.value = "";
        }}
      />
      <input
        ref={bgFileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          const img = await fileToImage(f);
          editor.setScene({ background: { type: "image", src: img.src, blur: 0 } });
        }}
      />

      {toast && <div className="toast-in fixed bottom-24 left-1/2 z-50 rounded-full bg-white px-4 py-2 text-[13px] font-medium text-black shadow-xl">{toast}</div>}
      {dialog && <Dialog kind={dialog} onClose={() => setDialog(null)} />}
    </div>
  );
}

function Dialog({ kind, onClose }: { kind: "shortcuts" | "agents"; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const origin = typeof location !== "undefined" ? location.origin : "https://screenart.shipwith.si";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6 backdrop-blur-sm" onPointerDown={onClose}>
      <div className="pop-in relative w-full max-w-[520px] rounded-3xl border border-white/[0.07] bg-[#121212] p-6 shadow-2xl" onPointerDown={(e) => e.stopPropagation()}>
        <button onClick={onClose} className="absolute right-4 top-4 rounded-lg p-1.5 text-neutral-500 hover:bg-white/5 hover:text-white" aria-label="Close">
          <X className="size-4" />
        </button>
        {kind === "shortcuts" ? (
          <>
            <h2 className="text-[17px] font-semibold">Keyboard shortcuts</h2>
            <div className="mt-4 grid grid-cols-[1fr_auto] gap-x-6 gap-y-2.5 text-[13px]">
              {[
                ["Paste a screenshot", "⌘V"],
                ["Open an image", "⌘O"],
                ["Copy image", "⌘C"],
                ["Download PNG (2×)", "⌘S"],
                ["Undo / Redo", "⌘Z / ⇧⌘Z"],
                ["Move mockup", "← ↑ → ↓ (⇧ for more)"],
                ["Delete selected", "⌫"],
                ["Slide / Mockup / Text tab", "1 / 2 / 3"],
                ["Reset a slider", "Double-click"],
                ["This panel", "⌘K"],
              ].map(([a, b]) => (
                <div key={a} className="contents">
                  <span className="text-neutral-400">{a}</span>
                  <kbd className="rounded-md bg-white/[0.06] px-2 py-0.5 text-right font-sans text-[12px] text-neutral-200">{b}</kbd>
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            <h2 className="text-[17px] font-semibold">Let your agents make mockups</h2>
            <p className="mt-2 text-[13px] leading-relaxed text-neutral-400">
              screenArt is also a remote MCP server. Agents can turn an image or a live URL into a finished mockup, pick frames, backgrounds and sizes, and get back a PNG plus a link that opens it right here for tweaking.
            </p>
            <div className="mt-4 text-[12px] font-medium text-neutral-400">Claude Code</div>
            <CopyLine text={`claude mcp add --transport http screenart ${origin}/mcp`} />
            <div className="mt-3 text-[12px] font-medium text-neutral-400">Any MCP client (streamable HTTP)</div>
            <CopyLine text={`${origin}/mcp`} />
            <div className="mt-4 rounded-2xl bg-white/[0.03] p-3 text-[12px] leading-relaxed text-neutral-400">
              <span className="text-neutral-200">Tools:</span> create_mockup, compose_mockup, create_mockup_from_scene, capture_website, list_presets.
              <br />
              <span className="text-neutral-200">Try:</span> "Make a mockup of https://stripe.com in a dark browser frame on the aurora background, sized for an X post."
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function CopyLine({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1400);
      }}
      className="mt-1.5 flex w-full items-center justify-between gap-3 rounded-xl bg-black px-3 py-2.5 text-left font-mono text-[11.5px] text-neutral-200 ring-1 ring-white/[0.07] hover:ring-white/15"
    >
      <span className="truncate">{text}</span>
      <span className="flex-none text-[11px] text-neutral-500">{done ? "Copied" : "Copy"}</span>
    </button>
  );
}
