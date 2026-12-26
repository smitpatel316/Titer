// Project & data import, merge, method application, template apply, and graph cloning helpers for useDocument.
import * as React from "react";
import { useProjectStore, type ProjectNode } from "./use-project-store";
import { parseProjectFile, type ProjectFilePayload } from "../lib/project-file";
import { parseProjectTextAsync } from "../lib/project-parse";
import {
  extractMethod,
  foreignTemplateMessage,
  formatMethodReport,
  isTemplatePath,
  METHOD_FILE_EXTENSION,
  methodForTable,
  prismContainerFormat,
  prismMethodConversionNotes,
  prismTemplateReadMessage,
  remapGraphOptions,
} from "../lib/template";
import { planTemplateApply, projectFromTemplate, templateById } from "../lib/templates";
import {
  cloneGraphToNewProject,
  listClonableGraphs,
  type ClonableGraph,
  type CloneOptions,
  type CloneSource,
} from "../lib/clone-graph";
import { parsePzfx, type PzfxImport } from "../lib/pzfx";
import { parsePzf } from "../lib/pzf";
import { formatMergeReport, mergeProjects } from "../lib/project-merge";
import { convertPrism, formatReport, loadPrismZip } from "../lib/prism";
import { formatImportSummaryHeadline, prismImportSummary, pzfxImportSummary } from "../lib/import-loss-summary";
import { planGraphRegeneration, planPzfxGraphs, regenPlanCounts, type GraphPlan } from "../lib/prism-graph-regen";
import { listXlsxSheets, parseXlsx, parseXlsxSheets, rowsToTable } from "../lib/tabular-import";
import {
  computeImport,
  dataColumnLetter,
  mergeImportedInfo,
  resolveImportTableName,
  resolveInfoImportTarget,
  type ImportChoices,
  type ImportOffer,
} from "../lib/import-choices";
import { applyLinkedBlock, linkedPasteKindOf, type LinkedPaste } from "../lib/linked-paste";
import { columnsBeyond, writeBlock } from "../views/tables/table-data";
import { infoSheetsOf } from "../lib/info-sheets";
import * as native from "../native";
import { defaultSaveFolder } from "../lib/preferences";
import { clearSaveFailure } from "../lib/save-status";
import { clearLoadWarnings } from "../lib/load-warnings";
import { withGuiReadTimeout } from "../lib/tcc-import";
import { importWarnings } from "./mcp-document";
import { logDiagnostic } from "../lib/error-log";
import { recordImport } from "../lib/telemetry-usage";
import { sayGone } from "../menus";
import { fileName, fileTitle, sameFilePath } from "../lib/paths";

import type { FileHandle } from "../lib/cloud";
import { alertImportReadFailure, isGoneReadError } from "./document-helpers";
import { executeImportFcs, executeImportFlowWorkspace } from "./mcp-flow";
import { inspectOfficeDocument, updateOfficeDocumentGraphs } from "../lib/office-relink";
import { officeProjectBytes, renderOfficeRelinkUpdates } from "./mcp-export";
import { isFlowEnabled } from "../flow/feature-flag";

export interface DocumentImportContext {
  latest: React.MutableRefObject<ReturnType<typeof useProjectStore>>;
  prismOrigin: React.MutableRefObject<boolean>;
  prompted: React.MutableRefObject<boolean>;
  pendingImportRef: React.MutableRefObject<ImportOffer | null>;
  report: () => void;
  confirmDiscard: () => Promise<boolean>;
  setUntitled: (name: string) => void;
  setRemote: (handle: Extract<FileHandle, { kind: "remote" }> | null) => void;
  setPrismImported: (lines: string[] | null) => void;
  setDataImported: (lines: string[] | null) => void;
  setPendingImport: (offer: ImportOffer | null) => void;
  setProjectMerged: (lines: string[] | null) => void;
  recordRegenPlans: (plans: GraphPlan[]) => void;
  /** Records a data file's path in Open Recent (plane30 lane D): an
   *  imported data file re-opens through the data importer, never the
   *  project loader — the routing lives in use-document's load paths. */
  addRecentPath?: (path: string) => void;
}

export function createDocumentImportActions(ctx: DocumentImportContext) {
  const {
    latest,
    prismOrigin,
    prompted,
    pendingImportRef,
    report,
    confirmDiscard,
    setUntitled,
    setRemote,
    setPrismImported,
    setDataImported,
    setPendingImport,
    setProjectMerged,
    recordRegenPlans,
    addRecentPath,
  } = ctx;

  /** Loads an imported .pzfx/.pzf project into the untitled state. */
  const loadImportedProject = async (imported: PzfxImport, name: string): Promise<boolean> => {
    if (imported.tables.length === 0) {
      report();
      await native.alert(
        "Couldn't Import File",
        imported.issues.map((i) => i.message).join("\n") || "No tables in this file could be imported.",
        "error",
      );
      return false;
    }
    if (!(await confirmDiscard())) return false;
    prismOrigin.current = true;
    prompted.current = false;
    latest.current.loadProject({ ...imported.project, filePath: null, edited: true });
    clearSaveFailure(latest.current.activeTabId); // seq 694: new project, no carried-over episode
    clearLoadWarnings(latest.current.activeTabId); // seq 728: nor the old project's load warnings
    setUntitled(name);
    // The .pzfx heuristic plans (one per imported table, rules H1–H6) —
    // recorded before the report, so the dialog's button can see them.
    const plans = planPzfxGraphs(imported);
    imported.graphPlans = plans;
    recordRegenPlans(plans);
    // Plane 31: the transferred/regenerated/dropped counts headline —
    // the same buckets the converter CLI writes to its loss report.
    const summaryHeadline = formatImportSummaryHeadline(
      pzfxImportSummary(imported, plans.filter((p) => p.reconstructible).length),
    );
    const lines = [
      summaryHeadline,
      "",
      `Imported ${imported.tables.length} table${imported.tables.length === 1 ? "" : "s"} from “${name}”:`,
      ...imported.tables.map((t) => `• ${t}`),
      ...(imported.infoSheets.length
        ? [
            `Imported ${imported.infoSheets.length} info sheet${imported.infoSheets.length === 1 ? "" : "s"}:`,
            ...imported.infoSheets.map((t) => `• ${t}`),
          ]
        : []),
    ];
    if (imported.issues.length > 0) {
      lines.push("", "Notes:", ...imported.issues.slice(0, 12).map((i) => `• ${i.message}`));
      if (imported.issues.length > 12) lines.push(`…and ${imported.issues.length - 12} more.`);
    }
    if (plans.some((p) => p.reconstructible)) {
      lines.push(
        "",
        "Graphs weren't in this file — “Regenerate graphs…” can rebuild one per imported table (guessed from the table — Prism's graph type isn't in the file).",
      );
    }
    // In-app, not native.alert: the native alert's OK button could not dismiss
    // it on macOS (v1.6.0 Mac proof) — see the `prismImported` state above.
    setPrismImported([...lines, "", "Save the project to keep it as a Titer project."]);
    return true;
  };

  /** Imports a Prism `.pzfx` file as a new untitled project (File ▸ Import Prism File…,
   *  or a dropped file). Analyses and graphs aren't in the file — only its data tables —
   *  so the imported project opens edited: saving keeps it as a Titer project. */
  const importPrismText = async (text: string, name: string): Promise<boolean> => {
    const loaded = await loadImportedProject(parsePzfx(text), name);
    // Anonymous usage telemetry (Plane 10, Lane B): a successful
    // .pzfx import, by format enum only. Consent-gated, fail-silent.
    if (loaded) recordImport("pzfx");
    return loaded;
  };

  /** Imports a Prism `.pzf` file (the legacy binary format Prism 4/5 wrote)
   *  as a new untitled project — same report shape as `.pzfx`. Tables import
   *  as Column (the format records no table type); analyses, graphs and
   *  layouts don't come across, and the report says so. */
  const importPzfBytes = async (data: Uint8Array, name: string): Promise<boolean> => {
    const loaded = await loadImportedProject(parsePzf(data), name);
    // Anonymous usage telemetry (Plane 10, Lane B): a successful
    // .pzf import, by format enum only.
    if (loaded) recordImport("pzf");
    return loaded;
  };

  const importPrismFile = async (path: string): Promise<void> => {
    if (path.toLowerCase().endsWith(".prism")) {
      let bytes: Uint8Array;
      try {
        bytes = await withGuiReadTimeout(() => native.readPrismBytes(path), path);
      } catch (err) {
        report();
        return alertImportReadFailure("Couldn't Import File", path, err, `“${fileName(path)}” couldn't be read.`, () =>
          importPrismFile(path),
        );
      }
      // A local import starts an untitled local project: the remote handle
      // goes, even if the window held a remote file.
      if (await importPrismBytes(bytes, fileTitle(path))) setRemote(null);
      return;
    }
    if (path.toLowerCase().endsWith(".pzf")) {
      let bytes: Uint8Array;
      try {
        bytes = await withGuiReadTimeout(() => native.readPrismBytes(path), path);
      } catch (err) {
        report();
        return alertImportReadFailure("Couldn't Import File", path, err, `“${fileName(path)}” couldn't be read.`, () =>
          importPrismFile(path),
        );
      }
      if (await importPzfBytes(bytes, fileTitle(path))) setRemote(null);
      return;
    }
    let text: string;
    try {
      text = await withGuiReadTimeout(() => native.readPrismText(path), path);
    } catch (err) {
      report();
      return alertImportReadFailure("Couldn't Import File", path, err, `“${fileName(path)}” couldn't be read.`, () =>
        importPrismFile(path),
      );
    }
    if (await importPrismText(text, fileTitle(path))) setRemote(null);
  };

  /** Imports a Prism `.prism` file (Prism 10's ZIP format) as a new untitled
   *  project. Tables and the analyses Titer offers come across; graphs and
   *  layouts don't — Prism stores them in a binary format it doesn't
   *  document — and fitted results aren't carried: Titer recomputes every
   *  analysis from the table when the file opens. The transfer report says
   *  exactly what came across and what didn't, in plain language. Returns
   *  true when the project loaded (false when the user cancelled or the
   *  file couldn't convert), so a remote open knows whether to keep its
   *  handle. */
  const importPrismBytes = async (data: Uint8Array, name: string): Promise<boolean> => {
    let converted;
    try {
      // One unzip for the import and the regen planning: the planner
      // shares this JSZip instance (never unzips twice).
      const zip = await loadPrismZip(data, name);
      converted = await convertPrism(data, name, zip);
      converted.graphPlans = await planGraphRegeneration(zip, converted);
    } catch (err) {
      report();
      await native.alert(
        "Couldn't Import File",
        err instanceof Error ? err.message : "This file couldn't be imported.",
        "error",
      );
      return false;
    }
    if (!(await confirmDiscard())) return false;
    prismOrigin.current = true;
    prompted.current = false;
    latest.current.loadProject({ ...converted.project, filePath: null, edited: true });
    clearSaveFailure(latest.current.activeTabId); // seq 694: new project, no carried-over episode
    clearLoadWarnings(latest.current.activeTabId); // seq 728: nor the old project's load warnings
    setUntitled(name);
    // The sidecar plans — recorded before the report, so the dialog's
    // button can see them and `formatReport` can point at them.
    const plans = converted.graphPlans ?? [];
    recordRegenPlans(plans);
    converted.report.regenerableGraphs = regenPlanCounts(plans).regenerable;
    // In-app, not native.alert: the native alert's OK button could not dismiss
    // it on macOS (v1.6.0 Mac proof) — see the `prismImported` state above.
    setPrismImported([
      // Plane 31: counts headline first — the same transferred /
      // regenerated / dropped buckets the converter CLI reports.
      formatImportSummaryHeadline(prismImportSummary(converted.report)),
      "",
      ...formatReport(converted.report).split("\n"),
      "",
      "Save the project to keep it as a Titer project.",
    ]);
    // Anonymous usage telemetry (Plane 10, Lane B): a successful
    // .prism import, by format enum only.
    recordImport("prism");
    return true;
  };

  /** File ▸ Import Prism File…: pick a Prism file (`.pzfx`, `.prism` or `.pzf`) and import it. In the web build
   *  (no native shell) the pick is a file input instead. */
  const importPrism = async () => {
    if (native.isNative) {
      // Listen first, then open the panel: the shell emits
      // "prism-file-picked" (path, or null on Cancel) when the user picks.
      // The old sync invoke blocked the main thread and deadlocked the
      // picker (Nov 9, macOS + Linux).
      const off = await native.onPrismFilePicked((path) => {
        off();
        if (path) void importPrismFile(path);
      });
      await native.choosePrismFile(defaultSaveFolder("projects", ""));
      return;
    }
    const picked = await new Promise<{ name: string; data: ArrayBuffer | string } | null>((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".pzfx,.prism,.pzf";
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) return resolve(null);
        const reader = new FileReader();
        reader.onload = () => resolve({ name: file.name, data: reader.result as ArrayBuffer | string });
        reader.onerror = () => resolve(null);
        // A `.prism` file is a ZIP and a `.pzf` file is binary: read bytes, not text.
        if (file.name.toLowerCase().endsWith(".prism") || file.name.toLowerCase().endsWith(".pzf")) reader.readAsArrayBuffer(file);
        else reader.readAsText(file);
      };
      input.click();
    });
    if (!picked) return;
    if (typeof picked.data !== "string") {
      const bytes = new Uint8Array(picked.data);
      if (picked.name.toLowerCase().endsWith(".pzf")) {
        if (await importPzfBytes(bytes, picked.name.replace(/\.pzf$/i, ""))) setRemote(null);
      } else if (await importPrismBytes(bytes, picked.name.replace(/\.prism$/i, ""))) setRemote(null);
    } else {
      if (await importPrismText(picked.data, "Prism import")) setRemote(null);
    }
  };

  /** Appends `incoming`'s sheets to this project (File ▸ Merge, seq 180):
   *  `mergeProjects` builds the merged content — every incoming sheet
   *  renamed with Prism's asterisk, links remapped — and the store's
   *  `mergeProject` applies it as one undo step. The current project's
   *  sheets, names and active sheet are untouched. `warnings` (a Prism
   *  conversion's issues, a `.hlx` read's repairs) ride along in the
   *  notice, after the merge report. */
  const mergeProjectContent = (
    incoming: {
      nodes: Record<string, ProjectNode>;
      rootOrder: string[];
      childOrder: Record<string, string[]>;
      activeNodeId: string | null;
      tableFolders?: import("../store/types").TableFolder[];
    },
    sourceName: string,
    warnings: string[] = [],
    sourceProjectPath?: string,
    format?: string,
  ): void => {
    // A converted Prism file can come back with no sheets at all (the .hlx
    // and .pzfx readers refuse empties themselves, in `mergeProjectFile`):
    // nothing to merge is an alert, not a "Merged 0 sheets" notice.
    if (Object.keys(incoming.nodes).length === 0) {
      report();
      void native.alert("Nothing to Merge", `“${sourceName}” has no sheets to merge.`, "error");
      return;
    }
    const s = latest.current.get();
    const merged = mergeProjects(
      {
        nodes: s.nodes,
        rootOrder: s.rootOrder,
        childOrder: s.childOrder,
        activeNodeId: s.activeNodeId,
        tableFolders: s.tableFolders,
      },
      incoming,
      sourceName,
      sourceProjectPath,
    );
    latest.current.mergeProject({
      nodes: merged.nodes,
      rootOrder: merged.rootOrder,
      childOrder: merged.childOrder,
      activeNodeId: merged.activeNodeId,
      tableFolders: merged.tableFolders,
    });
    const lines = formatMergeReport(merged.report).split("\n");
    if (warnings.length > 0) {
      lines.push("", "Notes:", ...warnings.slice(0, 12).map((w) => `• ${w}`));
      if (warnings.length > 12) lines.push(`…and ${warnings.length - 12} more.`);
    }
    // In-app, not native.alert: the native alert's OK button could not
    // dismiss it on macOS (v1.6.0 Mac proof) — see `prismImported` above.
    setProjectMerged(lines);
    // Anonymous usage telemetry (Plane 10, Lane B): a successful
    // merge (an import) by format enum only — reached only past the
    // empty-project refusal above. Consent-gated, fail-silent.
    if (format !== undefined) recordImport(format);
  };

  /** Merges the project file at `path` into this one. A `.hlx` / `.pzt`
   *  file merges as a project; a `.prism` / `.pzfx` / `.pzf` file is
   *  converted first, then merged — the same converters File ▸ Import
   *  Prism File uses. A file that can't be read or parsed says why, and
   *  nothing merges. */
  const mergeProjectFile = async (path: string): Promise<void> => {
    // Prism's rule: the file to merge "must not be open" — merging this
    // window's own file would duplicate every sheet under an asterisk.
    const open = latest.current.get().filePath;
    if (open && sameFilePath(open, path)) {
      report();
      return native.alert(
        "Already Open",
        `“${fileName(path)}” is already open in this window — merge a file that isn't open.`,
        "error",
      );
    }
    const name = fileTitle(path);
    if (path.toLowerCase().endsWith(".prism")) {
      let bytes: Uint8Array;
      try {
        bytes = await withGuiReadTimeout(() => native.readPrismBytes(path), path);
      } catch (err) {
        report();
        return alertImportReadFailure("Couldn't Merge File", path, err, `“${fileName(path)}” couldn't be read.`, () =>
          mergeProjectFile(path),
        );
      }
      let converted;
      try {
        converted = await convertPrism(bytes, name);
      } catch (err) {
        report();
        return native.alert(
          "Couldn't Merge File",
          err instanceof Error ? err.message : "This file couldn't be imported.",
          "error",
        );
      }
      return mergeProjectContent(converted.project, name, importWarnings(converted.report), undefined, "prism");
    }
    if (path.toLowerCase().endsWith(".pzfx")) {
      let text: string;
      try {
        text = await withGuiReadTimeout(() => native.readPrismText(path), path);
      } catch (err) {
        report();
        return alertImportReadFailure("Couldn't Merge File", path, err, `“${fileName(path)}” couldn't be read.`, () =>
          mergeProjectFile(path),
        );
      }
      const imported = parsePzfx(text);
      if (imported.tables.length === 0) {
        report();
        return native.alert(
          "Couldn't Merge File",
          imported.issues.map((i) => i.message).join("\n") || "No tables in this file could be imported.",
          "error",
        );
      }
      return mergeProjectContent(imported.project, name, imported.issues.map((i) => i.message), undefined, "pzfx");
    }
    if (path.toLowerCase().endsWith(".pzf")) {
      // Seq 787 (decision implemented): a legacy .pzf merges like a
      // .pzfx — bytes through the .pzf reader (short columns named in
      // its issues), then appended. Binary, so the bytes read, not text.
      let bytes: Uint8Array;
      try {
        bytes = await withGuiReadTimeout(() => native.readPrismBytes(path), path);
      } catch (err) {
        report();
        return alertImportReadFailure("Couldn't Merge File", path, err, `“${fileName(path)}” couldn't be read.`, () =>
          mergeProjectFile(path),
        );
      }
      const imported = parsePzf(bytes);
      if (imported.tables.length === 0) {
        report();
        return native.alert(
          "Couldn't Merge File",
          imported.issues.map((i) => i.message).join("\n") || "No tables in this file could be imported.",
          "error",
        );
      }
      return mergeProjectContent(imported.project, name, imported.issues.map((i) => i.message), undefined, "pzf");
    }
    let text: string;
    try {
      text = await withGuiReadTimeout(() => native.readText(path), path);
    } catch (err) {
      report();
      if (isGoneReadError(err)) return sayGone(path);
      // Seq 702: a Prism-native .pzt, marked by the shell at read time.
      const prismTemplate = prismTemplateReadMessage(err, fileName(path));
      if (prismTemplate) return native.alert("Couldn't Merge File", prismTemplate, "error");
      return alertImportReadFailure(
        "Couldn't Merge File",
        path,
        err,
        `“${fileName(path)}” couldn't be read. It may be damaged, or in an encoding Titer can't read.`,
        () => mergeProjectFile(path),
      );
    }
    // Seq 702: a foreign .pzt (Prism's, or not a Titer envelope at all)
    // is explained by content, not parsed into a generic failure.
    const foreign = isTemplatePath(path) ? foreignTemplateMessage(fileName(path), text) : null;
    if (foreign) {
      report();
      return native.alert("Couldn't Merge File", foreign, "error");
    }
    let parsed;
    try {
      parsed = await parseProjectTextAsync(text);
    } catch {
      report();
      return native.alert("Couldn't Merge File", "This file is damaged or isn't a valid Titer project.", "error");
    }
    if ("error" in parsed) {
      report();
      return native.alert("Couldn't Merge File", parsed.error, "error");
    }
    return mergeProjectContent(parsed.project, name, parsed.issues.map((i) => i.message), path, path);
  };

  /** File ▸ Merge…: pick a project file (`.hlx`, `.pzt`, `.prism`,
   *  `.pzfx` or `.pzf`) and merge it into this project. In the web build
   *  (no native shell) the pick is a file input instead. */
  const mergeProject = async (): Promise<void> => {
    if (native.isNative) {
      // Listen first, then open the panel: the shell emits
      // "merge-file-picked" (path, or null on Cancel) when the user picks.
      // The old sync invoke blocked the main thread and deadlocked the
      // picker (Nov 9, macOS + Linux).
      const off = await native.onMergeFilePicked((path) => {
        off();
        if (path) void mergeProjectFile(path);
      });
      await native.chooseMergeFile();
      return;
    }
    const picked = await new Promise<{ name: string; data: ArrayBuffer | string } | null>((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".hlx,.pzt,.prism,.pzfx,.pzf";
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) return resolve(null);
        const reader = new FileReader();
        reader.onload = () => resolve({ name: file.name, data: reader.result as ArrayBuffer | string });
        reader.onerror = () => resolve(null);
        if (file.name.toLowerCase().endsWith(".prism") || file.name.toLowerCase().endsWith(".pzf")) reader.readAsArrayBuffer(file);
        else reader.readAsText(file);
      };
      input.click();
    });
    if (!picked) return;
    const name = picked.name.replace(/\.(hlx|pzt|prism|pzfx|pzf)$/i, "");
    if (picked.name.toLowerCase().endsWith(".pzf") && typeof picked.data !== "string") {
      const imported = parsePzf(new Uint8Array(picked.data));
      if (imported.tables.length === 0) {
        return native.alert(
          "Couldn't Merge File",
          imported.issues.map((i) => i.message).join("\n") || "No tables in this file could be imported.",
          "error",
        );
      }
      return mergeProjectContent(imported.project, name, imported.issues.map((i) => i.message), undefined, "pzf");
    }
    if (typeof picked.data !== "string") {
      let converted;
      try {
        converted = await convertPrism(new Uint8Array(picked.data), name);
      } catch (err) {
        return native.alert(
          "Couldn't Merge File",
          err instanceof Error ? err.message : "This file couldn't be imported.",
          "error",
        );
      }
      return mergeProjectContent(converted.project, name, importWarnings(converted.report), undefined, "prism");
    }
    if (picked.name.toLowerCase().endsWith(".pzfx")) {
      const imported = parsePzfx(picked.data);
      if (imported.tables.length === 0) {
        return native.alert(
          "Couldn't Merge File",
          imported.issues.map((i) => i.message).join("\n") || "No tables in this file could be imported.",
          "error",
        );
      }
      return mergeProjectContent(imported.project, name, imported.issues.map((i) => i.message), undefined, "pzfx");
    }
    // Seq 702: a foreign .pzt is explained by content (see mergeProjectFile).
    const foreign = isTemplatePath(picked.name) ? foreignTemplateMessage(picked.name, picked.data) : null;
    if (foreign) return native.alert("Couldn't Merge File", foreign, "error");
    let parsed;
    try {
      parsed = await parseProjectTextAsync(picked.data);
    } catch {
      return native.alert("Couldn't Merge File", "This file is damaged or isn't a valid Titer project.", "error");
    }
    if ("error" in parsed) return native.alert("Couldn't Merge File", parsed.error, "error");
    return mergeProjectContent(parsed.project, name, parsed.issues.map((i) => i.message), undefined, picked.name);
  };

  /** The dialog's Import button (seq 429): runs the confirmed choices over
   *  the offered file and places the result. Into the active table, the
   *  values land raw at the insertion point, as Prism does — no header
   *  interpretation, and the table is renamed when the Placement tab asked
   *  for it (the walk2 import renamed its table "import-test"). As a new
   *  table, the header reading applies and the table takes the chosen
   *  name. A link stores the source on the table either way, so Update
   *  Linked Data can refresh it. Info constants and notes go to the
   *  sheet the "Import into:" popup named — a new info sheet linked to
   *  the table, or the chosen existing one, merged in (seq 451). A choices
   *  combination that leaves nothing to import says so and leaves the
   *  dialog open, so the user can loosen the filter instead of starting
   *  over. */
  const confirmImport = async (
    choices: ImportChoices,
    insertion: { r: number; c: number } | null,
  ): Promise<void> => {
    const offer = pendingImportRef.current;
    if (!offer) return;
    let computed;
    try {
      // Sweep 175 A7: sheets beyond the first are parsed only now, for
      // the selection actually confirmed — a corrupt unselected sheet
      // neither blocks the import nor contributes parse notes.
      let effectiveOffer = offer;
      const selected = choices.xlsx?.selectedSheets;
      if (offer.xlsxBytes && selected && selected.length > 0) {
        const have = new Set((offer.xlsxSheets ?? []).map((sh) => sh.name));
        if (selected.some((n) => !have.has(n))) {
          const parsed = await parseXlsxSheets(offer.xlsxBytes, selected);
          effectiveOffer = {
            ...offer,
            xlsxSheets: parsed.sheets,
            parseNotes: parsed.notes,
            sheetName: parsed.sheets[0]?.name ?? offer.sheetName,
            otherSheets: (offer.xlsxSheetNames ?? []).filter((n) => !selected.includes(n)),
          };
        } else if (offer.xlsxSheetNames) {
          // All selected already parsed; scope parse notes to them.
          effectiveOffer = {
            ...offer,
            parseNotes: (offer.parseNotes ?? []).filter(
              (n) => !n.startsWith("[") || selected.some((name) => n.startsWith(`[${name}]`)),
            ),
          };
        }
      }
      computed = computeImport(effectiveOffer, choices);
      // The lines below read offer.parseNotes/otherSheets; point them
      // at the scoped offer.
      if (effectiveOffer !== offer)
        Object.assign(offer, {
          parseNotes: effectiveOffer.parseNotes,
          sheetName: effectiveOffer.sheetName,
          otherSheets: effectiveOffer.otherSheets,
        });
    } catch (err) {
      report();
      await native.alert(
        "Couldn't Import File",
        err instanceof Error ? err.message : "This file couldn't be imported.",
        "error",
      );
      return;
    }
    const p = choices.placement;
    const tableName = resolveImportTableName(choices, offer.name, computed.rows);
    const lines: string[] = [];
    let tableId: string | null = null;
    const activeId = latest.current.activeTableId;
    const active = activeId ? latest.current.nodes[activeId] : undefined;
    const activeTable =
      activeId && active?.type === "table" && active.data && active.tableType
        ? { id: activeId, data: active.data, type: active.tableType, name: active.name }
        : undefined;

    if (p.target === "insert" && activeTable && insertion && !computed.tableData) {
      const block = computed.rows.map((row) => row.map((c) => (c === "" ? null : c)));
      const dropped = columnsBeyond(activeTable.data, insertion.c, block);
      let next = activeTable.data;
      if (choices.source.link) {
        const link: LinkedPaste = {
          sourcePath: offer.path ?? offer.name,
          sourceName: fileName(offer.name),
          kind: linkedPasteKindOf(offer.name),
          row: insertion.r,
          col: insertion.c,
          rows: block.length,
          cols: block.reduce((width, row) => Math.max(width, row.length), 0),
          autoUpdate: choices.source.autoUpdate,
        };
        next = applyLinkedBlock(next, link, block, activeTable.type).data;
      } else {
        next = writeBlock(next, insertion.r, insertion.c, block, activeTable.type);
      }
      latest.current.updateTable(activeTable.id, next, "Import");
      tableId = activeTable.id;
      if (tableName !== "") latest.current.renameNode(activeTable.id, tableName);
      lines.push(
        `Added ${computed.rows.length} row${computed.rows.length === 1 ? "" : "s"} from “${offer.name}” to “${tableName === "" ? activeTable.name : tableName}” at row ${insertion.r + 1}, column ${insertion.c <= 0 ? "A" : dataColumnLetter(insertion.c - 1)}.`,
      );
      if (dropped > 0)
        lines.push(
          `${dropped} column${dropped === 1 ? "" : "s"} didn't fit in the table. Add groups or sub-columns in the Groups panel, then import again.`,
        );
    } else {
      // A new table: the header reading applies (or the Placement tab's
      // override), and it takes the chosen name — the file name when
      // renaming is off, as an import always did.
      const header =
        p.columnTitles === "firstRow" ? true : p.columnTitles === "none" ? false : undefined;
      // A plate-map merge already pivoted into its table shape.
      const table = computed.tableData
        ? { tableType: computed.tableData.tableType, data: computed.tableData.data, notes: [] as string[] }
        : rowsToTable(computed.rows, offer.name, header);
      const name = tableName === "" ? fileTitle(offer.name) : tableName;
      let data = table.data;
      if (choices.source.link) {
        data = {
          ...data,
          linkedPaste: {
            sourcePath: offer.path ?? offer.name,
            sourceName: fileName(offer.name),
            kind: linkedPasteKindOf(offer.name),
            row: 0,
            col: 1,
            rows: data.rows.length,
            cols: data.columns.length - 1,
            autoUpdate: choices.source.autoUpdate,
          },
        };
      }
      tableId = latest.current.createTableWithData(table.tableType, data, name);
      lines.push(
        `Imported ${computed.rows.length} row${computed.rows.length === 1 ? "" : "s"} × ${table.data.columns.length - 1} column${table.data.columns.length - 1 === 1 ? "" : "s"} from “${offer.name}” as a new table “${name}”.`,
      );
      const selectedCount = choices.xlsx?.selectedSheets?.length ?? 1;
      if (offer.otherSheets.length > 0 && selectedCount <= 1 && !computed.extraTables?.length)
        lines.push(
          `Sheet “${offer.sheetName ?? "Sheet1"}” was imported; ${offer.otherSheets.length} other sheet${offer.otherSheets.length === 1 ? "" : "s"} (${offer.otherSheets.map((s) => `“${s}”`).join(", ")}) ${offer.otherSheets.length === 1 ? "was" : "were"} not imported — pick them in the import dialog's View tab to import them.`,
        );
    }
    // Extra selected sheets (sweep 173 B1): one new table each, named
    // for its sheet, beside the primary import.
    for (const extra of computed.extraTables ?? []) {
      const header =
        p.columnTitles === "firstRow" ? true : p.columnTitles === "none" ? false : undefined;
      const extraTable = rowsToTable(extra.rows, offer.name, header);
      latest.current.createTableWithData(extraTable.tableType, extraTable.data, extra.name);
      lines.push(`Imported sheet “${extra.name}” as a new table.`);
      lines.push(...extra.notes.map((n) => `• [${extra.name}] ${n}`));
    }
    if (offer.parseNotes) lines.push(...offer.parseNotes.map((n) => `• ${n}`));
    if (computed.infoConstants.length > 0 || computed.notesText !== "") {
      if (tableId) {
        // The Info & Notes tab's "Import into:" popup (seq 451): a new
        // info sheet linked to the table, or the chosen existing sheet
        // (merged in — a same-named constant takes the imported value).
        // A choice naming a sheet that no longer exists falls back to new.
        const s = latest.current.get();
        const sheets = infoSheetsOf(s.nodes, s.rootOrder);
        const target = resolveInfoImportTarget(choices.info.importInto, sheets);
        if (target === "new") {
          const infoId = latest.current.createInfoSheet(tableId);
          latest.current.updateInfoSheet(infoId, {
            ...mergeImportedInfo(null, computed.infoConstants, computed.notesText),
            linkedTableId: tableId,
          });
          lines.push(
            `Imported ${computed.infoConstants.length} info constant${computed.infoConstants.length === 1 ? "" : "s"} and notes into a new info sheet.`,
          );
        } else {
          const sheet = sheets.find((n) => n.id === target);
          if (sheet?.info) {
            latest.current.updateInfoSheet(
              target,
              mergeImportedInfo(sheet.info, computed.infoConstants, computed.notesText),
            );
            lines.push(
              `Imported ${computed.infoConstants.length} info constant${computed.infoConstants.length === 1 ? "" : "s"} and notes into info sheet “${sheet.name}”.`,
            );
          }
        }
      }
    }
    lines.push(...computed.notes.map((n) => `• ${n}`));
    // Anonymous usage telemetry (Plane 10, Lane B): the import placed
    // successfully. Only the file's format enum is recorded — the
    // recorder reads the extension and discards the name.
    recordImport(offer.name);
    setPendingImport(null);
    if (lines.length > 1 || computed.notes.length > 0) setDataImported(lines);
  };


  const importDataContent = async (
    name: string,
    content: string | Uint8Array,
    path: string | null = null,
  ): Promise<void> => {
    const ext = name.toLowerCase().split(".").pop() ?? "";
    if (ext === "xlsx") {
      if (typeof content === "string") {
        report();
        await native.alert("Couldn't Import File", `“${name}” couldn't be read as an .xlsx file.`, "error");
        return;
      }
      let parsed;
      let sheetNames: string[];
      try {
        // Sweep 175 A7: parse only the first sheet up front; the picker
        // lists every name and confirm parses the selected sheets from
        // the retained bytes. A corrupt unselected sheet no longer
        // blocks importing the first, and its notes aren't reported.
        sheetNames = await listXlsxSheets(content);
        parsed = await parseXlsx(content);
      } catch (err) {
        report();
        await native.alert(
          "Couldn't Import File",
          err instanceof Error ? err.message : "This file couldn't be imported.",
          "error",
        );
        return;
      }
      if (path) addRecentPath?.(path);
      setPendingImport({
        name,
        path,
        text: null,
        xlsxRows: parsed.sheet.rows,
        sheetName: parsed.sheet.name,
        otherSheets: parsed.otherSheets,
        xlsxSheets: [parsed.sheet],
        xlsxSheetNames: sheetNames,
        xlsxBytes: content,
        parseNotes: parsed.notes,
      });
      return;
    }
    if (typeof content !== "string") {
      report();
      await native.alert("Couldn't Import File", `“${name}” couldn't be read as a text file.`, "error");
      return;
    }
    if (path) addRecentPath?.(path);
    setPendingImport({ name, path, text: content, xlsxRows: null, sheetName: null, otherSheets: [] });
  };

  /** Imports a data file at `path` (a dropped file, or the picker). */
  const importDataFile = async (path: string): Promise<void> => {
    if (path.toLowerCase().endsWith(".xlsx")) {
      let bytes: Uint8Array;
      try {
        bytes = await withGuiReadTimeout(() => native.readDataBytes(path), path);
      } catch (err) {
        report();
        return alertImportReadFailure("Couldn't Import File", path, err, `“${fileName(path)}” couldn't be read.`, () =>
          importDataFile(path),
        );
      }
      return importDataContent(path, bytes, path);
    }
    let text: string;
    try {
      text = await withGuiReadTimeout(() => native.readDataText(path), path);
    } catch (err) {
      report();
      return alertImportReadFailure("Couldn't Import File", path, err, `“${fileName(path)}” couldn't be read.`, () =>
        importDataFile(path),
      );
    }
    return importDataContent(path, text, path);
  };

  /** File ▸ Import Data File…: pick a data file (`.csv`, `.tsv`, `.txt`,
   *  `.dat`, `.prn` or `.xlsx`) and import it as a table. In the web build (no native
   *  shell) the pick is a file input instead. */
  const importData = async () => {
    if (native.isNative) {
      // Listen first, then open the panel: the shell emits
      // "data-file-picked" (path, or null on Cancel) when the user picks.
      const off = await native.onDataFilePicked((path) => {
        off();
        if (path) void importDataFile(path);
      });
      await native.chooseDataFile(defaultSaveFolder("imports", ""));
      return;
    }
    const picked = await new Promise<{ name: string; data: ArrayBuffer | string } | null>((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".csv,.tsv,.txt,.dat,.prn,.xlsx";
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) return resolve(null);
        const reader = new FileReader();
        reader.onload = () => resolve({ name: file.name, data: reader.result as ArrayBuffer | string });
        reader.onerror = () => resolve(null);
        // An `.xlsx` file is a ZIP: read bytes, not text.
        if (file.name.toLowerCase().endsWith(".xlsx")) reader.readAsArrayBuffer(file);
        else reader.readAsText(file);
      };
      input.click();
    });
    if (!picked) return;
    if (typeof picked.data !== "string") await importDataContent(picked.name, new Uint8Array(picked.data));
    else await importDataContent(picked.name, picked.data);
  };

  /** Imports one FCS file as a flow sample in this project — the same
   *  executor the MCP import-fcs job uses, so UI and AI imports agree.
   *  Every entry path (File ▸ Import FCS File…, File ▸ Open…, drag-drop,
   *  Open With, Open Recent) lands here; an FCS file is never read as a
   *  project. Returns whether the sample landed. */
  const importFcsFile = async (path: string): Promise<boolean> => {
    if (!isFlowEnabled()) {
      report();
      await native.alert(
        "FlowJo Module Is Off",
        `“${fileName(path)}” is an FCS file. Turn on the FlowJo module in Settings, then import it again.`,
        "error",
      );
      return false;
    }
    try {
      await executeImportFcs(
        {
          getState: () => latest.current.get(),
          createFlowSample: (ref) => latest.current.createFlowSample(ref),
          flush: () => new Promise((resolve) => setTimeout(resolve, 0)),
          // The executor reads the created node back; one tick is not
          // always enough for the dispatch to land in get(), and a
          // stale readback reported a landed import as failed and
          // skipped the viewer mirror (FCS lane A). Wait for the
          // revision to move, bounded like the MCP path.
          flushUntilRevision: async (before: number) => {
            const deadline = Date.now() + 2000;
            while (latest.current.get().revision <= before && Date.now() < deadline) {
              await new Promise((resolve) => setTimeout(resolve, 16));
            }
          },
        },
        { path },
        latest.current.activeTabId,
      );
      recordImport(path);
      return true;
    } catch (err) {
      report();
      await native.alert(
        "Couldn't Import FCS File",
        `“${fileName(path)}” couldn't be imported as an FCS file. ${err instanceof Error ? err.message : "The FCS reader refused it."}`,
        "error",
      );
      return false;
    }
  };

  /** File ▸ Import FCS File…: pick an `.fcs` file and import it as a
   *  flow sample. Native only — the Rust event store reads the file.
   *  The module-off guard runs BEFORE the picker opens (FCS Lane C):
   *  asking the user to pick a file the app then refuses to import is
   *  a dead end; every other entry path already explains up front. */
  const importFcs = async (): Promise<void> => {
    if (!isFlowEnabled()) {
      report();
      await native.alert(
        "FlowJo Module Is Off",
        "Turn on the FlowJo module in Settings, then import the FCS file again.",
        "error",
      );
      return;
    }
    if (!native.isNative) {
      await native.alert("Couldn't Import FCS File", "FCS import needs the desktop app.", "error");
      return;
    }
    const off = await native.onFcsFilePicked((path) => {
      off();
      if (path) void importFcsFile(path);
    });
    await native.chooseFcsFile(defaultSaveFolder("imports", ""));
  };

  /** Imports one FlowJo `.wsp` workspace as flow samples with their
   *  gates in this project — the same executor the workspace import
   *  job uses. Every entry path (File ▸ Import FlowJo Workspace…,
   *  File ▸ Open…, drag-drop, Open With, Open Recent) lands here; a
   *  workspace is never read as a project. Warnings (a sample whose
   *  FCS file is missing, an approximated transform) are shown, never
   *  swallowed. Returns whether any sample landed. */
  const importWspFile = async (path: string): Promise<boolean> => {
    if (!isFlowEnabled()) {
      report();
      await native.alert(
        "FlowJo Module Is Off",
        `“${fileName(path)}” is a FlowJo workspace. Turn on the FlowJo module in Settings, then import it again.`,
        "error",
      );
      return false;
    }
    try {
      const out = await executeImportFlowWorkspace(
        {
          getState: () => latest.current.get(),
          createFlowSample: (ref) => latest.current.createFlowSample(ref),
          flush: () => new Promise((resolve) => setTimeout(resolve, 0)),
        },
        { path },
        latest.current.activeTabId,
      );
      recordImport(path);
      const result = out.result as { samples: { name: string; loaded: boolean }[]; warnings: string[] };
      if (result.warnings.length) {
        await native.alert(
          "Imported FlowJo Workspace",
          `Imported ${result.samples.length} sample(s) from “${fileName(path)}”.\n\n${result.warnings.join("\n")}`,
        );
      }
      return result.samples.length > 0;
    } catch (err) {
      report();
      await native.alert(
        "Couldn't Import FlowJo Workspace",
        `“${fileName(path)}” couldn't be imported as a FlowJo workspace. ${err instanceof Error ? err.message : "The workspace reader refused it."}`,
        "error",
      );
      return false;
    }
  };

  /** File ▸ Import FlowJo Workspace…: pick a `.wsp` file and import
   *  its samples + gates. Native only, module-off guard first, like
   *  Import FCS File…. */
  const importWsp = async (): Promise<void> => {
    if (!isFlowEnabled()) {
      report();
      await native.alert(
        "FlowJo Module Is Off",
        "Turn on the FlowJo module in Settings, then import the FlowJo workspace again.",
        "error",
      );
      return;
    }
    if (!native.isNative) {
      await native.alert("Couldn't Import FlowJo Workspace", "FlowJo workspace import needs the desktop app.", "error");
      return;
    }
    const off = await native.onWspFilePicked((path) => {
      off();
      if (path) void importWspFile(path);
    });
    await native.chooseWspFile(defaultSaveFolder("imports", ""));
  };

  /** Applies a decoded method project to the active table (plan 38, shared
   *  by the Titer-text and Prism-ZIP paths): clones its first table's
   *  analyses + graphs — only what that table offers — then reports what
   *  was applied and what was skipped. A graph keeps its link to a cloned
   *  analysis (remapped to the new id); a link to an analysis that wasn't
   *  cloned is dropped and named, and the graph is still applied.
   *  `prefixLines` carry a Prism conversion's loud notes (seq 329) ahead
   *  of the apply report, so a converted method is never a silent partial. */
  const applyMethodToActiveTable = async (
    project: ProjectFilePayload,
    name: string,
    prefixLines: string[] = [],
  ): Promise<void> => {
    const tableId = latest.current.activeTableId;
    const table = tableId ? latest.current.nodes[tableId] : undefined;
    if (!tableId || !table || table.type !== "table") {
      await native.alert(
        "Apply Method",
        "Open a data table first, then apply a method to it.",
        "error",
      );
      return;
    }
    if (!table.tableType) {
      await native.alert(
        "Couldn't Apply Method",
        "The active table has no type, so nothing can be applied to it.",
        "error",
      );
      return;
    }
    const method = extractMethod(project);
    if (!method || (method.analyses.length === 0 && method.graphs.length === 0)) {
      await native.alert(
        "Couldn't Apply Method",
        `“${name}” has no analyses or graphs to apply.`,
        "error",
      );
      return;
    }
    const kept = methodForTable(method, table.tableType, table.data);
    if (kept.analyses.length === 0 && kept.graphs.length === 0) {
      const nothingReport = formatMethodReport({
        methodName: name,
        tableName: table.name,
        appliedAnalyses: [],
        appliedGraphs: [],
        skipped: kept.skipped,
        templateNote: method.templateNote,
      });
      await native.alert(
        "Nothing to Apply",
        prefixLines.length ? `${prefixLines.join("\n")}\n\n${nothingReport}` : nothingReport,
        "info",
      );
      return;
    }
    // Analyses first (their new ids), then graphs with links remapped.
    const idMap: Record<string, string> = {};
    const appliedAnalyses: { name: string }[] = [];
    for (const a of kept.analyses) {
      idMap[a.id] = latest.current.createAnalysis(tableId, a.analysisType, a.analysisParams);
      appliedAnalyses.push({ name: a.name });
    }
    const appliedGraphs: { name: string }[] = [];
    const droppedLinks: string[] = [];
    for (const g of kept.graphs) {
      const { options, dropped } = remapGraphOptions(g.graphOptions, idMap);
      latest.current.createGraph(tableId, g.graphType, options);
      appliedGraphs.push({ name: g.name });
      for (const key of dropped) droppedLinks.push(`• ${g.name} — dropped its link to an analysis that wasn't applied (${key}).`);
    }
    let report = formatMethodReport({
      methodName: name,
      tableName: table.name,
      appliedAnalyses,
      appliedGraphs,
      skipped: kept.skipped,
      templateNote: method.templateNote,
    });
    if (prefixLines.length) report = `${prefixLines.join("\n")}\n\n${report}`;
    if (droppedLinks.length) report += `\n\nDropped links:\n${droppedLinks.join("\n")}`;
    await native.alert("Method Applied", report, "info");
  };

  /** Applies a Titer `.pzm` file's text to the active table (plan 38). */
  const applyMethodText = async (text: string, name: string): Promise<void> => {
    // Seq 702: a Prism-native .pzm (or any non-Titer content) is
    // explained by content. `name` arrives extension-less; the message
    // names the file as the user knows it.
    const foreign = foreignTemplateMessage(
      name.toLowerCase().endsWith(`.${METHOD_FILE_EXTENSION}`) ? name : `${name}.${METHOD_FILE_EXTENSION}`,
      text,
    );
    if (foreign) {
      await native.alert("Couldn't Apply Method", foreign, "error");
      return;
    }
    let parsed;
    try {
      parsed = await parseProjectTextAsync(text);
    } catch (err) {
      logDiagnostic("apply-method", err);
      await native.alert("Couldn't Apply Method", `“${name}” couldn't be read as a method file.`, "error");
      return;
    }
    if ("error" in parsed) {
      await native.alert("Couldn't Apply Method", parsed.error, "error");
      return;
    }
    await applyMethodToActiveTable(parsed.project, name);
  };

  /** Applies a Prism-native `.pzm` file's bytes to the active table
   *  (seq 329): a Prism 10+ ZIP-format method file is a Prism project, so
   *  the `.prism` converter reads it and its first table's analyses +
   *  graphs apply like a Titer method's — with the conversion's own
   *  unsupported sheets named in the report, never silently dropped. A
   *  legacy OLE2-container method file has no reader and refuses loudly,
   *  as does a ZIP that isn't a readable Prism project. */
  const applyMethodBytes = async (bytes: Uint8Array, name: string): Promise<void> => {
    const fileLabel = name.toLowerCase().endsWith(`.${METHOD_FILE_EXTENSION}`)
      ? name
      : `${name}.${METHOD_FILE_EXTENSION}`;
    const title = fileLabel.replace(/\.pzm$/i, "");
    if (prismContainerFormat(bytes) !== "zip") {
      const foreign = foreignTemplateMessage(fileLabel, bytes);
      await native.alert(
        "Couldn't Apply Method",
        foreign ?? `“${title}” couldn't be read as a method file.`,
        "error",
      );
      return;
    }
    let converted;
    try {
      converted = await convertPrism(bytes, fileLabel);
    } catch (err) {
      logDiagnostic("apply-method", err);
      const foreign = foreignTemplateMessage(fileLabel, bytes);
      await native.alert(
        "Couldn't Apply Method",
        foreign ?? `“${title}” couldn't be read as a Prism method file.`,
        "error",
      );
      return;
    }
    await applyMethodToActiveTable(converted.project, title, prismMethodConversionNotes(converted.report));
  };

  /** Applies a `.pzm` file at `path` to the active table (a dropped method file). */
  const applyMethodFile = async (path: string): Promise<void> => {
    let text: string;
    try {
      text = await withGuiReadTimeout(() => native.readText(path), path);
    } catch (err) {
      logDiagnostic("apply-method", err);
      // Seq 329: a Prism ZIP-format .pzm is binary, so the shell marks it
      // at read time (seq 702) — read its bytes and convert it instead of
      // refusing. A legacy OLE2 .pzm converts nowhere and refuses loudly
      // inside applyMethodBytes; a bytes-read failure falls back to the
      // seq 702 marker explanation.
      // Seq 702: a Prism-native .pzm, marked by the shell at read time.
      const prismTemplate = prismTemplateReadMessage(err, fileName(path));
      if (prismTemplate) {
        try {
          const bytes = await withGuiReadTimeout(() => native.readPrismBytes(path), path);
          await applyMethodBytes(bytes, fileTitle(path));
          return;
        } catch {
          return native.alert("Couldn't Apply Method", prismTemplate, "error");
        }
      }
      return alertImportReadFailure("Couldn't Apply Method", path, err, `“${fileName(path)}” couldn't be read.`, () =>
        applyMethodFile(path),
      );
    }
    await applyMethodText(text, fileTitle(path));
  };

  /** Analysis ▸ Apply Method… (plan 38): pick a `.pzm` file (native open
   *  panel, non-blocking event pattern like `choosePrismFile` — a blocking
   *  picker deadlocked the app Nov 9) and apply it to the active table. In
   *  the web build (no native shell) the pick is a file input instead. */
  const applyMethod = async (): Promise<void> => {
    if (native.isNative) {
      // Listen first, then open the panel: the shell emits
      // "method-file-picked" (path, or null on Cancel) when the user picks.
      const off = await native.onMethodFilePicked((path) => {
        off();
        if (path) void applyMethodFile(path);
      });
      await native.chooseMethodFile();
      return;
    }
    const picked = await new Promise<{ name: string; data: ArrayBuffer } | null>((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".pzm";
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) return resolve(null);
        const reader = new FileReader();
        reader.onload = () => resolve({ name: file.name, data: reader.result as ArrayBuffer });
        reader.onerror = () => resolve(null);
        // Bytes, not text (seq 329): a Prism ZIP-format .pzm is binary.
        reader.readAsArrayBuffer(file);
      };
      input.click();
    });
    if (!picked) return;
    const bytes = new Uint8Array(picked.data);
    const title = picked.name.replace(/\.pzm$/i, "");
    if (prismContainerFormat(bytes)) await applyMethodBytes(bytes, title);
    else await applyMethodText(new TextDecoder().decode(bytes), title);
  };

  /** Start from a built-in template (Welcome dialog / File ▸ Welcome…): the
   *  plan replaces the fresh window's untouched table and adds one anywhere
   *  else, then opens the template's graphs under the new table. An unknown
   *  id says so instead of opening a blank table. */
  const applyTemplate = (templateId: string) => {
    const template = templateById(templateId);
    if (!template) {
      void native.alert("Couldn't Open Template", `There's no built-in template “${templateId}”.`, "error");
      return;
    }
    const s = latest.current.get();
    const plan = planTemplateApply(template, {
      nodes: s.nodes,
      rootOrder: s.rootOrder,
      childOrder: s.childOrder,
    });
    if (plan.replaceTableId) latest.current.removeNode(plan.replaceTableId);
    const tableId = latest.current.createTableWithData(plan.table.tableType, plan.table.data, plan.table.name);
    for (const g of plan.graphs) latest.current.createGraph(tableId, g.graphType, g.options);
  };

  /** Reads a project file's text and parses it, for the Welcome Clone tab:
   *  the graphs it holds, without opening it. A file that is gone,
   *  unreadable or not a Titer project says so in plain language. */
  const readCloneSource = async (path: string): Promise<{ project: ProjectFilePayload } | { error: string }> => {
    let text: string;
    try {
      text = await native.readText(path);
    } catch (err) {
      // Seq 702: a Prism-native .pzt in Recents, marked at read time.
      const prismTemplate = prismTemplateReadMessage(err, fileName(path));
      if (prismTemplate) return { error: prismTemplate };
      return { error: `“${fileName(path)}” couldn't be read. It may have been moved or deleted.` };
    }
    // Seq 702: a foreign .pzt is explained by content, not as a
    // generic not-a-project failure.
    const foreign = isTemplatePath(path) ? foreignTemplateMessage(fileName(path), text) : null;
    if (foreign) return { error: foreign };
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return { error: `“${fileName(path)}” isn't a Titer project file.` };
    }
    const parsed = parseProjectFile(raw);
    if ("error" in parsed) return { error: parsed.error };
    return { project: parsed.project };
  };

  /** The graphs a recent file holds, for the Welcome dialog's Clone tab. */
  const listRecentGraphs = async (path: string): Promise<ClonableGraph[] | { error: string }> => {
    const read = await readCloneSource(path);
    if ("error" in read) return read;
    return listClonableGraphs(read.project);
  };

  /** Clone a graph into a whole new project (seq 167 M4 — the Welcome
   *  dialog's Clone tab): resolve the source, build the cloned family, and
   *  load it untitled. Replacing the project asks first when the current
   *  one has unsaved changes, exactly as opening a file does. */
  const cloneGraphFrom = async (source: CloneSource, options: CloneOptions): Promise<void> => {
    let content: {
      nodes: Record<string, ProjectNode>;
      rootOrder: string[];
      childOrder: Record<string, string[]>;
    };
    let graphId: string;
    if (source.kind === "current") {
      content = latest.current.get();
      graphId = source.graphId;
    } else if (source.kind === "recent") {
      const read = await readCloneSource(source.path);
      if ("error" in read) {
        void native.alert("Couldn't Clone Graph", read.error, "error");
        return;
      }
      content = read.project;
      graphId = source.graphId;
    } else {
      const template = templateById(source.templateId);
      if (!template) {
        void native.alert("Couldn't Clone Graph", `There's no built-in template “${source.templateId}”.`, "error");
        return;
      }
      content = projectFromTemplate(template);
      const found = listClonableGraphs(content).find((g) => g.graphType === source.graphType);
      if (!found) {
        void native.alert(
          "Couldn't Clone Graph",
          `The “${template.name}” example has no graph of that type to clone.`,
          "error",
        );
        return;
      }
      graphId = found.id;
    }
    const cloned = cloneGraphToNewProject(content, graphId, options);
    if ("error" in cloned) {
      void native.alert("Couldn't Clone Graph", cloned.error, "error");
      return;
    }
    if (!(await confirmDiscard())) return;
    latest.current.loadProject({ ...cloned.project, filePath: null, edited: true });
    clearSaveFailure(latest.current.activeTabId); // seq 694: new project, no carried-over episode
    clearLoadWarnings(latest.current.activeTabId); // seq 728: nor the old project's load warnings
  };


  /** File ▸ Update Graphs in Word/PowerPoint… (sweep 173 B1): pick a
   *  document Titer sent graphs to, re-render each manifest graph from
   *  this project, and replace only those pictures in place — prose,
   *  styles and slides untouched. The embedded project snapshot, when
   *  the document carries one, is refreshed too. */
  const updateOfficeGraphs = async (): Promise<void> => {
    const path = await native.pickOfficeFile("Update Graphs in Word/PowerPoint");
    if (!path) return;
    try {
      const bytes = await withGuiReadTimeout(() => native.readDataBytes(path), path);
      const info = await inspectOfficeDocument(bytes);
      if (!info.manifest) {
        await native.alert(
          "Couldn't Update Graphs",
          info.manifestError
            ? `This document's Titer manifest is invalid (${info.manifestError}), so it was left untouched.`
            : "This document carries no Titer manifest, so its pictures can't be matched to graphs. Send graphs from Titer first (Send to Word/PowerPoint), then update them here.",
          "error",
        );
        return;
      }
      const state = latest.current.get();
      const exportState = {
        nodes: state.nodes,
        rootOrder: state.rootOrder,
        childOrder: state.childOrder,
        activeNodeId: state.activeNodeId,
        filePath: state.filePath,
        // Sweep 176 D7: the full payload, like the MCP relink path —
        // without these the GUI "Update Graphs" rewrote the embedded
        // snapshot without scripts/layouts/folders/name/unknowns.
        projectName: state.projectName,
        scripts: state.scripts,
        savedLayouts: state.savedLayouts,
        tableFolders: state.tableFolders,
        fileUnknowns: state.fileUnknowns,
        projectUnknowns: state.projectUnknowns,
      };
      const { updates, unmatched } = await renderOfficeRelinkUpdates(exportState, info.manifest.graphs, "300", {});
      if (updates.length === 0) {
        await native.alert(
          "Couldn't Update Graphs",
          `None of this document's ${info.manifest.graphs.length} Titer graph(s) are in this project (${unmatched.join(", ")}). Open the project they came from, then try again.`,
          "error",
        );
        return;
      }
      const updated = await updateOfficeDocumentGraphs(
        bytes,
        updates,
        info.hasEmbeddedProject ? officeProjectBytes(exportState) : undefined,
      );
      // Sweep 175 A12: zero graphs actually replaced is a failure —
      // don't rewrite the file (or report success) for a no-op.
      if (updated.updatedCount === 0) {
        await native.alert(
          "Couldn't Update Graphs",
          `None of this document's Titer graph pictures could be replaced in “${fileName(path)}”, so it was left untouched.`,
          "error",
        );
        return;
      }
      await native.writeFile(path, updated.bytes);
      const missed = [...unmatched, ...updated.unmatchedIds];
      await native.alert(
        "Graphs Updated",
        `Updated ${updated.updatedCount} graph${updated.updatedCount === 1 ? "" : "s"} in “${fileName(path)}”.` +
          (missed.length ? ` Not in this project, left as they were: ${missed.join(", ")}.` : ""),
        "info",
      );
    } catch (err) {
      report();
      await native.alert(
        "Couldn't Update Graphs",
        err instanceof Error ? err.message : "The document couldn't be updated.",
        "error",
      );
    }
  };

  return {
    updateOfficeGraphs,
    importPrismText,
    importPrismBytes,
    importPrismFile,
    importPrism,
    mergeProject,
    confirmImport,
    importDataFile,
    importData,
    importFcsFile,
    importFcs,
    importWspFile,
    importWsp,
    applyMethodFile,
    applyMethod,
    applyTemplate,
    listRecentGraphs,
    cloneGraphFrom,
  };
}
