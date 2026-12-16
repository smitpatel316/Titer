/// <reference types="node" />
// Plane 8 lane B — pinned follow-ups re-audit (seq 755-787) pins.
//
// Verdicts re-verified against origin/main @ c122cf5d (see PR body for
// the full 755-787 table). This file pins, machine-readably:
//   - 761 (behavioral): titer_build_graph forwards `name` to the store
//     createGraph as its 5th arg (create-with-name, one undo step), the
//     drawn title follows the name, and a sibling-name clash refuses
//     BEFORE anything is created. Regression pin: production shipped
//     this on main (c6a72033); the FAIL->PASS flip lives in
//     tests/plane/equiv-staleness.ts whose 3-arg mock this lane fixed.
//   - 771 (behavioral): a bubble plot over the point cap restores every
//     point through vectorTraces (export) — and rasterTraces still
//     decimates (PINNED remainder: #191 defect A, open plane7 lane F).
//   - 780/783 (source): the two builds of this lane — fallback menubar
//     roving tabindex + TabBar Alt+Arrow keyboard reorder. Both FAIL on
//     base (absent) and pass here; UI behaviour is pinned in
//     tests/ui/pinned-followups8.spec.ts.
//   - Shipped-state source pins for the audit trail: 755/756 absent on
//     main (HELD/blocked on #132), 759 engine present + production host
//     still missing readTableData on main (fix on open #190), 779
//     Ctrl+Shift+F2 nested rename, 784 zero bare text-red-600, 787
//     merge .pzf in GUI + MCP executors, 778 descriptive scaling.
//
// Run: node --import tsx tests/plane8/pinned-followups.ts

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { executeJob, type JobDeps } from "../../src/store/mcp-dispatch";
import { makeInitialState, reducer, type Action } from "../../src/store/use-project-store";
import type { TableData } from "../../src/store/types";
import { GRAPHS, newGraphOptions, plotColumns } from "../../src/views/graphs";
import { paintOf, rasterTraces, vectorTraces } from "../../src/views/graphs/plot-helpers";
import { readTable } from "../../src/lib/dataset";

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

const src = (rel: string): string => readFileSync(join(process.cwd(), rel), "utf8");

// ── 761 behavioral: name forwarding through executeJob ─────────────────

function headlessStore() {
  let s = makeInitialState();
  let n = 0;
  const gen = (t: string) => `${t}_p8${String(++n).padStart(7, "0")}`;
  const dispatch = (action: Action) => {
    s = reducer(s, action);
  };
  return { state: () => s, dispatch, gen };
}

const XY: TableData = {
  columns: ["Title", "X", "Y1"],
  rows: [
    ["r1", "1", "10"],
    ["", "", ""],
    ["r3", "3", "30"],
  ],
};

async function test761(): Promise<void> {
  const store = headlessStore();
  const tableId = store.gen("table");
  store.dispatch({ type: "createTable", id: tableId, tableType: "xy", data: XY, name: "Assay 1" });
  const takenId = store.gen("graph");
  store.dispatch({
    type: "create",
    node: { id: takenId, type: "graph", name: "Taken", parentId: tableId, graphType: "xy-scatter", graphOptions: {} as never },
  });
  const calls: { title?: string; name?: string }[] = [];
  const never = (): never => {
    throw new Error("unused in this lane");
  };
  const deps: JobDeps = {
    getState: () => {
      const s = store.state();
      return {
        nodes: s.nodes,
        rootOrder: s.rootOrder,
        childOrder: s.childOrder,
        activeNodeId: s.activeNodeId,
        filePath: s.filePath,
        isDirty: s.isDirty,
        revision: s.revision,
        past: s.past,
        future: s.future,
      };
    },
    cacheAnalysisResult: (id, result) => store.dispatch({ type: "cacheAnalysisResult", id, result }),
    createAnalysis: never,
    actions: {
      createGraph: (p: string, t: string, options: { title?: string }, _srcTableIds?: unknown, name?: string) => {
        calls.push({ title: options?.title, name });
        const id = store.gen("graph");
        store.dispatch({
          type: "create",
          node: { id, type: "graph", name: name ?? "Graph", parentId: p, graphType: t, graphOptions: options ?? ({} as never) } as never,
        });
        return id;
      },
    } as unknown as JobDeps["actions"],
  };
  const job = (args: unknown) => ({ job_id: "job-p8", project_id: "project-1", action: "build-graph", args, revision: 0 }) as never;

  await executeJob(job({ table_id: tableId, graph_type: "xy-scatter", name: "My Graph" }), deps);
  check("761: build-graph forwards name as createGraph's 5th arg (create-with-name)", calls[0]?.name === "My Graph", JSON.stringify(calls[0]));
  check("761: drawn title follows the requested name", calls[0]?.title === "My Graph", JSON.stringify(calls[0]));
  check("761: node carries the requested name (one undo step)", Object.values(store.state().nodes).some((n) => n.name === "My Graph"));

  const before = calls.length;
  let threw = "";
  try {
    await executeJob(job({ table_id: tableId, graph_type: "xy-scatter", name: "Taken" }), deps);
  } catch (e) {
    threw = e instanceof Error ? e.message : String(e);
  }
  check("761: sibling-name clash throws naming the clash", /Taken/.test(threw) && /already|exists/.test(threw), threw);
  check("761: clash creates nothing (refusal precedes createGraph)", calls.length === before);

  await executeJob(job({ table_id: tableId, graph_type: "xy-scatter", options: { title: "" } }), deps);
  check("761: explicit blank title wins over every suggestion", calls[calls.length - 1]?.title === "");
}

// ── 771 behavioral: bubble cap restore paths ───────────────────────────

function test771(): void {
  const rows = Array.from({ length: 6001 }, (_, i) => [`S${i}`, String(i), String(i % 97), "10"]);
  const table = readTable({ columns: ["Title", "H", "W", "N"], rows } as TableData);
  const options = { ...newGraphOptions("bubble-plot"), xVariable: "H", yVariable: "W", bubbleSizeVariable: "N" };
  const cols = plotColumns(table, "bubble-plot", options, "multiple");
  const fig = GRAPHS["bubble-plot"].build(cols, options, paintOf(options, 1), table.titles);
  const screen = fig.data as { x: number[] }[];
  check("771: screen decimates over the cap and names it", (screen[0]?.x.length ?? 0) < 6001 && (screen[0]?.x.length ?? 0) > 0, `drawn=${screen[0]?.x.length}`);
  const vec = vectorTraces(fig.data) as { x: number[] }[];
  check("771: vector export restores every point (6001)", vec.length === 1 && vec[0]?.x.length === 6001, `vector=${vec.map((t) => t.x?.length).join(",")}`);
  // PINNED REMAINDER (#191 defect A, open): the WebGL raster hybrid does
  // not yet restore denseFullPoints for the points part. When #191 lands
  // this check must flip to === 6001 alongside its own pin A.
  const ras = rasterTraces(fig.data) as { x: number[] }[];
  check("771 PINNED: raster hybrid still exports the decimated subset (#191 defect A)", ras.length === 1 && ras[0]?.x.length === screen[0]?.x.length, `raster=${ras.map((t) => t.x?.length).join(",")} screen=${screen[0]?.x.length}`);
}

// ── 780/783 source pins (this lane's builds) ───────────────────────────

function testBuilds(): void {
  const native = src("src/native.ts");
  const barStart = native.indexOf("function installFallbackMenuBar");
  const barBody = barStart >= 0 ? native.slice(barStart, barStart + 5000) : "";
  check("780: fallback menubar roves one Tab stop (tabIndex seeded 0/-1)", barBody.includes("b.tabIndex = b === roveTarget ? 0 : -1"), "rove seeding absent");
  check("780: fallback menubar ArrowLeft/Right/Home/End move focus", ["ArrowRight", "ArrowLeft", '"Home"', '"End"'].every((k) => barBody.includes(k)));

  const tabBar = src("src/components/tab-bar.tsx");
  check("783: TabBar Alt+Arrow reorders via moveTab (keyboard drag equivalent)", tabBar.includes('e.altKey && (e.key === "ArrowRight" || e.key === "ArrowLeft")') && tabBar.includes("actions.moveTab(tab.id, target)"));
  check("783: TabBar reorder is announced (polite status region)", tabBar.includes('data-testid="tabbar-announcer"') && tabBar.includes("moved to position"));
}

// ── Shipped-state source pins (audit trail) ────────────────────────────

function testAuditTrail(): void {
  // 755/756: implemented on open #132 only — absent on main by design
  // (key ceremony HELD; this lane must not touch #132 or generate keys).
  check("755/756: publisher attestation ABSENT on main (held on #132)", !existsSync(join(process.cwd(), "src/plugins/publisher-attestation.ts")));
  const guardFiles = ["src/plugins/ipc-guard.ts", "src/store/mcp-dispatch.ts"];
  check("756: boundProjectId ABSENT on main (guard scope lives on #132)", guardFiles.every((f) => !src(f).includes("boundProjectId")));

  // 759: engine verification present on main; production host surface
  // still missing readTableData on main — the fix is complete on open
  // #190 (plane7/pinned-divergences) and must not be duplicated here.
  check("759: engine verifies via host.readTableData when offered", src("src/workflows/run.ts").includes("host.readTableData"));
  check("759: production host offers NO readTableData on main (fix on #190)", !src("src/store/workflow-host.ts").includes("readTableData:"));

  // 779 remainder shipped on main: Ctrl+Shift+F2 nested top-group rename.
  check("779: Ctrl+Shift+F2 opens the nested top-group rename", src("src/views/tables/grid.tsx").includes('e.key === "F2" && e.shiftKey && e.ctrlKey && nested'));

  // 784: no bare failing red token returns to src.
  const walk = (dir: string): string[] =>
    readdirSync(join(process.cwd(), dir), { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
    );
  const redHits = walk("src")
    .filter((f) => /\.(ts|tsx)$/.test(f))
    .filter((f) => src(f).includes("text-red-600"));
  check("784: zero bare text-red-600 in src (AA token everywhere)", redHits.length === 0, redHits.join(","));

  // 787: merge .pzf in both executors on main.
  check("787: GUI merge accepts .pzf (document-import)", src("src/store/document-import.ts").includes("Seq 787"));
  check("787: MCP merge executor accepts .pzf (mcp-document)", src("src/store/mcp-document.ts").includes("Seq 787"));

  // 778: descriptive statistics run through extremeScale on main.
  check("778: descriptive-statistics scales extreme magnitudes", src("src/stats/column/descriptive-statistics.ts").includes("extremeScale"));
}

await test761();
test771();
testBuilds();
testAuditTrail();

console.log(`\nplane8/pinned-followups: ${checks - failures}/${checks} checks passed, ${failures} failed`);
if (failures > 0) process.exit(1);
