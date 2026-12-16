// Lane FD (plane11/cr-fix-flow-files) — Round 11 Step 5 CodeRabbit fixes:
// PR8 flow/file Mediums, PR45 FlowJo Mediums, PR49 linked-image Mediums,
// plus F-172-01 (PR172 survival ln ticks).
// Standalone: node --import tsx tests/plane11/cr-fix-flow-files.ts
// FIX pins fail on base (origin/main bbd22e0d) and pass on head.
// CONTROL pins pass on both — ordinary behaviour stays bit-identical.
// Rust-side behaviours (file_io decode/caps/containment, flow export
// snapshot) are pinned behaviourally by cargo unit tests in the .rs
// files and by source-contract checks here (exact cargo commands in
// the PR body).
import { readFileSync } from "node:fs";
import { atRiskLogTicks } from "../../src/views/graphs/survival";
import { linkedRefFor, rebaseLinkedRef } from "../../src/lib/linked-image";
import { resolveSaveTarget } from "../../src/store/mcp-document";
import { parseFlowWorkspace } from "../../src/flow/wsp-reader";
import {
  applyTransformValue,
  invertTransformValue,
  resolveTransform,
  transformFromRef,
} from "../../src/flow/transforms";
import { makeInitialState, reducer } from "../../src/store/use-project-store";
import * as drawingsMod from "../../src/views/graphs/drawings/drawings";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
};
const src = (rel: string): string =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");
const section = (text: string, start: string, end: string): string => {
  const i = text.indexOf(start);
  if (i < 0) return "";
  const j = text.indexOf(end, i + start.length);
  return j < 0 ? text.slice(i) : text.slice(i, j);
};
const approx = (a: number, b: number, rel = 0.02): boolean =>
  Number.isFinite(a) && Math.abs(a - b) <= Math.max(1, Math.abs(b) * rel);

// ── F-172-01 (PR172): ln ticks must stay inside the closed [lo, hi] ──
{
  const atE = atRiskLogTicks(Math.E, Math.E, "ln");
  check(
    "F-172-01 FIX ln tick at exact e stays <= hi",
    atE.length === 1 && atE[0] <= Math.E && atE[0] >= Math.E,
    JSON.stringify(atE),
  );
  const atE2 = atRiskLogTicks(Math.E ** 2, Math.E ** 2, "ln");
  check(
    "F-172-01 FIX ln tick at exact e^2 stays >= lo",
    atE2.length === 1 && atE2[0] >= Math.E ** 2 && atE2[0] <= Math.E ** 2,
    JSON.stringify(atE2),
  );
  const dec = atRiskLogTicks(1, 1000, "log10");
  check(
    "F-172-01 CONTROL log10 ticks unchanged",
    JSON.stringify(dec) === JSON.stringify([1, 5, 20, 100, 500]),
    JSON.stringify(dec),
  );
}

// ── PR49 dest-.. (r4922539325): rebase against the resolved folder ──
{
  const direct = linkedRefFor("/lab/stage/../copy.hlx", "/lab/gel.png");
  check(
    "PR49 FIX linkedRefFor normalizes .. in destination folder",
    direct.ref.path === "gel.png" && direct.ref.relative === true,
    JSON.stringify(direct),
  );
  const rebased = rebaseLinkedRef("/lab/p.hlx", "/lab/stage/../copy.hlx", {
    path: "gel.png",
    relative: true,
  });
  check(
    "PR49 FIX rebase to ..-spelled same folder is a no-op ref",
    rebased.path === "gel.png",
    JSON.stringify(rebased),
  );
  const plain = linkedRefFor("/lab/p.hlx", "/lab/gel.png");
  check(
    "PR49 CONTROL plain same-folder ref unchanged",
    plain.ref.path === "gel.png" && plain.ref.relative === true,
    JSON.stringify(plain),
  );
  const moved = rebaseLinkedRef("/lab/p.hlx", "/other/p.hlx", {
    path: "gel.png",
    relative: true,
  });
  check(
    "PR49 CONTROL cross-folder rebase unchanged",
    moved.path === "../lab/gel.png",
    JSON.stringify(moved),
  );
}

// ── PR49 MCP relative save targets (r4922539340) ─────────────────────
{
  // Extra cwd argument: ignored on base (returns the relative target
  // verbatim, so the absolute assertion fails there).
  const rel = resolveSaveTarget("/lab/p.hlx", "sub/copy.hlx", "hlx", "/work");
  check(
    "PR49 FIX MCP relative save target resolves against cwd",
    rel.target === "/work/sub/copy.hlx",
    JSON.stringify(rel),
  );
  const abs = resolveSaveTarget("/lab/p.hlx", "/data/copy.hlx", "hlx", "/work");
  check(
    "PR49 CONTROL absolute MCP save target unchanged",
    abs.target === "/data/copy.hlx",
    JSON.stringify(abs),
  );
  let refused = "";
  try {
    resolveSaveTarget("/lab/p.hlx", "sub/copy.hlx", "hlx", null);
  } catch (e) {
    refused = e instanceof Error ? e.message : String(e);
  }
  check(
    "PR49 FIX relative MCP target with unavailable cwd refuses loudly",
    refused.includes("relative path"),
    refused,
  );
  const noCwd = resolveSaveTarget("/lab/p.hlx", "sub/copy.hlx", "hlx");
  check(
    "PR49 CONTROL relative target without a cwd source keeps its spelling",
    noCwd.target === "sub/copy.hlx",
    JSON.stringify(noCwd),
  );
}

// ── PR49 undo/redo after project moves (r4922539345) ─────────────────
{
  const figNode = (path: string) => ({
    id: "fig1",
    type: "figure",
    name: "F",
    parentId: null,
    panels: [{ kind: "image", image: { path, relative: true } }],
  });
  const content = (path: string) => ({
    nodes: { fig1: figNode(path) },
    rootOrder: ["fig1"],
    childOrder: {},
  });
  const panelPath = (nodes: Record<string, { panels?: { image?: { path: string } }[] }>) =>
    nodes.fig1.panels?.[0]?.image?.path;
  const base = {
    ...makeInitialState(),
    filePath: "/lab/p.hlx",
    nodes: content("gel.png").nodes,
    rootOrder: ["fig1"],
    past: [{ label: "Edit title", content: content("gel.png") }],
    future: [{ label: "Redo edit", content: content("gel.png") }],
  } as unknown as ReturnType<typeof makeInitialState>;
  const saved = reducer(base, {
    type: "markSaved",
    filePath: "/other/p.hlx",
    savedRevision: base.revision,
  });
  check(
    "PR49 FIX markSaved rebases past+future linked refs",
    panelPath(saved.nodes as never) === "../lab/gel.png" &&
      panelPath(saved.past[0].content.nodes as never) === "../lab/gel.png" &&
      panelPath(saved.future[0].content.nodes as never) === "../lab/gel.png",
    JSON.stringify({
      live: panelPath(saved.nodes as never),
      past: panelPath(saved.past[0].content.nodes as never),
      future: panelPath(saved.future[0].content.nodes as never),
    }),
  );
  check(
    "PR49 CONTROL markSaved keeps history labels and order",
    saved.past.map((s) => s.label).join() === "Edit title" &&
      saved.future.map((s) => s.label).join() === "Redo edit",
    JSON.stringify([saved.past.map((s) => s.label), saved.future.map((s) => s.label)]),
  );
  const relocated = reducer(base, { type: "relocate", filePath: "/other/p.hlx" });
  check(
    "PR49 FIX relocate rebases past linked refs",
    panelPath(relocated.past[0].content.nodes as never) === "../lab/gel.png",
    JSON.stringify(panelPath(relocated.past[0].content.nodes as never)),
  );
}

// ── PR45 FlowJo log offset (r4921158967): raw threshold, not floor ───
const wspWith = (inner: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<Workspace version="20.0" xmlns:gating="http://www.isac-net.org/std/Gating-ML/v2.0/gating" xmlns:transforms="http://www.isac-net.org/std/Gating-ML/v2.0/transformations" xmlns:data-type="http://www.isac-net.org/std/Gating-ML/v2.0/datatypes">\n<SampleList><Sample>\n<DataSet uri="file:/data/E01.fcs" sampleID="1"/>\n${inner}\n<Keywords><Keyword name="$TOT" value="100"/><Keyword name="$P1N" value="CD4"/></Keywords>\n<SampleNode name="E01.fcs" count="100" sampleID="1"><Subpopulations>\n</Subpopulations></SampleNode>\n</Sample></SampleList>\n</Workspace>`;
{
  const xml = wspWith(
    `<Transformations><transforms:log transforms:offset="10" transforms:decades="4"><data-type:parameter data-type:name="CD4"/></transforms:log></Transformations>`,
  );
  const parsed = parseFlowWorkspace(xml);
  const ref = parsed.samples[0].sample.transforms?.find((t) => t.parameter === "CD4");
  const resolved = ref ? transformFromRef(ref) : null;
  check(
    "PR45 FIX FlowJo log offset maps raw bound 100 to display 0.25",
    resolved !== null && approx(applyTransformValue(resolved, 100), 0.25, 1e-9),
    JSON.stringify(ref),
  );
  check(
    "PR45 FIX offset transform carries raw-threshold T and floor 0",
    !!ref && ref.params.T === 100000 && (ref.params.floor ?? 0) === 0,
    JSON.stringify(ref),
  );
  check(
    "PR45 FIX offset transform inverse of 0.25 is 100",
    resolved !== null && approx(invertTransformValue(resolved, 0.25), 100, 1e-9),
    resolved ? String(invertTransformValue(resolved, 0.25)) : "no transform",
  );
}

// ── PR45 outside gate (r4921159017): eventsInside="0" is a complement ─
{
  const xml = wspWith(
    `<SampleNodeGate/>` +
      `<Transformations></Transformations>` +
      ``,
  );
  void xml;
  const withPop = `<?xml version="1.0" encoding="UTF-8"?>\n<Workspace version="20.0" xmlns:gating="http://www.isac-net.org/std/Gating-ML/v2.0/gating" xmlns:transforms="http://www.isac-net.org/std/Gating-ML/v2.0/transformations" xmlns:data-type="http://www.isac-net.org/std/Gating-ML/v2.0/datatypes">\n<SampleList><Sample>\n<DataSet uri="file:/data/E01.fcs" sampleID="1"/>\n<Keywords><Keyword name="$TOT" value="100"/><Keyword name="$P1N" value="CD4"/></Keywords>\n<SampleNode name="E01.fcs" count="100" sampleID="1"><Subpopulations>\n<Population name="Outside" count="5"><Gate><gating:RectangleGate eventsInside="0"><gating:dimension gating:min="10" gating:max="20"><data-type:fcs-dimension data-type:name="CD4"/></gating:dimension></gating:RectangleGate></Gate></Population>\n<Population name="Inside" count="5"><Gate><gating:RectangleGate eventsInside="1"><gating:dimension gating:min="10" gating:max="20"><data-type:fcs-dimension data-type:name="CD4"/></gating:dimension></gating:RectangleGate></Gate></Population>\n</Subpopulations></SampleNode>\n</Sample></SampleList>\n</Workspace>`;
  const parsed = parseFlowWorkspace(withPop);
  const pops = parsed.samples[0].sample.gating?.populations ?? [];
  const outside = pops.find((p) => p.name === "Outside");
  const inside = pops.find((p) => p.name === "Inside");
  check(
    "PR45 FIX eventsInside=0 reads as boolean not over the inside gate",
    outside?.predicate?.kind === "boolean" &&
      outside.predicate.op === "not" &&
      outside.predicate.populationIds.length === 1,
    JSON.stringify(outside?.predicate),
  );
  check(
    "PR45 CONTROL eventsInside=1 gate unchanged",
    inside?.predicate?.kind === "range",
    JSON.stringify(inside?.predicate),
  );
}

// ── PR45 convention versioning (r4921158916): legacy inverse ──────────
{
  const params = { T: 262144, W: 1, M: 4.418539922, A: 0 };
  const legacy = transformFromRef({ parameter: "CD4", kind: "logicle", params });
  const current = resolveTransform("logicle", params);
  // Bot's worked example: saved range [-0.85, -0.83] exported
  // ≈ [-22281, -21142] under the legacy inverse; the reflected
  // inverse gives ≈ [-5670259, -4626552].
  check(
    "PR45 FIX legacy (unmarked) logicle inverse matches pre-reflection export",
    approx(invertTransformValue(legacy, -0.85), -22281) &&
      approx(invertTransformValue(legacy, -0.83), -21142),
    `${invertTransformValue(legacy, -0.85)} / ${invertTransformValue(legacy, -0.83)}`,
  );
  check(
    "PR45 CONTROL new transforms keep the reflected inverse",
    approx(invertTransformValue(current, -0.85), -5670259),
    String(invertTransformValue(current, -0.85)),
  );
  check(
    "PR45 CONTROL conventions agree above the reflection point",
    approx(invertTransformValue(legacy, 0.5), invertTransformValue(current, 0.5), 1e-12),
    `${invertTransformValue(legacy, 0.5)} vs ${invertTransformValue(current, 0.5)}`,
  );
  const hParams = { T: 262144, W: 0.5, M: 4.5, A: 0 };
  const hLegacy = invertTransformValue(
    transformFromRef({ parameter: "CD4", kind: "hyperlog", params: hParams }),
    -0.2,
  );
  const hCurrent = invertTransformValue(resolveTransform("hyperlog", hParams), -0.2);
  check(
    "PR45 FIX legacy Hyperlog inverse differs from reflected below x1",
    Number.isFinite(hLegacy) && hLegacy > hCurrent,
    `${hLegacy} vs ${hCurrent}`,
  );
}

// ── PR8 hidden drawings in export (r4852196969) ───────────────────────
{
  const reveal = (
    drawingsMod as unknown as {
      revealDrawingsAfterReact?: (
        el: unknown,
        plotly: { relayout: (el: unknown, update: Record<string, unknown>) => Promise<void> },
      ) => Promise<void>;
    }
  ).revealDrawingsAfterReact;
  check("PR8 FIX drawings export reveal helper exists", typeof reveal === "function");
  if (typeof reveal === "function") {
    const calls: Record<string, unknown>[] = [];
    const el = {
      layout: {
        shapes: [
          { name: "drawing:0", visible: false },
          { name: "other", visible: false },
        ],
        annotations: [{ name: "drawing:1", visible: false }],
        xaxis: { range: [-5, 5] },
        yaxis: { range: [0, 100] },
      },
    };
    await reveal(el, {
      relayout: async (_el: unknown, update: Record<string, unknown>) => {
        calls.push(update);
      },
    });
    const u = calls[0] ?? {};
    check(
      "PR8 FIX reveal shows drawings and pins resolved ranges",
      u["shapes[0].visible"] === true &&
        u["annotations[0].visible"] === true &&
        u["shapes[1].visible"] === undefined &&
        JSON.stringify(u["xaxis.range"]) === JSON.stringify([-5, 5]) &&
        u["xaxis.autorange"] === false,
      JSON.stringify(u),
    );
  }
  const figExport = src("src/views/figures/figure-export.ts");
  const scriptExport = src("src/views/graphs/script-graph-export.ts");
  check(
    "PR8 FIX figure + script offscreen renders reveal drawings",
    figExport.includes("revealDrawingsAfterReact") &&
      scriptExport.includes("revealDrawingsAfterReact"),
  );
}

// ── PR8 external-change unreadable-overwrite (r4861705178) ────────────
{
  const doc = src("src/store/use-document.ts");
  const body = section(doc, "localFileChangedExternally", "resolveSavePrompt");
  check(
    "PR8 FIX external-change check refuses on unreadable (non-gone) reads",
    body.includes("isGoneReadError"),
    body.slice(0, 400),
  );
}

// ── PR8 Rust source contracts (behavioural cargo pins in .rs files) ──
{
  const fileIo = src("src-tauri/src/file_io.rs");
  const utf16At = fileIo.indexOf("looks_like_utf16(&bytes)");
  const utf8At = fileIo.indexOf("String::from_utf8(bytes)");
  check(
    "PR8 FIX BOM-less UTF-16 checked before UTF-8 return (file_io.rs)",
    utf16At >= 0 && utf8At >= 0 && utf16At < utf8At,
    `utf16@${utf16At} utf8@${utf8At}`,
  );
  check(
    "PR8 FIX project reads use a project-specific size policy (file_io.rs)",
    fileIo.includes("MAX_PROJECT_READ_BYTES"),
  );
  check(
    "PR49 FIX native image read enforces project containment (file_io.rs)",
    fileIo.includes("approved_absolute") && fileIo.includes("outside"),
    "containment refusal missing",
  );
  const migr = src("src/native.ts");
  check(
    "PR49 FIX readImageBytes carries containment context (native.ts)",
    migr.includes("approvedAbsolute"),
  );
  const loader = src("src/views/figures/linked-panel-image.ts");
  check(
    "PR49 FIX loader passes project + approval to the native read",
    loader.includes("approvedAbsolute") && loader.includes("projectPath"),
  );
  const store = src("src-tauri/src/flow_store.rs");
  const gating = src("src-tauri/src/flow_gating.rs");
  check(
    "PR8 FIX flow export captures readable columns in the snapshot",
    store.includes("export_snapshot_with_readable") &&
      gating.includes("population_mask_from_columns"),
  );
}

// ── PR49 Move To persistence (r4922539351) ────────────────────────────
{
  const doc = src("src/store/use-document.ts");
  const body = section(doc, "const relocateProjectFile", "const renameProject");
  const readAt = body.indexOf("native.readText");
  const moveAt = body.indexOf("native.moveFile");
  check(
    "PR49 FIX Move To reads+rebases disk links before moving the file",
    readAt >= 0 && moveAt > readAt && body.includes("rebaseLinkedImageNodes"),
    `read@${readAt} move@${moveAt}`,
  );
  check(
    "PR49 FIX Move To persists rebased links to the moved file",
    body.includes("native.writeFile(target"),
    "no persist write in relocateProjectFile",
  );
}

// ── PR49 script/copy projectPath (arch-6 + r6342324968 copy) ──────────
{
  const effects = src("src/lib/script-effects.ts");
  check(
    "PR49 FIX script Export threads doc.filePath to the renderers",
    effects.includes("doc.filePath"),
  );
  const script = src("src/lib/prism-script.ts");
  const docBody = section(script, "interface ScriptDoc", "ExportFormat");
  check("PR49 FIX ScriptDoc carries filePath", docBody.includes("filePath"));
  const mcpExport = src("src/store/mcp-export.ts");
  const copyBody = section(mcpExport, "async function defaultCopyRender", "executeCopyGraphImage");
  check(
    "PR49 FIX MCP Copy Graph Image passes projectPath",
    copyBody.includes("projectPath"),
    copyBody.slice(0, 300),
  );
  const figView = src("src/views/figures/figure-view.tsx");
  check(
    "PR49 FIX Link/Locate stamps user-approved absolute refs",
    figView.includes("approvedAbsolute"),
  );
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
console.log("All cr-fix-flow-files checks pass.");
