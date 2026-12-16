/// <reference types="node" />
// Plane 5 lane B pins (stacked on plane3/layout-objects, PR #154),
// standalone: `node --import tsx tests/plane5/graph-picture.ts`.
// FAIL on the stacked base (bdfb0918): no `pictureExportPlacement` /
// `prepareDrawingObjects` exist — a rotated/cropped picture exported
// whole and unrotated on graphs. PASS on head.
// Node has no canvas, so the pixel bake itself is proved in the browser
// (tests/ui/graph-picture5.spec.ts renders the prepared layout); these
// pins cover the placement geometry, the no-canvas fallback (whole and
// unrotated, never dropped), and the merge contract the prepared
// objects feed.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import type { DrawingObject } from "../../src/store/types";
import {
  pictureExportPlacement,
  prepareDrawingObjects,
  withDrawingObjects,
} from "../../src/lib/drawing-object-export";

let n = 0;
let chain: Promise<void> = Promise.resolve();
const check = (name: string, fn: () => void | Promise<void>) => {
  chain = chain.then(async () => {
    await fn();
    n++;
    console.log(`ok ${n} - ${name}`);
  });
};
const near = (got: number, want: number, what: string) =>
  ok(Math.abs(got - want) <= 1e-9 * Math.max(1, Math.abs(want)), `${what}: got ${got}, want ${want}`);

const pic = (patch: Partial<DrawingObject> = {}): DrawingObject => ({
  id: "p1",
  kind: "picture",
  x: 100,
  y: 50,
  width: 200,
  height: 100,
  src: "data:image/png;base64,AAAA",
  ...patch,
});
const sheet = { width: 640, height: 460 };

check("placement: unrotated + uncropped passes through; full-frame crop is no transform", () => {
  deepStrictEqual(pictureExportPlacement(pic()), { x: 100, y: 50, width: 200, height: 100, transformed: false });
  strictEqual(
    pictureExportPlacement(pic({ crop: { left: 0, top: 0, width: 1, height: 1 } })).transformed,
    false,
    "a full-frame crop changes no pixels",
  );
  strictEqual(pictureExportPlacement(pic({ rotation: 360 })).transformed, false, "360° normalizes to no rotation");
});

check("placement: crop alone transforms pixels but keeps the box", () => {
  deepStrictEqual(pictureExportPlacement(pic({ crop: { left: 0.25, top: 0, width: 0.5, height: 1 } })), {
    x: 100,
    y: 50,
    width: 200,
    height: 100,
    transformed: true,
  });
});

check("placement: rotation grows the box to the turned rectangle about the same centre", () => {
  const at90 = pictureExportPlacement(pic({ rotation: 90 }));
  // 200×100 turned 90° → 100×200 about centre (200, 100).
  near(at90.x, 150, "90° x");
  near(at90.y, 0, "90° y");
  near(at90.width, 100, "90° width swaps");
  near(at90.height, 200, "90° height swaps");
  strictEqual(at90.transformed, true);
  const at45 = pictureExportPlacement(pic({ rotation: 45 }));
  const diag = 300 * (Math.SQRT1_2);
  near(at45.width, diag, "45° width (w+h)/√2");
  near(at45.height, diag, "45° height (w+h)/√2");
  near(at45.x + at45.width / 2, 200, "centre x preserved");
  near(at45.y + at45.height / 2, 100, "centre y preserved");
  const at30 = pictureExportPlacement(pic({ rotation: 210 }));
  near(at30.width, at45.width > 0 ? 200 * Math.cos(Math.PI / 6) + 100 * Math.sin(Math.PI / 6) : 0, "210° folds to the 30° box");
});

check("prepare pass without a canvas: objects pass through whole (never dropped)", async () => {
  const input = { objects: [pic({ rotation: 90, crop: { left: 0.1, top: 0.1, width: 0.5, height: 0.5 } })], sheet };
  const out = await prepareDrawingObjects(input);
  strictEqual(out, input, "no canvas → the same export object, untouched");
  strictEqual(out!.objects[0].src, "data:image/png;base64,AAAA", "original pixels kept");
  strictEqual(out!.objects[0].rotation, 90, "rotation kept for the fallback merge");
});

check("merge contract: a prepared rotated picture lands in its bounding box; a crop-only keeps its border", () => {
  // What prepareDrawingObjects produces in a browser for rotation 90
  // (placement above, rotation/crop cleared, border baked → cleared):
  const placed = pictureExportPlacement(pic({ rotation: 90 }));
  const prepared: DrawingObject = {
    ...pic({ strokeWidth: 3, color: "#ff0000" }),
    x: placed.x,
    y: placed.y,
    width: placed.width,
    height: placed.height,
    rotation: 0,
    strokeWidth: undefined,
  };
  const layout = withDrawingObjects({}, { objects: [prepared], sheet }, sheet) as {
    images?: Record<string, unknown>[];
    shapes?: unknown[];
  };
  strictEqual(layout.images?.length, 1, "picture still exported");
  const img = layout.images![0];
  strictEqual(img.name, "drawing-object:p1");
  near(img.x as number, 150 / 640, "image left = placement x");
  near(img.y as number, 1 - 0 / 460, "image top = placement y (paper flip)");
  near(img.sizex as number, 100 / 640, "image width = turned width");
  near(img.sizey as number, 200 / 460, "image height = turned height");
  strictEqual(layout.shapes, undefined, "baked border: no axis-aligned rect over turned pixels");
  // Crop-only: border stays for the layout rect over the unrotated box.
  const cropped: DrawingObject = { ...pic({ strokeWidth: 3 }), crop: undefined };
  const layout2 = withDrawingObjects({}, { objects: [cropped], sheet }, sheet) as {
    images?: Record<string, unknown>[];
    shapes?: Record<string, unknown>[];
  };
  strictEqual(layout2.images?.length, 1);
  strictEqual(layout2.shapes?.length, 1, "crop-only border still drawn by the layout");
  strictEqual(layout2.shapes![0].type, "rect");
});

await chain;
console.log(`\n${n} plane5 graph-picture pins passed`);
