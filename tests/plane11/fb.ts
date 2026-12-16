// Lane FB (plane11/cr-fix-store): CodeRabbit store/tab/persistence
// data-loss cluster pins. Run: `node --import tsx tests/plane11/fb.ts`.
//
// Assigned findings (re-verified STILL on origin/main bbd22e0d):
//  - PR140 r4937346867 (backlog High): workflow writes land in the
//    wrong tab (activeNow at callback time).
//  - PR123 review 6347765231 majors (backlog High #3/#4): reader drops
//    an unsupported transform silently, lossy save overwrites the
//    intact file; older-version snapshot restore reports success and
//    recovery deletes the snapshot on a lossy load.
//  - PR46 r4921331026: window-wide parseGen discards independent
//    new-tab opens. r4921331048: cancelled recovery deletes snapshot.
//  - PR98 r4923767602 + PR103 r4923845188 (dup:autosave-close-prompt-
//    text): quit silently saves dirty background tabs with autosave
//    off, against the UI's promise to ask.
//  - PR76 r4922922118: close cleanup deletes a refused newer-schema
//    backup.
//
// Behavioral where the fix is in a lib module; source pins (the
// checks.ts style) for the hook/provider wiring that cannot run
// headlessly. Every pin here FAILS on the pre-fix base.

import { deepStrictEqual, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import { ACTIVE_PARSE_KEY, ParseGenerations } from "../../src/lib/parse-generations";
import { transformTable } from "../../src/lib/transform";
import type { TableData, Transform } from "../../src/store/types";

let failures = 0;
function check(name: string, cond: boolean, detail = ""): void {
  if (cond) {
    console.log(`ok   ${name}`);
  } else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const storeSource = readFileSync(resolve(root, "src/store/use-project-store.tsx"), "utf8");
const docSource = readFileSync(resolve(root, "src/store/use-document.ts"), "utf8");
const slice = (src: string, from: string, to: string): string => {
  const a = src.indexOf(from);
  const b = to === "" ? src.length : src.indexOf(to, a);
  return a < 0 || b < 0 ? "" : src.slice(a, b);
};

// ── PR46: parse generations are per destination tab ─────────────────────
{
  const gens = new ParseGenerations();
  const a1 = gens.begin("tab-a");
  const b1 = gens.begin("tab-b");
  check("parseGen: opening tab B does not supersede tab A's parse", gens.isCurrent("tab-a", a1) && gens.isCurrent("tab-b", b1));
  const a2 = gens.begin("tab-a");
  check(
    "parseGen: a second load into tab A supersedes only tab A",
    !gens.isCurrent("tab-a", a1) && gens.isCurrent("tab-a", a2) && gens.isCurrent("tab-b", b1),
  );
  const active1 = gens.begin(ACTIVE_PARSE_KEY);
  check("parseGen: an active-aimed load does not supersede tab loads", gens.isCurrent("tab-a", a2) && gens.isCurrent("tab-b", b1) && gens.isCurrent(ACTIVE_PARSE_KEY, active1));
  const b2 = gens.begin("tab-b");
  check(
    "parseGen: a tab-aimed load supersedes the active-aimed load (its landing follows the activated tab)",
    gens.isCurrent("tab-b", b2) && !gens.isCurrent(ACTIVE_PARSE_KEY, active1),
  );
}

// ── PR123: an unsupported transform is preserved, never silently lost ───
const sourceTable = {
  id: "t1",
  type: "table",
  name: "Source",
  parentId: null,
  tableType: "xy",
  data: { columns: ["Title", "X", "Y1"], rows: [["a", "1", "100"], ["b", "2", "1000"]] },
};
const futureTransform = { from: "t1", kind: "future-kind", futureOption: 7 };
const futureFile = {
  app: "titer",
  schemaVersion: 1,
  project: {
    nodes: {
      t1: sourceTable,
      t2: {
        id: "t2",
        type: "table",
        name: "Future",
        parentId: null,
        tableType: "xy",
        transform: futureTransform,
        data: { columns: ["Title", "X", "Y1"], rows: [["a", "1", "99"]] },
      },
    },
    rootOrder: ["t1", "t2"],
    childOrder: {},
    activeNodeId: "t2",
  },
};
{
  const parsed = parseProjectFile(futureFile);
  check("transform: future-kind file parses", !("error" in parsed));
  if (!("error" in parsed)) {
    const t2 = parsed.project.nodes.t2;
    deepStrictEqual(t2.transform, futureTransform, "transform preserved verbatim");
    check("transform: unknown-kind definition survives the read", JSON.stringify(t2.transform) === JSON.stringify(futureTransform));
    deepStrictEqual(t2.data?.rows, [["a", "1", "99"]], "stored values stand (not recomputed)");
    check(
      "transform: the preserved kind is named in an issue",
      parsed.issues.some((i) => i.message.includes("Future") && i.message.includes("transform")),
      JSON.stringify(parsed.issues),
    );
    check(
      "transform: a preserved kind is not a lossy drop",
      !parsed.issues.some((i) => i.code === "transform-dropped"),
    );
    // Round-trip identity: serialize the read project, read the transform back.
    const saved = JSON.parse(serializeProjectFile(parsed.project)) as {
      project: { nodes: Record<string, { transform?: unknown }> };
    };
    deepStrictEqual(saved.project.nodes.t2.transform, futureTransform, "save writes the unknown transform back verbatim");
    const reparsed = parseProjectFile(JSON.parse(serializeProjectFile(parsed.project)));
    check("transform: the saved file reopens with the definition intact", !("error" in reparsed) && JSON.stringify(reparsed.project.nodes.t2.transform) === JSON.stringify(futureTransform));
  }
}
{
  // A malformed transform (known kind, no control) drops — loudly.
  const malformed = parseProjectFile({
    app: "titer",
    project: {
      nodes: {
        t1: sourceTable,
        t2: {
          id: "t2",
          type: "table",
          name: "Broken",
          parentId: null,
          tableType: "xy",
          transform: { from: "t1", kind: "percent-of-control" },
          data: { columns: ["Title", "X", "Y1"], rows: [["a", "1", "5"]] },
        },
      },
      rootOrder: ["t1", "t2"],
      childOrder: {},
      activeNodeId: "t2",
    },
  });
  check("transform: malformed file parses", !("error" in malformed));
  if (!("error" in malformed)) {
    check("transform: a malformed transform's link is dropped", malformed.project.nodes.t2.transform === undefined);
    check(
      "transform: the drop is named with the transform-dropped code",
      malformed.issues.some((i) => i.code === "transform-dropped" && i.message.includes("Broken")),
      JSON.stringify(malformed.issues),
    );
    deepStrictEqual(malformed.project.nodes.t2.data?.rows, [["a", "1", "5"]]);
  }
}
{
  // A computed table whose source table is absent from the file: link
  // dropped, values kept, loss recorded.
  const orphan = parseProjectFile({
    app: "titer",
    project: {
      nodes: {
        t2: {
          id: "t2",
          type: "table",
          name: "Orphan",
          parentId: null,
          tableType: "xy",
          transform: { from: "gone", kind: "log10" },
          data: { columns: ["Title", "X", "Y1"], rows: [["a", "1", "5"]] },
        },
      },
      rootOrder: ["t2"],
      childOrder: {},
      activeNodeId: "t2",
    },
  });
  check("transform: source-less file parses", !("error" in orphan));
  if (!("error" in orphan)) {
    check(
      "transform: a source-less link drop is recorded lossy",
      orphan.project.nodes.t2.transform === undefined && orphan.issues.some((i) => i.code === "transform-dropped"),
    );
  }
}
{
  const source: TableData = { columns: ["Title", "X", "Y1"], rows: [["a", "1", "100"]] };
  const own: TableData = { columns: ["Title", "X", "Y1"], rows: [["a", "1", "99"]] };
  const known = transformTable(source, "xy", { from: "t1", kind: "log10" }, own);
  strictEqual(known.rows[0][2], "2", "known kinds still compute (log10 of 100)");
  const unknown = transformTable(source, "xy", { from: "t1", kind: "future-kind" } as unknown as Transform, own);
  deepStrictEqual(unknown.rows, own.rows, "an unknown kind keeps its stored values");
}

// ── PR140: workflow host is bound to its originating tab ────────────────
{
  const wiring = slice(storeSource, "runWorkflow: (workflow, inputs, exportFile)", "duplicateGalleryGraphs");
  check("workflow: wiring slice found", wiring !== "");
  check("workflow: the origin tab is captured at run start", wiring.includes("originTabId") && wiring.includes("latest.current.activeId"));
  check("workflow: writes route via applyToTab to the origin tab", wiring.includes("applyToTab") && wiring.includes("tabId: originTabId"));
  check("workflow: getNode reads the origin tab, not activeNow", wiring.includes("tabs[originTabId]?.nodes[id]") && !wiring.includes("activeNow().nodes[id]"));
  check("workflow: graph/figure creation reads the origin tab", wiring.includes("createGraphIn(originState") && wiring.includes("createFigureIn(originState"));
}

// ── PR46 recovery + PR123 snapshot guard ─────────────────────────────────
{
  const restore = slice(docSource, "const restored = await applyProjectText", "const saveTemplate");
  check("recovery: restore slice found", restore !== "");
  check("recovery: a cancelled restore is a distinct outcome", restore.includes('"cancelled"'));
  check("recovery: a lossy load (transform dropped) is distinguished", restore.includes("lossyTransform"));
  check("recovery: applyProjectText reports cancelled/lossy", docSource.includes('return { status: "cancelled" }') && docSource.includes('code === "transform-dropped"'));
  // Per-tab generations reach load/openInNewTab: no window-wide counter.
  check("parseGen: use-document scopes generations per destination", docSource.includes("new ParseGenerations()") && docSource.includes("target.tabId ?? ACTIVE_PARSE_KEY"));
}

// ── PR98/PR103: background-tab quit-save honors the autosave toggle ─────
{
  const quitLoop = slice(docSource, "const after = latest.current.getTabState(entry.id)", "askedTabs.add(entry.id)");
  check("autosave: quit-loop slice found", quitLoop !== "");
  const gateAt = quitLoop.indexOf("isAutosaveEnabled()");
  const saveAt = quitLoop.indexOf("saveTabSilent(entry.id)");
  check(
    "autosave: the background-tab silent save is gated on the toggle",
    gateAt >= 0 && saveAt > gateAt,
    quitLoop.slice(0, 400),
  );
}

// ── PR76: a refused newer-schema backup survives close cleanup ──────────
{
  check("backup: the refusal protects the identity", docSource.includes("refusedBackupIdentities.current.add(found.identity)"));
  const del = slice(docSource, "const deleteBackupFor = async", "const deleteBackupForTab");
  check("backup: shared deletes skip a refused identity", del.includes("refusedBackupIdentities.current.has(identity)"));
  const writeA = slice(docSource, "const writeBackupSnapshot = async", "const writeBackupSnapshotForTab");
  const writeB = slice(docSource, "const writeBackupSnapshotForTab = async", "const attemptBackupForTab");
  check("backup: snapshot writes never overwrite a refused identity", writeA.includes("refusedBackupIdentities.current.has(target.identity)") && writeB.includes("refusedBackupIdentities.current.has(target.identity)"));
}

if (failures > 0) {
  console.log(`\n${failures} FAIL`);
  process.exit(1);
}
console.log("\nall lane FB pins pass");
