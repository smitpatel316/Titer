/// <reference types="node" />
// Seq 964 setScripts closure (lane E): saved-script CRUD driven
// through executeJob, the MCP dispatch entry path — list (read),
// save/update/rename + hooks, delete, and every refusal. The store
// action is a recording stub over a mutable scripts array, the same
// shape the reducer's setScripts produces.
import { executeJob, type JobDeps } from "../../src/store/mcp-dispatch";
import type { ProjectScript } from "../../src/store/types";

let failures = 0;
let checks = 0;
function check(name: string, ok: boolean, detail = "") {
  checks++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}

let scripts: ProjectScript[] = [
  { id: "s1", name: "On open", text: "GoTo \"Assay\"", runOnOpen: true, runOnClose: false },
  // An unknown field from a newer file version rides along (FF-F12).
  { id: "s2", name: "Manual", text: "SetInfo 1", runOnOpen: false, runOnClose: true, futureField: 7 } as ProjectScript,
];
let setCalls = 0;
const deps = {
  getState: () => ({
    nodes: {},
    rootOrder: [],
    childOrder: {},
    activeNodeId: null,
    projectName: "Assay project",
    filePath: null,
    isDirty: false,
    revision: 1,
    scripts,
  }),
  cacheAnalysisResult: () => {},
  actions: {
    setScripts: (next: ProjectScript[]) => {
      setCalls++;
      scripts = next;
    },
  },
} as unknown as JobDeps;

const job = (action: string, args: Record<string, unknown> = {}) =>
  ({ job_id: "j1", action, project_id: "project-1", args, status: "queued" }) as never;
const run = async (action: string, args: Record<string, unknown> = {}) =>
  (await executeJob(job(action, args), deps)).result as any;
const refuses = async (action: string, args: Record<string, unknown>) => {
  try {
    await run(action, args);
    return "";
  } catch (e) {
    return String(e);
  }
};

// ── List ─────────────────────────────────────────────────────────────
const listed = await run("list-saved-scripts");
check(
  "list-saved-scripts lists id/name/text/hooks",
  listed.scripts.length === 2 &&
    listed.scripts[0].id === "s1" &&
    listed.scripts[0].text === 'GoTo "Assay"' &&
    listed.scripts[0].runOnOpen === true &&
    listed.scripts[1].runOnClose === true,
  JSON.stringify(listed),
);
check("list mutates nothing", setCalls === 0);

// ── Create ───────────────────────────────────────────────────────────
const created = await run("save-saved-script", {
  name: "  Nightly  ",
  text: "ExportTable \"Assay\"",
  run_on_close: true,
});
check("save creates under a trimmed name", created.created === true && created.script.name === "Nightly" && created.count === 3, JSON.stringify(created));
check("create defaults the omitted hook off", created.script.runOnOpen === false && created.script.runOnClose === true);
check("create mints an id and stores verbatim text", typeof created.script.id === "string" && created.script.id.length > 0 && scripts[2].text === 'ExportTable "Assay"');

// ── Update by name (the dialog's save semantics) ─────────────────────
const updated = await run("save-saved-script", { name: "Manual", text: "SetInfo 2" });
check("save under an existing name updates in place", updated.created === false && updated.script.id === "s2" && updated.count === 3, JSON.stringify(updated));
check("omitted hooks keep their saved values on update", updated.script.runOnOpen === false && updated.script.runOnClose === true);
check("unknown fields ride along an update", (scripts[1] as any).futureField === 7);

// ── Update by id: rename + hook flip, null means omitted ─────────────
const renamed = await run("save-saved-script", {
  script_id: "s1",
  name: "Startup",
  text: "GoTo \"Assay\"\nSetInfo 3",
  run_on_open: false,
  run_on_close: null,
});
check("save by id renames and flips the named hook", renamed.script.id === "s1" && renamed.script.name === "Startup" && renamed.script.runOnOpen === false, JSON.stringify(renamed));
check("null hook (Rust Option) keeps the saved value", renamed.script.runOnClose === false);

// ── Refusals change nothing ──────────────────────────────────────────
const before = JSON.stringify(scripts);
const callsBefore = setCalls;
check("rename onto another script's name refuses", (await refuses("save-saved-script", { script_id: "s1", name: "Manual", text: "x" })).includes("already named"));
check("unknown script_id refuses", (await refuses("save-saved-script", { script_id: "nope", name: "X", text: "x" })).includes("nope"));
check("empty name refuses", (await refuses("save-saved-script", { name: "  ", text: "x" })).includes("name"));
check("empty text refuses", (await refuses("save-saved-script", { name: "X", text: " \n" })).includes("text"));
check("non-boolean hook refuses", (await refuses("save-saved-script", { name: "X", text: "x", run_on_open: "yes" })).includes("run_on_open"));
check("delete unknown id refuses", (await refuses("delete-saved-script", { script_id: "nope" })).includes("nope"));
check("delete without id refuses", (await refuses("delete-saved-script", {})).includes("script_id"));
check("refusals changed nothing", JSON.stringify(scripts) === before && setCalls === callsBefore);

// ── Delete ───────────────────────────────────────────────────────────
const deleted = await run("delete-saved-script", { script_id: "s2" });
check("delete removes by id and names it", deleted.deleted === true && deleted.name === "Manual" && deleted.count === 2, JSON.stringify(deleted));
const after = await run("list-saved-scripts");
check("list after delete", after.scripts.map((s: any) => s.name).join() === "Startup,Nightly", JSON.stringify(after));

// ── Sweep 170: duplicate names + padded ids ─────────────────────────
// A project file can hold duplicate names (ids are deduped on
// parse, names are not): those entries stay editable — save by
// name updates the first match (dialog semantics), update by id
// under its own name proceeds, only a rename onto another entry's
// name refuses. Padded script_ids trim like names.
scripts = [
  { id: "d1", name: "Twin", text: "SetInfo 1", runOnOpen: false, runOnClose: false },
  { id: "d2", name: "Twin", text: "SetInfo 2", runOnOpen: false, runOnClose: false },
];
const twinByName = await run("save-saved-script", { name: "Twin", text: "SetInfo 3" });
check("duplicate names: save by name updates the first", twinByName.script.id === "d1" && scripts[0].text === "SetInfo 3" && scripts[1].text === "SetInfo 2", JSON.stringify(twinByName));
const twinById = await run("save-saved-script", { script_id: " d2 ", name: "Twin", text: "SetInfo 4" });
check("duplicate names: update by padded id under its own name", twinById.script.id === "d2" && scripts[1].text === "SetInfo 4", JSON.stringify(twinById));
scripts.push({ id: "d3", name: "Other", text: "SetInfo 5", runOnOpen: false, runOnClose: false });
check("rename onto another script's name refuses with duplicates present", (await refuses("save-saved-script", { script_id: "d3", name: "Twin", text: "x" })).includes("already named"));
const twinDeleted = await run("delete-saved-script", { script_id: " d1 " });
check("delete by padded id", twinDeleted.deleted === true && twinDeleted.script_id === "d1" && scripts.length === 2, JSON.stringify(twinDeleted));

console.log(`\n${checks - failures}/${checks} checks passed.`);
process.exit(failures ? 1 : 0);
