/// <reference types="node" />
// Plane Round 7, Lane E — a11y deep leg source pins (keyboard/semantics).
//
// Semantics-tree evidence only: no VoiceOver run is claimed (VoiceOver is
// unavailable in this environment). Every pin below FAILS on the round
// base (origin/main c122cf5d) and PASSES on the lane head:
//
//  1. Figure empty cells are role="button" stops (figure-view.tsx) but
//     only ContextMenu / Shift+F10 opened their menu — Enter/Space, the
//     activations every button-role element owes the keyboard user, did
//     nothing. The empty cell now opens its cell menu on Enter/Space too
//     (the filled-panel sibling already activated on Enter/Space).
//  2. The project navigator tree (project-sidebar.tsx) handled
//     ArrowUp/Down/Left/Right/Enter but not the APG tree Home/End keys,
//     and its pointer-drag reorder had no keyboard equivalent: Alt is
//     explicitly guarded out of the handler. Home/End now jump to the
//     first/last row; Alt+ArrowUp/Down move the active row among its
//     siblings (reorderTables/reorderChildren) and announce the move.
//  3. Variable Types levels (table-view.tsx): the "Show levels" disclosure
//     button carried no aria-expanded, and the level-select button (the
//     one the Top/Up/Down/Bottom reorder buttons act on) carried no
//     pressed/selected state — a screen reader could not tell which
//     level was selected, the fact the keyboard reorder depends on.
//
// Run: node --import tsx tests/plane7/a11y-deep.ts

import { readFileSync } from "node:fs";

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

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

// --- 1. Figure empty cell: Enter/Space open the cell menu -------------------
const figureView = read("src/views/figures/figure-view.tsx");
const emptyCellAt = figureView.indexOf("Empty cell, row");
check("figure: empty-cell element located", emptyCellAt > 0);
const emptyCellSlice = emptyCellAt > 0 ? figureView.slice(emptyCellAt, emptyCellAt + 1400) : "";
check(
  "figure: empty cell (role=button) activates on Enter/Space",
  /e\.key === "Enter"[^}]*e\.key === " "/.test(emptyCellSlice) &&
    /cellMenu\(row, col/.test(emptyCellSlice),
  "no Enter/Space activation opening cellMenu in the empty-cell onKeyDown",
);
check(
  "figure: empty cell keeps the Shift+F10/ContextMenu menu path",
  /menuKey\(\(event\) => cellMenu\(row, col, event\)\)/.test(emptyCellSlice),
);

// --- 2. Navigator tree: Home/End + Alt+Arrow reorder ------------------------
const sidebar = read("src/components/project-sidebar.tsx");
const treeKeyAt = sidebar.indexOf("const onKeyDown = (e: React.KeyboardEvent) => {");
// Slice to the handler's own closing brace, not a fixed width: a fixed
// 7000-char window bled past the handler into the menu builders below,
// so Home/End or reorder text there could satisfy these pins. The
// folder keyboard walk (sweep 158) sits ahead of the Alt+Arrow reorder
// inside the handler, so the handler-bounded slice covers both.
const treeKeyEnd = treeKeyAt > 0 ? sidebar.indexOf("\n  };", treeKeyAt) : -1;
check("sidebar: tree onKeyDown located", treeKeyAt > 0 && treeKeyEnd > treeKeyAt);
const treeKeySlice = treeKeyEnd > treeKeyAt ? sidebar.slice(treeKeyAt, treeKeyEnd) : "";
check(
  "sidebar: Home jumps to the first row, End to the last",
  /e\.key === "Home"/.test(treeKeySlice) && /e\.key === "End"/.test(treeKeySlice),
  "no Home/End handling in the tree key handler",
);
check(
  "sidebar: Alt+ArrowUp/Down reorders among siblings (tables and children)",
  /altKey/.test(treeKeySlice) &&
    /reorderTables\(/.test(treeKeySlice) &&
    /reorderChildren\(/.test(treeKeySlice),
  "tree key handler has no Alt+Arrow reorder path",
);

// --- 3. Table levels disclosure + selection semantics -----------------------
const tableView = read("src/views/tables/table-view.tsx");
const showLevelsAt = tableView.indexOf('{expanded ? "Hide levels"');
check("table-view: Show levels button located", showLevelsAt > 0);
const showLevelsSlice = showLevelsAt > 0 ? tableView.slice(Math.max(0, showLevelsAt - 400), showLevelsAt + 200) : "";
check(
  "table-view: levels disclosure exposes aria-expanded",
  /<Button[^>]*aria-expanded=\{expanded\}/.test(showLevelsSlice),
  "Show levels button carries no aria-expanded",
);
const levelButtonAt = tableView.indexOf("onClick={() => setSelectedLevel(level.name)}");
check("table-view: level select button located", levelButtonAt > 0);
const levelButtonSlice = levelButtonAt > 0 ? tableView.slice(Math.max(0, levelButtonAt - 300), levelButtonAt + 500) : "";
check(
  "table-view: selected level exposes its pressed state",
  /aria-pressed=\{selectedLevel === level\.name\}/.test(levelButtonSlice),
  "level select button carries no aria-pressed for the selected level",
);

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures > 0) process.exit(1);
