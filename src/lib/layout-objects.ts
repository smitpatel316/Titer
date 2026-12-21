// Placement logic for a sheet's free drawing objects (seq 415–421, 425):
// numeric placement, rotation, align/distribute/lock, marquee/nudge/
// constrained drag, rulers/guides/snap, cross-project transfer and
// picture crop — as pure functions over `DrawingObject[]`, so the DOM
// layer, the store reducer, the MCP arrange ops and the tests all share
// one geometry. Sheet px throughout (the object's own x/y/width/height);
// a locked object never receives a move patch from any helper here.
import {
  DRAWING_OBJECT_KINDS,
  MAX_DRAWINGS,
  MAX_PICTURE_BYTES,
  type DrawingGuides,
  type DrawingObject,
  type PictureCrop,
} from "../store/types";

/** The smallest an object can be dragged/typed to, in px — the floor the
 *  layer's pointer and keyboard resizes have always kept. */
export const MIN_OBJECT_SIZE = 8;

/** A placement patch: the geometry fields a move/resize may set. */
export type PlacementPatch = { x?: number; y?: number; width?: number; height?: number };

// ── Rotation (seq 417) ───────────────────────────────────────────────────

/** A rotation in degrees, normalized to [0, 360) clockwise; anything not
 *  a finite number reads as 0 (unrotated). */
export function normalizeRotationDeg(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  const deg = ((value % 360) + 360) % 360;
  const rounded = Math.round(deg * 1000) / 1000;
  // 359.9999 rounds to 360 (sweep 129) — outside the stored [0, 360)
  // form and truthy, so exporters took rotated paths for an
  // effectively unrotated object. Re-modulo after rounding.
  return rounded >= 360 ? 0 : rounded;
}

/** An object's rotation as stored: 0 is omitted, so old files and
 *  unrotated objects carry no field. */
export function storedRotation(value: unknown): number | undefined {
  const deg = normalizeRotationDeg(value);
  return deg === 0 ? undefined : deg;
}

/** The object's centre in sheet px. */
export const objectCenter = (o: DrawingObject): { x: number; y: number } => ({
  x: o.x + o.width / 2,
  y: o.y + o.height / 2,
});

/** A point rotated clockwise (screen px, y down — CSS/SVG `rotate()`'s
 *  direction) about a centre, in degrees. */
export function rotatePoint(
  p: { x: number; y: number },
  centre: { x: number; y: number },
  degClockwise: number,
): { x: number; y: number } {
  const rad = (degClockwise * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = p.x - centre.x;
  const dy = p.y - centre.y;
  return { x: centre.x + dx * cos - dy * sin, y: centre.y + dx * sin + dy * cos };
}

/** An object's four corners after its rotation, in sheet px. */
export function rotatedCorners(o: DrawingObject): { x: number; y: number }[] {
  const deg = normalizeRotationDeg(o.rotation);
  const c = objectCenter(o);
  const corners = [
    { x: o.x, y: o.y },
    { x: o.x + o.width, y: o.y },
    { x: o.x + o.width, y: o.y + o.height },
    { x: o.x, y: o.y + o.height },
  ];
  return deg === 0 ? corners : corners.map((p) => rotatePoint(p, c, deg));
}

// ── Movable selection, align and distribute (seq 419) ────────────────────

/** The selected objects a move may touch: selected and not locked. */
export function movableObjects(objects: DrawingObject[], ids: ReadonlySet<string> | string[]): DrawingObject[] {
  const set = ids instanceof Set ? ids : new Set(ids);
  return objects.filter((o) => set.has(o.id) && !o.locked);
}

export type AlignEdge = "left" | "center" | "right" | "top" | "middle" | "bottom";

/** The move patches aligning the selected movable objects to one edge of
 *  their own bounding box: left/center/right horizontally, top/middle/
 *  bottom vertically. Locked objects neither move nor set the box.
 *  Fewer than two movable objects: no patches. */
export function alignObjects(
  objects: DrawingObject[],
  ids: ReadonlySet<string> | string[],
  edge: AlignEdge,
): Map<string, PlacementPatch> {
  const out = new Map<string, PlacementPatch>();
  const mine = movableObjects(objects, ids);
  if (mine.length < 2) return out;
  const minX = Math.min(...mine.map((o) => o.x));
  const maxX = Math.max(...mine.map((o) => o.x + o.width));
  const minY = Math.min(...mine.map((o) => o.y));
  const maxY = Math.max(...mine.map((o) => o.y + o.height));
  for (const o of mine) {
    if (edge === "left" && o.x !== minX) out.set(o.id, { x: minX });
    else if (edge === "right" && o.x + o.width !== maxX) out.set(o.id, { x: maxX - o.width });
    else if (edge === "center") {
      const x = (minX + maxX) / 2 - o.width / 2;
      if (x !== o.x) out.set(o.id, { x });
    } else if (edge === "top" && o.y !== minY) out.set(o.id, { y: minY });
    else if (edge === "bottom" && o.y + o.height !== maxY) out.set(o.id, { y: maxY - o.height });
    else if (edge === "middle") {
      const y = (minY + maxY) / 2 - o.height / 2;
      if (y !== o.y) out.set(o.id, { y });
    }
  }
  return out;
}

/** The move patches spreading the selected movable objects evenly along
 *  an axis: the first and last stay, the gaps between neighbours (edge
 *  to edge) become equal. Fewer than three movable objects cannot be
 *  distributed: no patches. */
export function distributeObjects(
  objects: DrawingObject[],
  ids: ReadonlySet<string> | string[],
  axis: "horizontal" | "vertical",
): Map<string, PlacementPatch> {
  const out = new Map<string, PlacementPatch>();
  const mine = movableObjects(objects, ids);
  if (mine.length < 3) return out;
  const pos = (o: DrawingObject) => (axis === "horizontal" ? o.x : o.y);
  const size = (o: DrawingObject) => (axis === "horizontal" ? o.width : o.height);
  const sorted = [...mine].sort((a, b) => pos(a) + size(a) / 2 - (pos(b) + size(b) / 2));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const span = pos(last) + size(last) - pos(first);
  const total = sorted.reduce((a, o) => a + size(o), 0);
  // Overlapping objects can make the even gap negative (Low#331);
  // distributing then packs them from the first instead of pushing
  // later ones to negative coordinates.
  const gap = Math.max(0, (span - total) / (sorted.length - 1));
  let cursor = pos(first);
  for (const o of sorted) {
    if (Math.abs(cursor - pos(o)) > 0.001)
      out.set(o.id, axis === "horizontal" ? { x: cursor } : { y: cursor });
    cursor += size(o) + gap;
  }
  return out;
}

/** A lock/unlock patch map: every selected object gets `locked` (true for
 *  lock, omitted for unlock — the stored form). */
export function lockPatches(
  objects: DrawingObject[],
  ids: ReadonlySet<string> | string[],
  locked: boolean,
): Map<string, { locked?: boolean }> {
  const set = ids instanceof Set ? ids : new Set(ids);
  const out = new Map<string, { locked?: boolean }>();
  for (const o of objects) {
    if (!set.has(o.id)) continue;
    if (locked && o.locked !== true) out.set(o.id, { locked: true });
    if (!locked && o.locked === true) out.set(o.id, {});
  }
  return out;
}

// ── Nudge, marquee, constrained drag (seq 421) ────────────────────────────

/** The move patches nudging the selected movable objects by (dx, dy),
 *  clamped at the sheet's top-left (x/y never below 0, as a drag keeps). */
export function nudgePatches(
  objects: DrawingObject[],
  ids: ReadonlySet<string> | string[],
  dx: number,
  dy: number,
): Map<string, PlacementPatch> {
  const out = new Map<string, PlacementPatch>();
  if (!dx && !dy) return out;
  for (const o of movableObjects(objects, ids))
    out.set(o.id, { x: Math.max(0, o.x + dx), y: Math.max(0, o.y + dy) });
  return out;
}

/** Whether two convex polygons overlap (separating-axis test): the
 *  marquee hit test runs on the rotated quad, not the object's
 *  axis-aligned box (Low#332), so a rotated object's vacated corners
 *  do not select and its swung-out tips do. */
function polygonsOverlap(a: { x: number; y: number }[], b: { x: number; y: number }[]): boolean {
  const axes: { x: number; y: number }[] = [];
  for (const poly of [a, b])
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]!;
      const q = poly[(i + 1) % poly.length]!;
      const ex = q.x - p.x;
      const ey = q.y - p.y;
      const len = Math.hypot(ex, ey);
      if (len > 0) axes.push({ x: -ey / len, y: ex / len });
    }
  for (const axis of axes) {
    let [aMin, aMax] = [Infinity, -Infinity];
    let [bMin, bMax] = [Infinity, -Infinity];
    for (const p of a) {
      const d = p.x * axis.x + p.y * axis.y;
      aMin = Math.min(aMin, d);
      aMax = Math.max(aMax, d);
    }
    for (const p of b) {
      const d = p.x * axis.x + p.y * axis.y;
      bMin = Math.min(bMin, d);
      bMax = Math.max(bMax, d);
    }
    if (aMax <= bMin || bMax <= aMin) return false;
  }
  return true;
}

/** A marquee rectangle's selection: every object it overlaps (locked
 *  objects included — lock stops moves, not selection). The rect may be
 *  given with negative width/height (drawn up/left); it is normalized. */
export function objectsInMarquee(
  objects: DrawingObject[],
  rect: { x: number; y: number; width: number; height: number },
): string[] {
  const x0 = Math.min(rect.x, rect.x + rect.width);
  const x1 = Math.max(rect.x, rect.x + rect.width);
  const y0 = Math.min(rect.y, rect.y + rect.height);
  const y1 = Math.max(rect.y, rect.y + rect.height);
  const rectPoly = [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
  return objects.filter((o) => polygonsOverlap(rotatedCorners(o), rectPoly)).map((o) => o.id);
}

/** A drag constrained to one axis (Shift while dragging): the dominant
 *  axis keeps its delta, the other zeroes; a tie keeps x. */
export function constrainToAxis(dx: number, dy: number): { dx: number; dy: number } {
  return Math.abs(dx) >= Math.abs(dy) ? { dx, dy: 0 } : { dx: 0, dy };
}

// ── Guides and snap (seq 420) ─────────────────────────────────────────────

/** Guides kept per axis (sweep 129): every snap scans all guides, so
 *  a crafted file with a million of them made each drag O(1M). */
export const MAX_GUIDES_PER_AXIS = 1000;

/** Guides as a file holds them: finite, non-negative sheet px, sorted and
 *  de-duplicated per axis; none left reads as no guides. */
export function normalizeGuides(raw: unknown): DrawingGuides | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const axis = (v: unknown): number[] => {
    if (!Array.isArray(v)) return [];
    const nums = v
      .filter((n): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0)
      .map((n) => Math.round(n * 100) / 100);
    return [...new Set(nums)].sort((a, b) => a - b).slice(0, MAX_GUIDES_PER_AXIS);
  };
  const { x, y } = raw as { x?: unknown; y?: unknown };
  const guides = { x: axis(x), y: axis(y) };
  return guides.x.length || guides.y.length ? guides : undefined;
}

/** Guides with one guide added (or replaced, when it lands on an existing
 *  one): positions stay sorted and de-duplicated. */
export function withGuide(guides: DrawingGuides | undefined, axis: "x" | "y", pos: number): DrawingGuides {
  const next = normalizeGuides({ x: guides?.x ?? [], y: guides?.y ?? [] }) ?? { x: [], y: [] };
  const list = [...next[axis], Math.round(pos * 100) / 100].sort((a, b) => a - b);
  next[axis] = [...new Set(list)];
  return next;
}

/** Guides with the guide nearest `pos` on `axis` moved to `pos` (removed
 *  when `pos` is null — dragged off the sheet); others untouched. */
export function moveGuide(
  guides: DrawingGuides | undefined,
  axis: "x" | "y",
  from: number,
  to: number | null,
): DrawingGuides | undefined {
  if (!guides) return undefined;
  const rest = guides[axis].filter((g) => Math.abs(g - from) > 0.001);
  const next: DrawingGuides = { x: [...guides.x], y: [...guides.y] };
  next[axis] = to === null ? rest : [...rest, Math.round(to * 100) / 100];
  return normalizeGuides(next);
}

export interface SnapResult {
  x: number;
  y: number;
  /** The guide/other edge each axis snapped to, when it did. */
  snappedX?: number;
  snappedY?: number;
}

/** A drag position snapped (seq 420): the object's left/centre/right (and
 *  top/centre/bottom) against every guide and every other object's
 *  edges/centres, within `threshold` px — the nearest candidate wins per
 *  axis. `others` excludes the dragged objects themselves. */
export function snapPosition(
  x: number,
  y: number,
  width: number,
  height: number,
  guides: DrawingGuides | undefined,
  others: DrawingObject[],
  threshold = 6,
): SnapResult {
  const xs = [
    ...(guides?.x ?? []),
    ...others.flatMap((o) => [o.x, o.x + o.width / 2, o.x + o.width]),
  ];
  const ys = [
    ...(guides?.y ?? []),
    ...others.flatMap((o) => [o.y, o.y + o.height / 2, o.y + o.height]),
  ];
  const snapAxis = (at: number, offsets: number[], candidates: number[]) => {
    let best: { delta: number; at: number } | undefined;
    for (const cand of candidates)
      for (const off of offsets) {
        const delta = cand - (at + off);
        if (Math.abs(delta) <= threshold && (!best || Math.abs(delta) < Math.abs(best.delta)))
          best = { delta, at: cand };
      }
    return best;
  };
  const sx = snapAxis(x, [0, width / 2, width], xs);
  const sy = snapAxis(y, [0, height / 2, height], ys);
  return {
    x: Math.max(0, sx ? x + sx.delta : x),
    y: Math.max(0, sy ? y + sy.delta : y),
    ...(sx && { snappedX: sx.at }),
    ...(sy && { snappedY: sy.at }),
  };
}

// ── Numeric placement (seq 416) ───────────────────────────────────────────

/** A typed placement patch clamped to what a drag could produce: finite
 *  x/y at or past 0, width/height at the 8 px floor; an unusable value
 *  drops its field instead of failing the patch. */
export function clampPlacementPatch(patch: PlacementPatch): PlacementPatch {
  const out: PlacementPatch = {};
  if (patch.x !== undefined && Number.isFinite(patch.x)) out.x = Math.max(0, patch.x);
  if (patch.y !== undefined && Number.isFinite(patch.y)) out.y = Math.max(0, patch.y);
  if (patch.width !== undefined && Number.isFinite(patch.width)) out.width = Math.max(MIN_OBJECT_SIZE, patch.width);
  if (patch.height !== undefined && Number.isFinite(patch.height)) out.height = Math.max(MIN_OBJECT_SIZE, patch.height);
  return out;
}

// ── Picture crop and border (seq 425) ─────────────────────────────────────

/** A crop as stored: fractions clamped inside the source (left/top at
 *  least 0, width/height at least a sliver and inside the remainder);
 *  a full-frame or unusable crop reads as no crop. */
export function normalizeCrop(raw: unknown): PictureCrop | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
  const clamp01 = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const left = clamp01(num((raw as PictureCrop).left, 0), 0, 0.99);
  const top = clamp01(num((raw as PictureCrop).top, 0), 0, 0.99);
  const width = clamp01(num((raw as PictureCrop).width, 1 - left), 0.01, 1 - left);
  const height = clamp01(num((raw as PictureCrop).height, 1 - top), 0.01, 1 - top);
  const round = (v: number) => Math.round(v * 10000) / 10000;
  // Rounding each edge independently can push left+width past 1
  // (Low#333): size the rounded crop inside the already-rounded origin.
  const rLeft = round(left);
  const rTop = round(top);
  const crop = {
    left: rLeft,
    top: rTop,
    width: Math.min(round(width), round(1 - rLeft)),
    height: Math.min(round(height), round(1 - rTop)),
  };
  return crop.left === 0 && crop.top === 0 && crop.width >= 1 && crop.height >= 1 ? undefined : crop;
}

/** The source rectangle a crop shows, in source pixels. */
export function cropSourceRect(
  crop: PictureCrop | undefined,
  sourceWidth: number,
  sourceHeight: number,
): { sx: number; sy: number; sw: number; sh: number } {
  if (!crop) return { sx: 0, sy: 0, sw: sourceWidth, sh: sourceHeight };
  return {
    sx: crop.left * sourceWidth,
    sy: crop.top * sourceHeight,
    sw: crop.width * sourceWidth,
    sh: crop.height * sourceHeight,
  };
}

// ── Cross-project transfer (seq 415) ──────────────────────────────────────

/** The clipboard marker for copied drawing objects: a paste recognises
 *  this JSON and rebuilds clean objects from it; anything else on the
 *  clipboard is not a drawing-object paste. */
export const DRAWING_TRANSFER_MARKER = "titer-drawing-objects";

/** The selected objects as transfer JSON: deep copies, self-contained —
 *  a picture carries its embedded data URL (a DrawingObject picture has
 *  no linked form; the bytes travel with the object), so a paste into
 *  another project needs no file and leaves no dangling reference. */
export function serializeDrawingTransfer(objects: DrawingObject[], ids: string[]): string {
  const set = new Set(ids);
  const picked = objects.filter((o) => set.has(o.id)).map((o) => JSON.parse(JSON.stringify(o)) as DrawingObject);
  return JSON.stringify({ marker: DRAWING_TRANSFER_MARKER, version: 1, objects: picked });
}

/** Transfer JSON rebuilt as paste-ready objects: fresh ids throughout
 *  (a paste never collides with the source sheet's ids, in any project),
 *  group ids remapped so pasted groups stay grouped without merging into
 *  a group that already exists on the target, known fields only — an
 *  entry without usable geometry (or a picture without an embedded image
 *  under the cap) is dropped. Text that is not a transfer reads as null;
 *  a transfer with no surviving object reads as an empty list. */
export function parseDrawingTransfer(text: string, freshId: () => string): DrawingObject[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const { marker, objects } = parsed as { marker?: unknown; objects?: unknown };
  if (marker !== DRAWING_TRANSFER_MARKER || !Array.isArray(objects)) return null;
  const groups = new Map<string, string>();
  const out: DrawingObject[] = [];
  // Caps mirroring project-file validation (sweep 129): a crafted
  // clipboard payload could carry unbounded objects, megabyte text/
  // colour strings, 1e308 geometry and stroke widths — none of which
  // a sheet can hold (MAX_DRAWINGS is the file reader's own cap).
  const MAX_GEOMETRY = 100_000;
  for (const entry of objects) {
    if (out.length >= MAX_DRAWINGS) break;
    if (typeof entry !== "object" || entry === null) continue;
    const e = entry as Record<string, unknown>;
    if (typeof e.kind !== "string" || !(DRAWING_OBJECT_KINDS as readonly string[]).includes(e.kind)) continue;
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
    const x = num(e.x);
    const y = num(e.y);
    const width = num(e.width);
    const height = num(e.height);
    if (x === undefined || y === undefined || width === undefined || height === undefined || width <= 0 || height <= 0)
      continue;
    const kind = e.kind as DrawingObject["kind"];
    if (kind === "picture") {
      if (typeof e.src !== "string" || !e.src.startsWith("data:image/") || e.src.length * 0.75 > MAX_PICTURE_BYTES)
        continue;
    }
    const object: DrawingObject = {
      id: freshId(),
      kind,
      x: Math.min(MAX_GEOMETRY, Math.max(0, x)),
      y: Math.min(MAX_GEOMETRY, Math.max(0, y)),
      // Positive dimensions that passed validation survive the paste
      // (Low#334): the drag minimum belongs to the editing controls,
      // not to reconstructing an existing object.
      width: Math.min(MAX_GEOMETRY, width),
      height: Math.min(MAX_GEOMETRY, height),
    };
    if (typeof e.text === "string") object.text = e.text.slice(0, 10_000);
    if (num(e.fontSize) !== undefined) object.fontSize = Math.max(6, Math.min(200, num(e.fontSize)!));
    if (e.textAlign === "center" || e.textAlign === "right") object.textAlign = e.textAlign; // seq 960
    if (typeof e.color === "string" && e.color.length <= 64) object.color = e.color;
    if (typeof e.fill === "string" && e.fill.length <= 64) object.fill = e.fill;
    if (num(e.strokeWidth) !== undefined) object.strokeWidth = Math.max(0.5, Math.min(100, num(e.strokeWidth)!));
    if (e.flip === true) object.flip = true;
    if (typeof e.src === "string" && kind === "picture") object.src = e.src;
    const rotation = storedRotation(e.rotation);
    if (rotation !== undefined) object.rotation = rotation;
    if (e.locked === true) object.locked = true;
    // Crop is a picture field (the project-file reader keeps it so);
    // on any other kind it is a crafted extra, dropped.
    const crop = kind === "picture" ? normalizeCrop(e.crop) : undefined;
    if (crop) object.crop = crop;
    if (typeof e.groupId === "string" && e.groupId !== "") {
      let group = groups.get(e.groupId);
      if (!group) {
        group = `group_${freshId()}`;
        groups.set(e.groupId, group);
      }
      object.groupId = group;
    }
    out.push(object);
  }
  return out;
}
