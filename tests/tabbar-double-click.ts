/// <reference types="node" />
// Tab-bar double-click → new tab. Double-clicking the bar's empty
// area opens a blank tab (browser/VS Code gesture); a tab, its close
// button and the "+" button must never trigger it — including the
// layout-shift case where double-clicking × closes on the first
// click and the second lands on vacated empty area. Single clicks
// are untouched, and a Tauri drag-region surface belongs to the
// window. This pin drives the real guard with fake event surfaces,
// plus source pins that the bar wires it once, on the outer bar,
// with no click handler and no drag region on the bar.
// Run: `node --import tsx tests/tabbar-double-click.ts`
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shouldOpenTabOnTabBarDoubleClick } from "../src/lib/tab-bar-double-click";

const surface = (attrs: string[] = []) => ({
  hasAttribute: (name: string) => attrs.includes(name),
});

const bar = surface();
const scrollRegion = surface();
const emptySurfaces = [bar, scrollRegion];
const bothEmpty = [true, true];

{
  strictEqual(
    shouldOpenTabOnTabBarDoubleClick({ target: bar, emptySurfaces, mouseDownsOnEmptyArea: bothEmpty }),
    true,
    "double-click on the outer bar's empty area opens a tab",
  );
  strictEqual(
    shouldOpenTabOnTabBarDoubleClick({
      target: scrollRegion,
      emptySurfaces,
      mouseDownsOnEmptyArea: bothEmpty,
    }),
    true,
    "double-click on the scroll region's empty area opens a tab",
  );
  console.log("ok - empty area opens a tab");
}

{
  // Descendants are excluded: tab wrapper, tab button/title, close
  // button and "+" are not empty-area surfaces.
  for (const name of ["tab wrapper", "tab button", "tab title", "close button", "new-tab (+) button"]) {
    strictEqual(
      shouldOpenTabOnTabBarDoubleClick({
        target: surface(),
        emptySurfaces,
        mouseDownsOnEmptyArea: bothEmpty,
      }),
      false,
      `double-click on the ${name} does not open a tab`,
    );
  }
  for (const target of [null, undefined]) {
    strictEqual(
      shouldOpenTabOnTabBarDoubleClick({ target, emptySurfaces, mouseDownsOnEmptyArea: bothEmpty }),
      false,
      "a targetless event does not open a tab",
    );
  }
  console.log("ok - tab/close/+ descendants excluded");
}

{
  // Both presses must start on the empty area. Double-clicking ×
  // closes on the first click; the second lands on the vacated
  // empty area, so the dblclick target IS the container — only the
  // press history tells it apart from a genuine empty-area gesture.
  strictEqual(
    shouldOpenTabOnTabBarDoubleClick({
      target: scrollRegion,
      emptySurfaces,
      mouseDownsOnEmptyArea: [false, true],
    }),
    false,
    "close-button double-click (first press on ×) opens nothing",
  );
  strictEqual(
    shouldOpenTabOnTabBarDoubleClick({
      target: scrollRegion,
      emptySurfaces,
      mouseDownsOnEmptyArea: [true, false],
    }),
    false,
    "second press off the empty area opens nothing",
  );
  strictEqual(
    shouldOpenTabOnTabBarDoubleClick({
      target: scrollRegion,
      emptySurfaces,
      mouseDownsOnEmptyArea: [true],
    }),
    false,
    "a lone press (no double-click history) opens nothing",
  );
  strictEqual(
    shouldOpenTabOnTabBarDoubleClick({
      target: scrollRegion,
      emptySurfaces,
      mouseDownsOnEmptyArea: [],
    }),
    false,
    "no press history opens nothing",
  );
  // Older history does not poison a genuine gesture: only the last
  // two presses are this double-click.
  strictEqual(
    shouldOpenTabOnTabBarDoubleClick({
      target: scrollRegion,
      emptySurfaces,
      mouseDownsOnEmptyArea: [false, true, true],
    }),
    true,
    "only the last two presses count",
  );
  console.log("ok - both presses must start on the empty area");
}

{
  // Drag region: a surface the window owns (drag/maximise) never
  // doubles as the new-tab gesture.
  const dragRegion = surface(["data-tauri-drag-region"]);
  strictEqual(
    shouldOpenTabOnTabBarDoubleClick({
      target: dragRegion,
      emptySurfaces: [dragRegion],
      mouseDownsOnEmptyArea: bothEmpty,
    }),
    false,
    "a drag-region surface does not open a tab",
  );
  console.log("ok - drag-region surface excluded");
}

{
  const src = readFileSync("src/components/tab-bar.tsx", "utf8");
  ok(
    src.includes('import { shouldOpenTabOnTabBarDoubleClick } from "../lib/tab-bar-double-click";'),
    "the bar uses the shared guard",
  );
  strictEqual(
    src.split("onDoubleClick={onEmptyAreaDoubleClick}").length - 1,
    1,
    "one double-click handler, on the outer bar (the scroll region bubbles to it)",
  );
  strictEqual(
    src.split("onMouseDown={onBarMouseDown}").length - 1,
    1,
    "one press-history handler, on the outer bar",
  );
  ok(src.includes("shouldOpenTabOnTabBarDoubleClick({"), "the handler consults the guard");
  ok(src.includes("onRequestNewTab();"), "an admitted double-click opens via onRequestNewTab");
  // Single-click unchanged: no click handler for the empty area (the
  // only onClicks remain the tab, close and "+" buttons').
  ok(!src.includes("onClick={onEmptyArea"), "no single-click empty-area handler");
  // The bar itself stays out of the window's drag/maximise gesture.
  ok(!src.includes("data-tauri-drag-region"), "the tab bar is not a Tauri drag region");
  console.log("ok - tab-bar wiring pins");
}
console.log("tabbar-double-click: all checks passed");
