// Text/drawing/picture objects on a graph or figure sheet (seq 238):
// Prism's Insert Text / Picture / Drawing, as a DOM layer over the sheet
// (like floating notes). Positions are px from the sheet's top-left, in
// the sheet's own px — inside a zoomed sheet the layer inherits the
// sheet's scale, so objects stay pinned to the graph. Unlike floating
// notes, objects export with the sheet (seq 418): the exporters merge
// them into the export figure/composition (drawing-object-export.ts),
// so an exported image shows what the sheet and a printout show. The
// layer itself is `pointer-events-none` except for the
// objects, so the sheet beneath keeps working; an object drags from its
// body, resizes from its corner, edits text on double-click, and deletes
// with the Delete key. Clicking one member of a group selects the group.
import * as React from "react";
import {
  MAX_PICTURE_BYTES,
  type DrawingGuides,
  type DrawingObject,
  type DrawingObjectKind,
  type ProjectNode,
} from "../store/types";
import { useProjectActions, useProjectStore } from "../store/use-project-store";
import {
  clearDrawingSelection,
  getDrawingSelection,
  setDrawingSelection,
} from "../store/drawing-selection";
import * as native from "../native";
import { cn } from "../ui/controls";
import {
  MIN_OBJECT_SIZE,
  clampPlacementPatch,
  constrainToAxis,
  movableObjects,
  moveGuide,
  normalizeRotationDeg,
  nudgePatches,
  objectsInMarquee,
  parseDrawingTransfer,
  serializeDrawingTransfer,
  snapPosition,
  withGuide,
} from "../lib/layout-objects";

/** A new drawing object's id, like the store's `genId`. */
// Sweep 159: one clipboard chain for every drawing layer, at module
// level — a per-instance chain lost write ordering across a remount
// (sheet/tab switch), so a slow write from the old layer could land
// after a newer copy/paste from the new one. Paste reads queue on the
// same chain, behind any pending write.
let clipboardChain: Promise<void> = Promise.resolve();

export function newDrawingId() {
  return `drawing_${Math.random().toString(36).slice(2, 10)}`;
}

/** A fresh object of `kind`, staggered so it never lands exactly on the
 *  last one. Built from the objects already on the sheet. */
export function newDrawingObject(kind: DrawingObjectKind, objects: DrawingObject[]): DrawingObject {
  const step = objects.length % 5;
  const at = { x: 24 + step * 24, y: 24 + step * 24 };
  switch (kind) {
    case "text":
      return { id: newDrawingId(), kind, ...at, width: 160, height: 40, text: "Text", fontSize: 14, color: "#000000" };
    case "rect":
    case "ellipse":
      return { id: newDrawingId(), kind, ...at, width: 120, height: 80, color: "#000000", fill: "none", strokeWidth: 1.5 };
    case "line":
    case "arrow":
      return { id: newDrawingId(), kind, ...at, width: 120, height: 40, color: "#000000", strokeWidth: 1.5 };
    case "picture":
      return { id: newDrawingId(), kind, ...at, width: 200, height: 150 };
  }
}

/** The file picker for Insert Picture: reads the image as a data URL (the
 *  `.hlx` file stays self-contained) and refuses pictures over the cap. */
export function insertPictureObject(
  nodeId: string,
  objects: DrawingObject[],
  add: (nodeId: string, object: DrawingObject) => void,
) {
  const input = document.createElement("input");
  input.type = "file";
  // The formats a figure's image panel accepts (seq 425): any image the
  // webview decodes, TIFF included — the bytes ride embedded either way.
  input.accept = "image/*,.tif,.tiff";
  input.onchange = () => {
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const src = reader.result as string;
      // A data URL is ~4/3 the bytes it holds.
      if (src.length * 0.75 > MAX_PICTURE_BYTES) {
        void native.alert(
          "Picture Too Large",
          `“${file.name}” is over ${Math.round(MAX_PICTURE_BYTES / 1_000_000)} MB — pick a smaller picture.`,
          "error",
        );
        return;
      }
      add(nodeId, { ...newDrawingObject("picture", objects), src });
    };
    reader.readAsDataURL(file);
  };
  input.click();
}

/** One numeric placement field (seq 416): a labelled number input that
 *  commits on blur or Enter and resets on Escape — the keyboard-first
 *  path to exact X/Y/W/H, rotation and crop values. Uncontrolled, so
 *  typing is never fought mid-edit; re-keyed by value so a drag or an
 *  arrange elsewhere refreshes it. */
function PlacementField({
  label,
  value,
  disabled,
  onCommit,
}: {
  label: string;
  value: number;
  disabled?: boolean;
  onCommit: (value: number) => void;
}) {
  // Re-keyed by value AND by a commit epoch: a commit the reducer
  // normalizes back to the same value (e.g. −1 → 0) leaves `value`
  // unchanged, so the value key alone never remounts and the typed
  // text would stay on screen disagreeing with the stored number.
  const [epoch, setEpoch] = React.useState(0);
  return (
    <label className="flex items-center justify-between gap-2">
      <span>{label}</span>
      <input
        key={`${value}:${epoch}`}
        type="number"
        aria-label={label}
        disabled={disabled}
        defaultValue={value}
        className="w-16 rounded border border-neutral-300 px-1 py-0.5 text-right disabled:opacity-50"
        onBlur={(e) => {
          const v = Number(e.currentTarget.value);
          if (Number.isFinite(v) && v !== value) onCommit(v);
          setEpoch((n) => n + 1);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") e.currentTarget.value = String(value);
          e.stopPropagation();
        }}
        onPointerDown={(e) => e.stopPropagation()}
      />
    </label>
  );
}

/** The objects on a sheet, over its content. The parent must be `relative`:
 *  the layer covers it, and object positions are px from its top-left.
 *  `zoom` is the sheet's scale: a drag's screen px divided by it are sheet px. */
export function DrawingObjectsLayer({ node, zoom }: { node: ProjectNode; zoom: number }) {
  const { updateDrawingObject, deleteDrawingObject, addDrawingObjects, setDrawingGuides, setDrawingSnap } =
    useProjectActions();
  // Sweep 161: the active tab, for the async clipboard guards below —
  // a duplicated tab shares node ids with its source, so node id +
  // alive alone cannot tell this project from the copy.
  const { activeTabId } = useProjectStore();
  const activeTabIdRef = React.useRef(activeTabId);
  activeTabIdRef.current = activeTabId;
  const objects = node.drawingObjects ?? [];
  const guides = node.drawingGuides;
  const snapOn = node.drawingSnap !== false;
  const guidesRef = React.useRef(guides);
  guidesRef.current = guides;
  const [selection, setSelection] = React.useState<ReadonlySet<string>>(new Set());
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editText, setEditText] = React.useState("");
  // A drag in flight, in screen px: the object's (or group's) offset from
  // its saved position, or a resize's delta — committed on pointer-up, so
  // one drag is one undo step and the sheet doesn't redraw mid-drag.
  const [drag, setDrag] = React.useState<{ ids: string[]; dx: number; dy: number; dw: number; dh: number } | null>(
    null,
  );
  // Marquee selection (seq 421) in sheet px, and the rulers (seq 420,
  // screen-only visibility; the guides themselves persist on the node).
  const [marquee, setMarquee] = React.useState<{ x: number; y: number; width: number; height: number } | null>(null);
  // A guide drag in flight: the guides as previewed at the pointer, over
  // the stored ones — committed once on release, so one drag is one undo
  // step (like an object drag), not one entry per pointermove.
  const [guidePreview, setGuidePreview] = React.useState<DrawingGuides | null>(null);
  const [showRulers, setShowRulers] = React.useState(false);
  // Marquee mode (seq 421): only while on does the layer itself take
  // pointer events over the sheet — off (the default) the chart beneath
  // keeps its own drags and hovers, and marquee drags never start.
  const [marqueeMode, setMarqueeMode] = React.useState(false);
  const layerRef = React.useRef<HTMLDivElement>(null);

  // The selection the Arrange menu acts on: this sheet's, cleared when
  // another sheet takes over (its layer mounts) or unmounts.
  React.useEffect(() => {
    if (getDrawingSelection().nodeId !== node.id) setDrawingSelection(node.id, []);
    return () => {
      if (getDrawingSelection().nodeId === node.id) clearDrawingSelection();
    };
  }, [node.id]);

  const select = (ids: string[]) => {
    setSelection(new Set(ids));
    setDrawingSelection(node.id, ids);
  };
  const selectObject = (object: DrawingObject, additive: boolean) => {
    // A grouped object selects its whole group.
    const group = object.groupId
      ? objects.filter((o) => o.groupId === object.groupId).map((o) => o.id)
      : [object.id];
    if (!additive) return select(group);
    const next = new Set(selection);
    const adding = group.some((id) => !next.has(id));
    for (const id of group) {
      if (adding) next.add(id);
      else next.delete(id);
    }
    select([...next]);
  };

  const startDrag = (e: React.PointerEvent, object: DrawingObject, resize: boolean) => {
    e.stopPropagation();
    e.preventDefault();
    const picked = selection.has(object.id)
      ? [...selection]
      : (() => {
          selectObject(object, false);
          return object.groupId
            ? objects.filter((o) => o.groupId === object.groupId).map((o) => o.id)
            : [object.id];
        })();
    // Lock (seq 419): a locked object stays selectable but never drags.
    const ids = movableObjects(objects, picked).map((o) => o.id);
    if (!ids.length) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const moved = { ids, dx: 0, dy: 0, dw: 0, dh: 0 };
    // The axis a Shift-constrained drag is locked to, once it engages:
    // snapping must not reintroduce motion on the other axis.
    let constrainedAxis: "x" | "y" | null = null;
    const onMove = (ev: PointerEvent) => {
      if (resize) {
        moved.dw = ev.clientX - startX;
        moved.dh = ev.clientY - startY;
      } else {
        // Constrained drag (seq 421): Shift holds the drag to its
        // dominant axis.
        const raw = { dx: ev.clientX - startX, dy: ev.clientY - startY };
        const constrained = ev.shiftKey ? constrainToAxis(raw.dx, raw.dy) : raw;
        constrainedAxis = ev.shiftKey ? (Math.abs(raw.dx) >= Math.abs(raw.dy) ? "x" : "y") : null;
        moved.dx = constrained.dx;
        moved.dy = constrained.dy;
      }
      setDrag({ ...moved });
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey, true);
    };
    // Seq 967: Escape mid-drag restores the pre-drag position (the
    // preview is local state, so dropping it is the restore) and ends
    // the drag with nothing committed — no undo step. Capture phase,
    // so the sheet's own Escape (clear selection/tool) never also
    // fires. A system pointercancel cancels the same way.
    const onCancel = () => {
      cleanup();
      setDrag(null);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      onCancel();
    };
    const onUp = () => {
      cleanup();
      setDrag(null);
      if (resize) {
        for (const id of moved.ids) {
          const o = objects.find((x) => x.id === id);
          if (!o) continue;
          // Resize in the object's own axes: the pointer delta rotates
          // into local coordinates, and the centre shifts so the
          // opposite (top-left) corner stays fixed on screen. At zero
          // rotation this is exactly the old screen-delta resize.
          const rad = (normalizeRotationDeg(o.rotation) * Math.PI) / 180;
          const cos = Math.cos(rad);
          const sin = Math.sin(rad);
          const dw = (moved.dw * cos + moved.dh * sin) / zoom;
          const dh = (-moved.dw * sin + moved.dh * cos) / zoom;
          const width = Math.max(MIN_OBJECT_SIZE, Math.round(o.width + dw));
          const height = Math.max(MIN_OBJECT_SIZE, Math.round(o.height + dh));
          if (rad === 0) {
            updateDrawingObject(node.id, id, { width, height });
          } else {
            const hdx = (width - o.width) / 2;
            const hdy = (height - o.height) / 2;
            const cx = o.x + o.width / 2 + (hdx * cos - hdy * sin);
            const cy = o.y + o.height / 2 + (hdx * sin + hdy * cos);
            updateDrawingObject(node.id, id, {
              width,
              height,
              x: Math.round(cx - width / 2),
              y: Math.round(cy - height / 2),
            });
          }
        }
        return;
      }
      if (moved.dx === 0 && moved.dy === 0) return;
      const mine = movableObjects(objects, moved.ids);
      // Snap (seq 420): the selection's box snaps as one, by the same
      // offset for every object in it.
      let adjustX = 0;
      let adjustY = 0;
      if (snapOn && mine.length) {
        const minX = Math.min(...mine.map((o) => o.x));
        const minY = Math.min(...mine.map((o) => o.y));
        const boxW = Math.max(...mine.map((o) => o.x + o.width)) - minX;
        const boxH = Math.max(...mine.map((o) => o.y + o.height)) - minY;
        const snapped = snapPosition(
          minX + moved.dx / zoom,
          minY + moved.dy / zoom,
          boxW,
          boxH,
          guidesRef.current,
          objects.filter((o) => !moved.ids.includes(o.id)),
        );
        adjustX = snapped.x - (minX + moved.dx / zoom);
        adjustY = snapped.y - (minY + moved.dy / zoom);
        // A Shift-locked axis stays locked through the snap: the
        // perpendicular adjustment would move the object off its axis.
        if (constrainedAxis === "x") adjustY = 0;
        if (constrainedAxis === "y") adjustX = 0;
      }
      for (const o of mine)
        updateDrawingObject(node.id, o.id, {
          x: Math.max(0, Math.round(o.x + moved.dx / zoom + adjustX)),
          y: Math.max(0, Math.round(o.y + moved.dy / zoom + adjustY)),
        });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey, true);
  };

  // Marquee (seq 421): a press on the empty layer drags a rectangle; on
  // release it selects what it overlaps (Shift adds to the selection). A
  // press without a drag overlaps nothing and clears, as a click did.
  const startMarquee = (e: React.PointerEvent) => {
    if (e.button !== 0 || e.target !== e.currentTarget) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const at = (ev: PointerEvent | React.PointerEvent) => ({
      x: (ev.clientX - rect.left) / zoom,
      y: (ev.clientY - rect.top) / zoom,
    });
    const start = at(e);
    const additive = e.shiftKey;
    const before = new Set(selection);
    const box = { x: start.x, y: start.y, width: 0, height: 0 };
    setMarquee({ ...box });
    const onMove = (ev: PointerEvent) => {
      const p = at(ev);
      setMarquee({ x: start.x, y: start.y, width: p.x - start.x, height: p.y - start.y });
      box.width = p.x - start.x;
      box.height = p.y - start.y;
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey, true);
    };
    // Sweep 170: Escape / pointercancel cancel the marquee like an
    // object drag (seq 967) — the rectangle drops and the selection
    // is left exactly as it was, instead of the release selecting
    // whatever the cancelled drag happened to cover. Capture phase,
    // so the sheet's own Escape never also fires.
    const onCancel = () => {
      cleanup();
      setMarquee(null);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      onCancel();
    };
    const onUp = () => {
      cleanup();
      setMarquee(null);
      // A marquee hit selects the object's whole group, like a click —
      // moving one member alone would tear the group apart.
      const hits = objectsInMarquee(objects, box);
      const expanded = [
        ...new Set(
          hits.flatMap((id) => {
            const o = objects.find((x) => x.id === id);
            return o?.groupId ? objects.filter((x) => x.groupId === o.groupId).map((x) => x.id) : [id];
          }),
        ),
      ];
      select(additive ? [...before, ...expanded] : expanded);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey, true);
  };

  // Ruler guides (seq 420): press on a ruler (or drag a guide line) to
  // place/move a guide; release it past the sheet's edge and it goes. The
  // drag previews in local state and commits once on release — one undo
  // step per drag, and a drag that ends where it started (or a new guide
  // dragged straight off the sheet) never enters history at all.
  const startGuideDrag = (e: React.PointerEvent, axis: "x" | "y", from: number | null) => {
    e.stopPropagation();
    e.preventDefault();
    const layer = (e.currentTarget as HTMLElement).closest("[data-drawing-layer]");
    const rect = layer?.getBoundingClientRect();
    const at = (ev: PointerEvent | React.PointerEvent) =>
      rect
        ? axis === "x"
          ? (ev.clientX - rect.left) / zoom
          : (ev.clientY - rect.top) / zoom
        : 0;
    const limit = rect ? (axis === "x" ? rect.width / zoom : rect.height / zoom) : 0;
    const base = guidesRef.current;
    const previewAt = (pos: number): DrawingGuides | undefined =>
      from === null ? withGuide(base, axis, pos) : (moveGuide(base, axis, from, pos) ?? base);
    if (from === null) setGuidePreview(withGuide(base, axis, Math.max(0, Math.round(at(e)))));
    const onMove = (ev: PointerEvent) => {
      const p = Math.round(at(ev));
      if (p < 0 || p > limit) return;
      const preview = previewAt(p);
      if (preview) setGuidePreview(preview);
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey, true);
    };
    // Sweep 170: Escape / pointercancel cancel the guide drag like
    // an object drag (seq 967) — the preview drops and nothing
    // commits (a new guide never lands, a moved guide stays put, a
    // guide dragged off-sheet is not removed). Capture phase, so
    // the sheet's own Escape never also fires.
    const onCancel = () => {
      cleanup();
      setGuidePreview(null);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      onCancel();
    };
    const onUp = (ev: PointerEvent) => {
      cleanup();
      setGuidePreview(null);
      const p = at(ev);
      // Past the sheet's edge a dragged guide goes; a guide still being
      // placed was never stored, so it simply never lands (no commit —
      // distinct from removing the last stored guide, which commits
      // `undefined` and clears the guides).
      let final: DrawingGuides | undefined;
      let commit = true;
      if (p < 0 || p > limit) {
        if (from === null) commit = false;
        else final = moveGuide(base, axis, from, null);
      } else final = previewAt(Math.round(p));
      const same = (a: DrawingGuides | undefined, b: DrawingGuides | undefined) =>
        (a?.x ?? []).join() === (b?.x ?? []).join() && (a?.y ?? []).join() === (b?.y ?? []).join();
      if (commit && !same(final, base)) setDrawingGuides(node.id, final);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey, true);
  };

  // Keyboard move/copy/paste on a selected object (seq 415/421): arrows
  // nudge (1 px, Shift 10 px), Cmd/Ctrl+C copies the selection as
  // transfer JSON to the system clipboard, Cmd/Ctrl+V pastes it back —
  // in this project or another, the clipboard being the bridge.
  // One gesture, one transfer (Low#326): a menu accelerator and the
  // keydown path can both fire for a single Cmd/Ctrl+C/V. Sweep 131:
  // the dedup is PER DIRECTION and stamps only when a transfer
  // actually happens — one shared stamp ate a rapid copy-then-paste
  // (the paste landed inside the copy's 300 ms), and stamping before
  // validation meant a copy with nothing selected, or a paste of a
  // clipboard with no drawing payload, blocked the real transfer
  // that followed it.
  const copyAtRef = React.useRef(0);
  const pasteAtRef = React.useRef(0);
  const pasteInFlightRef = React.useRef(false);
  const pasteFromClipboard = () => {
    if (pasteInFlightRef.current) return;
    if (Date.now() - pasteAtRef.current < 300) return;
    // Sweep 132: no async Clipboard API, no paste — and no wedge.
    // The flag used to be set before `navigator.clipboard?.readText()`,
    // whose optional chain short-circuits the WHOLE chain (finally
    // included) when clipboard is undefined, leaving the flag true
    // for the layer's lifetime: paste dead after one attempt. The
    // Promise.resolve() wrap likewise routes a synchronous readText
    // throw into the catch/finally instead of wedging the flag.
    const clipboard = navigator.clipboard;
    if (!clipboard?.readText) return;
    // Sweep 161: capture the tab at paste start; the resolve guard
    // compares against it (a duplicated tab shares node ids).
    const tabIdAtStart = activeTabIdRef.current;
    pasteInFlightRef.current = true;
    // Sweep 159: read behind the shared chain, so a paste issued
    // while a copy/cut write is still pending reads that write's
    // payload, not whatever preceded it. The read joins the chain,
    // so a later write cannot overtake it either.
    const read = clipboardChain.then(() => clipboard.readText());
    clipboardChain = read.then(
      () => undefined,
      () => undefined,
    );
    void read
      .then((text) => {
        // Sweep 160: mirror Cut's guard — a read that resolves after
        // this layer unmounted (or the sheet changed) aborts. Node ids
        // alone do not address the paste: a duplicated tab shares
        // them, so landing by id could paste into the wrong
        // tab/project. Sweep 161: the tab captured at paste start
        // must still be active at resolve.
        if (!aliveRef.current || nodeIdRef.current !== node.id) return;
        if (activeTabIdRef.current !== tabIdAtStart) return;
        const pasted = parseDrawingTransfer(text, newDrawingId);
        if (!pasted?.length) return;
        pasteAtRef.current = Date.now();
        addDrawingObjects(node.id, pasted);
        select(pasted.map((o) => o.id));
      })
      .catch(() => undefined)
      .finally(() => {
        pasteInFlightRef.current = false;
      });
  };
  const pasteRef = React.useRef(pasteFromClipboard);
  pasteRef.current = pasteFromClipboard;
  const aliveRef = React.useRef(true);
  const nodeIdRef = React.useRef(node.id);
  nodeIdRef.current = node.id;
  React.useEffect(() => {
    // Sweep 161: setup resets alive — a StrictMode remount (setup →
    // cleanup → setup on the same instance) must not leave the layer
    // permanently "dead" for the clipboard guards.
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);
  const objectsRef = React.useRef(objects);
  objectsRef.current = objects;

  // Clipboard writes land in the order they were started (sweep
  // 158): each write chains behind the previous one, so a slow Cut
  // write (a permission prompt) cannot resolve after a later Copy
  // and overwrite the clipboard with its stale payload. A sequence
  // token at resolve time could not undo that overwrite — the
  // write itself has to be ordered. The chain is the module-level
  // one above (sweep 159), shared across remounts and paste reads.
  // The copy half of the transfer, shared by the keyboard and the
  // Edit-menu paths (Low#326) so both write the identical payload.
  // onCopied also receives the cut snapshot (sweep 158): each id's
  // object identity and a fingerprint of its content at copy time,
  // so Cut can tell an untouched object from one edited or moved
  // while the write was pending.
  const copySelectionToClipboard = (
    onCopied?: (
      ids: string[],
      snapshot: ReadonlyMap<
        string,
        { object: DrawingObject; fingerprint: string; index: number }
      >,
    ) => void,
    stamp = copyAtRef,
  ) => {
    if (getDrawingSelection().nodeId !== node.id) return;
    const current = objectsRef.current;
    const ids = getDrawingSelection().ids.filter((id) => current.some((o) => o.id === id));
    if (!ids.length) return;
    const now = Date.now();
    if (now - stamp.current < 300) return;
    // Sweep 132, the copy half of the paste wedge: with no async
    // Clipboard API the stamp was kept for a write that never
    // happened, eating retries for 300 ms; a synchronous writeText
    // throw escaped with the stamp kept too.
    const clipboard = navigator.clipboard;
    if (!clipboard?.writeText) return;
    stamp.current = now;
    // Serialize and snapshot now, not when the queued write runs:
    // the payload and the snapshot must describe the same objects,
    // even if an edit lands while this write waits its turn.
    const payload = serializeDrawingTransfer(current, ids);
    // Sweep 159: the snapshot carries each object's z-order index
    // too — identity + fingerprint cannot see a reorder while the
    // write was pending, and Cut must not delete a moved object.
    const snapshot = new Map(
      current.flatMap((o, index) =>
        ids.includes(o.id)
          ? [[o.id, { object: o, fingerprint: JSON.stringify(o), index }] as const]
          : [],
      ),
    );
    const write = clipboardChain.then(() => clipboard.writeText(payload));
    clipboardChain = write.catch(() => undefined);
    void write
      .then(() => onCopied?.(ids, snapshot))
      .catch(() => {
        // The write never landed: un-stamp, so a retry is not eaten
        // by a transfer that didn't happen.
        if (stamp.current === now) stamp.current = 0;
      });
  };
  const copyRef = React.useRef(copySelectionToClipboard);
  copyRef.current = copySelectionToClipboard;
  // Seq 961: Cut is Copy through the same transfer, then delete —
  // only once the clipboard write has landed, so a failed write
  // never loses the objects. One Undo step per object deleted,
  // as Delete already is.
  const cutAtRef = React.useRef(0);
  const cutSelectionToClipboard = () => {
    // Sweep 161: capture the tab at cut start, as paste does — a
    // duplicated tab shares node ids, so the resolve guard needs
    // the tab identity too.
    const tabIdAtStart = activeTabIdRef.current;
    copySelectionToClipboard(
      (ids, snapshot) => {
        // CodeRabbit #463: the write resolves async — only delete if
        // this layer still owns the same sheet (a tab/sheet switch
        // must not delete drawings in another project), and only
        // clear the selection if it is still the cut one.
        if (!aliveRef.current || nodeIdRef.current !== node.id) return;
        if (activeTabIdRef.current !== tabIdAtStart) return;
        if (getDrawingSelection().nodeId !== node.id) return;
        // Sweep 158: delete only ids whose current object is still
        // the snapshot taken at cut time and still selected. An
        // object edited or moved while the write was pending (a
        // permission prompt) is a different object — or the same
        // reference with different content — than the one on the
        // clipboard, so deleting it would lose the edit; leave it.
        const sel = getDrawingSelection().ids;
        // Decide the whole set before deleting any: each deletion
        // shifts the z-order indices the snapshot recorded (sweep
        // 159), so checking as we delete would spare every object
        // after the first.
        const deleted = ids.filter((id) => {
          const snap = snapshot.get(id);
          const index = objectsRef.current.findIndex((o) => o.id === id);
          const currentObject = index >= 0 ? objectsRef.current[index] : undefined;
          if (!snap || !currentObject || !sel.includes(id)) return false;
          if (currentObject !== snap.object) return false;
          if (index !== snap.index) return false;
          return JSON.stringify(currentObject) === snap.fingerprint;
        });
        for (const id of deleted) deleteDrawingObject(node.id, id);
        if (deleted.length) select(sel.filter((id) => !deleted.includes(id)));
      },
      cutAtRef,
    );
  };
  const cutRef = React.useRef(cutSelectionToClipboard);
  cutRef.current = cutSelectionToClipboard;

  // Window-level copy/paste (seq 415): works with no object focused —
  // including onto an empty sheet — but only while this sheet owns the
  // drawing selection, never in a text field, and never twice when the
  // object-level handler below already took the key.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const key = e.key.toLowerCase();
      if (key !== "c" && key !== "v" && key !== "x") return;
      const target = e.target as HTMLElement | null;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target?.isContentEditable) return;
      if (target?.closest?.("[data-drawing-object]")) return;
      if (getDrawingSelection().nodeId !== node.id) return;
      if (key === "c" || key === "x") {
        const current = objectsRef.current;
        const ids = getDrawingSelection().ids.filter((id) => current.some((o) => o.id === id));
        if (!ids.length) return;
        e.preventDefault();
        if (key === "x") cutRef.current();
        else copyRef.current();
      } else {
        e.preventDefault();
        pasteRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [node.id]);

  // Edit-menu Copy/Paste (Low#326): app-menu dispatches these targeted
  // at the active sheet when it owns a drawing selection; only that
  // sheet's layer acts, through the same transfer as the keyboard.
  React.useEffect(() => {
    const targeted = (e: Event) => {
      const nodeId = (e as CustomEvent<{ nodeId?: string }>).detail?.nodeId;
      return !nodeId || nodeId === node.id;
    };
    const onCopy = (e: Event) => targeted(e) && copyRef.current();
    const onCut = (e: Event) => targeted(e) && cutRef.current();
    const onPaste = (e: Event) => targeted(e) && pasteRef.current();
    window.addEventListener("titer:drawing-copy", onCopy);
    window.addEventListener("titer:drawing-cut", onCut);
    window.addEventListener("titer:drawing-paste", onPaste);
    return () => {
      window.removeEventListener("titer:drawing-copy", onCopy);
      window.removeEventListener("titer:drawing-cut", onCut);
      window.removeEventListener("titer:drawing-paste", onPaste);
    };
  }, [node.id]);

  const objectKeys = (e: React.KeyboardEvent, object: DrawingObject) => {
    if (editingId) return;
    const target = e.target as HTMLElement;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && (e.key === "c" || e.key === "C") && selection.size) {
      e.preventDefault();
      // Through the shared copy path (sweep 131): this handler used
      // to write directly, bypassing the one-gesture dedup, so a
      // menu echo of the same Cmd/Ctrl+C wrote twice.
      copySelectionToClipboard();
      return;
    }
    if (mod && (e.key === "x" || e.key === "X") && selection.size) {
      e.preventDefault();
      cutSelectionToClipboard();
      return;
    }
    if (mod && (e.key === "v" || e.key === "V")) {
      e.preventDefault();
      pasteFromClipboard();
      return;
    }
    const step = e.shiftKey ? 10 : 1;
    const delta =
      e.key === "ArrowLeft"
        ? { dx: -step, dy: 0 }
        : e.key === "ArrowRight"
          ? { dx: step, dy: 0 }
          : e.key === "ArrowUp"
            ? { dx: 0, dy: -step }
            : e.key === "ArrowDown"
              ? { dx: 0, dy: step }
              : null;
    if (!delta) return;
    e.preventDefault();
    e.stopPropagation();
    const ids = selection.has(object.id) ? [...selection] : [object.id];
    for (const [id, patch] of nudgePatches(objects, ids, delta.dx, delta.dy))
      updateDrawingObject(node.id, id, patch);
  };

  // The corner resize from the keyboard, for the focusable slider handle
  // below: Left/Right step the width and Up/Down the height (Down grows,
  // like dragging the corner down), Shift for 1 px — the same 8 px floor
  // and no ceiling a pointer resize keeps, one axis at a time so the
  // other dimension is untouched. Home takes the width (the slider's
  // value) to that floor; there is no End, as the size is unbounded.
  const resizeByKey = (e: React.KeyboardEvent, object: DrawingObject) => {
    const step = e.shiftKey ? 1 : 10;
    const patch: { width?: number; height?: number } | null =
      e.key === "ArrowRight"
        ? { width: Math.max(8, Math.round(object.width) + step) }
        : e.key === "ArrowLeft"
          ? { width: Math.max(8, Math.round(object.width) - step) }
          : e.key === "ArrowDown"
            ? { height: Math.max(8, Math.round(object.height) + step) }
            : e.key === "ArrowUp"
              ? { height: Math.max(8, Math.round(object.height) - step) }
              : e.key === "Home"
                ? { width: 8 }
                : null;
    if (!patch) return;
    e.preventDefault();
    e.stopPropagation();
    // Already at the floor: no patch, so no empty undo step.
    if (patch.width === Math.round(object.width) || patch.height === Math.round(object.height)) return;
    updateDrawingObject(node.id, object.id, patch);
  };

  const commitText = (object: DrawingObject) => {
    setEditingId(null);
    if (editText !== (object.text ?? "")) updateDrawingObject(node.id, object.id, { text: editText });
  };

  const single = selection.size === 1 ? objects.find((o) => selection.has(o.id)) : undefined;

  return (
    <div
      ref={layerRef}
      role="presentation"
      data-drawing-layer={node.id}
      className={cn("absolute inset-0 z-10", marqueeMode ? "pointer-events-auto" : "pointer-events-none")}
      onPointerDown={startMarquee}
    >
      {objects.map((object) => {
        const off = drag && drag.ids.includes(object.id) ? drag : null;
        const x = object.x + (off ? off.dx / zoom : 0);
        const y = object.y + (off ? off.dy / zoom : 0);
        const width = Math.max(8, object.width + (off ? off.dw / zoom : 0));
        const height = Math.max(8, object.height + (off ? off.dh / zoom : 0));
        const selected = selection.has(object.id);
        const editing = editingId === object.id;
        return (
          <div
            key={object.id}
            data-drawing-object={object.id}
            role="button"
            aria-label={`${object.kind} object${selected ? ", selected" : ""}${object.locked ? ", locked" : ""}`}
            title={object.locked ? "Locked — unlock to move, resize or rotate it" : undefined}
            tabIndex={0}
            className={cn("pointer-events-auto absolute", selected && "z-10 outline-2 outline-accent")}
            style={{
              left: x,
              top: y,
              width,
              height,
              // Rotation (seq 417) turns the object about its centre,
              // as every export renders it.
              transform: normalizeRotationDeg(object.rotation) ? `rotate(${normalizeRotationDeg(object.rotation)}deg)` : undefined,
            }}
            onClick={(e) => {
              e.stopPropagation();
              selectObject(object, e.metaKey || e.shiftKey);
            }}
            onKeyDown={(e) => {
              if (editing) return;
              objectKeys(e, object);
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                selectObject(object, e.metaKey || e.shiftKey);
              } else if ((e.key === "Delete" || e.key === "Backspace") && selection.size) {
                e.preventDefault();
                for (const id of selection) deleteDrawingObject(node.id, id);
                select([]);
              }
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (object.kind === "text") {
                setEditingId(object.id);
                setEditText(object.text ?? "");
              }
            }}
            onPointerDown={(e) => {
              if (editing || e.button !== 0) return;
              // Focus now (the drag's preventDefault would suppress the
              // click focus): arrow-key nudges need the object focused.
              e.currentTarget.focus();
              startDrag(e, object, false);
            }}
          >
            {object.kind === "text" ? (
              editing ? (
                <textarea
                  autoFocus
                  value={editText}
                  aria-label="Object text"
                  className="h-full w-full resize-none overflow-hidden bg-white/90 p-1 outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  style={{ fontSize: object.fontSize ?? 14, color: object.color ?? "#000000", textAlign: object.textAlign ?? "left" }}
                  onChange={(e) => setEditText(e.target.value)}
                  onBlur={() => commitText(object)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setEditingId(null);
                      setEditText(object.text ?? "");
                    }
                    e.stopPropagation();
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                />
              ) : (
                <div
                  className="h-full w-full overflow-hidden whitespace-pre-wrap break-words"
                  style={{ fontSize: object.fontSize ?? 14, color: object.color ?? "#000000", textAlign: object.textAlign ?? "left" }}
                >
                  {object.text ?? ""}
                </div>
              )
            ) : object.kind === "picture" ? (
              // A cropped picture (seq 425) shows exactly its crop
              // region, stretched to the box as the export draws it; a
              // border (strokeWidth + color) outlines the box.
              object.crop ? (
                <div
                  className="relative h-full w-full overflow-hidden"
                  style={
                    object.strokeWidth !== undefined
                      ? { border: `${object.strokeWidth}px solid ${object.color ?? "#000000"}` }
                      : undefined
                  }
                >
                  <img
                    src={object.src}
                    alt=""
                    draggable={false}
                    className="absolute max-w-none"
                    style={{
                      width: `${100 / object.crop.width}%`,
                      height: `${100 / object.crop.height}%`,
                      left: `${(-object.crop.left / object.crop.width) * 100}%`,
                      top: `${(-object.crop.top / object.crop.height) * 100}%`,
                    }}
                  />
                </div>
              ) : (
                <img
                  src={object.src}
                  alt=""
                  draggable={false}
                  className="h-full w-full object-fill"
                  style={
                    object.strokeWidth !== undefined
                      ? { border: `${object.strokeWidth}px solid ${object.color ?? "#000000"}` }
                      : undefined
                  }
                />
              )
            ) : object.kind === "line" || object.kind === "arrow" ? (
              <svg width={width} height={height} className="h-full w-full">
                <defs>
                  <marker id={`arrow-${object.id}`} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                    <path d="M0,0 L8,4 L0,8 z" fill={object.color ?? "#000000"} />
                  </marker>
                </defs>
                <line
                  x1={2}
                  y1={object.flip ? 2 : height - 2}
                  x2={width - 2}
                  y2={object.flip ? height - 2 : 2}
                  stroke={object.color ?? "#000000"}
                  strokeWidth={object.strokeWidth ?? 1.5}
                  markerEnd={object.kind === "arrow" ? `url(#arrow-${object.id})` : undefined}
                />
              </svg>
            ) : (
              <div
                className="h-full w-full"
                style={{
                  border: `${object.strokeWidth ?? 1.5}px solid ${object.color ?? "#000000"}`,
                  background: object.fill && object.fill !== "none" ? object.fill : "transparent",
                  borderRadius: object.kind === "ellipse" ? "50%" : 0,
                }}
              />
            )}
            {selected && selection.size === 1 && !object.locked && (
              // No stated max: a pointer resize has no ceiling, so one
              // would be a lie once the object grew past it.
              // The min is the resize floor both paths keep.
              <span
                role="slider"
                tabIndex={0}
                aria-label="Resize object"
                aria-valuenow={Math.round(object.width)}
                aria-valuemin={8}
                aria-valuetext={`${Math.round(object.width)} × ${Math.round(object.height)} pixels`}
                title="Drag to resize, or use the arrow keys"
                className="absolute -right-1.5 -bottom-1.5 size-3 cursor-nwse-resize rounded-full border border-white bg-accent"
                onPointerDown={(e) => startDrag(e, object, true)}
                onKeyDown={(e) => resizeByKey(e, object)}
              />
            )}
          </div>
        );
      })}
      {/* Rulers and guides (seq 420): strips along the top/left edges;
          press-drag on a ruler places a guide, drag a guide line to
          move it, drag it off the sheet to remove it. Guides persist
          on the node, and their lines always show while they exist, so
          an active snap target is never invisible. */}
      {showRulers && (
        <>
          <div
            role="presentation"
            aria-label="Horizontal ruler — drag to add a vertical guide"
            className="pointer-events-auto absolute top-0 left-0 z-20 h-3.5 w-full cursor-row-resize border-b border-neutral-300 bg-white/70"
            style={{
              backgroundImage:
                "repeating-linear-gradient(to right, rgba(0,0,0,0.35) 0 1px, transparent 1px 50px), repeating-linear-gradient(to right, rgba(0,0,0,0.15) 0 1px, transparent 1px 10px)",
            }}
            onPointerDown={(e) => startGuideDrag(e, "x", null)}
          />
          <div
            role="presentation"
            aria-label="Vertical ruler — drag to add a horizontal guide"
            className="pointer-events-auto absolute top-0 left-0 z-20 h-full w-3.5 cursor-col-resize border-r border-neutral-300 bg-white/70"
            style={{
              backgroundImage:
                "repeating-linear-gradient(to bottom, rgba(0,0,0,0.35) 0 1px, transparent 1px 50px), repeating-linear-gradient(to bottom, rgba(0,0,0,0.15) 0 1px, transparent 1px 10px)",
            }}
            onPointerDown={(e) => startGuideDrag(e, "y", null)}
          />
        </>
      )}
      {(guidePreview ?? guides)?.x.map((g) => (
        <div
          key={`gx${g}`}
          role="presentation"
          aria-label={`Vertical guide at ${g} pixels — drag to move`}
          className="pointer-events-auto absolute top-0 bottom-0 z-20 w-px cursor-ew-resize bg-accent/80"
          style={{ left: g }}
          onPointerDown={(e) => startGuideDrag(e, "x", g)}
        />
      ))}
      {(guidePreview ?? guides)?.y.map((g) => (
        <div
          key={`gy${g}`}
          role="presentation"
          aria-label={`Horizontal guide at ${g} pixels — drag to move`}
          className="pointer-events-auto absolute left-0 right-0 z-20 h-px cursor-ns-resize bg-accent/80"
          style={{ top: g }}
          onPointerDown={(e) => startGuideDrag(e, "y", g)}
        />
      ))}
      {marquee && (
        <div
          className="absolute z-20 border border-accent bg-accent/10"
          style={{
            left: Math.min(marquee.x, marquee.x + marquee.width),
            top: Math.min(marquee.y, marquee.y + marquee.height),
            width: Math.abs(marquee.width),
            height: Math.abs(marquee.height),
          }}
        />
      )}
      {/* Sheet toolbar (seq 420): rulers visibility (screen-only) and
          the snap toggle (persisted on the node). */}
      <div
        className="pointer-events-auto absolute top-1 right-1 z-30 flex items-center gap-3 rounded border border-neutral-300 bg-white/90 px-2 py-1 text-xs shadow-sm"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <label className="flex cursor-pointer items-center gap-1">
          <input
            type="checkbox"
            checked={marqueeMode}
            aria-label="Marquee select mode"
            onChange={(e) => setMarqueeMode(e.target.checked)}
          />{" "}
          Marquee
        </label>
        <label className="flex cursor-pointer items-center gap-1">
          <input type="checkbox" checked={showRulers} onChange={(e) => setShowRulers(e.target.checked)} /> Rulers
        </label>
        <label className="flex cursor-pointer items-center gap-1">
          <input
            type="checkbox"
            checked={snapOn}
            aria-label="Snap to guides and objects"
            onChange={(e) => setDrawingSnap(node.id, e.target.checked)}
          />{" "}
          Snap
        </label>
      </div>
      {/* Numeric placement (seq 416/417/425): exact X/Y/W/H and rotation
          for the one selected object, plus a picture's crop and border.
          Locked objects show the values disabled — unlock to change. */}
      {single && (
        <div
          className="pointer-events-auto absolute top-9 right-1 z-30 w-48 space-y-1 rounded border border-neutral-300 bg-white/95 p-2 text-xs shadow-sm"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between">
            <span className="font-medium capitalize">{single.kind} object</span>
            <label className="flex cursor-pointer items-center gap-1">
              <input
                type="checkbox"
                checked={single.locked === true}
                aria-label="Lock object"
                onChange={(e) => updateDrawingObject(node.id, single.id, { locked: e.target.checked })}
              />{" "}
              Locked
            </label>
          </div>
          <PlacementField
            label="X (px)"
            value={Math.round(single.x)}
            disabled={single.locked}
            onCommit={(v) => updateDrawingObject(node.id, single.id, clampPlacementPatch({ x: v }))}
          />
          <PlacementField
            label="Y (px)"
            value={Math.round(single.y)}
            disabled={single.locked}
            onCommit={(v) => updateDrawingObject(node.id, single.id, clampPlacementPatch({ y: v }))}
          />
          <PlacementField
            label="Width (px)"
            value={Math.round(single.width)}
            disabled={single.locked}
            onCommit={(v) => updateDrawingObject(node.id, single.id, clampPlacementPatch({ width: v }))}
          />
          <PlacementField
            label="Height (px)"
            value={Math.round(single.height)}
            disabled={single.locked}
            onCommit={(v) => updateDrawingObject(node.id, single.id, clampPlacementPatch({ height: v }))}
          />
          <PlacementField
            label="Rotation (°)"
            value={Math.round(normalizeRotationDeg(single.rotation) * 10) / 10}
            disabled={single.locked}
            onCommit={(v) => updateDrawingObject(node.id, single.id, { rotation: v })}
          />
          {single.kind === "text" && (
            <label className="flex items-center justify-between gap-2">
              <span>Text align</span>
              <select
                aria-label="Text alignment"
                className="rounded border border-neutral-300 px-1 py-0.5"
                value={single.textAlign ?? "left"}
                onChange={(e) =>
                  updateDrawingObject(node.id, single.id, {
                    textAlign: e.target.value === "left" ? undefined : (e.target.value as "center" | "right"),
                  })
                }
              >
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
            </label>
          )}
          {single.kind === "picture" && (
            <>
              <PlacementField
                label="Border (px)"
                value={single.strokeWidth ?? 0}
                onCommit={(v) => updateDrawingObject(node.id, single.id, { strokeWidth: v > 0 ? v : undefined })}
              />
              {(
                [
                  ["Crop left (%)", (o: DrawingObject) => Math.round((o.crop?.left ?? 0) * 100)],
                  ["Crop top (%)", (o: DrawingObject) => Math.round((o.crop?.top ?? 0) * 100)],
                  [
                    "Crop right (%)",
                    (o: DrawingObject) => Math.round((1 - (o.crop?.left ?? 0) - (o.crop?.width ?? 1)) * 100),
                  ],
                  [
                    "Crop bottom (%)",
                    (o: DrawingObject) => Math.round((1 - (o.crop?.top ?? 0) - (o.crop?.height ?? 1)) * 100),
                  ],
                ] as [string, (o: DrawingObject) => number][]
              ).map(([label, get]) => (
                <PlacementField
                  key={label}
                  label={label}
                  value={get(single)}
                  onCommit={(v) => {
                    const c = single.crop ?? { left: 0, top: 0, width: 1, height: 1 };
                    const pct = Math.min(100, Math.max(0, v)) / 100;
                    const next =
                      label === "Crop left (%)"
                        ? { ...c, left: pct, width: Math.max(0.01, 1 - pct - (1 - c.left - c.width)) }
                        : label === "Crop top (%)"
                          ? { ...c, top: pct, height: Math.max(0.01, 1 - pct - (1 - c.top - c.height)) }
                          : label === "Crop right (%)"
                            ? { ...c, width: Math.max(0.01, 1 - c.left - pct) }
                            : { ...c, height: Math.max(0.01, 1 - c.top - pct) };
                    updateDrawingObject(node.id, single.id, { crop: next });
                  }}
                />
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
