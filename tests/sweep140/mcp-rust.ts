/// <reference types="node" />
// Sweep 140 lane pins (mcp-rust): window e2fc5b48..23729c29.
// Run: node --import tsx tests/sweep140/mcp-rust.ts
// Pins unrun at lane time — full gate owed at drain.
import assert from "node:assert/strict";
import { FormulaModel } from "../../src/lib/formula-engine";
import { parseProjectText, type ProjectFilePayload } from "../../src/lib/project-file";
import { writePzfx } from "../../src/lib/pzfx-write";
import type { TableData } from "../../src/store/types";

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
}

// ── Formula rewire propagates downstream (sweep 140) ───────────────────
// Growing the grid rewires a clipped range (SUM(A1:A999)) and adds the
// formula to the affected set — but the propagation queue was seeded
// with only the changed cells, and the rewired formula was already
// "affected", so its dependents were never traversed and kept stale
// resolved values.
await test("a rewired range formula's dependents recalculate when the grid grows", () => {
  const model = new FormulaModel();
  model.rebuildFromMatrix([[1, "=SUM(A1:A999)", "=B1*2", "=C1+1"]]);
  assert.equal(model.getResolvedAt(0, 1), 1);
  assert.equal(model.getResolvedAt(0, 2), 2);
  assert.equal(model.getResolvedAt(0, 3), 3);
  model.setCellRaw(5, 0, 10);
  assert.equal(model.getResolvedAt(0, 1), 11, "the range reaches the new row");
  assert.equal(model.getResolvedAt(0, 2), 22, "the direct dependent follows");
  assert.equal(model.getResolvedAt(0, 3), 23, "the whole downstream chain follows");
});

// ── Split .pzfx tables count re-emitted titles per part (sweep 140) ────
// A table split into one per Y format re-emits its X title and row
// titles in every part; the line-break warning counted each once, so
// a split table's break/fallback counts were undercounted.
await test("split pzfx table counts X and row titles once per emitted part", () => {
  const data: TableData = {
    columns: ["Title", "\n", "A:Y1", "A:Y2", "B"],
    rows: [["\n", "0", "1", "2", "3"]],
  };
  const payload = {
    nodes: {
      t1: { id: "t1", type: "table", name: "T", parentId: null, tableType: "xy", data },
    },
    rootOrder: ["t1"],
    childOrder: { t1: [] },
    activeNodeId: "t1",
  } as unknown as ProjectFilePayload;
  const issues = writePzfx(payload, "2.12.0").report.issues.map((i) => i.message).join("\n");
  // Two parts (replicates + values): X title "\n" twice, row title
  // "\n" twice — 4 break titles, 2 of them fallback X titles, 2 of
  // them blank row titles.
  assert.ok(issues.includes("4 titles with a line break"), issues);
  assert.ok(issues.includes("2 titles holding only line breaks read back blank"), issues);
  assert.ok(
    issues.includes("2 titles holding only line breaks take the reader's fallback name"),
    issues,
  );
});

// ── Malformed drawing emphasis past the cap is not double-counted ──────
// readDrawings counted malformed emphasis on every valid drawing,
// including ones the MAX_DRAWINGS cap then dropped — those are
// already named by the cap warning.
const fileWithDrawings = (drawings: unknown[]) =>
  JSON.stringify({
    app: "titer",
    project: {
      nodes: {
        t1: {
          id: "t1",
          type: "table",
          name: "T",
          parentId: null,
          tableType: "column",
          data: { columns: ["Title", "A"], rows: [["r1", "1"]] },
        },
        g1: {
          id: "g1",
          type: "graph",
          name: "Plot",
          parentId: "t1",
          graphType: "individual",
          graphOptions: { drawings },
        },
      },
      rootOrder: ["t1"],
      childOrder: { t1: ["g1"] },
      activeNodeId: "g1",
    },
  });

await test("emphasis warning counts only drawings the cap keeps", () => {
  const good = { kind: "text", x0: 1, y0: 2, text: "Peak", width: 1.5, dash: "solid" };
  const drawings = [
    ...Array.from({ length: 200 }, () => ({ ...good })),
    { ...good, bold: "yes" },
  ];
  const parsed = parseProjectText(fileWithDrawings(drawings));
  if ("error" in parsed) throw new Error(parsed.error);
  const messages = parsed.issues.map((i) => i.message);
  assert.ok(
    messages.some((m) => m.includes("past the 200")),
    `cap warning present: ${messages.join(" | ")}`,
  );
  assert.ok(
    !messages.some((m) => m.includes("bold/italic/underline setting")),
    `no emphasis warning for the capped drawing: ${messages.join(" | ")}`,
  );
  // Control: the same malformed drawing inside the cap still warns.
  const inside = parseProjectText(fileWithDrawings([{ ...good, bold: "yes" }]));
  if ("error" in inside) throw new Error(inside.error);
  assert.ok(
    inside.issues.some((i) => i.message.includes("1 drawing had a bold/italic/underline setting")),
    inside.issues.map((i) => i.message).join(" | "),
  );
});

console.log(`\nsweep140/mcp-rust: ${passed} passed`);
