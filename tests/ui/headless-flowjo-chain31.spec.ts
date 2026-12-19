// Round 31 Lane D: the joined FlowJo chain on SYNTHETIC data only —
// entry path (drag-drop / Open Recent) -> compensation -> nested
// gating -> plotted graph, in one automated flow per test, on the
// mocked Tauri bridge (SIMULATED legs; no native dialog, no real
// Fortessa/comp-control data, no Mansi files).
//
// Inventory on base e1e0b77a (verified before writing; those specs
// are not duplicated here): headless-flow{,-comp,-comp2,-comp3,
// -comp4}.spec.ts drive compensation/gating from a direct
// flow.importFcs call; headless-flow-chain.spec.ts drives the MCP
// job chain from an explicit import-fcs job on the committed blob;
// headless-fcs-open.spec.ts drives drag-drop/Open With/launch/
// picker entry paths on the blob but never compensates, gates or
// plots afterwards. No spec joined a UI entry path to compensation
// -> gating -> plotting, and none drove Open Recent at all (the
// Welcome recent click and the File-menu recent both bypassed the
// isFcsFile guard in openRemoteEntry — pinned in
// tests/plane31/flowjo-chain.ts, fixed with this lane).
//
// Data: runtime-generated seeded FCS (mulberry32 seed 20261231,
// same construction as the plane31 library pins): 500 DN, 400
// FITC-only, 300 PE-only, 200 FITC+PE+, 100 APC-only (1,500
// events), observed = true x SPILL31. Clusters sit >9 sigma from
// the 1000 gate, so compensated counts are exact; per-event values
// are checked against an independent Cramer-rule oracle computed
// in this file (never the app's invertMatrix).
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp } from "./headless-helpers";
import { openHeadlessNumeric } from "../plane27/headless-harness";

const PARAMS = ["FSC-A", "SSC-A", "FITC-A", "PE-A", "APC-A"];
const FLUORS = ["FITC-A", "PE-A", "APC-A"];
const SPILL31 = [
  [1.0, 0.18, 0.03],
  [0.06, 1.0, 0.12],
  [0.02, 0.04, 1.0],
];
const POPS: [number, [number, number, number]][] = [
  [500, [100, 100, 100]],
  [400, [10000, 100, 100]],
  [300, [100, 8000, 100]],
  [200, [10000, 8000, 100]],
  [100, [100, 100, 12000]],
];
const SAMPLED = [0, 499, 500, 899, 900, 1199, 1200, 1399, 1400, 1499];

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seeded synthetic FCS bytes + the Float32 observed fluor rows the
 *  reader will see. $FIL is parameterised so each entry path gets
 *  its own file name. */
function generateFcs(fil: string): { bytes: number[]; observedF32: number[][] } {
  const rand = mulberry32(20261231);
  let spare: number | null = null;
  const gauss = () => {
    if (spare !== null) {
      const v = spare;
      spare = null;
      return v;
    }
    let u = 0;
    let v = 0;
    let s = 0;
    do {
      u = rand() * 2 - 1;
      v = rand() * 2 - 1;
      s = u * u + v * v;
    } while (s >= 1 || s === 0);
    const mul = Math.sqrt((-2 * Math.log(s)) / s);
    spare = v * mul;
    return u * mul;
  };
  const events: number[][] = [];
  for (const [count, medians] of POPS) {
    for (let k = 0; k < count; k++) {
      const trueVals = medians.map((m) => m * Math.exp(0.25 * gauss()));
      const observed = [0, 1, 2].map((i) => trueVals.reduce((sum, t, j) => sum + t * SPILL31[j][i], 0));
      const fsc = 50000 * Math.exp(0.25 * gauss());
      const ssc = 20000 * Math.exp(0.3 * gauss());
      events.push([fsc, ssc, ...observed]);
    }
  }
  const data = new ArrayBuffer(events.length * 5 * 4);
  const view = new DataView(data);
  events.forEach((e, idx) => {
    e.forEach((v, p) => view.setFloat32((idx * 5 + p) * 4, v, true));
  });
  const observedF32 = events.map((_, idx) =>
    [2, 3, 4].map((p) => view.getFloat32((idx * 5 + p) * 4, true)),
  );
  const spill = "3," + FLUORS.join(",") + "," + SPILL31.flat().join(",");
  const keywords: [string, string][] = [
    ["$BEGINANALYSIS", "0"],
    ["$ENDANALYSIS", "0"],
    ["$BYTEORD", "1,2,3,4"],
    ["$DATATYPE", "F"],
    ["$MODE", "L"],
    ["$PAR", String(PARAMS.length)],
    ["$TOT", String(events.length)],
    ["$CYT", "BD LSRFortessa (mock) chain31"],
    ["$FIL", fil],
    ["$SPILLOVER", spill],
  ];
  PARAMS.forEach((name, i) => {
    keywords.push([`$P${i + 1}N`, name], [`$P${i + 1}B`, "32"], [`$P${i + 1}R`, "262144"]);
  });
  const buildText = (beginData: number, endData: number) => {
    const kw: [string, string][] = [["$BEGINDATA", String(beginData)], ["$ENDDATA", String(endData)], ...keywords];
    return "/" + kw.map(([k, v]) => `${k}/${v}`).join("/") + "/";
  };
  const headerLen = 58;
  let text = buildText(0, 0);
  for (let iter = 0; iter < 4; iter++) {
    const begin = headerLen + text.length;
    const next = buildText(begin, begin + data.byteLength - 1);
    const stable = next.length === text.length;
    text = next;
    if (stable) break;
  }
  const begin = headerLen + text.length;
  const header = `FCS3.1    ${String(headerLen).padStart(8)}${String(begin - 1).padStart(8)}${String(begin).padStart(8)}${String(begin + data.byteLength - 1).padStart(8)}       0       0`;
  if (header.length !== headerLen) throw new Error(`header length ${header.length} != ${headerLen}`);
  const textBytes = new TextEncoder().encode(text);
  const out = new Uint8Array(headerLen + textBytes.length + data.byteLength);
  out.set(new TextEncoder().encode(header), 0);
  out.set(textBytes, headerLen);
  out.set(new Uint8Array(data), begin);
  return { bytes: Array.from(out), observedF32 };
}

/** Independent oracle inverse via det/adjugate (Cramer) —
 *  deliberately NOT the app's Gauss-Jordan invertMatrix. */
function oracleInverse(m: number[][]): number[][] {
  const det = (a: number[][]) =>
    a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) -
    a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) +
    a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
  const d = det(m);
  const inv: number[][] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const rows = [0, 1, 2].filter((r) => r !== j);
      const cols = [0, 1, 2].filter((c) => c !== i);
      const minor = m[rows[0]][cols[0]] * m[rows[1]][cols[1]] - m[rows[0]][cols[1]] * m[rows[1]][cols[0]];
      inv[i][j] = (((i + j) % 2 === 0 ? 1 : -1) * minor) / d;
    }
  }
  return inv;
}
const oracleExpected = (observedRow: number[]) => {
  const inv = oracleInverse(SPILL31);
  return [0, 1, 2].map((i) => observedRow.reduce((s, v, j) => s + v * inv[j][i], 0));
};

const POPULATIONS = [
  { id: "all", name: "All events", parentId: null },
  { id: "fitc", name: "FITC+", parentId: "all", predicate: { kind: "range", param: "FITC-A", min: 1000 } },
  { id: "pe", name: "PE+", parentId: "all", predicate: { kind: "range", param: "PE-A", min: 1000 } },
  { id: "apc", name: "APC+", parentId: "all", predicate: { kind: "range", param: "APC-A", min: 1000 } },
  { id: "dp", name: "FITC+PE+", parentId: "fitc", predicate: { kind: "range", param: "PE-A", min: 1000 } },
  {
    id: "dp-not-apc",
    name: "FITC+PE+APC-",
    parentId: "dp",
    predicate: { kind: "boolean", op: "not", populationIds: ["apc"] },
  },
];

test("joined chain: drag-drop seeded FCS -> compensate -> nested gates -> histogram export (oracle-pinned)", async ({ page }) => {
  await openHeadlessNumeric(page);
  const PATH = "/mock/home/chain31.fcs";
  const { bytes, observedF32 } = generateFcs("chain31.fcs");

  await e2e(page, (app, byteArr) => {
    app.enableFlow();
    app.mock.setFileBytes("/mock/home/chain31.fcs", byteArr);
  }, bytes);
  await e2e(page, (app) =>
    app.mock.emitEvent("tauri://drag-drop", { paths: ["/mock/home/chain31.fcs"], position: { x: 0, y: 0 } }),
  );
  // Observable wait: the sample node lands in the project state.
  await page.waitForFunction(() => {
    const app = (window as unknown as { __TITER_E2E_APP__: { state: () => { nodes: Record<string, { type?: string }> } } })
      .__TITER_E2E_APP__;
    return Object.values(app.state().nodes).some((n) => n.type === "sample");
  }, undefined, { timeout: 30000 });

  const got = await e2e(
    page,
    async (app, arg: { populations: typeof POPULATIONS; sampled: number[] }) => {
      const nodes = Object.values(app.state().nodes) as Array<Record<string, unknown>>;
      const sampleNode = nodes.find((n) => n.type === "sample") as {
        id: string;
        flowSample?: { sampleId?: string; parameters?: Array<{ name: string }> };
      };
      const storeId = sampleNode.flowSample?.sampleId ?? sampleNode.id;
      // Persist the gating tree on the sample first (the stats job
      // does not store an ad-hoc tree; the histogram job validates
      // its population pick against the stored tree). The sample's
      // root gate is "root"; our "all" maps onto it.
      // The create-flow-gate job speaks snake_case parent_id (its
      // predicate keys stay camelCase); sending parentId would be
      // silently dropped to a root parent.
      const gates = arg.populations
        .filter((p: { id: string }) => p.id !== "all")
        .map((p: { id: string; name: string; parentId: string | null; predicate?: unknown }) => ({
          id: p.id,
          name: p.name,
          parent_id: p.parentId === "all" ? "root" : p.parentId,
          predicate: p.predicate,
        }));
      for (const population of gates) {
        await app.job("create-flow-gate", { sample_id: sampleNode.id, population });
      }
      const rawStats = (await app.job("flow-population-stats", {
        sample_id: sampleNode.id,
        name: "Raw stats",
      })) as { populations: Array<{ name: string; pct_total: number; count: number }> };
      const comp = (await app.job("apply-flow-compensation", {
        sample_id: sampleNode.id,
        source: "file",
      })) as { applied?: boolean };
      const stats = (await app.job("flow-population-stats", {
        sample_id: sampleNode.id,
        name: "Population stats",
      })) as {
        table_id: string;
        populations: Array<{ name: string; pct_total: number; pct_parent: number; count: number }>;
      };
      const invoke = (
        window as unknown as {
          __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<number[] | null> };
        }
      ).__TAURI_INTERNALS__.invoke;
      const readable: number[][] = [];
      const base: number[][] = [];
      for (const param of ["FITC-A", "PE-A", "APC-A"]) {
        const col = await invoke("flow_get_column", { sampleId: storeId, param });
        const baseCol = await invoke("flow_get_base_column", { sampleId: storeId, param });
        readable.push(arg.sampled.map((e) => (col ? col[e] : Number.NaN)));
        base.push(arg.sampled.map((e) => (baseCol ? baseCol[e] : Number.NaN)));
      }
      const graph = (await app.job("build-graph", {
        table_id: sampleNode.id,
        graph_type: "flow-histogram",
        options: { flowXParam: "PE-A", flowPopulationId: "dp" },
      })) as { graph_id: string };
      const graphNode = app.state().nodes[graph.graph_id] as
        | { type?: string; graphType?: string; graphOptions?: { flowXParam?: string; flowPopulationId?: string } }
        | undefined;
      await app.job("export-graph", { graph_id: graph.graph_id, format: "svg", path: "/mock/home/chain31.svg" });
      const svg = app.mock.getFile("/mock/home/chain31.svg") ?? "";
      return {
        storeId,
        rawPePct: rawStats.populations.find((p) => p.name === "PE+")?.pct_total,
        compApplied: comp.applied,
        freq: Object.fromEntries(
          stats.populations.map((p) => [p.name, [p.count, p.pct_total, p.pct_parent]]),
        ),
        readable,
        base,
        graphType: graphNode?.type,
        graphOptions: graphNode?.graphOptions ?? null,
        svgHasSvg: svg.includes("<svg"),
        svgTexts: Array.from((svg as string).matchAll(/<text[^>]*>([^<]*)<\/text>/g)).map((m) => m[1]).slice(0, 24),
        svgLength: svg.length,
        imports: app.mock.callsFor("flow_import_fcs").map((c: { args: { path: string } }) => c.args.path),
        dialogs: app.mock.shownDialogs.map((d: { title: unknown; message: unknown }) => ({
          title: String(d.title),
          message: String(d.message),
        })),
        unhandled: [...app.mock.unhandled],
      };
    },
    { populations: POPULATIONS, sampled: SAMPLED },
  );

  // Entry path: exactly one import, of the dropped file, no
  // project-opener failure dialog (simulated bridge).
  expect(got.imports).toEqual([PATH]);
  expect(got.dialogs.map((d: { title: string }) => d.title)).not.toContain("Couldn't Open Project");
  expect(JSON.stringify(got.dialogs)).not.toMatch(/damaged/i);
  expect(got.unhandled).toEqual([]);

  // Compensation recovered the constructed ground truth; the raw
  // PE+ gate was inflated by FITC spillover (18% of ~10000).
  expect(got.compApplied).toBe(true);
  expect(got.rawPePct).toBeGreaterThan(50);
  const wantFreq: Record<string, [number, number, number]> = {
    "All events": [1500, 100, 100],
    "FITC+": [600, 40, 40],
    "PE+": [500, (500 / 1500) * 100, (500 / 1500) * 100],
    "APC+": [100, (100 / 1500) * 100, (100 / 1500) * 100],
    "FITC+PE+": [200, (200 / 1500) * 100, (200 / 600) * 100],
    "FITC+PE+APC-": [200, (200 / 1500) * 100, 100],
  };
  for (const [name, want] of Object.entries(wantFreq)) {
    const freq = got.freq[name] as number[];
    expect(freq[0], `${name} count`).toBe(want[0]);
    expect(Math.abs(freq[1] - want[1]), `${name} %Total`).toBeLessThan(1e-9);
    expect(Math.abs(freq[2] - want[2]), `${name} %Parent`).toBeLessThan(1e-9);
  }

  // Per-event readable (compensated) columns vs the independent
  // Cramer oracle; base columns stay the raw observed rows.
  SAMPLED.forEach((e, r) => {
    const observed = observedF32[e];
    const expected = oracleExpected(observed);
    for (let i = 0; i < 3; i++) {
      const readableVal = (got.readable as number[][])[i][r];
      expect(
        Math.abs(readableVal - expected[i]),
        `event ${e} fluor ${i}: got ${readableVal} want ${expected[i]}`,
      ).toBeLessThan(0.02 + 1e-4 * Math.abs(expected[i]));
      const baseVal = (got.base as number[][])[i][r];
      expect(Math.abs(baseVal - observed[i]), `event ${e} fluor ${i} base`).toBeLessThan(0.01);
    }
  });

  // Plotting: the histogram graph node carries the compensated
  // PE-A population pick, and its exported SVG renders that
  // population's compensated values (tick labels pinned below).
  expect(got.graphOptions?.flowXParam).toBe("PE-A");
  expect(got.graphOptions?.flowPopulationId).toBe("dp");
  expect(got.svgHasSvg).toBe(true);
  // The exported flow-histogram SVG's text is the plotted-values
  // evidence. Since the axis-titles fix (4a51a344, merged into
  // staging/2.13.0 after this spec was pinned) the figure carries
  // its graph title (the sample file name) and axis titles
  // (PE-A / Count) in Plotly object form with automargin; the
  // wider plot area also lets Plotly pick a finer x dtick.
  // Verified against the seeded ground truth, not just re-pinned:
  // the histogram bins the DP population on the WHOLE sample's
  // compensated PE-A range (~40..16393, 32 bins), so x ticks
  // 2000..16000 span that range with the 200-event DP cluster
  // (4299..15768, median ~7989) inside it, and y ticks top out
  // at 20 — the tallest DP bin holds ~21 events, where an
  // all-events histogram of 1,500 events would read ~8x taller.
  // Pinned exactly.
  expect(got.svgTexts).toEqual([
    "2000",
    "4000",
    "6000",
    "8000",
    "10000",
    "12000",
    "14000",
    "16000",
    "0",
    "5",
    "10",
    "15",
    "20",
    "chain31.fcs",
    "PE-A",
    "Count",
  ]);
  expect(got.svgLength).toBeGreaterThan(1000);
});

async function openWelcomeRecent(page: import("@playwright/test").Page, fileName: string, flowOn: boolean) {
  await page.addInitScript(
    (arg: { path: string; flow: boolean }) => {
      localStorage.setItem("titer.recent", JSON.stringify([{ kind: "local", path: arg.path }]));
      if (arg.flow) localStorage.setItem("titer.flow.enabled", "1");
      // The mock bridge labels its window "main" (never the first
      // project window), so the Welcome auto-show gate
      // (windowLabel() === "project-1") can never pass headless.
      // Present this simulated window as the first project window —
      // the real first-launch state — by rewriting the mock's own
      // metadata labels as soon as the mock installs (its decision
      // timer reads the label 500 ms after mount, far later).
      const tweak = () => {
        const meta = (
          window as unknown as {
            __TAURI_INTERNALS__?: {
              metadata?: {
                currentWindow: { label: string };
                currentWebview: { label: string; windowLabel: string };
              };
            };
          }
        ).__TAURI_INTERNALS__?.metadata;
        if (!meta) return false;
        meta.currentWindow.label = "project-1";
        meta.currentWebview.label = "project-1";
        meta.currentWebview.windowLabel = "project-1";
        return true;
      };
      if (!tweak()) {
        const iv = setInterval(() => {
          if (tweak()) clearInterval(iv);
        }, 10);
      }
    },
    { path: `/mock/home/${fileName}`, flow: flowOn },
  );
  await openHeadlessApp(page);
  // The launch queue presents the feedback-consent prompt ahead of
  // Welcome; answer it (Don't share) as a first-launch user would.
  await page.getByRole("button", { name: "Don't share" }).waitFor({ state: "visible", timeout: 30000 });
  await page.getByRole("button", { name: "Don't share" }).click();
  await page
    .getByRole("button", { name: new RegExp(fileName.replace(/\./g, "\\.")) })
    .waitFor({ state: "visible", timeout: 30000 });
}

test("Open Recent (Welcome) FCS routes to the importer with the module on; never called damaged", async ({ page }) => {
  await openWelcomeRecent(page, "chain31-recent.fcs", true);
  const { bytes } = generateFcs("chain31-recent.fcs");
  await e2e(page, (app, byteArr) => {
    app.mock.setFileBytes("/mock/home/chain31-recent.fcs", byteArr);
  }, bytes);
  await page.getByRole("button", { name: /chain31-recent\.fcs/ }).click();
  await expect(page.getByText(/1,500 events/).first()).toBeVisible({ timeout: 30000 });
  const calls = await e2e(page, (app) => ({
    imports: app.mock.callsFor("flow_import_fcs").map((c: { args: { path: string } }) => c.args.path),
    dialogs: app.mock.shownDialogs.map((d: { title: unknown; message: unknown }) => ({
      title: String(d.title),
      message: String(d.message),
    })),
    unhandled: [...app.mock.unhandled],
  }));
  expect(calls.imports).toEqual(["/mock/home/chain31-recent.fcs"]);
  expect(calls.dialogs.map((d: { title: string }) => d.title)).not.toContain("Couldn't Open Project");
  expect(JSON.stringify(calls.dialogs)).not.toMatch(/damaged/i);
  // The only unhandled bridge calls allowed are the two consent
  // setters from answering the feedback prompt above — the mock has
  // no cases for them (this lane must not edit the mock).
  expect(
    (calls.unhandled as string[]).filter(
      (c) => c !== "mcp_set_feedback_consent" && c !== "mcp_set_error_log_consent",
    ),
  ).toEqual([]);
});

test("Open Recent FCS with the module off explains the module, never calls the file damaged", async ({ page }) => {
  await openWelcomeRecent(page, "chain31-recent.fcs", false);
  await page.getByRole("button", { name: /chain31-recent\.fcs/ }).click();
  await page.waitForFunction(() => {
    const app = (window as unknown as { __TITER_E2E_APP__: { mock: { shownDialogs: Array<{ title: unknown }> } } })
      .__TITER_E2E_APP__;
    return app.mock.shownDialogs.some((d) => String(d.title).includes("FlowJo"));
  }, undefined, { timeout: 30000 });
  const calls = await e2e(page, (app) => ({
    imports: app.mock.callsFor("flow_import_fcs").map((c: { args: { path: string } }) => c.args.path),
    dialogs: app.mock.shownDialogs.map((d: { title: unknown; message: unknown }) => ({
      title: String(d.title),
      message: String(d.message),
    })),
  }));
  expect(calls.imports).toEqual([]);
  expect(calls.dialogs.map((d: { title: string }) => d.title)).toContain("FlowJo Module Is Off");
  expect(calls.dialogs.map((d: { title: string }) => d.title)).not.toContain("Couldn't Open Project");
  expect(JSON.stringify(calls.dialogs)).not.toMatch(/damaged/i);
});
