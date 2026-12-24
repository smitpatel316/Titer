// Seq 966/967 (Helix 1.1.8 clean-room, Plane spec only): Excel-style
// table keyboard + drag Shift-constrain/Escape-cancel. Behaviour is
// pinned end-to-end in tests/ui/seq966-967.spec.ts (6 of 8 failed on
// base 914e3878; frozen-inert and drawing Shift already held); this
// file pins the wiring those paths depend on so a refactor cannot
// quietly drop a leg. Standalone:
//   node --import tsx tests/helix118/seq966-967.ts
import { readFileSync } from "node:fs";
import { constrainToAxis } from "../../src/lib/layout-objects";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean) => {
  if (ok) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name}`);
  }
};
const src = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

// The shared axis constraint both drag surfaces use (seq 967).
check("967 constrain keeps dominant x", JSON.stringify(constrainToAxis(30, 10)) === '{"dx":30,"dy":0}');
check("967 constrain keeps dominant y", JSON.stringify(constrainToAxis(10, 30)) === '{"dx":0,"dy":30}');
check("967 constrain tie keeps x", JSON.stringify(constrainToAxis(-10, 10)) === '{"dx":-10,"dy":0}');

const grid = src("src/views/tables/grid.tsx");
check("966 Tab run tracked", grid.includes("tabRunRef") && grid.includes("run.start"));
check("966 Return-after-Tab absolute move", grid.includes("{ r: editing.r + 1, c: run.start }"));
check("966 Home/End row+table ends", grid.includes('e.key === "Home" || e.key === "End"') && grid.includes("tableEnd"));
check("966 header Tab opens neighbour", grid.includes("openNeighbourHeader") && grid.includes('kind: "group"'));
check("966 header blur commits only itself", grid.includes("headerKey(editingRef.current) === forKey"));
check("966 frozen editor guard intact", grid.includes("if (tableFrozen && next !== null) return;"));

const drawing = src("src/components/drawing-objects.tsx");
check("967 drawing Shift constrain", drawing.includes("constrainToAxis(raw.dx, raw.dy)"));
check("967 drawing Escape cancels drag", drawing.includes('ev.key !== "Escape"') && drawing.includes("onCancel"));
check(
  "967 drawing pointercancel cancels, not commits",
  drawing.includes('addEventListener("pointercancel", onCancel)'),
);

const figure = src("src/views/figures/figure-view.tsx");
check("967 panel Shift constrain", figure.includes("constrainToAxis(ev.clientX - dragState.startX"));
check("967 panel Escape cancels drop", figure.includes('ev.key !== "Escape"') && figure.includes("endFigureDrag()"));
check("967 panel pointercancel cancels, not drops", figure.includes('addEventListener("pointercancel", onCancel)'));

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
