/// <reference types="node" />
// Lane E (plane/a11y-docs-truth) pins for seq 779-784 + 786.
// Run: node --import tsx tests/a11y-docs-truth.ts
// Each check names its seq item; on the unmodified base each fails,
// demonstrating the barrier. No shared checks.ts entries: this file is
// the lane's own pin suite.
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  TEMPLATES,
  blankTemplateFor,
  projectFromTemplate,
  templateById,
} from "../src/lib/templates";
import { TABLES } from "../src/views/tables";
import { GRAPH_OPTIONS_BY_TABLE } from "../src/views/graphs";

const read = (p: string) => readFileSync(p, "utf8");
let failures = 0;
const check = (name: string, fn: () => void) => {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    failures++;
    console.log(`FAIL ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};

// ── 786: Parts-of-Whole template is a real gallery entry ──
check("786: blank-parts-of-whole is a gallery template (Welcome row + MCP resolve it)", () => {
  const t = templateById("blank-parts-of-whole");
  ok(t, "templateById('blank-parts-of-whole') resolves");
  strictEqual(t!.kind, "blank");
  strictEqual(t!.tableType, "parts-of-whole");
  ok(
    TEMPLATES.includes(t!),
    "the blank Parts-of-Whole entry is in TEMPLATES itself, not only the blankTemplateFor fallback",
  );
  strictEqual(blankTemplateFor("parts-of-whole").id, "blank-parts-of-whole");
});

check("786: example-parts-of-whole carries seeded data and an offered graph", () => {
  const t = templateById("example-parts-of-whole");
  ok(t, "templateById('example-parts-of-whole') resolves");
  strictEqual(t!.kind, "example");
  strictEqual(t!.tableType, "parts-of-whole");
  ok((t!.data?.rows.length ?? 0) >= 3, "seeded rows name the parts");
  ok((t!.graphs?.length ?? 0) >= 1, "opens with a graph");
  const offered = new Set(GRAPH_OPTIONS_BY_TABLE["parts-of-whole"].map((o) => o.value));
  for (const g of t!.graphs ?? []) ok(offered.has(g.graphType), `${g.graphType} is offered for parts-of-whole`);
  // Materializes as one Parts-of-Whole table with its graph under it.
  let n = 0;
  const project = projectFromTemplate(t!, () => `id${n++}`);
  const table = Object.values(project.nodes).find((x) => x.type === "table");
  strictEqual(table?.tableType, "parts-of-whole");
  strictEqual(project.childOrder[table!.id]?.length, t!.graphs!.length);
  // The blank uses the type's own default data (one data set, no rows).
  const blankProject = projectFromTemplate(templateById("blank-parts-of-whole")!, () => `id${n++}`);
  const blankTable = Object.values(blankProject.nodes).find((x) => x.type === "table");
  strictEqual(
    JSON.stringify(blankTable?.data),
    JSON.stringify(TABLES["parts-of-whole"].defaultData()),
  );
});

// ── 784: contrast — AA tokens both themes, no bare failing palette text ──
const luminance = (rgb: [number, number, number]) => {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
};
const ratio = (a: [number, number, number], b: [number, number, number]) => {
  const [hi, lo] = [Math.max(luminance(a), luminance(b)), Math.min(luminance(a), luminance(b))];
  return (hi + 0.05) / (lo + 0.05);
};
const hex = (s: string): [number, number, number] => [
  parseInt(s.slice(1, 3), 16),
  parseInt(s.slice(3, 5), 16),
  parseInt(s.slice(5, 7), 16),
];
const blend = (
  fg: [number, number, number],
  alpha: number,
  bg: [number, number, number],
): [number, number, number] => fg.map((c, i) => alpha * c + (1 - alpha) * bg[i]) as [number, number, number];

check("784: text tokens meet AA (>=4.5) on their surfaces in both themes", () => {
  const css = read("src/styles.css");
  const token = (name: string, dark: boolean) => {
    const re = new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, "i");
    const light = css.match(re);
    ok(light, `--${name} defined`);
    if (!dark) return hex(light![1]);
    const block = css.slice(css.indexOf("prefers-color-scheme: dark"));
    const m = block.match(re);
    ok(m, `--${name} defined in dark`);
    return hex(m![1]);
  };
  const lightSurface: [number, number, number] = [252, 252, 252];
  const darkSurface: [number, number, number] = [42, 42, 44];
  for (const name of ["red", "green", "orange", "accent-text", "excluded"]) {
    const l = ratio(token(name, false), lightSurface);
    const d = ratio(token(name, true), darkSurface);
    ok(l >= 4.5, `--${name} light ${l.toFixed(2)} >= 4.5`);
    ok(d >= 4.5, `--${name} dark ${d.toFixed(2)} >= 4.5`);
  }
  // Secondary text is fg at 60% over the surface.
  const secL = ratio(blend([0, 0, 0], 0.6, lightSurface), lightSurface);
  const secD = ratio(blend([255, 255, 255], 0.6, darkSurface), darkSurface);
  ok(secL >= 4.5, `secondary light ${secL.toFixed(2)} >= 4.5`);
  ok(secD >= 4.5, `secondary dark ${secD.toFixed(2)} >= 4.5`);
});

check("784: no bare text-red-600 (2.97:1 on the dark surface) remains in src", () => {
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(name)) {
        for (const line of read(p).split("\n")) {
          // A paired dark: variant is fine; a bare red-600 is not.
          if (/text-red-600/.test(line) && !/dark:text-red-/.test(line) && !/dark:text-/.test(line))
            offenders.push(`${p}: ${line.trim().slice(0, 100)}`);
        }
      }
    }
  };
  walk("src");
  strictEqual(offenders.length, 0, `bare text-red-600 sites:\n${offenders.join("\n")}`);
});

// ── 779: grid header rename reachable by keyboard (Shift+F2) ──
check("779: grid renames the active column header from the keyboard (Shift+F2)", () => {
  const grid = read("src/views/tables/grid.tsx");
  ok(grid.includes('e.key === "F2" && e.shiftKey'), "Shift+F2 starts the header rename for the active column");
  ok(grid.includes("startRename(active.c)"), "the gesture renames the active column's header");
});

// ── 780: HTML popup-menu fallback when the native menu path is unavailable ──
check("780: popupMenu renders an HTML menu (role=menu) in the web fallback", () => {
  const native = read("src/native.ts");
  ok(native.includes('setAttribute("role", "menu")'), "fallback popup is a real menu element");
  ok(native.includes("menuitem"), "fallback items carry menuitem roles");
});

// ── 781: Preferences checkbox descriptions associated via aria-describedby ──
check("781: Preferences descriptions are wired to their checkboxes", () => {
  const prefs = read("src/components/preferences-dialog.tsx");
  const wired = (prefs.match(/aria-describedby/g) ?? []).length;
  ok(wired >= 11, `expected >=11 aria-describedby wirings (2 switches + >=9 checkboxes), got ${wired}`);
});

// ── 782: live regions not duplicated; opening status always mounted; web Undo keys ──
check("782: status bar announces update status from exactly one region", () => {
  const bar = read("src/components/status-bar.tsx");
  const renders = (bar.match(/\{updateStatus\}/g) ?? []).length;
  strictEqual(renders, 0, "the conditional duplicate {updateStatus} span is gone");
  ok(bar.includes('updateStatus ?? ""'), "the persistent region renders the value");
});

check("782: opening status lives in an always-mounted region", () => {
  const bar = read("src/components/status-bar.tsx");
  ok(bar.includes('openingStatus ?? ""'), "opening-status span is mounted empty, filled later");
});

check("782: Cmd/Ctrl+Z reaches Undo/Redo where no native menu accelerator exists", () => {
  const shell = read("src/components/app-shell.tsx");
  ok(shell.includes('e.key.toLowerCase() !== "z"'), "app shell handles the Z chord itself in the fallback");
  ok(/isNative/.test(shell) && /undo/.test(shell), "guarded to the non-native fallback, routed to store undo");
});

// ── 783: TabBar roving tabindex — close targets out of the tab order, Delete closes ──
check("783: TabBar close buttons are not Tab stops; Delete closes the focused tab", () => {
  const tabBar = read("src/components/tab-bar.tsx");
  ok(tabBar.includes("tabIndex={-1}"), "close buttons carry tabIndex={-1} (mouse targets, not tab stops)");
  ok(tabBar.includes('e.key === "Delete"'), "Delete on a focused tab requests its close");
  ok(tabBar.includes("tabIndex={active ? 0 : -1}"), "the active tab remains the one tab stop (roving tabindex)");
});

if (failures > 0) {
  console.log(`\n${failures} check(s) FAILED`);
  process.exit(1);
}
console.log("\nall a11y-docs-truth checks passed");
