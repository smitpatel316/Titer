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

/** The store's raw entries, valid or not. `unreadable` means something
 *  is stored but it is not a JSON array (corrupt / hand-mangled): a
 *  write must refuse rather than overwrite it blind (sweep 129). */
function readEntries(storage: WorkflowLibraryStorage): { entries: unknown[]; unreadable: boolean } {
  try {
    const raw = storage.getItem(WORKFLOW_LIBRARY_KEY);
    if (!raw) return { entries: [], unreadable: false };
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return { entries: [], unreadable: true };
    return { entries: parsed, unreadable: false };
  } catch {
    return { entries: [], unreadable: true };
  }
}

function readAll(storage: WorkflowLibraryStorage): Workflow[] {
  return readEntries(storage).entries.filter(
    (w): w is Workflow => validateWorkflow(w).length === 0,
  );
}

const entryId = (entry: unknown): string | undefined =>
  typeof entry === "object" && entry !== null && typeof (entry as { id?: unknown }).id === "string"
    ? (entry as { id: string }).id
    : undefined;

/** Persist entries verbatim — including ones that no longer validate,
 *  which a save/remove of another workflow must not silently delete
 *  (sweep 129: the old read-filter-write destroyed hand-edited /
 *  older-schema entries). Throws on a storage failure (quota); the
 *  callers turn that into their {ok} / boolean contract. */
function writeEntries(storage: WorkflowLibraryStorage, entries: readonly unknown[]): void {
  storage.setItem(WORKFLOW_LIBRARY_KEY, JSON.stringify(entries));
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
  const { entries, unreadable } = readEntries(storage);
  if (unreadable) {
    return {
      ok: false,
      issues: [
        {
          path: "library",
          message: "The saved-workflow store can't be read as saved — refusing to overwrite it. Fix or clear it, then save again.",
        },
      ],
    };
  }
  // Replace this id (valid entry or a hand-edited one carrying it);
  // every other entry rides along verbatim, valid or not.
  const next = entries.filter((entry) => entryId(entry) !== workflow.id);
  next.push(workflow);
  try {
    writeEntries(storage, next);
  } catch (e) {
    // A quota throw must not escape the {ok} contract (sweep 129).
    return {
      ok: false,
      issues: [
        {
          path: "library",
          message: `The workflow couldn't be saved (${e instanceof Error ? e.message : String(e)}).`,
        },
      ],
    };
  }
  return { ok: true, workflow };
}

/** Remove by id. Returns false when nothing carried that id. */
export function removeSavedWorkflow(
  id: string,
  storage: WorkflowLibraryStorage = defaultWorkflowLibraryStorage(),
): boolean {
  const { entries, unreadable } = readEntries(storage);
  if (unreadable) return false;
  // An explicit remove deletes the entry carrying the id, valid or
  // not; every other entry rides along verbatim (sweep 129).
  const next = entries.filter((entry) => entryId(entry) !== id);
  if (next.length === entries.length) return false;
  try {
    writeEntries(storage, next);
  } catch {
    return false; // not removed — a quota throw never escapes
  }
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
