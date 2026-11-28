import { applyLayout, LAYOUT_PRESETS } from "@shared/presets";
import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";
import { defaultItem, defaultScene, defaultText, normalizeScene, uid, type MockupItem, type Scene, type TextItem } from "@shared/scene";

// Undoable editor state. Every change goes through `commit`, which snapshots
// the previous scene. Rapid changes (slider drags) pass `merge: true` so a
// whole drag collapses into a single undo step.

interface State {
  scene: Scene;
  selectedId: string | null;
  selectedTextId: string | null;
  past: Scene[];
  future: Scene[];
  lastMergeKey: string | null;
}

type Action =
  | { type: "commit"; update: (scene: Scene) => Scene; mergeKey?: string; select?: string; selectText?: string }
  | { type: "select"; id: string | null }
  | { type: "selectText"; id: string | null }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "reset"; scene: Scene };

const HISTORY_LIMIT = 80;

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "commit": {
      const merge = action.mergeKey && action.mergeKey === state.lastMergeKey;
      const scene = action.update(state.scene);
      return {
        ...state,
        scene,
        ...(action.select ? { selectedId: action.select, selectedTextId: null } : {}),
        ...(action.selectText ? { selectedTextId: action.selectText } : {}),
        past: merge ? state.past : [...state.past, state.scene].slice(-HISTORY_LIMIT),
        future: [],
        lastMergeKey: action.mergeKey ?? null,
      };
    }
    case "select":
      return { ...state, selectedId: action.id, selectedTextId: action.id ? null : state.selectedTextId };
    case "selectText":
      return { ...state, selectedTextId: action.id };
    case "undo": {
      const prev = state.past[state.past.length - 1];
      if (!prev) return state;
      return { ...state, scene: prev, past: state.past.slice(0, -1), future: [state.scene, ...state.future], lastMergeKey: null, ...fixSelection(prev, state) };
    }
    case "redo": {
      const next = state.future[0];
      if (!next) return state;
      return { ...state, scene: next, past: [...state.past, state.scene], future: state.future.slice(1), lastMergeKey: null, ...fixSelection(next, state) };
    }
    case "reset":
      return { ...state, scene: action.scene, past: [...state.past, state.scene], future: [], selectedId: action.scene.items[0]?.id ?? null, selectedTextId: null, lastMergeKey: null };
  }
}

function fixSelection(scene: Scene, state: State) {
  const selectedId = scene.items.some((i) => i.id === state.selectedId) ? state.selectedId : (scene.items[0]?.id ?? null);
  const selectedTextId = scene.texts.some((t) => t.id === state.selectedTextId) ? state.selectedTextId : null;
  return { selectedId, selectedTextId };
}

const STORAGE_KEY = "screenart:scene:v1";

function loadInitial(): State {
  let scene = defaultScene();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) scene = normalizeScene(JSON.parse(raw));
  } catch {
    /* ignore corrupt storage */
  }
  return { scene, selectedId: scene.items[0]?.id ?? null, selectedTextId: null, past: [], future: [], lastMergeKey: null };
}

export function useEditor() {
  const [state, dispatch] = useReducer(reducer, undefined, loadInitial);
  const { scene, selectedId, selectedTextId } = state;

  // Persist (debounced). Large data-URL images can exceed the quota; that's fine.
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(scene));
      } catch {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...scene, items: scene.items.map((i) => ({ ...i, src: "" })) }));
        } catch {
          /* give up */
        }
      }
    }, 400);
    return () => clearTimeout(t);
  }, [scene]);

  const commit = useCallback(
    (update: (s: Scene) => Scene, mergeKey?: string, sel?: { select?: string; selectText?: string }) => dispatch({ type: "commit", update, mergeKey, ...sel }),
    [],
  );

  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const selected = scene.items.find((i) => i.id === selectedId) ?? scene.items[0] ?? null;
  const selectedText = scene.texts.find((t) => t.id === selectedTextId) ?? null;

  const api = useMemo(
    () => ({
      setScene: (patch: Partial<Scene>, mergeKey?: string) => commit((s) => ({ ...s, ...patch }), mergeKey),
      updateItem: (id: string, patch: Partial<MockupItem>, mergeKey?: string) =>
        commit((s) => ({ ...s, items: s.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }), mergeKey ? `${mergeKey}:${id}` : undefined),
      /** Apply a patch to every item (style/shadow are usually wanted on all). */
      updateAllItems: (patch: Partial<MockupItem>, mergeKey?: string) => commit((s) => ({ ...s, items: s.items.map((i) => ({ ...i, ...patch })) }), mergeKey),
      addItem: (partial: Partial<MockupItem> = {}) => {
        const id = uid("m");
        commit(
          (s) => {
            const base = s.items.find((i) => i.id === selectedIdRef.current) ?? s.items[0] ?? defaultItem();
            const item = defaultItem({ frame: base.frame, frameColor: base.frameColor, landscape: base.landscape, style: base.style, radius: base.radius, shadow: base.shadow, url: base.url, ...partial, id });
            const items = [...s.items, item];
            // Auto-arrange so a new screenshot never lands on top of the others.
            const layout = LAYOUT_PRESETS.find((l) => l.count === items.length);
            return { ...s, items: layout ? applyLayout(items, layout) : items };
          },
          undefined,
          { select: id },
        );
        return id;
      },
      removeItem: (id: string) =>
        commit((s) => {
          const items = s.items.filter((i) => i.id !== id);
          return { ...s, items: items.length ? items : [defaultItem()] };
        }),
      addText: (partial: Partial<TextItem> = {}) => {
        const t = defaultText(partial);
        commit(
          (s) => {
            // First headline near the top: shrink and lower the mockups to make room.
            const makeRoom = s.texts.length === 0 && t.y < 0.3;
            const items = makeRoom ? s.items.map((i) => ({ ...i, y: Math.min(0.75, i.y + 0.08), scale: i.scale * 0.86 })) : s.items;
            return { ...s, items, texts: [...s.texts, t] };
          },
          undefined,
          { selectText: t.id },
        );
        return t;
      },
      updateText: (id: string, patch: Partial<TextItem>, mergeKey?: string) =>
        commit((s) => ({ ...s, texts: s.texts.map((t) => (t.id === id ? { ...t, ...patch } : t)) }), mergeKey ? `${mergeKey}:${id}` : undefined),
      removeText: (id: string) => {
        commit((s) => ({ ...s, texts: s.texts.filter((t) => t.id !== id) }));
        dispatch({ type: "selectText", id: null });
      },
      select: (id: string | null) => dispatch({ type: "select", id }),
      selectText: (id: string | null) => dispatch({ type: "selectText", id }),
      undo: () => dispatch({ type: "undo" }),
      redo: () => dispatch({ type: "redo" }),
      reset: (next: Scene) => dispatch({ type: "reset", scene: next }),
    }),
    [commit],
  );

  return { scene, selected, selectedText, canUndo: state.past.length > 0, canRedo: state.future.length > 0, ...api };
}

export type Editor = ReturnType<typeof useEditor>;
