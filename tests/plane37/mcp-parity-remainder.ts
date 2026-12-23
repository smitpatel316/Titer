/// <reference types="node" />
// Seq 964 remainder (Dec 22): preferences remainder + object schemas,
// template/gallery management — driven through executeJob, the MCP
// dispatch entry path, not the executors alone. A localStorage stub
// stands in for the webview store the preference loaders/savers use.
import { executeJob, type JobDeps } from "../../src/store/mcp-dispatch";

let failures = 0;
let checks = 0;
function check(name: string, ok: boolean, detail = "") {
  checks++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}

const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
};

const nodes: Record<string, any> = {
  t1: { id: "t1", type: "table", name: "Assay", parentId: null, tableType: "column", data: { columns: ["Title", "A"], rows: [[null, "1"]] } },
  g1: { id: "g1", type: "graph", name: "Dose curve", parentId: "t1", graphType: "xy-scatter" },
  g2: { id: "g2", type: "graph", name: "Bars", parentId: "t1", graphType: "column" },
};
const written: { path: string; text: string }[] = [];
const deps = {
  getState: () => ({
    nodes,
    rootOrder: ["t1"],
    childOrder: { t1: ["g1", "g2"] },
    activeNodeId: "t1",
    projectName: "Assay project",
    filePath: null,
    isDirty: false,
    revision: 1,
  }),
  cacheAnalysisResult: () => {},
  exportIo: {
    writeFile: async (path: string, bytes: Uint8Array) => {
      written.push({ path, text: new TextDecoder().decode(bytes) });
    },
  },
  actions: {
    duplicateGalleryGraphs: (ids: string[]) => ({
      duplicated: ids.map((id) => ({ id, newGraphId: `${id}-copy`, newTableId: "t1" })),
      skipped: [],
    }),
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

// ── Preferences remainder scalars ────────────────────────────────────
const prefs = (await run("get-preferences")).preferences;
for (const key of ["autosave", "theme", "decimalSeparator", "categoryAutocomplete", "flowJoModule", "feedbackSharing"]) {
  check(`get-preferences lists ${key}`, key in prefs, JSON.stringify(Object.keys(prefs)));
}
check("autosave defaults on", prefs.autosave === true);
check("theme defaults system", prefs.theme === "system");
check("decimalSeparator defaults period", prefs.decimalSeparator === ".");
check("flowJoModule defaults off", prefs.flowJoModule === false);

let after = (await run("set-preference", { key: "autosave", value: false })).preferences;
check("set autosave off sticks + echoes", after.autosave === false && store.get("titer.autosave") === "false");
after = (await run("set-preference", { key: "theme", value: "dark" })).preferences;
check("set theme dark", after.theme === "dark" && store.get("titer.theme") === "dark");
after = (await run("set-preference", { key: "decimalSeparator", value: "," })).preferences;
check("set decimalSeparator comma", after.decimalSeparator === ",");
after = (await run("set-preference", { key: "categoryAutocomplete", value: false })).preferences;
check("set categoryAutocomplete off", after.categoryAutocomplete === false);
after = (await run("set-preference", { key: "flowJoModule", value: true })).preferences;
check("set flowJoModule on", after.flowJoModule === true && store.get("titer.flow.enabled") === "1");
check("bad theme refused naming values", (await refuses("set-preference", { key: "theme", value: "blue" })).includes("dark"));
check("bad decimalSeparator refused", (await refuses("set-preference", { key: "decimalSeparator", value: ";" })).includes('"."'));
check(
  "feedbackSharing is not settable via set-preference (feedback group tool owns it)",
  (await refuses("set-preference", { key: "feedbackSharing", value: true })).includes("feedback"),
);
check(
  "telemetry consent still not a preference key",
  (await refuses("set-preference", { key: "telemetryUsage", value: true })).includes("needs a preference key"),
);

// ── Object preferences: typed partial schemas ────────────────────────
for (const key of ["printSettings", "newGraphDefaults", "defaultLocations", "clipboardOptions"]) {
  check(`get-preferences lists object ${key}`, typeof prefs[key] === "object" && prefs[key] !== null);
}
after = (await run("set-preference", { key: "printSettings", value: { paperSize: "a4", marginMm: 20 } })).preferences;
check(
  "printSettings partial merge keeps other fields",
  after.printSettings.paperSize === "a4" && after.printSettings.marginMm === 20 && after.printSettings.orientation === "portrait",
  JSON.stringify(after.printSettings),
);
check("printSettings unknown field refused", (await refuses("set-preference", { key: "printSettings", value: { paper: "a4" } })).includes("paper"));
check("printSettings out-of-range margin refused", (await refuses("set-preference", { key: "printSettings", value: { marginMm: 99 } })).includes("marginMm"));
check("printSettings non-object refused", (await refuses("set-preference", { key: "printSettings", value: "a4" })).includes("printSettings"));

after = (await run("set-preference", { key: "newGraphDefaults", value: { pointShape: "diamond", fontSize: 16 } })).preferences;
check("newGraphDefaults partial merge", after.newGraphDefaults.pointShape === "diamond" && after.newGraphDefaults.fontSize === 16 && after.newGraphDefaults.error === "sem");
check("newGraphDefaults bad enum refused", (await refuses("set-preference", { key: "newGraphDefaults", value: { pointShape: "star" } })).includes("pointShape"));
check("newGraphDefaults unknown palette refused", (await refuses("set-preference", { key: "newGraphDefaults", value: { colorScheme: "nope" } })).includes("colorScheme"));
check("newGraphDefaults out-of-range refused", (await refuses("set-preference", { key: "newGraphDefaults", value: { pointSize: 500 } })).includes("pointSize"));

after = (await run("set-preference", { key: "defaultLocations", value: { exportsFolder: "/tmp/exports" } })).preferences;
check("defaultLocations partial merge", after.defaultLocations.exportsFolder === "/tmp/exports" && after.defaultLocations.projectsFolder === "");
check("defaultLocations non-string refused", (await refuses("set-preference", { key: "defaultLocations", value: { exportsFolder: 3 } })).includes("exportsFolder"));

after = (await run("set-preference", { key: "clipboardOptions", value: { includeColumnTitles: true, missingValue: "NA" } })).preferences;
check("clipboardOptions partial merge", after.clipboardOptions.includeColumnTitles === true && after.clipboardOptions.missingValue === "NA");
check("clipboardOptions bad type refused", (await refuses("set-preference", { key: "clipboardOptions", value: { shownDigits: "yes" } })).includes("shownDigits"));

// ── Templates ────────────────────────────────────────────────────────
const templates = await run("list-templates");
check("list-templates lists built-ins", templates.templates.some((t: any) => t.id === "blank-column") && templates.templates.length >= 15, JSON.stringify(templates.templates?.length));
check("list-templates lists folders + shared", Array.isArray(templates.folders) && Array.isArray(templates.sharedTemplates));

let folders = await run("manage-template-folders", { action: "add", path: "/tmp/team-templates", shared: true });
check("add template folder", folders.folders.some((f: any) => f.path === "/tmp/team-templates" && f.shared === true), JSON.stringify(folders));
check("duplicate template folder refused", (await refuses("manage-template-folders", { action: "add", path: "/tmp/team-templates/" })).includes("already"));
check("root template folder refused", (await refuses("manage-template-folders", { action: "add", path: "/" })).includes("folder"));
folders = await run("manage-template-folders", { action: "remove", path: "/tmp/team-templates" });
check("remove template folder", folders.folders.length === 0);
check("remove unknown folder refused", (await refuses("manage-template-folders", { action: "remove", path: "/tmp/nope" })).includes("not registered"));
// Rust sends omitted Option fields as JSON null — null means omitted.
folders = await run("manage-template-folders", { action: "add", path: "/tmp/null-shared", shared: null });
check("add folder with null shared (Rust Option) works", folders.folders.some((f: any) => f.path === "/tmp/null-shared" && f.shared === false), JSON.stringify(folders));
folders = await run("manage-template-folders", { action: "remove", path: "/tmp/null-shared", shared: null });
check("remove folder with null shared works", folders.folders.length === 0);

const saved = await run("save-as-template", { kind: "method", path: "/tmp/assay.pzm", name: "Assay method" });
check("save-as-template writes method file", written.length === 1 && written[0].path === "/tmp/assay.pzm" && saved.kind === "method");
check("saved method carries template envelope", JSON.parse(written[0].text).template?.kind === "method" && JSON.parse(written[0].text).template?.name === "Assay method");
check("save-as-template extension must match kind", (await refuses("save-as-template", { kind: "method", path: "/tmp/assay.pzt" })).includes(".pzm"));
check("save-as-template bad kind refused", (await refuses("save-as-template", { kind: "project", path: "/tmp/x.pzt" })).includes("kind"));
const savedNull = await run("save-as-template", { kind: "template", path: "/tmp/plain.pzt", name: null, description: null, instructions: null });
check("save-as-template null optionals (Rust Option) work", written.length === 2 && savedNull.kind === "template" && !("name" in savedNull), JSON.stringify(savedNull));

// ── Gallery ──────────────────────────────────────────────────────────
const gallery = await run("list-gallery");
check(
  "list-gallery lists graphs in sidebar order with table",
  gallery.items.map((i: any) => i.id).join() === "g1,g2" && gallery.items[0].tableName === "Assay",
  JSON.stringify(gallery),
);
const dup = await run("duplicate-gallery-graphs", { graph_ids: ["g1", "g2"] });
check("duplicate-gallery-graphs duplicates batch", dup.duplicated.length === 2 && dup.duplicated[0].newGraphId === "g1-copy", JSON.stringify(dup));
check("duplicate-gallery-graphs empty refused", (await refuses("duplicate-gallery-graphs", { graph_ids: [] })).includes("graph_ids"));
check("duplicate-gallery-graphs unknown id refused", (await refuses("duplicate-gallery-graphs", { graph_ids: ["nope"] })).includes("nope"));

// ── CodeRabbit #517 drain pins ───────────────────────────────────────
// Persistence failure refuses by name (savers swallow localStorage
// throws): preference set + template-folder add.
{
  const realSet = (globalThis as any).localStorage.setItem;
  (globalThis as any).localStorage.setItem = () => { throw new Error("quota"); };
  check("preference set refuses when the write does not stick",
    (await refuses("set-preference", { key: "theme", value: "light" })).includes("could not be saved"));
  check("object preference set refuses when the write does not stick",
    (await refuses("set-preference", { key: "defaultLocations", value: { exportsFolder: "/tmp/other-exports" } })).includes("could not be saved"));
  check("template folder add refuses when the write does not stick",
    (await refuses("manage-template-folders", { action: "add", path: "/tmp/quota-templates" })).includes("could not be saved"));
  (globalThis as any).localStorage.setItem = realSet;
}
// Linked image without embedded data: template save refuses by name
// outside the native shell instead of writing a broken template.
nodes.fig1 = { id: "fig1", type: "figure", name: "Fig", parentId: null,
  panels: [{ kind: "image", image: { path: "images/photo.png", relative: true }, imageName: "photo.png", row: 0, col: 0 }] };
check("save-as-template refuses unembeddable linked image by name",
  (await refuses("save-as-template", { kind: "template", path: "/tmp/fig.pzt" })).includes("photo.png"));
delete nodes.fig1;

console.log(`\n${checks - failures}/${checks} checks passed.`);
process.exit(failures ? 1 : 0);
