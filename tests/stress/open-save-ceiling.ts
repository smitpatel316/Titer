/// <reference types="node" />
// L1 stress pins (lane stress/open-save-ceiling): .hlx open/save behavior at
// the ceiling — round-trip integrity at 100k rows, loud caps, malformed-file
// handling, and correctness of the formerly super-linear load paths at
// object/column scale. These pin BEHAVIOR (values, counts, warnings), never
// timings; wall-clock numbers live in the PR body.
//
// Run: node --import tsx tests/stress/open-save-ceiling.ts
// Scale knobs for base-vs-head proofs (same assertions, larger shapes —
// on the unfixed code the many-tables / nested-wide / grouped-wide cases
// do not finish in reasonable time):
//   L1_TABLES=20000        many-tables project (default 3000)
//   L1_NESTED=200          nested G x G wide table (default 40)
//   L1_GROUPED=1000        grouped-wide mismatch rebuild (default 60)
//   L1_BIG=1               >64 MiB characterization (default off)
import { ok, strictEqual } from "node:assert/strict";
import { createHash } from "node:crypto";
import { parseProjectText, serializeProjectFile, type ProjectFilePayload } from "../../src/lib/project-file";

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const payload = (nodes: ProjectFilePayload["nodes"], rootOrder: string[]): ProjectFilePayload =>
  ({ nodes, rootOrder, childOrder: {}, activeNodeId: rootOrder[0] }) as ProjectFilePayload;

function hashRows(p: ProjectFilePayload): string {
  const h = createHash("sha256");
  for (const id of Object.keys(p.nodes).sort()) {
    const rows = p.nodes[id].data?.rows ?? [];
    h.update(`n=${rows.length}\n`);
    for (const r of rows) h.update(JSON.stringify(r) + "\n");
  }
  return h.digest("hex");
}

function opened(text: string): Extract<ReturnType<typeof parseProjectText>, { project: ProjectFilePayload }> {
  const parsed = parseProjectText(text, { allowEmpty: true });
  ok(!("error" in parsed), `expected a successful open, got: ${JSON.stringify(parsed).slice(0, 200)}`);
  return parsed;
}

// ── 1. Round-trip deep hash at 100k rows (XY and Column) ──────────────────
for (const tableType of ["xy", "column"] as const) {
  const rnd = mulberry(tableType === "xy" ? 42 : 7);
  const rows: string[][] = [];
  for (let i = 0; i < 100_000; i++) {
    rows.push(tableType === "xy" ? [`R${i}`, (i * 0.001 + rnd()).toFixed(6), (rnd() * 100).toFixed(6)] : [`R${i}`, (rnd() * 1000).toFixed(4)]);
  }
  const proj = payload(
    {
      t1: {
        id: "t1",
        type: "table",
        name: "Big",
        parentId: null,
        tableType,
        data: { columns: tableType === "xy" ? ["Title", "X", "Y"] : ["Title", "A"], rows },
      },
    } as never,
    ["t1"],
  );
  const want = hashRows(proj);
  const once = opened(serializeProjectFile(proj));
  strictEqual(hashRows(once.project), want, `${tableType}: first open must keep every cell`);
  strictEqual((once.project.nodes.t1.data?.rows ?? []).length, 100_000);
  const twice = opened(serializeProjectFile(once.project));
  strictEqual(hashRows(twice.project), want, `${tableType}: open -> save -> open must keep every cell`);
  console.log(`ok round-trip ${tableType} 100k rows (deep hash stable across two opens)`);
}

// ── 2. Loud caps: drawings/refLines past the cap warn instead of vanishing ─
{
  const drawings = Array.from({ length: 250 }, (_, i) => ({ kind: "text", x0: i, y0: i, text: `d${i}` }));
  const refLines = Array.from({ length: 15 }, (_, i) => ({ value: i }));
  const proj = payload(
    {
      t1: { id: "t1", type: "table", name: "T", parentId: null, tableType: "xy", data: { columns: ["Title", "X", "Y"], rows: [["r1", "1", "2"]] } },
      g1: { id: "g1", type: "graph", name: "G", parentId: "t1", graphType: "xy-scatter", graphOptions: { drawings, refLines } },
    } as never,
    ["t1"],
  );
  const p = opened(serializeProjectFile(proj));
  const opts = p.project.nodes.g1.graphOptions as { drawings?: unknown[]; refLines?: unknown[] };
  strictEqual(opts.drawings?.length, 200, "drawings cap keeps the first 200");
  strictEqual(opts.refLines?.length, 10, "refLines cap keeps the first 10");
  const msgs = p.issues.map((i) => i.message);
  ok(msgs.some((m) => /drawings past the 200/.test(m) && /left out/.test(m)), `dropped drawings must be named: ${msgs.join(" | ")}`);
  ok(msgs.some((m) => /reference lines past the 10/.test(m) && /left out/.test(m)), `dropped reference lines must be named: ${msgs.join(" | ")}`);
  console.log("ok caps are loud (drawings/refLines overflow named in open issues)");
}

// ── 3. Malformed text returns { error }, never throws ──────────────────────
{
  const truncated = serializeProjectFile(
    payload({ t1: { id: "t1", type: "table", name: "T", parentId: null, tableType: "column", data: { columns: ["Title", "A"], rows: [["r1", "1"], ["r2", "2"]] } } } as never, ["t1"]),
  ).slice(0, 40);
  const bad = parseProjectText(truncated);
  ok("error" in bad, "truncated JSON must return { error }");
  const deep = "[".repeat(100_000) + "]".repeat(100_000);
  const deepText = `{"app":"titer","project":{"nodes":{"t1":{"id":"t1","type":"table","name":"T","parentId":null,"tableType":"column","data":{"columns":["Title","A"],"rows":[["r1",${deep}]]}}},"rootOrder":["t1"],"childOrder":{},"activeNodeId":"t1"}}`;
  const deepBad = parseProjectText(deepText);
  ok("error" in deepBad, "stack-deep nesting must return { error }, not throw");
  // The one preserved throw (seq 746, pinned in checks.ts): empty text
  // without allowEmpty (merge/import) still fails by exception.
  let emptyThrew = false;
  try {
    parseProjectText("");
  } catch {
    emptyThrew = true;
  }
  ok(emptyThrew, "empty text without allowEmpty must still throw (seq 746)");
  console.log("ok malformed/deep-nested text returns { error } (no throw); empty-without-allowEmpty still throws");
}

// ── 4. Many tables: every table and child survives, order intact ──────────
{
  const n = Number(process.env.L1_TABLES ?? 3000);
  const nodes: Record<string, unknown> = {};
  const order: string[] = [];
  for (let i = 0; i < n; i++) {
    nodes[`t${i}`] = { id: `t${i}`, type: "table", name: `T${i}`, parentId: null, tableType: "column", data: { columns: ["Title", "A"], rows: [["r1", "1"], ["r2", "2"]] } };
    nodes[`g${i}`] = { id: `g${i}`, type: "graph", name: `G${i}`, parentId: `t${i}`, graphType: "xy-scatter", graphOptions: {} };
    order.push(`t${i}`);
  }
  const p = opened(serializeProjectFile(payload(nodes as never, order)));
  strictEqual(Object.keys(p.project.nodes).length, 2 * n);
  strictEqual(p.project.rootOrder.length, n);
  for (let i = 0; i < n; i++) {
    ok((p.project.childOrder[`t${i}`] ?? []).includes(`g${i}`), `table ${i} must keep its graph in child order`);
  }
  console.log(`ok many-tables project (${n} tables) opens complete`);
}

// ── 5. Nested wide table: shape recovered from columns, values stay put ───
{
  const g = Number(process.env.L1_NESTED ?? 40);
  const s = g;
  const cols = ["Title"];
  for (let gi = 0; gi < g; gi++) for (let si = 0; si < s; si++) cols.push(`G${gi}:S${si}:R1`);
  const row = ["r1", ...cols.slice(1).map((_, i) => `${i}`)];
  const proj = payload(
    { t1: { id: "t1", type: "table", name: "N", parentId: null, tableType: "nested", data: { columns: cols, rows: [row], groups: g, subgroups: s, replicates: 1 } } } as never,
    ["t1"],
  );
  const p = opened(serializeProjectFile(proj));
  const data = p.project.nodes.t1.data!;
  strictEqual(data.groups, g);
  strictEqual(data.subgroups, s);
  strictEqual(data.replicates, 1);
  // G1:S2 is column index 1 + (1*s + 2); its value must still be there.
  strictEqual(data.rows[0][1 + (1 * s + 2)], `${1 * s + 2}`);
  console.log(`ok nested-wide ${g}x${s} opens with shape and values intact`);
}

// ── 6. Grouped mismatch rebuild: declared counts lie, columns win ─────────
{
  const g = Number(process.env.L1_GROUPED ?? 60);
  const r = 3;
  const cols = ["Title"];
  for (let gi = 0; gi < g; gi++) for (let ri = 0; ri < r; ri++) cols.push(`G${gi}:Y${ri + 1}`);
  const rows = [["r1", ...cols.slice(1).map((_, i) => `${i}`)]];
  const proj = payload(
    { t1: { id: "t1", type: "table", name: "G", parentId: null, tableType: "grouped", data: { columns: cols, rows, groups: 999, replicates: 999 } } } as never,
    ["t1"],
  );
  const p = opened(serializeProjectFile(proj));
  strictEqual(p.project.nodes.t1.data?.groups, g);
  strictEqual(p.project.nodes.t1.data?.replicates, r);
  strictEqual(p.project.nodes.t1.data?.rows[0][1 + (2 * r + 1)], `${2 * r + 1}`);
  console.log(`ok grouped mismatch (${g} groups declared 999) rebuilt from columns`);
}

// ── 7. Duplicate node ids: every copy kept, warning named ─────────────────
{
  const nodeJson = JSON.stringify({ id: "t1", type: "table", name: "T", parentId: null, tableType: "column", data: { columns: ["Title", "A"], rows: [["r1", "1"]] } });
  const copies = Array.from({ length: 12 }, () => `"t1":${nodeJson}`).join(",");
  const text = `{"app":"titer","schemaVersion":1,"project":{"nodes":{${copies}},"rootOrder":["t1"],"childOrder":{},"activeNodeId":"t1"}}`;
  const p = opened(text);
  const ids = Object.keys(p.project.nodes).sort();
  strictEqual(ids.length, 12, `all 12 copies kept, got ${ids.join(",")}`);
  ok(ids.includes("t1__2") && ids.includes("t1__12"));
  ok(p.issues.some((i) => /appears 12 times/.test(i.message)), "duplicate rescue must warn");
  console.log("ok duplicate-id rescue keeps all copies and warns");
}

// ── 8. Huge declared counts in a small file: no giant allocation ──────────
{
  const proj = payload(
    { t1: { id: "t1", type: "table", name: "G", parentId: null, tableType: "grouped", data: { columns: ["Title", "A:Y1"], rows: [["r1", "1"]], groups: 10_000_000, replicates: 10_000_000, subgroups: 10_000_000 } } } as never,
    ["t1"],
  );
  const p = opened(serializeProjectFile(proj));
  ok((p.project.nodes.t1.data?.groups ?? 0) < 1000, "declared 10M groups must rebuild to the real column shape");
  console.log("ok huge declared counts rebuild from actual columns");
}

// ── 9. (env-gated) >64 MiB characterization ────────────────────────────────
// The shell refuses reads over 64 MiB (src-tauri/src/file_io.rs
// MAX_READ_BYTES) before allocating; the saver has no matching cap, so a
// wide 1M-row project serializes past the reopen limit while
// parseProjectText itself still accepts the text. Pinned here as the
// documented seam; raising the cap or warning at save is a product call.
if (process.env.L1_BIG === "1") {
  const cols = 8;
  const rows: string[][] = new Array(1_000_000);
  for (let i = 0; i < 1_000_000; i++) rows[i] = [`R${i}`, ...Array.from({ length: cols }, (_, c) => `${(i * cols + c) * 0.123456}`)];
  const text = serializeProjectFile(
    payload({ t1: { id: "t1", type: "table", name: "Wide", parentId: null, tableType: "column", data: { columns: ["Title", ...Array.from({ length: cols }, (_, c) => `C${c}`)], rows } } } as never, ["t1"]),
  );
  ok(text.length > 64 * 1024 * 1024, `wide 1M-row project serializes past 64 MiB (got ${(text.length / 1048576).toFixed(1)} MiB)`);
  const p = opened(text);
  strictEqual((p.project.nodes.t1.data?.rows ?? []).length, 1_000_000);
  console.log("ok >64MiB characterization: saver emits it, text parser accepts it (shell read cap is the refusal point)");
} else {
  console.log("skip >64MiB characterization (set L1_BIG=1 to run)");
}

console.log("L1 open/save ceiling pins passed");
