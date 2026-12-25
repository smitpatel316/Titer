// Saved-script jobs for the MCP dispatcher (seq 964 remainder, the
// recount's one named gap): `titer_list_saved_scripts`,
// `titer_save_saved_script` and `titer_delete_saved_script` — the
// Run Script dialog's saved-scripts panel (seq 228) over MCP.
//
// Safety split: listing is read-only (default-on read group); saving
// and deleting live in the opt-in destructive group next to
// `titer_run_script`, because a saved script with Run on open/close
// is deferred code execution — it runs by itself when the project
// opens or closes, and it travels with the project file to whoever
// opens it next. Both mutating tools also ask first (the Rust side
// returns needs_confirm until confirm: true, like run_script), and
// neither is ever offered to the in-app AI chat
// (CHAT_NEVER_OFFERED in ai_chat_tools.rs), for the same reason
// run_script is not.
//
// Semantics mirror the dialog: saving under an existing name updates
// that script in place (keeping its id), saving under a new name
// creates one; `script_id` names the entry to update directly (a
// rename), and a rename onto another script's name refuses instead
// of silently merging two scripts. Every change is one
// `setScripts` dispatch, so it is one undo step and marks the
// project dirty — the script is in the project file only once the
// project is saved, exactly as in the dialog.
import type { McpJob } from "../native";
import { argsOf, jobErr, need } from "./mcp-job-helpers";
import type { DocumentState } from "./mcp-document";
import type { ProjectScript } from "./types";

/** What the saved-script jobs need from the app, injected so the
 *  node harness can drive them without a webview. */
export interface SavedScriptDeps {
  getState: () => DocumentState;
  /** Replace the project's saved scripts (the store action). */
  setScripts?: (scripts: ProjectScript[]) => void;
}

const listing = (scripts: ProjectScript[]) => ({
  scripts: scripts.map((s) => ({
    id: s.id,
    name: s.name,
    text: s.text,
    runOnOpen: s.runOnOpen === true,
    runOnClose: s.runOnClose === true,
  })),
});

/** `titer_list_saved_scripts`: every script saved in the project,
 *  with its text and run-on-open/close hooks. Read-only. */
export function executeListSavedScripts(
  _job: McpJob,
  deps: SavedScriptDeps,
): { result: Record<string, unknown> } {
  return { result: listing(deps.getState().scripts ?? []) };
}

/** One hook argument: true/false, or omitted (undefined, or the
 *  null Rust sends for an omitted Option) meaning "keep the saved
 *  value" on update and "off" on create. Anything else refuses. */
function hookArg(job: McpJob, args: Record<string, unknown>, field: string): boolean | undefined {
  const value = args[field];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "boolean") throw jobErr(job, `${field} must be true or false when given.`);
  return value;
}

/** `titer_save_saved_script`: create a saved script, or update one
 *  (by `script_id`, or by saving under its existing name as the
 *  dialog does). Destructive group (opt-in) + confirm: a script
 *  with a run-on-open/close hook executes automatically. */
export function executeSaveSavedScript(
  job: McpJob,
  deps: SavedScriptDeps,
): { result: Record<string, unknown> } {
  const args = argsOf(job);
  const name = typeof args.name === "string" ? args.name.trim() : "";
  if (!name) throw jobErr(job, "needs the script's name, a non-empty string.");
  const text = args.text;
  if (typeof text !== "string" || text.trim() === "")
    throw jobErr(job, "needs the script text, a non-empty string (Prism-script format, as titer_run_script takes).");
  // Sweep 170: trim like the name — " s1 " named no script and
  // refused as unknown instead of updating s1.
  const scriptId = typeof args.script_id === "string" ? args.script_id.trim() : args.script_id;
  if (scriptId !== undefined && scriptId !== null && (typeof scriptId !== "string" || scriptId === ""))
    throw jobErr(job, "script_id must be a saved script's id (see titer_list_saved_scripts) when given.");
  const runOnOpen = hookArg(job, args, "run_on_open");
  const runOnClose = hookArg(job, args, "run_on_close");

  const saved = deps.getState().scripts ?? [];
  const at =
    typeof scriptId === "string"
      ? saved.findIndex((s) => s.id === scriptId)
      : saved.findIndex((s) => s.name === name);
  if (typeof scriptId === "string" && at < 0)
    throw jobErr(job, `no saved script has id “${scriptId}” (see titer_list_saved_scripts).`);
  // Sweep 170: a project file can already hold duplicate names
  // (parseProjectScripts dedupes ids, not names). The clash guard
  // exists to stop a RENAME merging two scripts — it must not make
  // those entries uneditable: saving by name updates the first
  // match (the dialog's semantics) and updating by id under its
  // own existing name proceeds. Only a rename onto a different
  // entry's name refuses.
  const renaming = typeof scriptId === "string" && at >= 0 && saved[at].name !== name;
  const clash = renaming ? saved.findIndex((s, i) => i !== at && s.name === name) : -1;
  if (clash >= 0)
    throw jobErr(
      job,
      `another saved script is already named “${name}” — saving would merge two scripts; pick a different name, or update that script by its id.`,
    );

  const existing = at >= 0 ? saved[at] : undefined;
  const entry: ProjectScript = {
    // Unknown fields on the existing entry ride along verbatim
    // (parseProjectScripts, FF-F12), as a dialog save keeps them.
    ...(existing ?? ({} as ProjectScript)),
    id: existing?.id ?? crypto.randomUUID(),
    name,
    text,
    runOnOpen: runOnOpen ?? existing?.runOnOpen ?? false,
    runOnClose: runOnClose ?? existing?.runOnClose ?? false,
  };
  const next = [...saved];
  if (at >= 0) next[at] = entry;
  else next.push(entry);
  need(job, deps.setScripts, "save a script")(next);
  return {
    result: {
      script: listing([entry]).scripts[0],
      created: at < 0,
      count: next.length,
    },
  };
}

/** `titer_delete_saved_script`: remove one saved script by id.
 *  Destructive group (opt-in) + confirm. An unknown id refuses
 *  rather than reporting a delete that did not happen. */
export function executeDeleteSavedScript(
  job: McpJob,
  deps: SavedScriptDeps,
): { result: Record<string, unknown> } {
  const args = argsOf(job);
  const scriptId = typeof args.script_id === "string" ? args.script_id.trim() : args.script_id;
  if (typeof scriptId !== "string" || scriptId === "")
    throw jobErr(job, "needs script_id, a saved script's id (see titer_list_saved_scripts).");
  const saved = deps.getState().scripts ?? [];
  const entry = saved.find((s) => s.id === scriptId);
  if (!entry) throw jobErr(job, `no saved script has id “${scriptId}” (see titer_list_saved_scripts).`);
  const next = saved.filter((s) => s.id !== scriptId);
  need(job, deps.setScripts, "delete a script")(next);
  return { result: { script_id: scriptId, name: entry.name, deleted: true, count: next.length } };
}
