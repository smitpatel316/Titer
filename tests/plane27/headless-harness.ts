/// <reference types="node" />
// Seq 931/932/935 headless-migration harness helpers (Round 27 Lane E).
//
// Shared by the migrated Playwright specs (tests/ui/headless-numeric*.spec.ts,
// headless-core.spec.ts, headless-state.spec.ts, headless-plotly.spec.ts)
// and importable from Node test entries. This file is also a
// test:plane27 entry (the seq-551 scan requires every tests/plane27/*.ts
// to be named in the script): run directly it only loads the helpers
// and exits — the inventory pin proper is tests/plane27/e2e-headless.ts.
//
// The browser half is tests/ui/headless-numeric-fixture.tsx: the real
// AppShell on the mocked Tauri bridge plus an in-page MCP job driver
// (production executeJob with production store deps). Everything here
// is the Node-side mirror of e2e/mcp/suite.py + cases_numeric.py
// helpers: open/snapshot/compare, and the _check_* outcome assertions
// with the same tolerances and the same pin-check shift
// (TITER_NUMERIC_PIN_CHECK=1 shifts every expectation +10%, mirroring
// NUMERIC_PIN_CHECK=1 — a correctly ported case MUST fail under it).
import { createHash } from "node:crypto";
import { expect, test } from "../ui/fixtures";
import { e2e } from "../ui/headless-helpers";
import type { Page } from "../ui/fixtures";

// ------------------------------------------------------------------ page

/** Open the numeric-fixture app (headless-numeric.html) and wait for
 *  the job driver. Mirrors openHeadlessApp's platform presentation. */
export async function openHeadlessNumeric(page: Page): Promise<void> {
  test.setTimeout(600000);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "platform", { get: () => "MacIntel" });
    Object.defineProperty(navigator, "userAgent", {
      get: () => "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Titer-E2E",
    });
    try {
      localStorage.setItem("titer.telemetry.asked", "1");
    } catch {
      /* storage unavailable */
    }
  });
  await page.goto("/tests/ui/headless-numeric.html", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => (window as unknown as { __TITER_E2E_NUMERIC__?: unknown }).__TITER_E2E_NUMERIC__ !== undefined,
  );
  await page.locator("main, [role='main']").first().waitFor({ state: "attached", timeout: 30000 });
}

// -------------------------------------------------------------- snapshots

type Json = unknown;

function stripVolatile(value: Json): Json {
  if (Array.isArray(value)) return value.map(stripVolatile);
  if (value !== null && typeof value === "object") {
    const out: Record<string, Json> = {};
    for (const [k, v] of Object.entries(value as Record<string, Json>)) {
      if (k === "id" || k === "table_id" || k === "project_id") continue;
      out[k] = stripVolatile(v);
    }
    return out;
  }
  return value;
}

function canon(value: Json): string {
  return JSON.stringify(value, (_k, v: Json) =>
    v !== null && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, Json>).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
}

export function shaOf(value: Json): string {
  return createHash("sha256").update(canon(stripVolatile(value))).digest("hex").slice(0, 16);
}

export interface TableSnapshot {
  name: string;
  type: string;
  rows: number;
  sha: string;
  node: Record<string, Json>;
}

/** The headless snapshot_tables: every table node as (name, type, rows,
 *  sha over the node's data), sorted as a list so duplicate names are
 *  counted, not collapsed (suite.snapshot_tables semantics). */
export function snapshotTables(state: { nodes: Record<string, Record<string, Json>> }): TableSnapshot[] {
  const snap: TableSnapshot[] = [];
  for (const node of Object.values(state.nodes)) {
    if (node.type !== "table") continue;
    const data = (node.data ?? {}) as { rows?: unknown[] };
    snap.push({
      name: String(node.name),
      type: String(node.tableType ?? "").toLowerCase(),
      rows: Array.isArray(data.rows) ? data.rows.length : 0,
      sha: shaOf(node.data ?? {}),
      node,
    });
  }
  snap.sort((a, b) => (a.name === b.name ? (a.type === b.type ? (a.sha < b.sha ? -1 : 1) : a.type < b.type ? -1 : 1) : a.name < b.name ? -1 : 1));
  return snap;
}

/** suite.compare_snapshots: cell-identical iff the sorted keys agree. */
export function compareSnapshots(a: TableSnapshot[], b: TableSnapshot[]): { ok: boolean; detail: string } {
  const ka = a.map((s) => [s.name, s.type, s.rows, s.sha]);
  const kb = b.map((s) => [s.name, s.type, s.rows, s.sha]);
  if (canon(ka) === canon(kb)) return { ok: true, detail: `${a.length} tables cell-identical` };
  const detail: string[] = [];
  if (ka.length !== kb.length) detail.push(`table count ${ka.length} -> ${kb.length}`);
  for (let i = 0; i < Math.min(ka.length, kb.length); i++) {
    if (canon(ka[i]) !== canon(kb[i])) detail.push(`${ka[i][0]} (${ka[i][1]}): rows ${ka[i][2]}->${kb[i][2]}, sha ${ka[i][3]}->${kb[i][3]}`);
  }
  for (const x of ka.slice(kb.length)) detail.push(`missing after reopen: ${x[0]} (${x[1]})`);
  for (const y of kb.slice(ka.length)) detail.push(`extra after reopen: ${y[0]} (${y[1]})`);
  return { ok: false, detail: detail.join("; ") };
}

/** _hlx_node: find a node by name (+ optional type) in a parsed .hlx. */
export function hlxNode(project: { nodes: Record<string, Record<string, Json>> }, name: string, nodeType?: string): Record<string, Json> {
  for (const node of Object.values(project.nodes)) {
    if (node.name === name && (nodeType === undefined || node.type === nodeType)) return node;
  }
  throw new Error(`no ${nodeType ?? "node"} named ${name} (have ${Object.values(project.nodes).map((n) => String(n.name)).join(", ")})`);
}

// ------------------------------------------------------- numeric outcome

export type Outcome = Record<string, unknown> & {
  stats?: Array<{ label: string; value: number | null }>;
  groups?: Array<Record<string, unknown>>;
  comparisons?: Array<Record<string, unknown>>;
  coefficients?: Array<Record<string, unknown>>;
  fit?: { rows?: Array<Record<string, unknown>> };
  interpolated?: Array<Record<string, unknown>>;
  hazardRatios?: Array<Record<string, unknown>>;
  survivalGroups?: Array<Record<string, unknown>>;
};

const PIN_CHECK = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.TITER_NUMERIC_PIN_CHECK === "1";

/** cases_numeric._E: shift expectations in pin-check mode. */
export function shifted(v: number): number {
  if (!PIN_CHECK) return v;
  return Math.abs(v) > 1e-9 ? v * 1.1 : 1.0;
}

export function closeTo(got: unknown, exp: number, rel = 1e-6, absTol = 0): boolean {
  if (typeof got !== "number" || Number.isNaN(got)) return false;
  const e = shifted(exp);
  return Math.abs(got - e) <= Math.max(rel * Math.abs(e), absTol);
}

export function expectClose(got: unknown, exp: number, label: string, rel = 1e-4, absTol = 0): void {
  expect(closeTo(got, exp, rel, absTol), `${label}: got ${String(got)}, expected ${shifted(exp)} (rel ${rel})`).toBe(true);
}

export function statValue(res: Outcome, label: string): number | null {
  const hit = (res.stats ?? []).find((s) => s.label === label);
  if (!hit) throw new Error(`stat ${label} missing (have ${(res.stats ?? []).map((s) => s.label).join(", ")})`);
  return hit.value;
}

export function statsAll(res: Outcome, label: string): Array<number | null> {
  return (res.stats ?? []).filter((s) => s.label === label).map((s) => s.value);
}

export function groupOf(res: Outcome, name: string): Record<string, unknown> {
  const hit = (res.groups ?? []).find((g) => g.name === name);
  if (!hit) throw new Error(`group ${name} missing (have ${(res.groups ?? []).map((g) => String(g.name)).join(", ")})`);
  return hit;
}

export function compOf(res: Outcome, g1: string, g2: string): Record<string, unknown> {
  const hit = (res.comparisons ?? []).find((c) => {
    const pair = new Set([c.group1, c.group2]);
    return pair.size === 2 && pair.has(g1) && pair.has(g2);
  });
  if (!hit) throw new Error(`comparison ${g1} vs ${g2} missing`);
  return hit;
}

export function coefOf(res: Outcome, term: string): Record<string, unknown> {
  const hit = (res.coefficients ?? []).find((c) => c.term === term);
  if (!hit) throw new Error(`coefficient ${term} missing (have ${(res.coefficients ?? []).map((c) => String(c.term)).join(", ")})`);
  return hit;
}

export function fitRow(res: Outcome, label: string, idx = 0): unknown {
  for (const row of res.fit?.rows ?? []) {
    if (row.label === label) {
      if (Array.isArray(row.values)) return (row.values as unknown[])[idx];
      if (Array.isArray(row.ranges)) return (row.ranges as unknown[])[idx];
    }
  }
  throw new Error(`fit row ${label} missing (have ${(res.fit?.rows ?? []).map((r) => String(r.label)).join(", ")})`);
}

export function interpOf(res: Outcome, label: string): Record<string, unknown> {
  const hit = (res.interpolated ?? []).find((i) => i.label === label);
  if (!hit) throw new Error(`interpolated ${label} missing`);
  return hit;
}

export function hrOf(res: Outcome, comparison: string): Record<string, unknown> {
  const hit = (res.hazardRatios ?? []).find((h) => h.comparison === comparison);
  if (!hit) throw new Error(`hazard ratio ${comparison} missing`);
  return hit;
}

export function survGroupOf(res: Outcome, name: string): Record<string, unknown> {
  const hit = (res.survivalGroups ?? []).find((g) => g.group === name);
  if (!hit) throw new Error(`survival group ${name} missing`);
  return hit;
}

// ------------------------------------------------------------ check data

export interface NumericCheck {
  kind: "stat" | "p" | "group" | "comp" | "coef" | "fit" | "fitRange" | "interp" | "hr";
  label?: string;
  name?: string;
  g1?: string;
  g2?: string;
  term?: string;
  comparison?: string;
  value?: number;
  p?: number;
  diff?: number;
  mean?: number;
  sd?: number;
  sem?: number;
  median?: number;
  n?: number;
  ciLow?: number;
  ciHigh?: number;
  estimate?: number;
  low?: number;
  high?: number;
  idx?: number;
  rel?: number;
  pRel?: number;
  ratio?: number;
  y?: number;
  x?: number;
  conc?: number;
  lo?: number;
  hi?: number;
}

/** cases_numeric._check_* dispatch over generated check data. */
export function checkOutcome(res: Outcome, check: NumericCheck): void {
  const rel = check.rel ?? 1e-4;
  // CodeRabbit #393 (4975923075): a check must assert a field its own
  // kind compares. `{kind:"comp", mean:3}` used to pass by checking
  // existence only (the comp branch compares diff/p), so a mistyped
  // expectation could read as a pass. Refuse fieldless-for-kind checks.
  const assertedForKind: Record<NumericCheck["kind"], (keyof NumericCheck)[]> = {
    stat: ["value"],
    p: ["value"],
    group: ["mean", "sd", "sem", "median", "n", "ciLow", "ciHigh"],
    comp: ["diff", "p"],
    coef: ["estimate", "low", "high", "p"],
    fit: ["value"],
    fitRange: ["lo", "hi"],
    interp: ["y", "x", "conc", "low", "high"],
    hr: ["ratio", "low", "high", "p"],
  };
  const fields = assertedForKind[check.kind];
  if (!fields?.length || !fields.some((f) => check[f] !== undefined))
    throw new Error(
      `vacuous numeric check: kind "${check.kind}" asserts none of ${(fields ?? []).join("/")}: ${JSON.stringify(check)}`,
    );
  if (check.kind === "fitRange" && (check.lo === undefined || check.hi === undefined))
    throw new Error(`vacuous numeric check: kind "fitRange" needs both lo and hi: ${JSON.stringify(check)}`);
  switch (check.kind) {
    case "stat":
      expectClose(statValue(res, check.label!), check.value!, `stat ${check.label}`, rel);
      return;
    case "p":
      expectClose(statValue(res, check.label!), check.value!, `p ${check.label}`, rel, 1e-9);
      return;
    case "group": {
      const g = groupOf(res, check.name!);
      if (check.mean !== undefined) expectClose(g.mean, check.mean, `${check.name} mean`, rel);
      if (check.sd !== undefined) expectClose(g.sd, check.sd, `${check.name} sd`, rel);
      if (check.sem !== undefined) expectClose(g.sem, check.sem, `${check.name} sem`, rel);
      if (check.median !== undefined) expectClose(g.median, check.median, `${check.name} median`, rel);
      if (check.n !== undefined) expect(g.n, `${check.name} n`).toBe(shifted(check.n));
      if (check.ciLow !== undefined) expectClose(g.ciLow, check.ciLow, `${check.name} ciLow`, rel);
      if (check.ciHigh !== undefined) expectClose(g.ciHigh, check.ciHigh, `${check.name} ciHigh`, rel);
      return;
    }
    case "comp": {
      const c = compOf(res, check.g1!, check.g2!);
      if (check.diff !== undefined) expectClose(c.diff, check.diff, `${check.g1} vs ${check.g2} diff`, rel);
      if (check.p !== undefined) expectClose(c.p, check.p, `${check.g1} vs ${check.g2} p`, check.pRel ?? 1e-3, 1e-9);
      return;
    }
    case "coef": {
      const c = coefOf(res, check.term!);
      if (check.estimate !== undefined) expectClose(c.estimate, check.estimate, `${check.term} estimate`, rel, 1e-9);
      if (check.p !== undefined) expectClose(c.p, check.p, `${check.term} p`, 1e-3, 1e-9);
      if (check.low !== undefined) expectClose(c.low, check.low, `${check.term} CI low`, rel, 1e-9);
      if (check.high !== undefined) expectClose(c.high, check.high, `${check.term} CI high`, rel, 1e-9);
      return;
    }
    case "fit":
      expectClose(fitRow(res, check.label!, check.idx ?? 0), check.value!, `fit ${check.label}`, rel, 1e-9);
      return;
    case "fitRange": {
      const rows = res.fit?.rows ?? [];
      const at = rows.findIndex((r) => r.label === check.label && Array.isArray(r.values));
      if (at < 0) throw new Error(`fit row ${check.label} missing`);
      const ci = rows[at + 1];
      expect(ci.label, `fit ${check.label} CI row`).toBe("95% CI");
      const ranges = ci.ranges as Array<[number, number]>;
      const got = ranges[check.idx ?? 0];
      expectClose(got[0], check.lo!, `fit ${check.label} low`, rel, 1e-9);
      expectClose(got[1], check.hi!, `fit ${check.label} high`, rel, 1e-9);
      return;
    }
    case "interp": {
      const it = interpOf(res, check.label!);
      if (check.y !== undefined) expectClose(it.y, check.y, `${check.label} y`, 1e-6);
      if (check.x !== undefined) expectClose(it.x, check.x, `${check.label} x`, 1e-4);
      if (check.conc !== undefined) expectClose(it.concentration, check.conc, `${check.label} concentration`, 1e-4);
      if (check.low !== undefined) expectClose(it.low, check.low, `${check.label} low`, 1e-4);
      if (check.high !== undefined) expectClose(it.high, check.high, `${check.label} high`, 1e-4);
      return;
    }
    case "hr": {
      const h = hrOf(res, check.comparison!);
      if (check.ratio !== undefined) expectClose(h.ratio, check.ratio, `${check.comparison} HR`, rel);
      if (check.low !== undefined) expectClose(h.low, check.low, `${check.comparison} low`, rel);
      if (check.high !== undefined) expectClose(h.high, check.high, `${check.comparison} high`, rel);
      if (check.p !== undefined) expectClose(h.p, check.p, `${check.comparison} p`, 1e-3, 1e-9);
      return;
    }
  }
}

export function checkOutcomes(outcomes: Outcome[], checksByOutcome: NumericCheck[][]): void {
  expect(outcomes.length, "outcome count").toBe(checksByOutcome.length);
  checksByOutcome.forEach((checks, i) => {
    for (const check of checks) checkOutcome(outcomes[i], check);
  });
}

// ------------------------------------------------------------- case steps

export interface NumericStepInput {
  fixture: string;
  type: string;
  columns: unknown[];
  rows: unknown[];
  excluded?: string[];
  rowGroups?: unknown;
}

export type NumericStep =
  | { table: { fixture: string } }
  | { run: { table: number; analysis: string; params: Record<string, unknown> } };

/** Run one migrated numeric case's make-table/run steps in-page and
 *  return the run outcomes in order (the _run results). */
export async function runNumericSteps(page: Page, steps: NumericStep[], fixtures: Record<string, NumericStepInput>): Promise<Outcome[]> {
  return e2e(page, async (app, arg: { steps: NumericStep[]; fixtures: Record<string, NumericStepInput> }) => {
    const tables: string[] = [];
    const outcomes: unknown[] = [];
    for (const step of arg.steps) {
      if ("table" in step) {
        const fxName = step.table.fixture;
        const fx = arg.fixtures[fxName];
        const jobArgs: Record<string, unknown> = {
          table_type: fx.type,
          name: fxName,
          columns: fx.columns,
          rows: fx.rows,
        };
        if (fx.rowGroups !== undefined) jobArgs.row_groups = fx.rowGroups;
        const created = (await app.job("create-table", jobArgs)) as { table_id: string };
        if (fx.excluded && fx.excluded.length > 0) {
          await app.job("write-table", {
            table_id: created.table_id,
            columns: fx.columns,
            rows: fx.rows,
            excluded: fx.excluded,
          });
        }
        tables.push(created.table_id);
      } else {
        const tableId = tables[step.run.table];
        const created = (await app.job("create-analysis", {
          table_id: tableId,
          analysis_type: step.run.analysis,
          params: step.run.params,
        })) as { analysis_id: string };
        outcomes.push(await app.job("run-analysis", { analysis_id: created.analysis_id }));
      }
    }
    return outcomes;
  }, { steps, fixtures }) as Promise<Outcome[]>;
}

/** Fail the test when a run outcome carries an error (the Mac
 *  run_analysis_sync status=="computed" guarantee). */
export function expectComputed(outcomes: Outcome[]): void {
  for (const [i, outcome] of outcomes.entries()) {
    expect(outcome.error, `outcome ${i} error`).toBeUndefined();
    // A status-carrying failure without an `error` field must not
    // read as computed.
    const status = (outcome as { status?: unknown }).status;
    if (status !== undefined) expect(status, `outcome ${i} status`).toBe("computed");
  }
}
