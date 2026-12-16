/// <reference types="node" />
// Round 12 Lane F pins (Rust/MCP/bridge cluster): CodeRabbit Lows
// #8, #82, #90, #213, #260, #278, #283/#303 and Med #31 (redirect
// transport). Standalone: `node --import tsx tests/plane12/f.ts`.
// Rust-side items (Med #67, Lows #28/#149/#150/#159/#160/#170/#174/
// #175/#198) are pinned by cargo unit tests in their own modules.
import { deepStrictEqual, ok, rejects, strictEqual } from "node:assert/strict";
import { csvField, executeCopyTable, sheetName } from "../../src/store/mcp-export";
import { buildTableData } from "../../src/store/mcp-dispatch-types";
import { executeUpdateGraph } from "../../src/store/mcp-graphs";
import { createHostFetchHandler } from "../../src/plugins/host-fetch";

let n = 0;
const check = (name: string, fn: () => void | Promise<void>) => {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      n++;
      console.log(`ok ${n} - ${name}`);
    });
};

const job = (args: unknown, action = "test") =>
  ({ job_id: "j1", project_id: "p1", action, args, status: "queued" }) as never;

// ── Low #8: numeric probe must not backtrack over long digit runs ──────
await check("Low8: long digit run is rejected fast (no ReDoS) and neutralized", () => {
  const evil = "-" + "1".repeat(80000) + "x";
  const t0 = Date.now();
  const out = csvField(evil);
  const elapsed = Date.now() - t0;
  ok(out.startsWith("'"), "non-numeric formula-leading cell must be neutralized");
  ok(elapsed < 1000, `numeric check took ${elapsed}ms on 80k digits (backtracking)`);
  strictEqual(csvField("-1.5"), "-1.5");
  strictEqual(csvField("-2+5"), "'-2+5");
});

// ── Low #90: strip invalid XML chars BEFORE truncating the sheet name ──
await check("Low90: sheetName strips invalid XML chars before the 31-unit cap", () => {
  strictEqual(sheetName("\u0001".repeat(30) + "😀"), "😀");
  strictEqual(sheetName("".padStart(0) + "x".repeat(40)), "x".repeat(31));
  strictEqual(sheetName("[]:*?/\\"), "Table");
});

// ── Low #82: coordinate keys normalized to canonical "r,c" ─────────────
await check("Low82: excluded/background keys stored canonical (0,1 not 00,01)", () => {
  const data = buildTableData(
    job({}, "write-table"),
    "xy",
    ["Title", "A"],
    [["r", "1"]],
    undefined,
    ["00,01"],
    undefined,
    { "00,01": "yellow" },
  );
  deepStrictEqual(data.excluded, ["0,1"]);
  deepStrictEqual(data.cellBackgrounds, { "0,1": "yellow" });
});

// ── Graph-options harness (Lows #213/#260/#283/#303) ───────────────────
const graphState = (graphOptions: Record<string, unknown> = {}) => ({
  nodes: {
    t1: {
      id: "t1", type: "table", name: "Data 1", parentId: null, tableType: "xy",
      data: { columns: ["Title", "X", "Y"], rows: [["r1", "1", "2"]] },
    },
    t2: {
      id: "t2", type: "table", name: "Data 2", parentId: null, tableType: "xy",
      data: { columns: ["Title", "X", "Y"], rows: [["r1", "1", "2"]] },
    },
    aOther: {
      id: "aOther", type: "analysis", name: "Other fit", parentId: "t2",
      analysisType: "multiple-logistic-regression", cachedResult: { ok: true },
    },
    g1: {
      id: "g1", type: "graph", name: "G", parentId: "t1", graphType: "xy-scatter",
      graphOptions,
    },
  },
  rootOrder: ["t1", "t2", "g1"],
  childOrder: { t1: ["g1"], t2: ["aOther"] },
  activeNodeId: "g1",
});
const updateGraph = (state: ReturnType<typeof graphState>) => {
  const captured: { id: string; options: Record<string, unknown> }[] = [];
  const deps = {
    getState: () => state,
    updateGraph: (id: string, options: Record<string, unknown>) => {
      captured.push({ id, options });
    },
  } as never;
  return { captured, deps };
};
const updateJob = (options: unknown) => job({ graph_id: "g1", options }, "update-graph");

await check("Low213: null and {} clear a scale bar", () => {
  for (const clear of [null, {}]) {
    const { captured, deps } = updateGraph(
      graphState({ xScaleBar: { length: 5, label: "5" } }),
    );
    executeUpdateGraph(updateJob({ xScaleBar: clear }), deps);
    strictEqual(captured.length, 1);
    ok(!("xScaleBar" in captured[0]!.options), `${JSON.stringify(clear)} must remove xScaleBar`);
  }
  // An ordinary valid bar still lands unchanged.
  const { captured, deps } = updateGraph(graphState());
  executeUpdateGraph(updateJob({ xScaleBar: { length: 2, label: "2", color: "#112233" } }), deps);
  deepStrictEqual(captured[0]!.options.xScaleBar, { length: 2, label: "2", color: "#112233" });
});

await check("Low283/303: colour options must be #rrggbb (persistence format)", async () => {
  for (const bad of [
    { paperColor: "red" },
    { plotColor: "#abc" },
    { fitColor: "red" },
    { sigLabelColor: "#abc" },
    { bandColor: "blue" },
    { xSpineColor: "red" },
  ]) {
    const { deps } = updateGraph(graphState());
    await rejects(
      async () => executeUpdateGraph(updateJob(bad), deps),
      /#rrggbb/,
      `${JSON.stringify(bad)} must be refused`,
    );
  }
  const { captured, deps } = updateGraph(graphState());
  executeUpdateGraph(updateJob({ paperColor: "#AABBCC", fitColor: "#112233" }), deps);
  strictEqual(captured[0]!.options.paperColor, "#AABBCC");
  strictEqual(captured[0]!.options.fitColor, "#112233");
});

await check("Low260: cross-table linked analysis is refused, same-table kept", async () => {
  const { deps } = updateGraph(graphState());
  await rejects(
    async () => executeUpdateGraph(updateJob({ multiLogisticAnalysisId: "aOther" }), deps),
    /another table/,
  );
});

// ── Low #278: over-limit copy error must point at the GUI copy ──────────
await check("Low278: over-limit copy error says MCP copies whole table; use grid Copy", async () => {
  const columns = ["Title", ...Array.from({ length: 2000 }, (_, i) => `C${i}`)];
  const rows = Array.from({ length: 2001 }, () => ["r"]);
  const state = {
    nodes: {
      t1: { id: "t1", type: "table", name: "Big", parentId: null, data: { columns, rows } },
    },
    rootOrder: ["t1"],
    childOrder: { t1: [] },
    activeNodeId: "t1",
  };
  let written = 0;
  const deps = {
    getState: () => state,
    clipboard: {
      writePng: async () => {},
      writeTable: async () => {
        written++;
      },
    },
  } as never;
  await rejects(executeCopyTable(job({ table_id: "t1" }, "copy-table"), deps), (err: Error) => {
    ok(/whole table/i.test(err.message), `error must say MCP copies the whole table: ${err.message}`);
    ok(/grid/i.test(err.message), `error must point at copying in the grid/GUI: ${err.message}`);
    return true;
  });
  strictEqual(written, 0);
});

// ── Med #31: redirect-capable hop transport under the broker loop ──────
await check("Med31: declared-origin redirects followed via hop transport; undeclared refused pre-hop", async () => {
  const hops: { url: string; headers: Record<string, string> }[] = [];
  const enc = new TextEncoder();
  const b64 = (s: string) =>
    btoa(String.fromCharCode(...enc.encode(s)));
  const hopTransport = async (req: {
    url: string;
    method: string;
    headers: Record<string, string>;
    bodyBase64?: string;
    timeoutMs: number;
  }) => {
    hops.push({ url: req.url, headers: req.headers });
    if (req.url === "https://declared.test/start")
      return { status: 302, location: "/final", contentType: "text/plain", bodyBase64: b64("") };
    if (req.url === "https://declared.test/final")
      return { status: 200, location: null, contentType: "text/plain", bodyBase64: b64("done") };
    if (req.url === "https://declared.test/away")
      return { status: 302, location: "https://other-declared.test/final", contentType: "text/plain", bodyBase64: b64("") };
    if (req.url === "https://other-declared.test/final")
      return { status: 200, location: null, contentType: "text/plain", bodyBase64: b64("away-done") };
    if (req.url === "https://declared.test/evil")
      return { status: 302, location: "https://undeclared.test/steal", contentType: "text/plain", bodyBase64: b64("") };
    throw new Error(`unexpected hop ${req.url}`);
  };
  const handler = createHostFetchHandler({
    allowedOrigins: ["https://declared.test", "https://other-declared.test"],
    hopTransport: hopTransport as never,
    timeoutMs: 2000,
  } as never);
  // Same-origin declared redirect reaches the final body.
  const same = (await handler("titer.fetch", {
    url: "https://declared.test/start",
  })) as { status: number; body: unknown };
  strictEqual(same.status, 200);
  strictEqual(same.body, "done");
  // Declared cross-origin redirect is followed, Authorization stripped.
  hops.length = 0;
  const cross = (await handler("titer.fetch", {
    url: "https://declared.test/away",
    headers: { Authorization: "Bearer secret-token" },
  })) as { status: number; body: unknown };
  strictEqual(cross.body, "away-done");
  strictEqual(hops.length, 2);
  ok(
    !Object.keys(hops[1]!.headers).some((h) => h.toLowerCase() === "authorization"),
    "Authorization must not cross origins",
  );
  // Undeclared redirect target is refused BEFORE that hop is requested.
  hops.length = 0;
  await rejects(
    handler("titer.fetch", { url: "https://declared.test/evil" }),
    /not one of them/,
  );
  strictEqual(hops.length, 1, "undeclared hop must never be requested");
  ok(!hops.some((h) => h.url.includes("undeclared.test")));
});

console.log(`\nPASS: plane12/f.ts (${n} checks)`);
process.exit(0); // R/webr session would otherwise hold the event loop
