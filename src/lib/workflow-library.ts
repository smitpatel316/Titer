// The saved-workflow library (seq 94 remainder, #140 pin): workflows a
// researcher saved once and wants replayed on later imports / by MCP
// `titer_run_workflow`. Storage mirrors the templates registry
// (localStorage JSON under one key); the storage backend is injectable
// so node tests drive an in-memory store. A workflow enters the library
// only when it validates — the library never holds a recipe the engine
// would refuse at run time.
import { parseWorkflowFile, serializeWorkflow, validateWorkflow } from "../workflows";
import type { Workflow } from "../workflows/types";

export const WORKFLOW_LIBRARY_KEY = "titer.savedWorkflows.v1";

export interface WorkflowLibraryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const memoryStorage = (): WorkflowLibraryStorage => {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
  };
};

/** The app's own storage when present (the webview), else a throwaway
 *  in-memory one — node tests and headless runs never crash on a
 *  missing localStorage, they just don't persist across processes. */
export function defaultWorkflowLibraryStorage(): WorkflowLibraryStorage {
  const ls = (globalThis as { localStorage?: WorkflowLibraryStorage }).localStorage;
  return ls ?? memoryStorage();
}

function readAll(storage: WorkflowLibraryStorage): Workflow[] {
  try {
    const raw = storage.getItem(WORKFLOW_LIBRARY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (w): w is Workflow => validateWorkflow(w).length === 0,
    );
  } catch {
    return [];
  }
}

function writeAll(storage: WorkflowLibraryStorage, workflows: readonly Workflow[]): void {
  storage.setItem(WORKFLOW_LIBRARY_KEY, JSON.stringify(workflows));
}

/** Every saved workflow, in saved order. Entries that no longer
 *  validate (a hand-edited store, an older schema) are dropped from
 *  the read — never handed to the runner to fail obscurely. */
export function listSavedWorkflows(storage: WorkflowLibraryStorage = defaultWorkflowLibraryStorage()): Workflow[] {
  return readAll(storage);
}

export function getSavedWorkflow(
  id: string,
  storage: WorkflowLibraryStorage = defaultWorkflowLibraryStorage(),
): Workflow | undefined {
  return readAll(storage).find((w) => w.id === id);
}

/** Save (add or replace by id). Returns the validation issues instead
 *  of saving when the workflow is invalid — the caller names them. */
export function saveSavedWorkflow(
  workflow: Workflow,
  storage: WorkflowLibraryStorage = defaultWorkflowLibraryStorage(),
): { ok: true; workflow: Workflow } | { ok: false; issues: ReturnType<typeof validateWorkflow> } {
  const issues = validateWorkflow(workflow);
  if (issues.length) return { ok: false, issues };
  const all = readAll(storage).filter((w) => w.id !== workflow.id);
  all.push(workflow);
  writeAll(storage, all);
  return { ok: true, workflow };
}

/** Remove by id. Returns false when nothing carried that id. */
export function removeSavedWorkflow(
  id: string,
  storage: WorkflowLibraryStorage = defaultWorkflowLibraryStorage(),
): boolean {
  const all = readAll(storage);
  const next = all.filter((w) => w.id !== id);
  if (next.length === all.length) return false;
  writeAll(storage, next);
  return true;
}

/** Parse a `.titer-workflow` file's text into a savable workflow:
 *  the file envelope must parse AND the workflow must validate with
 *  no issues (a parse that carries issues is not saved silently). */
export function parseSavedWorkflowText(
  text: string,
): { ok: true; workflow: Workflow } | { ok: false; error: string } {
  const parsed = parseWorkflowFile(text);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  if (parsed.issues.length) {
    return { ok: false, error: parsed.issues.map((i) => `${i.path}: ${i.message}`).join(" ") };
  }
  return { ok: true, workflow: parsed.workflow };
}

/** The canonical file text for a saved workflow (round-trips through
 *  `parseSavedWorkflowText`). */
export function savedWorkflowText(workflow: Workflow): string {
  return serializeWorkflow(workflow);
}
