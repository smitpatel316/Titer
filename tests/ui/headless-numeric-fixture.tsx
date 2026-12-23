// Headless E2E fixture for the MCP-suite migration (seq 931/932/935):
// the real AppShell on the mocked Tauri bridge, plus a job driver that
// executes MCP dispatch jobs in-page through the production
// `executeJob` (src/store/mcp-dispatch.ts) with production deps built
// from the live store — the same wiring `useMcpJobDispatcher` uses in
// the app, minus the Rust claim/complete round-trip. This is the
// mocked-bridge replacement for e2e/mcp/suite.py's HTTP client: the
// create-table / create-analysis / run-analysis jobs, their offered-
// for-table gates and param validation, and the analysis runners all
// execute exactly as in the Mac suite; only transport (HTTP discovery
// socket, Rust file IO, window management) is absent. Specs assert on
// job results and store state — the headless readers for
// titer_list_tables / titer_read_table_summary / titer_read_results.
import { tauriMock, setTauriInvokeHandler, TAURI_MOCK_FALLTHROUGH } from "./tauri-internals-mock";

// The real read_*_bytes commands return base64 (src/native.ts wraps
// them with atob), but the mock answers number[] — fixture-side wrap
// converts the mock's array to the base64 the app expects, leaving
// every other command untouched. (Integrator: fold into the mock's
// read_*_bytes cases at drain; this lane must not edit the mock.)
type InvokeFn = (command: string, args?: unknown, options?: unknown) => Promise<unknown>;
let mockInvoke: InvokeFn;
{
  const internals = (window as unknown as { __TAURI_INTERNALS__: { invoke: InvokeFn } }).__TAURI_INTERNALS__;
  const origInvoke = internals.invoke;
  mockInvoke = origInvoke;
  internals.invoke = async (command: string, args?: unknown, options?: unknown) => {
    if (command === "read_prism_bytes" || command === "read_data_bytes" || command === "read_image_bytes") {
      const arr = (await origInvoke(command, args, options)) as number[];
      const u8 = Uint8Array.from(arr);
      let bin = "";
      for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
      return btoa(bin);
    }
    return origInvoke(command, args, options);
  };
}

// Fixture-side bridge extensions via the mock's own bespoke-handler
// hook (this lane must not edit the shared mock; integrator: fold
// both into tauri-internals-mock.ts at drain):
//  - plugin:resources|close: webR closes its Tauri resource handles
//    after R-backed analyses; the mock FS has no real handles, so the
//    close is a no-op.
//  - plugin:menu|{new,create_default,items,append,prepend,insert,
//    remove,remove_at,close}: the mock's menu store is create-only
//    (append/remove return undefined without recording), so the
//    AppShell's in-place menu update (native.ts update()) reads back
//    stale/short item lists on the second install and throws. This
//    handler keeps a consistent spec tree per rid and answers items()
//    from it, mirroring the mock's triple format exactly.
type MenuSpec = { items?: MenuSpec[]; checked?: unknown; item?: unknown; [key: string]: unknown };
const menuChildren = new Map<number, MenuSpec[]>();
const menuChildParent = new Map<number, number>();
let nextMenuRid = 1000;
const menuSpecRids = new WeakMap<MenuSpec, number>();
function menuTriple(spec: MenuSpec): [number, string, string] {
  // Sweep 138: stable rid per spec — a fresh rid on every items()
  // read made remove(oldTriple) silently miss after a second read.
  let rid = menuSpecRids.get(spec);
  if (rid === undefined) {
    rid = nextMenuRid++;
    menuSpecRids.set(spec, rid);
  }
  const kind = spec.items ? "Submenu" : spec.checked !== undefined ? "Check" : spec.item !== undefined ? "Predefined" : "MenuItem";
  if (spec.items) menuChildren.set(rid, spec.items);
  return [rid, `mock-item-${rid}`, kind];
}
// Flow event-store semantics the mock lacks (flow_apply_compensation /
// flow_get_base_column / flow_get_compensation + compensated
// flow_get_column reads): the Rust store keeps raw columns and applies
// compensation on read. Mirror that here with the production math
// (compensateColumns/invertMatrix), reading raw columns through the
// mock's own flow_get_column case. Integrator: fold into the mock's
// flow cases at drain.
const flowCompensation = new Map<string, FlowCompensationState>();
let inRawColumnRead = false;
async function rawFlowColumn(sampleId: string, param: string): Promise<number[] | null> {
  inRawColumnRead = true;
  try {
    return (await mockInvoke("flow_get_column", { sampleId, param })) as number[] | null;
  } finally {
    inRawColumnRead = false;
  }
}
setTauriInvokeHandler(async (command: string, args?: unknown) => {
  const a = (args ?? {}) as { rid?: number; options?: { items?: MenuSpec[] }; items?: MenuSpec[]; position?: number; item?: [number, string]; sampleId?: string; param?: string; fluorochromes?: string[]; matrix?: number[][]; source?: FlowCompensationState["source"] };
  switch (command) {
    case "plugin:resources|close":
    case "plugin:menu|close":
      return undefined;
    case "plugin:menu|new": {
      const rid = nextMenuRid++;
      menuChildren.set(rid, a.options?.items ?? []);
      return [rid, `mock-menu-${rid}`];
    }
    case "plugin:menu|create_default": {
      const rid = nextMenuRid++;
      menuChildren.set(rid, [{ text: "Window", items: [] }, { text: "Help", items: [] }] as MenuSpec[]);
      return [rid, "mock-menu-default"];
    }
    case "plugin:menu|items": {
      const children = menuChildren.get(a.rid ?? -1) ?? [];
      const triples = children.map((spec) => {
        const triple = menuTriple(spec);
        menuChildParent.set(triple[0], a.rid ?? -1);
        return triple;
      });
      lastIssuedTriples.set(a.rid ?? -1, triples);
      return triples;
    }
    // Sweep 138: unknown rid must throw, not silently discard the
    // mutation into a throwaway array (masking menu-tree drift).
    case "plugin:menu|append": {
      const list = menuChildren.get(a.rid ?? -1);
      if (!list) throw new Error(`mock menu append: unknown rid ${a.rid}`);
      list.push(...(a.items ?? []));
      return undefined;
    }
    case "plugin:menu|prepend": {
      const list = menuChildren.get(a.rid ?? -1);
      if (!list) throw new Error(`mock menu prepend: unknown rid ${a.rid}`);
      list.unshift(...(a.items ?? []));
      return undefined;
    }
    case "plugin:menu|insert": {
      const list = menuChildren.get(a.rid ?? -1);
      if (!list) throw new Error(`mock menu insert: unknown rid ${a.rid}`);
      list.splice(a.position ?? 0, 0, ...(a.items ?? []));
      return undefined;
    }
    case "plugin:menu|remove": {
      // The item's rid was issued by the last items() read of its
      // parent; remove that index from the parent's spec list.
      const parent = menuChildParent.get(a.item?.[0] ?? -1) ?? a.rid ?? -1;
      const list = menuChildren.get(parent);
      const issued = lastIssuedTriples.get(parent) ?? [];
      const at = a.item ? issued.findIndex((t) => t[0] === a.item![0]) : -1;
      if (list && at >= 0) {
        list.splice(at, 1);
        issued.splice(at, 1);
      }
      return undefined;
    }
    case "plugin:menu|remove_at": {
      const list = menuChildren.get(a.rid ?? -1) ?? [];
      const [spec] = list.splice(a.position ?? 0, 1);
      return spec ? menuTriple(spec) : null;
    }
    case "flow_apply_compensation": {
      const fluorochromes = a.fluorochromes ?? [];
      const matrix = a.matrix ?? [];
      const state: FlowCompensationState = {
        fluorochromes,
        spillover: matrix,
        inverse: invertMatrix(matrix),
        source: a.source ?? "file",
        applied: true,
      };
      flowCompensation.set(String(a.sampleId), state);
      return state;
    }
    case "flow_get_compensation":
      return flowCompensation.get(String(a.sampleId)) ?? null;
    case "flow_get_base_column":
      return rawFlowColumn(String(a.sampleId), String(a.param));
    case "flow_get_column": {
      const comp = flowCompensation.get(String(a.sampleId));
      if (!comp || inRawColumnRead) return TAURI_MOCK_FALLTHROUGH;
      const param = String(a.param);
      if (!comp.fluorochromes.includes(param)) return TAURI_MOCK_FALLTHROUGH;
      const rawColumns: number[][] = [];
      for (const fluor of comp.fluorochromes) {
        const raw = await rawFlowColumn(String(a.sampleId), fluor);
        if (raw === null) return null;
        rawColumns.push(raw);
      }
      const compensated = compensateColumns(rawColumns, comp.fluorochromes, comp.fluorochromes, comp.spillover);
      return Array.from(compensated[comp.fluorochromes.indexOf(param)]);
    }
    default:
      return TAURI_MOCK_FALLTHROUGH;
  }
});
const lastIssuedTriples = new Map<number, Array<[number, string, string]>>();
import { StrictMode, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { ProjectProvider, useProjectActions, useProjectStore } from "../../src/store/use-project-store";
import { LayoutProvider } from "../../src/store/use-layout";
import { AiChatProvider } from "../../src/store/use-ai-chat";
import { AppShell } from "../../src/components/app-shell";
import { executeJob, type JobDeps } from "../../src/store/mcp-dispatch";
import { waitForRevision } from "../../src/store/mcp-dispatch-types";
import { cancelR, readDataBytes, readImageBytes, readPrismBytes, type McpJob } from "../../src/native";
import { serializeProjectFile, parseProjectText } from "../../src/lib/project-file";
import { setFlowEnabled } from "../../src/flow/feature-flag";
import { compensateColumns, invertMatrix, type FlowCompensationState } from "../../src/flow/compensation";
import "../../src/styles.css";

declare global {
  interface Window {
    __TITER_E2E__: typeof tauriMock;
    __TITER_E2E_NUMERIC__: unknown;
  }
}

let jobSeq = 0;

function Driver() {
  const store = useProjectStore();
  const actions = useProjectActions();
  const depsRef = useRef<JobDeps | null>(null);
  const initialRef = useRef<string | null>(null);
  const cancelledRef = useRef(new Set<string>());
  // Captured once, like useMcpJobDispatcher: `get` reads the latest
  // state through a ref and the actions are memoised in the provider.
  // Declared outside the depsRef block: the driver effect below closes
  // over flushUntilRevision.
  const getState = store.get;
  const flush = () => new Promise<void>((resolve) => setTimeout(() => setTimeout(resolve, 0), 0));
  const flushUntilRevision = async (before: number, timeoutMs = 2000) => {
    await flush();
    await waitForRevision(() => getState().revision, before, timeoutMs);
  };
  if (!depsRef.current) {
    depsRef.current = {
      getState,
      cacheAnalysisResult: actions.cacheAnalysisResult,
      isJobCancelled: (jobId: string) => cancelledRef.current.has(jobId),
      createAnalysis: actions.createAnalysis,
      createFlowSample: actions.createFlowSample,
      updateFlowSampleCompensation: actions.updateFlowSampleCompensation,
      createFlowStatsTable: actions.createFlowStatsTable,
      updateFlowSampleTransforms: actions.updateFlowSampleTransforms,
      updateFlowSampleGating: actions.updateFlowSampleGating,
      createPluginAnalysis: actions.createPluginAnalysis,
      renameNode: actions.renameNode,
      setAnalysisFrozen: actions.setAnalysisFrozen,
      setResultCellBackground: actions.setResultCellBackground,
      setTableFrozen: actions.setTableFrozen,
      setAnalysisParams: actions.setAnalysisParams,
      applyWand: actions.applyWand,
      batchRunAnalysis: actions.batchRunAnalysis,
      applyScript: actions.applyScript,
      loadProject: actions.loadProject,
      markSaved: actions.markProjectSaved,
      actions,
      flush,
      flushUntilRevision,
    };
    initialRef.current = JSON.stringify(getState());
  }
  useEffect(() => {
    const deps = depsRef.current!;
    // Publish under both names: `e2e()` (headless-helpers) reads
    // __TITER_E2E_APP__, this fixture's own wait reads __TITER_E2E_NUMERIC__.
    const driver = {
      mock: tauriMock,
      projectFile: { serializeProjectFile, parseProjectText },
      /** Run one MCP dispatch job in-page; resolves with its result
       *  payload (the value Rust would hand the MCP caller), rejects
       *  with the dispatch error message. */
      async job(action: string, args: unknown): Promise<unknown> {
        const job: McpJob = {
          job_id: `headless-${++jobSeq}`,
          project_id: "headless",
          action,
          args: args ?? {},
          status: "running",
        };
        // Mirror useMcpJobDispatcher: the next job reads state through
        // `get`, which only sees a dispatched store update after React
        // commits — wait for the revision to move before returning.
        const revBefore = deps.getState().revision;
        const completion = await executeJob(job, deps);
        await flushUntilRevision(revBefore);
        return completion.result;
      },
      /** Start a job without awaiting it (the cancel pin needs the
       *  job_id while the run is in flight). */
      startJob(action: string, args: unknown): { job_id: string; done: Promise<unknown> } {
        const job: McpJob = {
          job_id: `headless-${++jobSeq}`,
          project_id: "headless",
          action,
          args: args ?? {},
          status: "running",
        };
        const revBefore = deps.getState().revision;
        const done = (async () => {
          const completion = await executeJob(job, deps);
          await flushUntilRevision(revBefore);
          return completion.result;
        })();
        return { job_id: job.job_id, done };
      },
      /** The live document state (nodes/rootOrder/revision). */
      state() {
        return deps.getState();
      },
      /** Find a node by name (+ optional type) in a parsed .hlx
       *  project payload (the in-page twin of the harness hlxNode). */
      hlxNode(project: { nodes: Record<string, Record<string, unknown>> }, name: string, nodeType?: string): Record<string, unknown> {
        for (const node of Object.values(project.nodes)) {
          if (node.name === name && (nodeType === undefined || node.type === nodeType)) return node;
        }
        throw new Error(`no ${nodeType ?? "node"} named ${name}`);
      },
      /** Restore the project the shell mounted with (the headless
       *  suite.close(pid) between cases). */
      reset() {
        const initial = JSON.parse(initialRef.current!) as never;
        actions.loadProject(initial);
        // Sweep 138: fixture-side flow compensation + cancelled jobs
        // leaked across resets on a shared page.
        flowCompensation.clear();
        cancelledRef.current.clear();
      },
      /** Turn the FlowJo module on (the flow-chain spec's jobs refuse
       *  while it is off, exactly as in the app). */
      enableFlow() {
        setFlowEnabled(true);
      },
      /** Activate a node (creating an analysis activates it, and its
       *  view auto-runs — the cancel pin deactivates first). */

      setActiveNode(id: string) {
        store.setActiveNode(id);
      },
      /** Drop a node's cached result (production store action). */
      clearCached(id: string) {
        actions.clearCachedAnalysisResult(id);
      },
      /** Cancel a running job the way the dispatcher does: record the
       *  id (run-analysis re-checks it before publishing/caching) and
       *  drop its in-flight R work via cancelR. */
      cancelJob(jobId: string) {
        cancelledRef.current.add(jobId);
        void cancelR();
      },
      /** Mock-FS file bytes (the .prism ZIP check needs real bytes;
       *  mock.getFile decodes text lossily). */
      async fileBytes(path: string): Promise<number[]> {
        // Route by extension like production: the shell's read
        // commands each have their own allowlist (read_data_bytes is
        // xlsx/csv only), so reading a .prism through it only worked
        // while the mock accepted every extension.
        if (/\.(prism|pzf|pzm)$/i.test(path)) return Array.from(await readPrismBytes(path));
        if (/\.(png|jpe?g|gif|webp|bmp|svg|tiff?)$/i.test(path)) {
          // Image exports read through read_image_bytes (its own
          // allowlist), never read_data_bytes (xlsx/csv only).
          const b64 = await readImageBytes(path, { approvedAbsolute: true });
          return Array.from(atob(b64), (c) => c.charCodeAt(0));
        }
        return Array.from(await readDataBytes(path));
      },
      /** Open a .hlx from the mock FS into the store (the headless
       *  titer_open_project: parse + loadProject, marked saved-clean
       *  at its path). Resolves with the parsed project payload. */
      async openHlx(path: string): Promise<unknown> {
        const text = tauriMock.getFile(path);
        if (text === null) throw new Error(`no such mock file: ${path}`);
        const parsed = parseProjectText(text);
        if ("error" in parsed) throw new Error(parsed.error);
        const revBefore = deps.getState().revision;
        actions.loadProject({ ...parsed.project, filePath: path, edited: false } as never);
        await flushUntilRevision(revBefore);
        return parsed.project;
      },
    };
    window.__TITER_E2E_NUMERIC__ = driver;
    (window as unknown as { __TITER_E2E_APP__: unknown }).__TITER_E2E_APP__ = driver;
  }, [actions]);
  return null;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ProjectProvider>
      <LayoutProvider>
        <AiChatProvider>
          <Driver />
          <AppShell />
        </AiChatProvider>
      </LayoutProvider>
    </ProjectProvider>
  </StrictMode>,
);
