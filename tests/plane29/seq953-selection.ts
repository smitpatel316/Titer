/// <reference types="node" />
// Pins for seq 953 (lane F, round 29): one selection model across the
// table grid and the graphs. Rows picked in the table ring as points
// on its graphs; points picked on a graph light the same rows in its
// table; Escape clears the shared selection; a selection scoped to
// another document (tab) or table is stale and applies nowhere.
//
// Inventory this lane started from (origin/main 98bc6fce): the grid's
// selection was component-local cell state, a graph's picked points
// were component-local key state, and analyses have no per-point
// selection surface. This suite pins the shared store's semantics and
// the two surfaces' wiring; the selection *ring* a reflected row set
// draws is the graph's existing `selectionRing` over the derived keys,
// exercised by the UI spec (tests/ui/seq953-selection.spec.ts,
// headless mocked bridge — simulated, not a hosted desktop leg).
// Run: `node --import tsx tests/plane29/seq953-selection.ts`
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { pointKeyOf } from "../../src/lib/columns";
import {
  clearUnifiedSelection,
  getUnifiedSelection,
  keysInRows,
  rowsOfKeys,
  selectionAppliesTo,
  setUnifiedFromGraph,
  setUnifiedFromTable,
} from "../../src/store/unified-selection";

const queue: [string, () => void | Promise<void>][] = [];
const check = (name: string, fn: () => void | Promise<void>) => queue.push([name, fn]);
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const src = (rel: string) => readFileSync(join(root, rel), "utf8");

const TAB = "tab-1";
const TABLE = "table-1";
const GRAPH = "graph-1";

check("point keys round-trip to rows; malformed keys contribute no row", () => {
  const keys = [pointKeyOf("A", 2), pointKeyOf("B", 2), pointKeyOf("A", 5), "no-hash", "A#x", "A#-1"];
  strictEqual([...rowsOfKeys(keys)].sort((a, b) => a - b).join(","), "2,5");
  strictEqual(
    [...keysInRows(keys, new Set([5]))].join(","),
    pointKeyOf("A", 5),
    "only the key on row 5 reflects",
  );
  strictEqual(keysInRows(keys, new Set()).size, 0);
});

check("table rows publish and apply only to their own tab + table", () => {
  clearUnifiedSelection();
  setUnifiedFromTable({ tabId: TAB, tableId: TABLE, graphId: null }, [1, 2, 3]);
  const sel = getUnifiedSelection();
  strictEqual(sel.origin, "table");
  strictEqual([...sel.rows].join(","), "1,2,3");
  strictEqual(sel.pointKeys.size, 0, "a table selection carries rows only");
  ok(selectionAppliesTo(sel, TAB, TABLE), "its own table in its own tab sees it");
  ok(!selectionAppliesTo(sel, "tab-2", TABLE), "stale after a document (tab) switch");
  ok(!selectionAppliesTo(sel, TAB, "table-2"), "stale on another table");
  ok(!selectionAppliesTo(sel, null, TABLE), "stale with no tab");
});

check("graph points publish precise keys and their rows", () => {
  clearUnifiedSelection();
  const keys = [pointKeyOf("A", 0), pointKeyOf("B", 4)];
  setUnifiedFromGraph({ tabId: TAB, tableId: TABLE, graphId: GRAPH }, keys);
  const sel = getUnifiedSelection();
  strictEqual(sel.origin, "graph");
  strictEqual([...sel.pointKeys].sort().join(","), [...keys].sort().join(","));
  strictEqual([...sel.rows].sort((a, b) => a - b).join(","), "0,4");
  ok(selectionAppliesTo(sel, TAB, TABLE), "the source table reflects the graph's rows");
  ok(!selectionAppliesTo(sel, "tab-2", TABLE), "but not across a document switch");
});

check("a graph reflection rings exactly the drawn points on the published rows", () => {
  // The table -> graph direction: drawn keys are the figure's own; the
  // reflected selection is those keys filtered to the table's rows.
  clearUnifiedSelection();
  setUnifiedFromTable({ tabId: TAB, tableId: TABLE, graphId: null }, [1, 3]);
  const drawn = [pointKeyOf("A", 0), pointKeyOf("A", 1), pointKeyOf("B", 1), pointKeyOf("B", 2), pointKeyOf("A", 3)];
  const reflected = keysInRows(drawn, getUnifiedSelection().rows);
  strictEqual(
    [...reflected].sort().join(","),
    [pointKeyOf("A", 1), pointKeyOf("B", 1), pointKeyOf("A", 3)].sort().join(","),
  );
});

check("Escape semantics: clear empties everything, a stale pick cannot act", () => {
  setUnifiedFromTable({ tabId: TAB, tableId: TABLE, graphId: null }, [7]);
  clearUnifiedSelection();
  const sel = getUnifiedSelection();
  strictEqual(sel.origin, null);
  strictEqual(sel.scope, null);
  ok(!selectionAppliesTo(sel, TAB, TABLE), "nothing applies after Escape");
  clearUnifiedSelection(); // clearing twice is a no-op, not an error
  strictEqual(getUnifiedSelection().origin, null);
});

check("an empty graph publish clears only that graph's own selection", () => {
  clearUnifiedSelection();
  setUnifiedFromGraph({ tabId: TAB, tableId: TABLE, graphId: GRAPH }, [pointKeyOf("A", 1)]);
  setUnifiedFromGraph({ tabId: TAB, tableId: TABLE, graphId: GRAPH }, []);
  strictEqual(getUnifiedSelection().origin, null, "its own empty pick clears");
  setUnifiedFromTable({ tabId: TAB, tableId: TABLE, graphId: null }, [2]);
  setUnifiedFromGraph({ tabId: TAB, tableId: TABLE, graphId: GRAPH }, []);
  strictEqual(getUnifiedSelection().origin, "table", "a table selection survives a graph's empty publish");
});

check("republishing the same selection is a no-op (same state object)", () => {
  clearUnifiedSelection();
  setUnifiedFromTable({ tabId: TAB, tableId: TABLE, graphId: null }, [1, 2]);
  const before = getUnifiedSelection();
  setUnifiedFromTable({ tabId: TAB, tableId: TABLE, graphId: null }, [2, 1]);
  strictEqual(getUnifiedSelection(), before, "no emit loop for an identical republish");
  setUnifiedFromTable({ tabId: TAB, tableId: TABLE, graphId: null }, [1, 2, 3]);
  ok(getUnifiedSelection() !== before, "a changed selection does emit");
});

check("wiring: grid publishes rows, reflects graph rows, Escape clears shared", () => {
  const grid = src("src/views/tables/grid.tsx");
  ok(grid.includes("setUnifiedFromTable({ tabId: activeTabId, tableId: id, graphId: null }"), "grid publishes its row span");
  ok(grid.includes("reflectedRows?.has(r)"), "row headers light graph-picked rows");
  ok(grid.includes("selectionAppliesTo(uni, activeTabId, id)"), "reflection is tab+table scoped");
  const escapeAt = grid.indexOf('else if (e.key === "Escape" && !e.defaultPrevented) {');
  ok(escapeAt > 0 && grid.slice(escapeAt, escapeAt + 700).includes("clearUnifiedSelection()"), "grid Escape clears the shared selection");
  ok(grid.includes("suppressPublish"), "the Escape collapse does not republish");
  ok(
    grid.includes("if (range.r0 !== range.r1) suppressPublish.current = true"),
    "suppress is armed only on a row-span collapse (sweep 140: a single-row multi-column collapse never re-runs the row-keyed publish effect, so arming there swallows the next publish)",
  );
});

check("wiring: graph publishes points, reflects rows once per row set, Escape clears shared", () => {
  const graph = src("src/views/graphs/graph-view.tsx");
  ok(graph.includes("setUnifiedFromGraph({ tabId: activeTabId, tableId: parent?.id ?? null, graphId: node.id }"), "graph publishes its picked points");
  ok(graph.includes("keysInRows(drawnKeys(drawn), uni.rows)"), "other surfaces' rows derive this graph's ring");
  ok(graph.includes("selectionAppliesTo(uni, activeTabId, parent?.id ?? null)"), "reflection is tab+table scoped");
  ok(graph.includes("reflectedSig"), "reflection runs once per published row set");
  const escapeAt = graph.indexOf('if (e.key === "Escape")');
  ok(escapeAt > 0 && graph.slice(escapeAt, escapeAt + 500).includes("clearUnifiedSelection()"), "graph Escape clears the shared selection");
});

let passed = 0;
for (const [name, fn] of queue) {
  await fn();
  passed++;
  console.log(`ok - ${name}`);
}
console.log(`\nseq953: ${passed} checks passed`);
