// Plane 8 lane B fixture for seq 780: the REAL fallback menu bar
// (src/native.ts installMenuBar in web mode renders the DOM bar). Two
// menus with one item each, plus the always-appended Window/Help —
// four top-level buttons exercising the roving tabindex.
import { installMenuBar } from "../../src/native";

void installMenuBar(
  [
    { text: "File", items: [{ text: "Open…" }] },
    { text: "Edit", items: [{ text: "Undo" }] },
  ] as never,
  [] as never,
  [] as never,
);
