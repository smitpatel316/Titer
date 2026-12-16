// Lane L4 — first launch after update: settings/schema migrations,
// project-file migration on open, keychain credential survival (source
// pin; the keychain itself is untestable headlessly), app-data
// preservation, and feature-flag/default migrations.
//
// Standalone: `node --import tsx tests/updates/first-launch-migration.ts`
// exits 0 only when every case passes. Cases marked [pin] are
// characterization pins for behavior that already holds on the base
// (regression guards); the corrupt-settings and hosted-connection
// cases FAIL on the base and PASS once the fix lands.

import { readFileSync } from "node:fs";
import {
  CLIPBOARD_OPTIONS_KEY,
  DEFAULT_CLIPBOARD_OPTIONS,
  DEFAULT_LOCATIONS,
  DEFAULT_LOCATIONS_KEY,
  DEFAULT_NEW_GRAPH_DEFAULTS,
  loadClipboardOptions,
  loadDefaultLocations,
  loadNewGraphDefaults,
  loadNoteFont,
  saveClipboardOptions,
  saveDefaultLocations,
  saveNewGraphDefaults,
} from "../../src/lib/preferences";
import {
  DEFAULT_PRINT_SETTINGS,
  loadPrintSettings,
  savePrintSettings,
} from "../../src/lib/print-settings";
import { parseProjectText, serializeProjectFile } from "../../src/lib/project-file";
import {
  filterWhatsNewEntries,
  markWhatsNewSeen,
  readWhatsNewSeen,
  seenVersion,
  whatsNewVersion,
  WHATS_NEW_SEEN_KEY,
} from "../../src/lib/whats-new";
import { isFlowEnabled, setFlowEnabled } from "../../src/flow/feature-flag";
import { loadRecents, saveRecents } from "../../src/store/recents";

let failures = 0;
let passes = 0;
function case_(
  name: string,
  run: () => void,
): void {
  try {
    run();
    passes++;
    console.log(`PASS ${name}`);
  } catch (err) {
    failures++;
    console.log(`FAIL ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
}
function eq(actual: unknown, expected: unknown, what: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${what}: got ${a}, want ${e}`);
}
function ok(cond: boolean, what: string): void {
  if (!cond) throw new Error(what);
}

// ── Fake localStorage + warn capture (installed before any loader runs) ──
const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
  },
});
const warns: string[] = [];
const origWarn = console.warn;
console.warn = (...args: unknown[]) => void warns.push(args.map(String).join(" "));
function reset(): void {
  store.clear();
  warns.length = 0;
}
function backupOf(key: string): string | null {
  return store.get(`${key}.corrupt-backup`) ?? null;
}

// ── Settings: older (partial) payload migrates forward per-field [pin] ──
case_("older partial new-graph-defaults payload keeps its values, fills the rest", () => {
  reset();
  store.set("titer.new-graph-defaults", JSON.stringify({ colorScheme: "viridis", pointSize: 11 }));
  const loaded = loadNewGraphDefaults();
  eq(loaded.colorScheme, "viridis", "colorScheme survives");
  eq(loaded.pointSize, 11, "pointSize survives");
  eq(loaded.fontSize, DEFAULT_NEW_GRAPH_DEFAULTS.fontSize, "missing fontSize takes the default");
  eq(loaded.pointShape, DEFAULT_NEW_GRAPH_DEFAULTS.pointShape, "missing pointShape takes the default");
  eq(backupOf("titer.new-graph-defaults"), null, "a valid older payload is not corruption");
});

// ── Settings: corrupt blob is loud + non-destructive, app still opens ──
case_("corrupt new-graph-defaults blob: defaults on load, raw preserved, warn emitted", () => {
  reset();
  store.set("titer.new-graph-defaults", "{not json");
  const loaded = loadNewGraphDefaults(); // must not throw: the app still opens
  eq(loaded, DEFAULT_NEW_GRAPH_DEFAULTS, "corrupt blob falls back to defaults");
  eq(backupOf("titer.new-graph-defaults"), "{not json", "corrupt raw preserved under the backup key");
  ok(warns.some((w) => w.includes("titer.new-graph-defaults")), "a warning names the corrupt key");
  // A later Preferences change saves over the main key — the backup must survive.
  saveNewGraphDefaults({ ...loaded, pointSize: 9 });
  eq(JSON.parse(store.get("titer.new-graph-defaults")!).pointSize, 9, "the new value saves");
  eq(backupOf("titer.new-graph-defaults"), "{not json", "corrupt raw still preserved after a save");
});

case_("non-object new-graph-defaults payload: defaults + raw preserved", () => {
  reset();
  store.set("titer.new-graph-defaults", "[1,2]");
  eq(loadNewGraphDefaults(), DEFAULT_NEW_GRAPH_DEFAULTS, "array payload falls back to defaults");
  eq(backupOf("titer.new-graph-defaults"), "[1,2]", "array raw preserved");
});

case_("corrupt print settings: defaults on load, raw preserved after a save", () => {
  reset();
  store.set("titer.print", "!!!");
  const loaded = loadPrintSettings();
  eq(loaded, DEFAULT_PRINT_SETTINGS, "corrupt print blob falls back to defaults");
  eq(backupOf("titer.print"), "!!!", "corrupt print raw preserved");
  savePrintSettings({ ...loaded, paperSize: "a4" });
  eq(backupOf("titer.print"), "!!!", "corrupt print raw still preserved after a save");
});

case_("corrupt default-locations + clipboard-options blobs are preserved", () => {
  reset();
  store.set(DEFAULT_LOCATIONS_KEY, "{oops");
  store.set(CLIPBOARD_OPTIONS_KEY, "{oops2");
  eq(loadDefaultLocations(), DEFAULT_LOCATIONS, "corrupt locations fall back to defaults");
  eq(loadClipboardOptions(), DEFAULT_CLIPBOARD_OPTIONS, "corrupt clipboard options fall back");
  eq(backupOf(DEFAULT_LOCATIONS_KEY), "{oops", "locations raw preserved");
  eq(backupOf(CLIPBOARD_OPTIONS_KEY), "{oops2", "clipboard raw preserved");
  saveDefaultLocations({ projectsFolder: "/p", importsFolder: "", exportsFolder: "" });
  saveClipboardOptions({ includeColumnTitles: true, includeRowTitles: false });
  eq(backupOf(DEFAULT_LOCATIONS_KEY), "{oops", "locations raw still preserved after a save");
  eq(backupOf(CLIPBOARD_OPTIONS_KEY), "{oops2", "clipboard raw still preserved after a save");
});

// Scalar corrupt value: single-token enum, falls to its default [pin]
case_("corrupt scalar note-font falls back to system without throwing [pin]", () => {
  reset();
  store.set("titer.note-font", "papyrus");
  eq(loadNoteFont(), "system", "bogus font reads as system");
});

// ── Recents: corrupt list must survive the mount-time save ──
case_("corrupt recents: load is [], mount-style save cannot destroy the raw list", () => {
  reset();
  store.set("titer.recent", "not json");
  eq(loadRecents(), [], "corrupt recents read as empty (app still opens)");
  eq(backupOf("titer.recent"), "not json", "corrupt recents raw preserved at load");
  saveRecents([]); // what use-document's mount effect does with the loaded []
  eq(backupOf("titer.recent"), "not json", "corrupt recents raw survives the mount save");
});

case_("recents: legacy plain paths migrate, no backup for a valid payload [pin]", () => {
  reset();
  store.set("titer.recent", '["/a.hlx", "/b.hlx"]');
  eq(loadRecents(), [
    { kind: "local", path: "/a.hlx" },
    { kind: "local", path: "/b.hlx" },
  ], "legacy strings migrate to local entries");
  eq(backupOf("titer.recent"), null, "valid legacy payload needs no backup");
});

case_("recents: an entry kind this version drops is preserved in the backup", () => {
  reset();
  const raw = JSON.stringify([
    { kind: "local", path: "/a.hlx" },
    { kind: "future-kind", path: "/z.hlx" },
  ]);
  store.set("titer.recent", raw);
  eq(loadRecents(), [{ kind: "local", path: "/a.hlx" }], "unknown kind is dropped from the live list");
  eq(backupOf("titer.recent"), raw, "the dropped entry's raw list is preserved before any save");
});

// ── Project files: older-version migration on open [pin] ──
function olderDoseFileText(): string {
  return JSON.stringify({
    app: "titer",
    schemaVersion: 1,
    project: {
      nodes: {
        t1: {
          id: "t1",
          type: "table",
          name: "Doses",
          parentId: null,
          tableType: "xy",
          data: { columns: ["Title", "X", "Y1"], rows: [["a", "1", "2.5"]] },
        },
        g1: {
          id: "g1",
          type: "graph",
          name: "Plot",
          parentId: "t1",
          graphType: "dose-response",
          graphOptions: { doseY: "Y1", doseModel: "sigmoidal-4pl-logx", doseShowCurve: true },
        },
      },
      rootOrder: ["t1"],
      childOrder: { t1: ["g1"] },
      activeNodeId: "g1",
    },
  });
}

case_("older dose-response project migrates on open and says it changed [pin]", () => {
  const parsed = parseProjectText(olderDoseFileText());
  ok(!("error" in parsed), "older file opens");
  if ("error" in parsed) return;
  eq(parsed.updated, true, "migration marks the file updated");
  eq(parsed.project.nodes.g1.graphType, "xy-scatter", "dose graph becomes a scatter");
  eq(parsed.project.nodes.analysis_fit_g1?.analysisType, "nonlinear-regression", "fit becomes an analysis");
  eq(parsed.project.nodes.analysis_fit_g1?.analysisParams, { y: "Y1", model: "sigmoidal-4pl-logx" }, "fit params carried over");
});

case_("project file from a newer version keeps unknown envelope keys [pin]", () => {
  const file = JSON.parse(olderDoseFileText());
  file.futureEnvelopeKey = { v: 9 };
  file.project.futureProjectKey = "keep-me";
  const parsed = parseProjectText(JSON.stringify(file));
  ok(!("error" in parsed), "newer file opens");
  if ("error" in parsed) return;
  const again = JSON.parse(serializeProjectFile(parsed.project));
  eq(again.futureEnvelopeKey, { v: 9 }, "unknown envelope key survives a save");
  eq(again.project.futureProjectKey, "keep-me", "unknown project key survives a save");
});

case_("truncated project text refuses loudly for the caller to alert [pin]", () => {
  // Sweep-int resolution: seq 746 (on main, after this pin was written)
  // changed parseProjectText's contract — unparseable text now returns
  // the loud { error } every other unreadable file gets instead of
  // throwing past the function (callers that catch keep working). The
  // one throw that remains: empty/BOM-only text without allowEmpty.
  const truncated = parseProjectText("{truncated");
  ok("error" in truncated, "truncated JSON reads as a loud { error }, never a silent project");
  let threw = false;
  try {
    parseProjectText("");
  } catch {
    threw = true;
  }
  ok(threw, "empty text without allowEmpty still fails by exception (seq 746)");
});

// ── What's New seen-marker: garbled never suppresses, never moves back [pin] ──
case_("whats-new seen marker: garbled reads as unseen, forward-only writes [pin]", () => {
  reset();
  eq(seenVersion("garbage!!"), null, "garbled seen value names nothing");
  eq(seenVersion("v2.0.1"), "v2.0.1", "v-prefixed version parses");
  const entries = [
    { version: "2.0.41", title: "new", body: [] },
    { version: "2.0.40", title: "old", body: [] },
  ] as never[];
  const shown = filterWhatsNewEntries(entries, "garbage!!");
  eq(shown.length, 1, "garbled record shows only the newest entry (news not silently swallowed)");
  store.set(WHATS_NEW_SEEN_KEY, "999.0.0");
  markWhatsNewSeen();
  eq(readWhatsNewSeen(), "999.0.0", "a newer stored marker is never moved backward (downgrade)");
  store.set(WHATS_NEW_SEEN_KEY, "1.0.0");
  markWhatsNewSeen();
  eq(readWhatsNewSeen(), whatsNewVersion(), "an older marker advances to the running version");
});

// ── Feature flag: absent/garbage reads off, toggle persists [pin] ──
case_("flow feature flag: absent and garbage read off, toggle persists [pin]", () => {
  reset();
  eq(isFlowEnabled(), false, "absent flag is off (the v1 default)");
  store.set("titer.flow.enabled", "garbage");
  eq(isFlowEnabled(), false, "garbage flag is off, no throw");
  setFlowEnabled(true);
  eq(isFlowEnabled(), true, "toggle on reads on");
  eq(store.get("titer.flow.enabled"), "1", "toggle persists");
  setFlowEnabled(false);
});

// ── Hosted connection (Rust): malformed file must not read as absent ──
case_("rust: undecodable hosted-connection file is Malformed (loud reconnect), not Absent", () => {
  const ai = readFileSync("src-tauri/src/ai.rs", "utf8");
  ok(ai.includes("Malformed"), "ai.rs has a Malformed stored-connection classification");
  const restore = ai.slice(ai.indexOf("pub async fn ai_restore_hosted"), ai.indexOf("ai_set_hosted_consent"));
  ok(restore.includes("Malformed"), "ai_restore_hosted handles the Malformed case");
  ok(/StoredConnectionRead::Malformed => \{\s*return Err\(/.test(restore), "Malformed restore returns Err (the frontend shows a loud reconnect message)");
});

// ── Crash-on-open loop: clean-launch probation + rollback (Lane B closes the old pin) ──
// Pre-Lane B this case was pinned-only (the helper deleted the backup before
// first launch and no rollback existed). Lane B keeps the backup until the
// new app confirms a clean launch, writes a pending marker at swap time,
// and offers a crash-loop rollback — flip with the feature, disclosed here:
// the gap is now implemented and pinned in tests/plane6/updater-hardening.ts
// and updater.rs tests.
case_("swap helper keeps the backup past first open; clean-launch rollback exists [pin]", () => {
  const updater = readFileSync("src-tauri/src/updater.rs", "utf8");
  const helper = updater.slice(updater.indexOf("fn swap_helper_script"), updater.indexOf("#[cfg(target_os = \"macos\")]", updater.indexOf("fn swap_helper_script")));
  const mvInAt = helper.indexOf('if ! mv {new_bundle}');
  const openAt = helper.indexOf('open \\"$OLD\\"');
  ok(mvInAt > 0 && openAt > mvInAt, "helper still swaps the new bundle in before opening it");
  const afterSwap = helper.slice(mvInAt, openAt);
  ok(!afterSwap.includes('rm -rf \\"$BACKUP\\"'), "helper no longer deletes the backup before first launch (Lane B: kept until clean-launch confirmation)");
  ok(helper.includes("printf") && helper.includes("pending"), "helper writes the pending-confirmation marker beside the bundle");
  ok(updater.includes(".titer-update-pending"), "pending marker path is the beside-bundle sibling the helper writes");
  const main = readFileSync("src-tauri/src/main.rs", "utf8");
  const uid = readFileSync("src/updates.ts", "utf8");
  const all = `${updater}\n${main}\n${uid}`;
  ok(all.includes("rollback"), "rollback path exists (Lane B)");
  ok(updater.includes("update_mark_clean_launch") && updater.includes("rollback_update"), "shell exposes clean-launch confirmation + rollback commands");
});

// ── App-data preservation: the bundle identifier is the data-dir anchor [pin] ──
case_("app-data dir anchor: tauri identifier unchanged [pin]", () => {
  const conf = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8"));
  eq(conf.identifier, "net.smitpatel.titer", "identifier names the app-data dir (2.5.0 identity migration adopts net.smitpatel.helix data on first launch)");
});

console.warn = origWarn;
console.log(`\nfirst-launch-migration: ${passes} passed, ${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
