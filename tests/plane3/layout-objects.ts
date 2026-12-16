/// <reference types="node" />
// Lane G — layout objects on graph/figure sheets (seq 415–421, 425).
//
// Interpreted scope (seq texts are not in the repo): the free
// DrawingObject layer (seq 238) gains numeric placement (416), centre
// rotation (417), align/distribute/lock (419), rulers/guides/snap
// (420), marquee + keyboard nudge + Shift-constrained drag (421),
// system-clipboard cross-project copy/paste with fresh ids (415), and
// picture crop + border with embedded-byte import (425). Every export
// surface honours rotation/crop/border except graph Plotly pictures,
// which cannot rotate or crop there (documented in the exporter).
//
// Run: node --import tsx tests/plane3/layout-objects.ts

import { deepStrictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  alignObjects,
  clampPlacementPatch,
  constrainToAxis,
  cropSourceRect,
  distributeObjects,
  lockPatches,
  moveGuide,
  normalizeCrop,
  normalizeGuides,
  normalizeRotationDeg,
  nudgePatches,
  objectsInMarquee,
  parseDrawingTransfer,
  rotatePoint,
  rotatedCorners,
  serializeDrawingTransfer,
  snapPosition,
  storedRotation,
  withGuide,
} from "../../src/lib/layout-objects";
import { drawingObjectsSvg, withDrawingObjects } from "../../src/lib/drawing-object-export";
import { parseProjectFile, serializeProjectFile, type ProjectFilePayload } from "../../src/lib/project-file";
import { executeJob, type JobDeps } from "../../src/store/mcp-dispatch";
import { makeInitialState, reducer, type Action } from "../../src/store/use-project-store";
import { newGraphOptions } from "../../src/views/graphs";
import type { DrawingObject, ProjectNode, TableData } from "../../src/store/types";

let failures = 0;
let checks = 0;
function check(name: string, cond: boolean, detail = ""): void {
  checks++;
  if (cond) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}
const eq = (name: string, actual: unknown, expected: unknown) =>
  check(name, JSON.stringify(actual) === JSON.stringify(expected), `${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`);
const near = (name: string, actual: number, expected: number) =>
  check(name, Math.abs(actual - expected) < 1e-9, `${actual} !== ${expected}`);

const obj = (patch: Partial<DrawingObject> & { id: string }): DrawingObject => ({
  kind: "rect",
  x: 0,
  y: 0,
  width: 100,
  height: 50,
  ...patch,
});

// ── 417 rotation ─────────────────────────────────────────────────────────

eq("417 rotation normalizes into [0,360)", [normalizeRotationDeg(370), normalizeRotationDeg(-90), normalizeRotationDeg(360), normalizeRotationDeg("x"), normalizeRotationDeg(undefined)], [10, 270, 0, 0, 0]);
eq("417 stored rotation omits a full turn", [storedRotation(360), storedRotation(45)], [undefined, 45]);
{
  const p = rotatePoint({ x: 60, y: 25 }, { x: 50, y: 25 }, 90);
  near("417 clockwise 90° sends the right neighbour below the centre (x)", p.x, 50);
  near("417 clockwise 90° sends the right neighbour below the centre (y)", p.y, 35);
  const corners = rotatedCorners(obj({ id: "r", x: 0, y: 0, width: 100, height: 50, rotation: 180 }));
  near("417 rotated corners 180° (x of TL)", corners[0].x, 100);
  near("417 rotated corners 180° (y of TL)", corners[0].y, 50);
  eq("417 unrotated corners are the box", rotatedCorners(obj({ id: "r" })).map((c) => [c.x, c.y]), [[0, 0], [100, 0], [100, 50], [0, 50]]);
}

// ── 419 align / distribute / lock ────────────────────────────────────────

{
  const objects = [
    obj({ id: "a", x: 50, y: 10 }),
    obj({ id: "b", x: 80, y: 30, width: 40 }),
    obj({ id: "locked", x: 0, y: 0, locked: true }),
  ];
  const left = alignObjects(objects, ["a", "b", "locked"], "left");
  eq("419 align-left uses the movable box, locked untouched", [left.get("a"), left.get("b"), left.has("locked")], [undefined, { x: 50 }, false]);
  const pair = [obj({ id: "a", x: 0, width: 100 }), obj({ id: "b", x: 200, width: 100 })];
  const center = alignObjects(pair, ["a", "b"], "center");
  eq("419 align-center centres both on the box centre", [center.get("a"), center.get("b")], [{ x: 100 }, { x: 100 }]);
  const top = alignObjects(objects, ["a", "b"], "top");
  eq("419 align-top", top.get("b"), { y: 10 });
  eq("419 align needs two movable", alignObjects(objects, ["a", "locked"], "left").size, 0);
}
{
  const objects = [obj({ id: "a", x: 0, width: 10 }), obj({ id: "b", x: 50, width: 10 }), obj({ id: "c", x: 120, width: 10 })];
  const d = distributeObjects(objects, ["a", "b", "c"], "horizontal");
  eq("419 distribute equalizes gaps, ends stay", [d.get("a"), d.get("b"), d.get("c")], [undefined, { x: 60 }, undefined]);
  eq("419 distribute needs three movable", distributeObjects(objects, ["a", "b"], "horizontal").size, 0);
  const locks = lockPatches(objects, ["a", "b"], true);
  eq("419 lock patches", [locks.get("a"), locks.get("c")], [{ locked: true }, undefined]);
}

// ── 421 nudge / marquee / constrained drag ───────────────────────────────

{
  const objects = [obj({ id: "a", x: 5, y: 5, width: 20, height: 20 }), obj({ id: "b", x: 50, y: 50, width: 20, height: 20, locked: true })];
  const n = nudgePatches(objects, ["a", "b"], -10, 3);
  eq("421 nudge clamps at 0 and skips locked", [n.get("a"), n.has("b")], [{ x: 0, y: 8 }, false]);
  eq("421 marquee overlap", objectsInMarquee(objects, { x: 0, y: 0, width: 20, height: 20 }), ["a"]);
  eq("421 marquee negative rect normalized", objectsInMarquee(objects, { x: 60, y: 60, width: -30, height: -30 }), ["b"]);
  eq("421 marquee includes locked (selectable)", objectsInMarquee(objects, { x: 40, y: 40, width: 20, height: 20 }), ["b"]);
  eq("421 constrained drag keeps dominant axis", [constrainToAxis(30, 10), constrainToAxis(10, 30), constrainToAxis(10, 10)], [{ dx: 30, dy: 0 }, { dx: 0, dy: 30 }, { dx: 10, dy: 0 }]);
}

// ── 420 guides / snap ────────────────────────────────────────────────────

eq("420 guides sanitize sort dedupe", normalizeGuides({ x: [50, 10, 50, -5, "x", NaN], y: [] }), { x: [10, 50], y: [] });
eq("420 no guides reads undefined", normalizeGuides({ x: [], y: [] }), undefined);
eq("420 withGuide inserts sorted", withGuide({ x: [10], y: [] }, "x", 30), { x: [10, 30], y: [] });
eq("420 moveGuide replaces", moveGuide({ x: [10, 30], y: [] }, "x", 10, 15), { x: [15, 30], y: [] });
eq("420 moveGuide null removes", moveGuide({ x: [10, 30], y: [] }, "x", 10, null), { x: [30], y: [] });
{
  const snapped = snapPosition(96, 10, 100, 50, { x: [100], y: [] }, []);
  eq("420 snap to a guide within threshold", [snapped.x, snapped.snappedX], [100, 100]);
  const far = snapPosition(80, 10, 100, 50, { x: [100], y: [] }, []);
  eq("420 no snap beyond threshold", [far.x, far.snappedX], [80, undefined]);
  const toOther = snapPosition(196, 10, 100, 50, undefined, [obj({ id: "o", x: 100, y: 0, width: 100, height: 10 })]);
  eq("420 snap to another object's edge", [toOther.x, toOther.snappedX], [200, 200]);
}

// ── 416 placement clamp ──────────────────────────────────────────────────

eq("416 placement patch clamps", clampPlacementPatch({ x: -5, y: 3.5, width: 2, height: NaN }), { x: 0, y: 3.5, width: 8 });

// ── 415 cross-project transfer ───────────────────────────────────────────

{
  const src = [
    obj({ id: "keep1", kind: "text", x: 10, y: 20, text: "Hi", rotation: 370, groupId: "g1" }),
    obj({ id: "keep2", kind: "rect", x: 30, y: 40, groupId: "g1", locked: true }),
    obj({ id: "pic", kind: "picture", x: 5, y: 5, src: "data:image/png;base64,AAAA", crop: { left: 0.1, top: 0, width: 0.5, height: 1 }, strokeWidth: 3, color: "#ff0000" }),
    obj({ id: "skip", kind: "rect", x: 0, y: 0 }),
  ];
  const wire = serializeDrawingTransfer(src, ["keep1", "keep2", "pic"]);
  let n = 0;
  const pasted = parseDrawingTransfer(wire, () => `fresh${++n}`)!;
  eq("415 transfer carries only the picked objects", pasted.map((o) => o.kind), ["text", "rect", "picture"]);
  check("415 paste gets fresh ids, no source id survives", pasted.every((o) => !["keep1", "keep2", "pic"].includes(o.id)));
  check("415 pasted group stays grouped under a remapped id", pasted[0].groupId !== undefined && pasted[0].groupId === pasted[1].groupId && pasted[0].groupId !== "g1", JSON.stringify(pasted.map((o) => o.groupId)));
  eq("415 rotation normalizes on paste", pasted[0].rotation, 10);
  eq("415 lock survives paste", pasted[1].locked, true);
  eq("415 picture bytes travel embedded (self-contained)", pasted[2].src, "data:image/png;base64,AAAA");
  eq("415 picture crop and border survive paste", [pasted[2].crop, pasted[2].strokeWidth], [{ left: 0.1, top: 0, width: 0.5, height: 1 }, 3]);
  eq("415 non-transfer text is not a paste", parseDrawingTransfer("hello", () => "x"), null);
  const junk = parseDrawingTransfer(
    JSON.stringify({
      marker: "titer-drawing-objects",
      version: 1,
      objects: [
        { id: "a", kind: "nope", x: 0, y: 0, width: 10, height: 10 },
        { id: "b", kind: "picture", x: 0, y: 0, width: 10, height: 10 },
        { id: "c", kind: "rect", x: 0, y: 0, width: 0, height: 10 },
        { id: "d", kind: "rect", x: -5, y: 0, width: 10, height: 10, evil: true },
      ],
    }),
    () => "only",
  )!;
  eq("415 invalid entries drop, known fields only", junk.map((o) => [o.kind, o.x, "evil" in o]), [["rect", 0, false]]);
}

// ── 425 crop ─────────────────────────────────────────────────────────────

eq("425 full-frame crop is no crop", normalizeCrop({ left: 0, top: 0, width: 1, height: 1 }), undefined);
eq("425 crop clamps inside the source", normalizeCrop({ left: -1, top: 0.5, width: 5, height: 5 }), { left: 0, top: 0.5, width: 1, height: 0.5 });
eq("425 unusable crop is no crop", normalizeCrop("x"), undefined);
eq("425 crop source rect", cropSourceRect({ left: 0.25, top: 0.5, width: 0.5, height: 0.5 }, 400, 200), { sx: 100, sy: 100, sw: 200, sh: 100 });
eq("425 no-crop source rect is whole", cropSourceRect(undefined, 400, 200), { sx: 0, sy: 0, sw: 400, sh: 200 });

// ── Store: reducer placement, lock, guides, paste ────────────────────────

const XY: TableData = { columns: ["Title", "X", "Y1"], rows: [["r1", "1", "10"]] };
function stateWithGraph() {
  let s = makeInitialState();
  const t1 = s.rootOrder[0];
  s = reducer(s, {
    type: "create",
    node: { id: "g1", type: "graph", name: "Plot", parentId: t1, graphType: "xy-scatter", graphOptions: newGraphOptions("xy-scatter") },
  });
  return s;
}
{
  let s = stateWithGraph();
  s = reducer(s, { type: "addDrawingObject", nodeId: "g1", object: obj({ id: "o1", x: 100, y: 10 }) });
  s = reducer(s, { type: "addDrawingObject", nodeId: "g1", object: obj({ id: "o2", x: 200, y: 10, width: 100 }) });
  s = reducer(s, { type: "arrangeDrawingObjects", nodeId: "g1", op: "align-center", objectIds: ["o1", "o2"] });
  eq("419 reducer align-center", s.nodes.g1.drawingObjects?.map((o) => o.x), [150, 150]);
  s = reducer(s, { type: "arrangeDrawingObjects", nodeId: "g1", op: "lock", objectIds: ["o1"] });
  eq("419 reducer lock", s.nodes.g1.drawingObjects?.[0].locked, true);
  const lockedState = s;
  s = reducer(s, { type: "updateDrawingObject", nodeId: "g1", objectId: "o1", patch: { x: 999 } });
  check("419 locked object refuses a move patch (same state)", s === lockedState);
  s = reducer(s, { type: "updateDrawingObject", nodeId: "g1", objectId: "o1", patch: { text: "still editable" } });
  eq("419 locked object still takes non-placement edits", s.nodes.g1.drawingObjects?.[0].text, "still editable");
  s = reducer(s, { type: "arrangeDrawingObjects", nodeId: "g1", op: "unlock", objectIds: ["o1"] });
  eq("419 reducer unlock omits the field", s.nodes.g1.drawingObjects?.[0].locked, undefined);
  s = reducer(s, { type: "updateDrawingObject", nodeId: "g1", objectId: "o1", patch: { rotation: 450 } });
  eq("417 reducer normalizes rotation", s.nodes.g1.drawingObjects?.[0].rotation, 90);
  s = reducer(s, { type: "updateDrawingObject", nodeId: "g1", objectId: "o1", patch: { rotation: 360 } });
  eq("417 reducer clears a full-turn rotation", s.nodes.g1.drawingObjects?.[0].rotation, undefined);
  s = reducer(s, { type: "updateDrawingObject", nodeId: "g1", objectId: "o1", patch: { x: -50, width: 1 } });
  eq("416 reducer clamps typed placement", [s.nodes.g1.drawingObjects?.[0].x, s.nodes.g1.drawingObjects?.[0].width], [0, 8]);
  s = reducer(s, { type: "addDrawingObjects", nodeId: "g1", objects: [obj({ id: "o2", x: 1 }), obj({ id: "o3", x: 2 })] });
  eq("415 paste skips id collisions, lands once", s.nodes.g1.drawingObjects?.map((o) => o.id), ["o1", "o2", "o3"]);
  s = reducer(s, { type: "setDrawingGuides", nodeId: "g1", guides: { x: [30, 10], y: [] } });
  eq("420 reducer sanitizes guides", s.nodes.g1.drawingGuides, { x: [10, 30], y: [] });
  s = reducer(s, { type: "setDrawingSnap", nodeId: "g1", snap: false });
  eq("420 reducer stores snap off", s.nodes.g1.drawingSnap, false);
  s = reducer(s, { type: "setDrawingSnap", nodeId: "g1", snap: true });
  eq("420 reducer snap on omits the field", s.nodes.g1.drawingSnap, undefined);
  s = reducer(s, { type: "setDrawingGuides", nodeId: "g1", guides: undefined });
  eq("420 reducer clears guides", s.nodes.g1.drawingGuides, undefined);
}

// ── Export honours placement ─────────────────────────────────────────────

{
  const place = { scale: 1, offsetX: 0, offsetY: 0, fontFamily: "Arial" };
  const svg = drawingObjectsSvg(
    [
      obj({ id: "r1", kind: "rect", x: 10, y: 10, width: 100, height: 50, rotation: 30 }),
      obj({ id: "p1", kind: "picture", x: 0, y: 100, width: 200, height: 100, src: "data:image/png;base64,AAAA", crop: { left: 0.5, top: 0, width: 0.5, height: 1 }, strokeWidth: 2, color: "#00ff00" }),
      obj({ id: "t1", kind: "text", x: 0, y: 220, text: "Hi", rotation: 45 }),
    ],
    place,
  );
  check("417 figure SVG rotates about the centre", svg.includes(`rotate(30 ${10 + 50} ${10 + 25})`), svg.slice(0, 200));
  check("425 figure SVG clips a cropped picture to its box", svg.includes("clipPath") && svg.includes('x="-200"'), svg.slice(0, 400));
  check("425 figure SVG draws the picture border", svg.includes('stroke="#00ff00"') && svg.includes('stroke-width="2"'));
  check("417 figure SVG rotates text too", svg.includes("rotate(45"));

  const sheet = { width: 400, height: 300 };
  const plain = withDrawingObjects({}, { objects: [obj({ id: "r", kind: "rect", x: 0, y: 0, width: 100, height: 50 })], sheet }, sheet) as { shapes?: Record<string, unknown>[] };
  eq("417 unrotated graph export is unchanged (axis-aligned rect, no extras)", [plain.shapes?.[0].type, "textangle" in plain.shapes![0]], ["rect", false]);
  const rotated = withDrawingObjects(
    {},
    {
      objects: [
        obj({ id: "r", kind: "rect", x: 0, y: 0, width: 100, height: 50, rotation: 90 }),
        obj({ id: "t", kind: "text", x: 0, y: 0, text: "Hi", rotation: 30 }),
        obj({ id: "l", kind: "line", x: 0, y: 0, width: 100, height: 0, rotation: 90 }),
        obj({ id: "p", kind: "picture", x: 0, y: 0, width: 10, height: 10, src: "data:image/png;base64,AAAA", strokeWidth: 2 }),
      ],
      sheet,
    },
    sheet,
  ) as { shapes?: Record<string, unknown>[]; annotations?: Record<string, unknown>[]; images?: Record<string, unknown>[] };
  const rectShape = rotated.shapes?.find((s) => s.name === "drawing-object:r");
  eq("417 rotated rect exports as an exact-corner path", rectShape?.type, "path");
  check("417 rotated rect path is closed", typeof rectShape?.path === "string" && (rectShape.path as string).endsWith("Z") && (rectShape.path as string).startsWith("M"));
  const textAnn = rotated.annotations?.find((a) => a.name === "drawing-object:t");
  // Plotly applies textangle directly as a clockwise SVG rotate (bundled
  // 4.1.2, headless-verified), matching the sheet's CSS rotation: the
  // angle passes through. (This pin required the negated sign until the
  // Low#328 fix; it pinned the bug.)
  eq("417 text exports its rotation as textangle", textAnn?.textangle, 30);
  const lineShape = rotated.shapes?.find((s) => s.name === "drawing-object:l") as { x0?: number; y0?: number; x1?: number; y1?: number };
  // Line box 0,0 100x0 rotated 90° about (50,0): tail (2,2)->(48,-48)?? sheet px: dx=-48,dy=2 -> rot90 cw: x=50-2=48? computed in test run; pin the shape exists with rotated ends differing from unrotated.
  check("417 rotated line endpoints move", lineShape !== undefined && typeof lineShape.x0 === "number" && Math.abs((lineShape.x0 ?? 0) - 2 / 400) > 0.01, JSON.stringify(lineShape));
  check("425 graph picture border exports as an overlay rect", rotated.shapes?.some((s) => s.name === "drawing-object:p:border") === true);
  check("425 graph picture itself is never dropped", rotated.images?.length === 1);
}

// ── .hlx round-trip ──────────────────────────────────────────────────────

{
  const tableNode: ProjectNode = { id: "t1", type: "table", name: "Doses", parentId: null, tableType: "xy", data: XY };
  const graphNode: ProjectNode = {
    id: "g1",
    type: "graph",
    name: "Plot",
    parentId: "t1",
    graphType: "xy-scatter",
    graphOptions: newGraphOptions("xy-scatter"),
    drawingObjects: [
      obj({ id: "o1", kind: "picture", x: 10, y: 10, width: 100, height: 50, src: "data:image/png;base64,AAAA", rotation: 90, locked: true, crop: { left: 0.1, top: 0.2, width: 0.5, height: 0.5 }, strokeWidth: 4, color: "#123456" }),
      obj({ id: "o2", kind: "text", x: 0, y: 0, text: "Hi" }),
    ],
    drawingGuides: { x: [10, 50], y: [20] },
    drawingSnap: false,
  };
  const payload: ProjectFilePayload = { nodes: { t1: tableNode, g1: graphNode }, rootOrder: ["t1"], childOrder: { t1: ["g1"] }, activeNodeId: "g1" };
  const read = (text: string) => {
    const r = parseProjectFile(JSON.parse(text));
    if ("error" in r) throw new Error(r.error);
    return r;
  };
  const once = read(serializeProjectFile(payload));
  const back = once.project.nodes.g1;
  eq("hlx rotation/lock/crop/stroke round-trip", [back.drawingObjects?.[0].rotation, back.drawingObjects?.[0].locked, back.drawingObjects?.[0].crop, back.drawingObjects?.[0].strokeWidth], [90, true, { left: 0.1, top: 0.2, width: 0.5, height: 0.5 }, 4]);
  eq("hlx guides and snap-off round-trip", [back.drawingGuides, back.drawingSnap], [{ x: [10, 50], y: [20] }, false]);
  const twice = read(serializeProjectFile(once.project));
  deepStrictEqual(twice.project.nodes, once.project.nodes, "second save is identical");

  // A hand-edited file with out-of-range placement is repaired on read.
  const raw = JSON.parse(serializeProjectFile(payload));
  raw.project.nodes.g1.drawingObjects[0].rotation = 370;
  raw.project.nodes.g1.drawingObjects[0].crop = { left: 2, top: 0, width: 9, height: 1 };
  raw.project.nodes.g1.drawingGuides = { x: [50, 10, 50, -3], y: "junk" };
  raw.project.nodes.g1.drawingSnap = true;
  const repaired = read(JSON.stringify(raw)).project.nodes.g1;
  eq("hlx hand-edited rotation normalizes", repaired.drawingObjects?.[0].rotation, 10);
  eq("hlx hand-edited crop clamps", repaired.drawingObjects?.[0].crop, { left: 0.99, top: 0, width: 0.01, height: 1 });
  eq("hlx hand-edited guides sanitize, snap-on omits", [repaired.drawingGuides, repaired.drawingSnap], [{ x: [10, 50], y: [] }, undefined]);
}

// ── MCP over the job queue ───────────────────────────────────────────────

function headlessStore() {
  let s = makeInitialState();
  let n = 0;
  return {
    state: () => s,
    dispatch: (action: Action) => {
      s = reducer(s, action);
    },
    gen: (t: string) => `${t}_h${String(++n).padStart(7, "0")}`,
  };
}
type Headless = ReturnType<typeof headlessStore>;

function mcpDeps(store: Headless): JobDeps {
  const never = (): never => {
    throw new Error("unused in this lane");
  };
  return {
    getState: () => {
      const s = store.state();
      return {
        nodes: s.nodes,
        rootOrder: s.rootOrder,
        childOrder: s.childOrder,
        activeNodeId: s.activeNodeId,
        filePath: s.filePath,
        isDirty: s.isDirty,
        revision: s.revision,
        past: s.past,
        future: s.future,
      };
    },
    cacheAnalysisResult: never,
    actions: {
      addDrawingObject: (nodeId: string, object: DrawingObject) => store.dispatch({ type: "addDrawingObject", nodeId, object }),
      updateDrawingObject: (nodeId: string, objectId: string, patch: Partial<Omit<DrawingObject, "id" | "kind">>) =>
        store.dispatch({ type: "updateDrawingObject", nodeId, objectId, patch }),
      deleteDrawingObject: (nodeId: string, objectId: string) => store.dispatch({ type: "deleteDrawingObject", nodeId, objectId }),
      arrangeDrawingObjects: (nodeId: string, op: never, objectIds: string[]) =>
        store.dispatch({ type: "arrangeDrawingObjects", nodeId, op, objectIds }),
    } as unknown as JobDeps["actions"],
  } as unknown as JobDeps;
}

const job = (action: string, args: unknown) => ({ job_id: "job-g", project_id: "project-1", action, args, status: "queued" as const });

async function expectThrow(name: string, fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
  } catch (err) {
    check(name, err instanceof Error, String(err));
    return err instanceof Error ? err.message : String(err);
  }
  check(name, false, "did not throw");
  return "";
}

async function mcpPins(): Promise<void> {
  const store = headlessStore();
  const t1 = store.state().rootOrder[0];
  store.dispatch({
    type: "create",
    node: { id: "g1", type: "graph", name: "Plot", parentId: t1, graphType: "xy-scatter", graphOptions: newGraphOptions("xy-scatter") },
  });
  const deps = mcpDeps(store);
  const added = await executeJob(
    job("add-drawing-object", {
      node_id: "g1",
      object: { kind: "picture", x: 10, y: 10, width: 100, height: 50, src: "data:image/png;base64,AAAA", rotation: 370, crop: { left: 0.25, top: 0, width: 0.5, height: 1 } },
    }),
    deps,
  );
  const objectId = (added.result as { object_id: string }).object_id;
  const stored = store.state().nodes.g1.drawingObjects?.[0];
  eq("MCP add stores normalized rotation and crop", [stored?.rotation, stored?.crop], [10, { left: 0.25, top: 0, width: 0.5, height: 1 }]);
  await executeJob(job("update-drawing-object", { node_id: "g1", object_id: objectId, patch: { rotation: 0 } }), deps);
  eq("MCP patch rotation 0 clears rotation", store.state().nodes.g1.drawingObjects?.[0].rotation, undefined);
  await executeJob(job("arrange-drawing-objects", { node_id: "g1", op: "lock", object_ids: [objectId] }), deps);
  const lockedMsg = await expectThrow("MCP locked object refuses a move patch", () =>
    executeJob(job("update-drawing-object", { node_id: "g1", object_id: objectId, patch: { x: 1 } }), deps),
  );
  check("MCP locked refusal names the lock", /locked/.test(lockedMsg), lockedMsg);
  await executeJob(job("arrange-drawing-objects", { node_id: "g1", op: "unlock", object_ids: [objectId] }), deps);
  const cropMsg = await expectThrow("MCP bogus arrange op throws", () =>
    executeJob(job("arrange-drawing-objects", { node_id: "g1", op: "spin", object_ids: [objectId] }), deps),
  );
  check("MCP bogus op lists align ops", cropMsg.includes("align-left"), cropMsg);
  await executeJob(
    job("add-drawing-object", { node_id: "g1", object: { kind: "rect", x: 200, y: 10, width: 100, height: 50 } }),
    deps,
  );
  const rectId = store.state().nodes.g1.drawingObjects?.find((o) => o.kind === "rect")!.id;
  const cropErr = await expectThrow("MCP crop on a rect throws", () =>
    executeJob(job("update-drawing-object", { node_id: "g1", object_id: rectId, patch: { crop: { left: 0.1, top: 0, width: 0.5, height: 1 } } }), deps),
  );
  check("MCP crop refusal names pictures", /picture/.test(cropErr), cropErr);
  await executeJob(job("arrange-drawing-objects", { node_id: "g1", op: "align-left", object_ids: [objectId, rectId] }), deps);
  eq("MCP arrange align-left lands", store.state().nodes.g1.drawingObjects?.map((o) => o.x), [10, 10]);
}

// ── Source pins: the layer and menus carry the interactions ─────────────

{
  const layer = readFileSync("src/components/drawing-objects.tsx", "utf8");
  check("416/417 layer has numeric placement fields", layer.includes("PlacementField") && layer.includes('label="Rotation (°)"'));
  check("421 layer has marquee + nudge + constrained drag", layer.includes("startMarquee") && layer.includes("nudgePatches") && layer.includes("constrainToAxis") && layer.includes("Marquee select mode"));
  check("420 layer has rulers, guides and snap toggle", layer.includes("Horizontal ruler") && layer.includes("setDrawingGuides") && layer.includes("Snap to guides and objects"));
  check("415 layer copies/pastes transfer JSON", layer.includes("serializeDrawingTransfer") && layer.includes("addDrawingObjects"));
  check("417 layer rotates via CSS transform", layer.includes("rotate(${normalizeRotationDeg(object.rotation)}deg)"));
  check("425 picture import accepts the figure formats", layer.includes('image/*,.tif,.tiff'));
  const menu = readFileSync("src/app-menu.ts", "utf8");
  check("419 Arrange menu has align/distribute/lock", menu.includes("Align Left") && menu.includes("Distribute Horizontally") && menu.includes('"lock"'));
}

void mcpPins()
  .then(() => {
    console.log(`\nlayout-objects: ${checks - failures}/${checks} checks passed`);
    if (failures) process.exit(1);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
