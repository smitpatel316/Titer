/// <reference types="node" />
// Round 26 Lane D — CodeRabbit burn-down finish pins.
// Run: node --import tsx tests/plane26/cr-burndown.ts
// FIX pins FAIL on origin/main 80a16779 and pass on the lane head;
// CONTROL pins pass on both (ordinary behaviour must not move).
//
// seq794 (PR#49 Med#28 residual): Link/Locate/insert were fixed in Round 12
// (panelsRef/gridRef), but the figure drag-drop handler still commits a plan
// computed BEFORE its confirmReplace await — a concurrent (MCP) figure
// update landing during the confirm is overwritten by the stale plan.
// seq804 (PR#139 Med#55 residual): the .hlx reader + regroup keep a renamed
// summary subcolumn's stored format (Round 12), but the .prism/.pzfx writers
// still identify summary groups by exact canonical suffix text, so a renamed
// subcolumn ("A:Mean" -> "A:Average") exports as raw replicates.
// seq805 (PR#139 Med#56 residual): parseClipboardHTML refuses oversized
// expansions (Round 12), but pasteSpecialBlock then falls back to the TSV
// text — the oversized paste still changes the table instead of refusing.
import { readFileSync } from "node:fs";
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { convertPrism } from "../../src/lib/prism";
import { writePrism } from "../../src/lib/prism-write";
import { parsePzfx } from "../../src/lib/pzfx";
import { writePzfx } from "../../src/lib/pzfx-write";
import { planFigureDrop } from "../../src/lib/figure";
import type { ProjectFilePayload } from "../../src/lib/project-file";
import type { FigurePanel, TableData } from "../../src/store/types";
import { parseClipboardHTML, pasteSpecialBlock } from "../../src/views/tables/table-data";

let passed = 0;
let failed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL - ${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
};
const throws = (fn: () => unknown, sub?: string) => {
  try {
    fn();
  } catch (e) {
    if (sub && !(e instanceof Error && e.message.includes(sub)))
      throw new Error(`threw "${e instanceof Error ? e.message : String(e)}", wanted "${sub}"`);
    return;
  }
  throw new Error("did not throw");
};
void throws;

const groupedSummary = (columns: string[]): TableData => ({
  columns,
  rows: [
    ["r1", "10", "2", "4", "20", "4", "9"],
    ["r2", "12", "3", "4", "22", "6", "9"],
  ],
  groups: 2,
  replicates: 3,
  summaryFormat: "mean-sd-n",
});
const payloadOf = (data: TableData): ProjectFilePayload => ({
  nodes: {
    t1: { id: "t1", type: "table", name: "Summary", parentId: null, tableType: "grouped", data },
  },
  rootOrder: ["t1"],
  childOrder: { t1: [] },
  activeNodeId: "t1",
});
const tableNodeOf = (project: ProjectFilePayload) => {
  const node = Object.values(project.nodes).find((n) => n.type === "table");
  if (!node || node.type !== "table") throw new Error("no table node");
  return node;
};

const main = async () => {
  // ── seq794: drop handler revalidates after the confirm await ──────────
  await check("seq794 FIX drop handler re-plans against latest panels after confirmReplace", () => {
    const src = readFileSync(new URL("../../src/views/figures/figure-view.tsx", import.meta.url), "utf8");
    const at = src.indexOf("registerFigureDropHandler(async");
    ok(at >= 0, "drop handler found");
    const body = src.slice(at, at + 2200);
    const confirmAt = body.indexOf("confirmReplace");
    ok(confirmAt >= 0, "confirmReplace await found in handler");
    const after = body.slice(confirmAt);
    ok(after.includes("panelsRef.current"), "re-plans from panelsRef.current after the await");
    ok(after.includes("planFigureDrop"), "recomputes the plan after the await (not the stale closure plan)");
  });
  await check("seq794 CONTROL planner: concurrent edit removing the confirm need replans clean", () => {
    // Stale target: an image panel (confirm needed). Latest (concurrent MCP
    // update during the confirm): the same cell now holds a blank — a fresh
    // plan against latest needs no confirm and preserves the other panel.
    const imagePanel: FigurePanel = {
      graphId: "", kind: "image", imageName: "a.png", label: "A", title: "",
      row: 0, col: 0, rowSpan: 1, colSpan: 1,
    } as FigurePanel;
    const blankPanel: FigurePanel = {
      graphId: "", kind: "blank", label: "A", title: "", row: 0, col: 0, rowSpan: 1, colSpan: 1,
    } as FigurePanel;
    const other: FigurePanel = {
      graphId: "g2", graphName: "Other", label: "B", title: "", row: 0, col: 1, rowSpan: 1, colSpan: 1,
    } as FigurePanel;
    const source = { kind: "graph" as const, graphId: "g1", graphName: "Dropped" };
    const target = { row: 0, col: 0 };
    const stale = planFigureDrop([imagePanel, other], { rows: 1, cols: 2 }, source, target, new Set(["g1", "g2"]));
    ok(stale !== null && stale.needsConfirm !== null, "stale plan asks to confirm replacing the image");
    const fresh = planFigureDrop([blankPanel, other], { rows: 1, cols: 2 }, source, target, new Set(["g1", "g2"]));
    ok(fresh !== null, "replanned drop still applies");
    strictEqual(fresh.needsConfirm, null);
    ok(fresh.panels.some((p) => p.graphId === "g2"), "concurrent panel survives the replanned commit");
    ok(fresh.panels.some((p) => p.graphId === "g1"), "dropped graph placed");
  });
  await check("seq794 CONTROL planner: graph already placed concurrently replans to refusal", () => {
    const placed: FigurePanel = {
      graphId: "g1", graphName: "Dropped", label: "A", title: "", row: 0, col: 1, rowSpan: 1, colSpan: 1,
    } as FigurePanel;
    const plan = planFigureDrop([placed], { rows: 1, cols: 2 }, { kind: "graph", graphId: "g1", graphName: "Dropped" }, { row: 0, col: 0 }, new Set(["g1"]));
    strictEqual(plan, null);
  });

  // ── seq804: writers keep the stored format across a renamed subcolumn ─
  const renamed = ["Title", "A:Average", "A:SD", "A:N", "B:Average", "B:SD", "B:N"];
  const canonical = ["Title", "A:Mean", "A:SD", "A:N", "B:Mean", "B:SD", "B:N"];
  await check("seq804 FIX .prism export of a renamed summary subcolumn keeps y_sd_n", async () => {
    const written = await writePrism(payloadOf(groupedSummary(renamed)), "2.7.4-test");
    ok(!JSON.stringify(written.report).includes("was written as replicates"), "no replicates-fallback warning");
    const back = await convertPrism(written.bytes, "round-trip.prism");
    strictEqual(tableNodeOf(back.project).data!.summaryFormat, "mean-sd-n");
  });
  await check("seq804 FIX .pzfx export of a renamed summary subcolumn keeps SDN", () => {
    const written = writePzfx(payloadOf(groupedSummary(renamed)), "2.7.4-test");
    ok(!JSON.stringify(written.report).includes("was written as"), "no format-fallback warning");
    const back = parsePzfx(new TextDecoder().decode(written.bytes));
    strictEqual(tableNodeOf(back.project).data!.summaryFormat, "mean-sd-n");
  });
  await check("seq804 CONTROL .prism canonical summary names still round-trip", async () => {
    const written = await writePrism(payloadOf(groupedSummary(canonical)), "2.7.4-test");
    const back = await convertPrism(written.bytes, "round-trip.prism");
    strictEqual(tableNodeOf(back.project).data!.summaryFormat, "mean-sd-n");
  });
  await check("seq804 CONTROL .pzfx canonical summary names still round-trip", () => {
    const written = writePzfx(payloadOf(groupedSummary(canonical)), "2.7.4-test");
    const back = parsePzfx(new TextDecoder().decode(written.bytes));
    strictEqual(tableNodeOf(back.project).data!.summaryFormat, "mean-sd-n");
  });
  await check("seq804 FIX .prism grouped table-of-summaries (derived format) exports y_sd_n", async () => {
    const data: TableData = {
      columns: canonical,
      rows: groupedSummary(canonical).rows,
      groups: 2,
      replicates: 3,
      summary: "sd",
    };
    const written = await writePrism(payloadOf(data), "2.7.4-test");
    const back = await convertPrism(written.bytes, "round-trip.prism");
    strictEqual(tableNodeOf(back.project).data!.summaryFormat, "mean-sd-n");
  });
  await check("seq804 FIX .pzfx grouped table-of-summaries renamed subcolumn keeps SDN", () => {
    const data: TableData = {
      columns: renamed,
      rows: groupedSummary(renamed).rows,
      groups: 2,
      replicates: 3,
      summary: "sd",
    };
    const written = writePzfx(payloadOf(data), "2.7.4-test");
    const back = parsePzfx(new TextDecoder().decode(written.bytes));
    strictEqual(tableNodeOf(back.project).data!.summaryFormat, "mean-sd-n");
  });
  await check("seq804 FIX XY renamed summary subcolumn groups as one summary dataset (both writers)", async () => {
    const data: TableData = {
      columns: ["Title", "X", "A:Average", "A:SD", "A:N"],
      rows: [
        ["r1", "1", "10", "2", "4"],
        ["r2", "2", "12", "3", "4"],
      ],
      summaryFormat: "mean-sd-n",
    };
    const payload: ProjectFilePayload = {
      nodes: { t1: { id: "t1", type: "table", name: "XY", parentId: null, tableType: "xy", data } },
      rootOrder: ["t1"],
      childOrder: { t1: [] },
      activeNodeId: "t1",
    };
    const prismBack = await convertPrism((await writePrism(payload, "2.7.4-test")).bytes, "round-trip.prism");
    ok(tableNodeOf(prismBack.project).data!.columns.includes("A_MEAN"), ".prism readback names the summary dataset");
    const pzfxBack = parsePzfx(new TextDecoder().decode(writePzfx(payload, "2.7.4-test").bytes));
    ok(tableNodeOf(pzfxBack.project).data!.columns.includes("A_MEAN"), ".pzfx readback names the summary dataset");
  });
  await check("seq804 CONTROL declared format on replicate-named columns still falls back loudly (.prism)", async () => {
    const data: TableData = {
      columns: ["Title", "A:Y1", "A:Y2", "A:Y3"],
      rows: [["r1", "1", "2", "3"]],
      groups: 1,
      replicates: 3,
      summaryFormat: "mean-sd-n",
    };
    const written = await writePrism(payloadOf(data), "2.7.4-test");
    ok(JSON.stringify(written.report).includes("was written as replicates"), "mismatch still warns");
    const back = await convertPrism(written.bytes, "round-trip.prism");
    ok(tableNodeOf(back.project).data!.summaryFormat !== "mean-sd-n", "mismatch does not claim the format");
  });

  // ── seq805: oversized HTML paste refuses (no TSV fallback) ────────────
  const oversizedCells = Array.from({ length: 10 }, () => `<td colspan="1000" rowspan="1000">x</td>`).join("");
  const oversizedHtml = `<table><tr>${oversizedCells}</tr></table>`;
  await check("seq805 FIX pasteSpecialBlock refuses oversized HTML instead of falling back to text", () => {
    deepStrictEqual(
      pasteSpecialBlock(oversizedHtml, "a\tb\nc\td", { olderTextFormat: false, manyDigits: false }, null),
      [],
    );
  });
  await check("seq805 CONTROL parseClipboardHTML still refuses oversized expansion ([])", () => {
    deepStrictEqual(parseClipboardHTML(oversizedHtml, false), []);
  });
  await check("seq805 CONTROL no-table HTML still falls back to the text", () => {
    deepStrictEqual(
      pasteSpecialBlock("<p>no table here</p>", "a\tb", { olderTextFormat: false, manyDigits: false }, null),
      [["a", "b"]],
    );
  });
  await check("seq805 CONTROL ordinary merged HTML still expands", () => {
    const html = `<table><tr><td colspan="2">head</td><td>3</td></tr><tr><td>1</td><td>2</td><td>4</td></tr></table>`;
    deepStrictEqual(pasteSpecialBlock(html, "x", { olderTextFormat: false, manyDigits: false }, null), [
      ["head", null, "3"],
      ["1", "2", "4"],
    ]);
  });

  console.log(`\nplane26/cr-burndown: ${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
};

void main();
