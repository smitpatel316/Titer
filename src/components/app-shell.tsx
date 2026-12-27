// A project window: the sidebar, the item shown (Workspace), and the dialogs that make a
// table, an analysis or a graph (the pickers and an analysis's wizard). It builds the menu
// bar and follows the project's document (open, save, close).
import * as React from "react";
import { useWorkspacePanels } from "../plugins/workspace-panels";
import { ProjectSidebar, SidebarToggle } from "./project-sidebar";
import { Workspace } from "./workspace";
import { TabBar } from "./tab-bar";
import { useAppMenu } from "../app-menu";
import { useDocument } from "../store/use-document";
import { useProjectActions, useProjectStore } from "../store/use-project-store";
import { useLayout } from "../store/use-layout";
import { alert, isMac, isNative, onFullscreenChange } from "../native";
import { SearchProvider } from "../store/use-search";
import { UniversalModal } from "./universal-modal";
import { Dialog } from "../ui/dialog";
const ConverterDialog = React.lazy(() => import("./converter-dialog").then((m) => ({ default: m.ConverterDialog })));
const ExportAllDialog = React.lazy(() => import("./export-all-dialog").then((m) => ({ default: m.ExportAllDialog })));
const ExportAllDataDialog = React.lazy(() =>
  import("./export-all-data-dialog").then((m) => ({ default: m.ExportAllDataDialog })),
);
const TableDataExportDialog = React.lazy(() =>
  import("./table-data-export-dialog").then((m) => ({ default: m.TableDataExportDialog })),
);
const ProjectDiffDialog = React.lazy(() =>
  import("./project-diff-dialog").then((m) => ({ default: m.ProjectDiffDialog })),
);
const PlateImportDialog = React.lazy(() =>
  import("./plate-import-dialog").then((m) => ({ default: m.PlateImportDialog })),
);
const ExportPreflightDialog = React.lazy(() =>
  import("./export-preflight-dialog").then((m) => ({ default: m.ExportPreflightDialog })),
);
const LabWorkbenchDialog = React.lazy(() =>
  import("./lab-workbench-dialog").then((m) => ({ default: m.LabWorkbenchDialog })),
);
const AppStateDialogs = React.lazy(() =>
  import("./app-state-dialogs").then((m) => ({ default: m.AppStateDialogs })),
);
const AiConnectionsDialog = React.lazy(() =>
  import("./ai-connections-dialog").then((m) => ({ default: m.AiConnectionsDialog })),
);
const MarketplaceDialog = React.lazy(() =>
  import("./marketplace-dialog").then((m) => ({ default: m.MarketplaceDialog })),
);
const PluginPanelDialog = React.lazy(() =>
  import("../plugins/plugin-host-view").then((m) => ({ default: m.PluginPanelDialog })),
);
import { FeedbackConsentDialog } from "./feedback-consent-dialog";
import { TelemetryConsentDialog } from "./telemetry-consent-dialog";
import { SendFeedbackDialog } from "./send-feedback-dialog";
import { CrashReportDialog } from "./crash-report-dialog";
import { WhatsNewDialog } from "./whats-new-dialog";
const StartupGuideDialog = React.lazy(() =>
  import("./startup-guide-dialog").then((m) => ({ default: m.StartupGuideDialog })),
);
import { useMcpSnapshotPublisher } from "../store/mcp-publish";
import { useMcpJobDispatcher } from "../store/mcp-dispatch";
const SavePromptDialog = React.lazy(() => import("./save-prompt-dialog").then((m) => ({ default: m.SavePromptDialog })));
const TemplateDialog = React.lazy(() => import("./template-dialog").then((m) => ({ default: m.TemplateDialog })));
const RenameDialog = React.lazy(() => import("./rename-dialog").then((m) => ({ default: m.RenameDialog })));
import { fileName } from "../lib/paths";
const WelcomeDialog = React.lazy(() => import("./welcome-dialog").then((m) => ({ default: m.WelcomeDialog })));
import { listClonableGraphs } from "../lib/clone-graph";
import { openProjectsOrSay } from "../menus";
import { isFcsFile, isWspFile } from "../store/document-helpers";
const ConflictDialog = React.lazy(() => import("./conflict-dialog").then((m) => ({ default: m.ConflictDialog })));
const BackupRecoveryDialog = React.lazy(() =>
  import("./backup-recovery-dialog").then((m) => ({ default: m.BackupRecoveryDialog })),
);
const ImportDialog = React.lazy(() => import("../views/tables/import-dialog").then((m) => ({ default: m.ImportDialog })));
import type { ImportChoices } from "../lib/import-choices";
const RemotePickerDialog = React.lazy(() =>
  import("./remote-picker").then((m) => ({ default: m.RemotePickerDialog })),
);
const CloudSettingsDialog = React.lazy(() =>
  import("./cloud-settings").then((m) => ({ default: m.CloudSettingsDialog })),
);
import { Button } from "../ui/controls";
import { FloppyDiskIcon } from "@phosphor-icons/react";
import { TABLE_TYPE_OPTIONS } from "../views/tables";
import { summaryOf, TableDetail, type Entry } from "../views/tables/table-detail";
import { analysisOptionsForTable, isAnalysisOffered } from "../views/analyses";
import { clearRecentAnalyses, loadRecentAnalyses, type RecentAnalysisEntry } from "../store/recent-analyses";
const AnalysisWizard = React.lazy(() =>
  import("../views/analyses/analysis-wizard").then((m) => ({ default: m.AnalysisWizard })),
);
const ReanalysisDialog = React.lazy(() =>
  import("../views/analyses/re-analysis-dialog").then((m) => ({ default: m.ReanalysisDialog })),
);
const WandDialog = React.lazy(() => import("./wand-dialog").then((m) => ({ default: m.WandDialog })));
const BatchAnalyzeDialog = React.lazy(() =>
  import("./batch-analyze-dialog").then((m) => ({ default: m.BatchAnalyzeDialog })),
);
const SimulateDataDialog = React.lazy(() =>
  import("./simulate-data-dialog").then((m) => ({ default: m.SimulateDataDialog })),
);
const ConvertToNestedDialog = React.lazy(() =>
  import("./convert-to-nested-dialog").then((m) => ({ default: m.ConvertToNestedDialog })),
);
const ConvertNestedImportDialog = React.lazy(() =>
  import("./convert-nested-import-dialog").then((m) => ({ default: m.ConvertNestedImportDialog })),
);
const SampleSizePowerDialog = React.lazy(() =>
  import("./sample-size-power-dialog").then((m) => ({ default: m.SampleSizePowerDialog })),
);
const TestAdvisorDialog = React.lazy(() =>
  import("./test-advisor-dialog").then((m) => ({ default: m.TestAdvisorDialog })),
);
const CloneGraphDialog = React.lazy(() => import("./clone-graph-dialog").then((m) => ({ default: m.CloneGraphDialog })));
const SavedLayoutsDialog = React.lazy(() =>
  import("./saved-layouts-dialog").then((m) => ({ default: m.SavedLayoutsDialog })),
);
const RegenerateGraphsDialog = React.lazy(() =>
  import("./regenerate-graphs-dialog").then((m) => ({ default: m.RegenerateGraphsDialog })),
);
const ScriptDialog = React.lazy(() => import("./script-dialog").then((m) => ({ default: m.ScriptDialog })));
const PreferencesDialog = React.lazy(() =>
  import("./preferences-dialog").then((m) => ({ default: m.PreferencesDialog })),
);
const KeyboardShortcutsDialog = React.lazy(() =>
  import("./keyboard-shortcuts-dialog").then((m) => ({ default: m.KeyboardShortcutsDialog })),
);
const CiteDialog = React.lazy(() =>
  import("./cite-dialog").then((m) => ({ default: m.CiteDialog })),
);
import { PRINT_SETTINGS_CHANGED_EVENT, loadPrintSettings, printPageCss } from "../lib/print-settings";
import { useStartAnalysis } from "../views/analyses/use-analysis-launcher";
import { FLOW_GRAPH_OPTIONS, graphOptions as graphOptionsForTable } from "../views/graphs";
import { isFlowEnabled } from "../flow/feature-flag";
import { goToSheetEntries, linkedSheetIds } from "../lib/sheet-navigation";
import { installPaneFocusCycling } from "../lib/pane-focus";
import { shouldToggleTerminal } from "../lib/terminal-shortcut";
import { StatusBar } from "./status-bar";
const TerminalPanel = React.lazy(() => import("./terminal-panel").then((m) => ({ default: m.TerminalPanel })));

// The selector kinds whose dialogs are lazy-loaded below (track 12), plus the
// two lazy dialogs opened outside the selector ("regen-graphs", "welcome").
// A dialog's chunk loads on its first open, not at startup — but once opened
// it stays mounted (returning null, or a Dialog with open={false}, while
// closed, as before track 12) so its internal state — an unsaved script,
// sample-size inputs, simulate parameters, a marketplace query, cloud
// credential drafts, clone-graph checkbox choices — survives close/reopen.
// Dialogs that deliberately reset on open do so in their own [open]
// effects, which still fire on reopen.
const LAZY_DIALOG_KINDS = new Set([
  "analysis-params",
  "edit-analysis-params",
  "re-analysis",
  "wand",
  "batch-analyze",
  "simulate-data",
  "sample-size-power",
  "test-advisor",
  "script",
  "converter",
  "export-all-graphs",
  "export-all-data",
  "export-table-data",
  "project-diff",
  "plate-import",
  "export-preflight",
  "lab-workbench",
  "r-script-export",
  "ro-crate",
  "redacted-diag",
  "office-relink",
  "ai-connections",
  "marketplace",
  "plugin-panel",
  "preferences",
  "remote-picker",
  "cloud-settings",
  "clone-graph",
]);

// The traffic lights sit at x 20–80, centered in the 52 px toolbars (`trafficLightPosition`
// in tauri.conf.json). With the sidebar hidden, its button follows them (or starts the
// toolbar in full screen, where they're gone), and toolbars start after it.
const HIDDEN_SIDEBAR = {
  window: { button: "left-[92px]", inset: "132px" },
  fullscreen: { button: "left-3", inset: "52px" },
};

export function AppShell() {
  const documentActions = useDocument();
  useAppMenu(documentActions);
  // Seq 300: F6 / Shift+F6 cycles keyboard focus between the panes
  // (Navigator → sheet → floating notes → Inspector), with a visible ring
  // on the pane holding focus. Installed once, for the window's life.
  React.useEffect(() => installPaneFocusCycling(), []);
  // v3 Phase 1: this window's project goes to the MCP server on every edit.
  useMcpSnapshotPublisher();
  // v1.6.0 L0: this window runs the MCP jobs Rust queues for it.
  useMcpJobDispatcher();
  const { prismImported, dismissPrismImported, dataImported, dismissDataImported } = documentActions;
  const { pendingImport, confirmImport, cancelImport } = documentActions;
  const { activeNode } = useProjectStore();
  const { prismSavedReport, dismissPrismSavedReport } = documentActions;
  const { projectMerged, dismissProjectMerged } = documentActions;
  const { projectUpdated, dismissProjectUpdated } = documentActions;
  const { templateNotice, dismissTemplateNotice } = documentActions;
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false);
  React.useEffect(() => {
    const open = () => setShortcutsOpen(true);
    window.addEventListener("titer:open-shortcuts", open);
    return () => window.removeEventListener("titer:open-shortcuts", open);
  }, []);
  const [citeOpen, setCiteOpen] = React.useState(false);
  React.useEffect(() => {
    const open = () => setCiteOpen(true);
    window.addEventListener("titer:open-cite", open);
    return () => window.removeEventListener("titer:open-cite", open);
  }, []);
  const { linkedNotice, dismissLinkedNotice } = documentActions;
  const { sidebar, gallery, terminal, terminalHeight, setLayout } = useLayout();
  const [terminalMounted, setTerminalMounted] = React.useState(false);
  React.useEffect(() => {
    if (terminal) setTerminalMounted(true);
  }, [terminal]);
  const [fullscreen, setFullscreen] = React.useState(false);
  React.useEffect(() => onFullscreenChange(setFullscreen), []);
  // 2.0.22: Ctrl+` (or Cmd+` on macOS) toggles the terminal dock, VS
  // Code style. The View menu carries the same toggle without an
  // accelerator — a backtick accelerator is not a safe native-menu
  // string on every platform, so the shell owns the shortcut. While
  // typing in a text field the keystroke stays with the field
  // (terminal-shortcut.ts); inside the terminal it still toggles.
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (shouldToggleTerminal(e)) {
        e.preventDefault();
        setLayout({ terminal: !terminal });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [terminal, setLayout]);
  // Seq 782: Undo/Redo by keyboard where no native menu accelerator
  // exists (the web fallback, seq 780). Native builds keep the menu's
  // CmdOrCtrl+Z (app-menu.ts) — installing this there too could fire
  // twice. Routing mirrors the menu's: a real text field keeps the
  // browser's own undo; the grid's idle input and everywhere else go
  // to the project store.
  const projectActions = useProjectActions();
  React.useEffect(() => {
    if (isNative) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== "z") return;
      const el = document.activeElement;
      const inText =
        (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && !el.hasAttribute("data-grid-idle");
      if (inText) return;
      e.preventDefault();
      if (e.shiftKey) projectActions.redo();
      else projectActions.undo();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [projectActions]);
  const printPath = documentActions.filePath ?? documentActions.remote?.path;
  const printFileName = printPath ? fileName(printPath) : documentActions.title;
  // Seq 227: the `@page` rule for the print settings (paper, orientation,
  // margins, scale), injected once and re-injected whenever Preferences
  // changes them — File ▸ Print and a script's Print both print on it.
  React.useEffect(() => {
    const apply = () => {
      let style = document.getElementById("titer-print-page");
      if (!style) {
        style = document.createElement("style");
        style.id = "titer-print-page";
        document.head.appendChild(style);
      }
      style.textContent = printPageCss(loadPrintSettings(), { fileName: printFileName });
    };
    apply();
    window.addEventListener(PRINT_SETTINGS_CHANGED_EVENT, apply);
    window.addEventListener("beforeprint", apply);
    return () => {
      window.removeEventListener(PRINT_SETTINGS_CHANGED_EVENT, apply);
      window.removeEventListener("beforeprint", apply);
    };
  }, [printFileName]);
  const hidden = HIDDEN_SIDEBAR[fullscreen ? "fullscreen" : "window"];
  const { nodes, rootOrder, childOrder, selector, closeSelector, openSelector, createTable, createGraph, createTableWithData, setActiveNode, isDirty, openTab } =
    useProjectStore();
  const panels = useWorkspacePanels();
  const startAnalysis = useStartAnalysis();
  // The New Analysis / New Graph pickers list what fits the target table's type.
  const selectorTableId = selector && "tableId" in selector ? selector.tableId : undefined;
  const selectorTarget = selectorTableId ? nodes[selectorTableId] : undefined;
  const tableType = selectorTarget?.tableType ?? "column";
  // The New Graph picker lists what fits its target: a table's graphs, or a
  // sample's flow graphs while FlowJo is on (seq 450) — off, a sample offers
  // no graph at all.
  const summary = selectorTarget?.data?.summary;
  const graphOptions =
    selectorTarget?.type === "sample"
      ? isFlowEnabled()
        ? FLOW_GRAPH_OPTIONS
        : []
      : graphOptionsForTable(tableType, summary);
  const tableData = selectorTarget?.data;
  // What New Table's next table holds: values, or summaries (values again each time it opens).
  const [entry, setEntry] = React.useState<Entry>("values");
  const closeNewTable = () => {
    setEntry("values");
    closeSelector();
  };
  // Recently-used analyses (seq 298): read fresh whenever the New Analysis
  // picker opens; the Clear link bumps the version to re-read after emptying.
  const [recentsVersion, setRecentsVersion] = React.useState(0);
  const recentAnalyses = React.useMemo(
    () => (selector?.kind === "new-analysis" && recentsVersion >= 0 ? loadRecentAnalyses() : []),
    [selector?.kind, recentsVersion],
  );
  // A tap on a recent entry opens its wizard — or the not-applicable note
  // when this table's type doesn't offer it.
  const onRecentAnalysis = (entry: RecentAnalysisEntry) => {
    if (selector?.kind !== "new-analysis") return;
    if (!isAnalysisOffered(entry.type, tableType, tableData)) {
      const tableTypeLabel = TABLE_TYPE_OPTIONS.find((o) => o.value === tableType)?.label ?? tableType;
      alert(
        `“${entry.label}” isn't available for this table.`,
        `This analysis isn't offered for a ${tableTypeLabel} table. Run it from a table that supports it.`,
      );
      return;
    }
    if (startAnalysis(selector.tableId, entry.type, selector.forGraph)) return;
    closeSelector();
  };
  // Go to Sheet (seq 240): every sheet in outline order, grouped by section.
  const goToEntries = selector?.kind === "go-to-sheet" ? goToSheetEntries(nodes, rootOrder, childOrder) : [];
  // Go to Linked Sheet (seq 240 remainder, O4): the active sheet's linked
  // sheets, in the order View ▸ Go to Linked Sheet cycles them.
  const linkedIds = activeNode ? linkedSheetIds(activeNode, nodes, childOrder) : [];
  const goToLinkedEntries =
    selector?.kind === "go-to-linked"
      ? linkedIds.map((id) => {
          const entry = goToSheetEntries(nodes, rootOrder, childOrder).find((e) => e.id === id);
          return { value: id, label: entry ? `${entry.section} — ${entry.label}` : (nodes[id]?.name ?? id) };
        })
      : [];
  // Mount-once-then-keep-mounted for the lazy dialogs (see LAZY_DIALOG_KINDS):
  // record each kind as it first opens; `keepMounted` then holds the dialog
  // in the tree after it closes. The `active` argument covers the first open,
  // before the effect records it, so the chunk still loads only on demand.
  const selectorKind = selector?.kind;
  const regenDialogOpen = documentActions.regenDialogOpen;
  const welcomeOpen = documentActions.welcomeOpen;
  const [everOpenedDialogs, setEverOpenedDialogs] = React.useState<ReadonlySet<string>>(() => new Set());
  React.useEffect(() => {
    const active = [
      selectorKind && LAZY_DIALOG_KINDS.has(selectorKind) ? selectorKind : undefined,
      regenDialogOpen ? "regen-graphs" : undefined,
      welcomeOpen ? "welcome" : undefined,
    ].filter((kind): kind is string => kind !== undefined);
    if (active.length === 0) return;
    setEverOpenedDialogs((current) => {
      const missing = active.filter((kind) => !current.has(kind));
      return missing.length > 0 ? new Set([...current, ...missing]) : current;
    });
  }, [selectorKind, regenDialogOpen, welcomeOpen]);
  const keepMounted = (active: boolean, ...kinds: string[]) =>
    active || kinds.some((kind) => everOpenedDialogs.has(kind));

  return (
    <SearchProvider>
      <div className="flex h-full flex-col">
      <div className="flex min-h-0 flex-1">
      {!sidebar && <SidebarToggle className={`fixed top-3 z-10 print:hidden ${hidden.button}`} />}
      <ProjectSidebar workspaceItems={panels.menuFor} />
      <main
        data-pane="sheet"
        className="flex min-w-0 flex-1 flex-col"
        style={{ "--toolbar-inset": sidebar ? "16px" : hidden.inset } as React.CSSProperties}
      >
        {/* TITER-468: the tab bar — one tab per open project, VS Code-style.
            It sits above the save strip, at the very top of the main pane,
            while the sidebar stays full-height beside it. */}
        <TabBar
          onRequestCloseTab={(tabId) => documentActions.closeTab(tabId)}
          onRequestNewTab={() => openTab()}
        />
        {/* Save button (1.7.3): AppShell owns no toolbar of its own — every view
            renders its own Toolbar — so the button lives in a slim strip above
            the workspace, at the same left inset as the toolbars (room for the
            traffic lights when the sidebar is hidden). A fixed overlay would
            sit on top of the views' own toolbar buttons. Same action and
            enablement as File ▸ Save: disabled while the project is clean,
            and it never opens a dialog of its own — an untitled project falls
            through to save()'s own save panel. */}
        <div
          data-tauri-drag-region
          className="flex h-10 shrink-0 items-center gap-2 border-b border-separator pr-3 pl-[var(--toolbar-inset,16px)] print:hidden"
        >
          <Button
            disabled={!isDirty}
            onClick={() => void documentActions.save()}
            title={isMac ? "Save (⌘S)" : "Save (Ctrl+S)"}
            aria-label="Save"
            className="[&_svg]:size-4"
          >
            <FloppyDiskIcon />
            Save
          </Button>
          {/* Linked Sheets (seq 240 remainder, O4): the active sheet's
              linked sheets, as a picker — the button beside Save, next to
              the status bar's Link dropdown that lists the same sheets. */}
          <Button
            disabled={linkedIds.length === 0}
            onClick={() => openSelector({ kind: "go-to-linked" })}
            title="Linked Sheets — jump to a sheet linked to the active one"
            aria-label="Linked Sheets"
          >
            Linked Sheets
          </Button>
          {panels.actions}
        </div>
        <Workspace
          importOffer={pendingImport}
          onConfirmImport={(choices: ImportChoices, insertion: { r: number; c: number } | null) =>
            void confirmImport(choices, insertion)
          }
          onCancelImport={cancelImport}
          onChooseImportFile={() => {
            cancelImport();
            void documentActions.importData();
          }}
        />
      </main>
      {panels.dock}
      </div>

      {/* The in-app terminal dock (2.0.22): the computer's CLI, one shell,
          VS Code style. It mounts on first open and only hides after
          that, so closing it keeps the session — reopening reattaches to
          the same shell. The shell starts in the open project's folder,
          home otherwise. */}
      {(terminal || terminalMounted) && (
        <React.Suspense fallback={null}>
          <TerminalPanel
            open={terminal}
            projectFilePath={documentActions.filePath ?? null}
            height={terminalHeight}
            onHeightChange={(terminalHeight) => setLayout({ terminalHeight })}
            onClose={() => setLayout({ terminal: false })}
          />
        </React.Suspense>
      )}

      {/* The status bar (seq 240 remainder O4): the bottom toolbar with the
          Link button that drops down the sheets linked to the current sheet. */}
      <StatusBar />

        <UniversalModal
          open={selector?.kind === "new-table"}
          title="New Table"
          description="Choose a data table type."
          options={TABLE_TYPE_OPTIONS}
          detail={(type) => <TableDetail type={type} entry={entry} onEntry={setEntry} />}
          onSelect={(type) => {
            createTable(type, summaryOf(type, entry));
            closeNewTable();
          }}
          onClose={closeNewTable}
        />

      <UniversalModal
        open={selector?.kind === "new-analysis"}
        title="New Analysis"
        description="Choose a statistical test."
        header={
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 rounded-md border border-separator bg-surface px-2.5 py-1.5">
              <span className="text-small text-secondary">Not sure which test fits your data?</span>
              <Button
                size="small"
                onClick={() => {
                  if (selector?.kind === "new-analysis") {
                    openSelector({ kind: "test-advisor", tableId: selector.tableId });
                  }
                }}
              >
                Which test should I run?…
              </Button>
            </div>
            {recentAnalyses.length > 0 && (
              <section aria-label="Recently used">
                <p className="text-strong">Recently used</p>
                <ul className="-mx-2 mt-1 flex flex-col gap-0.5">
                  {recentAnalyses.map((entry) => (
                    <li key={entry.type}>
                      <button
                        type="button"
                        className="w-full rounded-md px-2 py-1.5 text-left text-regular outline-none focus:bg-accent focus:text-on-accent"
                        onClick={() => onRecentAnalysis(entry)}
                      >
                        {entry.label}
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="mt-1 flex justify-end">
                  <button
                    type="button"
                    className="text-small text-secondary underline outline-none hover:text-primary focus:text-primary"
                    onClick={() => {
                      clearRecentAnalyses();
                      setRecentsVersion((v) => v + 1);
                    }}
                  >
                    Clear
                  </button>
                </div>
                <div className="mt-3 border-t border-separator" />
              </section>
            )}
          </div>
        }
        options={analysisOptionsForTable(tableType, tableData)}
        onSelect={(type) => {
          // A test with options moves on to its wizard; otherwise the picker is done.
          if (selector?.kind === "new-analysis" && startAnalysis(selector.tableId, type, selector.forGraph)) return;
          closeSelector();
        }}
        onClose={closeSelector}
      />

      <React.Suspense fallback={null}>
        {keepMounted(
          selector?.kind === "analysis-params" || selector?.kind === "edit-analysis-params",
          "analysis-params",
          "edit-analysis-params",
        ) && <AnalysisWizard />}
        {keepMounted(selector?.kind === "re-analysis", "re-analysis") && <ReanalysisDialog />}
        {keepMounted(selector?.kind === "wand", "wand") && <WandDialog />}
        {keepMounted(selector?.kind === "batch-analyze", "batch-analyze") && <BatchAnalyzeDialog />}
        {keepMounted(selector?.kind === "simulate-data", "simulate-data") && <SimulateDataDialog />}
        {keepMounted(selector?.kind === "sample-size-power", "sample-size-power") && <SampleSizePowerDialog />}
        {keepMounted(selector?.kind === "test-advisor", "test-advisor") && <TestAdvisorDialog />}
        {keepMounted(selector?.kind === "script", "script") && (
          <ScriptDialog onSave={() => void documentActions.save()} onSaveAs={(path) => documentActions.saveToPath(path)} />
        )}
        {selector?.kind === "convert-to-nested" && <ConvertToNestedDialog />}
        {selector?.kind === "convert-nested-import" && <ConvertNestedImportDialog />}
        {keepMounted(selector?.kind === "clone-graph", "clone-graph") && <CloneGraphDialog />}
        {selector?.kind === "saved-layouts" && <SavedLayoutsDialog />}
      </React.Suspense>

      {/* The "Project Updated" notice, in-app: the native dialog's window lingered
          on macOS after dismissal, blocking clicks and quitting (Quirk 2). */}
      <Dialog
        open={projectUpdated}
        onClose={dismissProjectUpdated}
        onReturn={dismissProjectUpdated}
        dismissLabel="OK"
        title="Project Updated"
        description="This project was made with an older Titer, or part of it couldn't be read as it was. Titer brought it up to date; save it to keep the update."
      />

      {/* The "Prism File Imported" notice, in-app: the native alert's OK button
          could not dismiss it on macOS (v1.6.0 Mac proof — second native sheet
          on the window right after the askToSave sheet; rfd's sheet path left
          the alert window with a button that ends nothing). Same Quirk-2
          family as "Project Updated" above. When the import carried graphs
          Prism didn't transfer, "Regenerate graphs…" opens the preview that
          rebuilds the auto-created ones (seq 291). */}
      <Dialog
        open={prismImported !== null}
        onClose={dismissPrismImported}
        onReturn={dismissPrismImported}
        dismissLabel="OK"
        title="Prism File Imported"
        description={
          <>
            {prismImported?.map((line, i) => (
              <React.Fragment key={i}>
                {line}
                <br />
              </React.Fragment>
            ))}
          </>
        }
        footer={
          documentActions.regenPlans?.some((p) => p.reconstructible) ? (
            <Button variant="accent" onClick={() => documentActions.openRegenDialog()}>
              Regenerate graphs…
            </Button>
          ) : undefined
        }
      />

      {/* The "Saved as Prism" notice (Mansi P0 #3), in-app for the same
          Quirk-2 reason as "Prism File Imported" above: the write report
          used to be computed and thrown away, so dropped analyses and the
          graphs warning were silent. A manual .prism save shows it; a
          background save (autosave, quit-save) never does. Long reports
          scroll, like the converter's. */}
      <Dialog
        open={prismSavedReport !== null}
        onClose={dismissPrismSavedReport}
        onReturn={dismissPrismSavedReport}
        dismissLabel="OK"
        title="Saved as Prism"
        description="What made it into the .prism file — and what didn't. Anything listed as not written needs re-creating in Prism from the tables."
      >
        <pre className="max-h-64 overflow-auto rounded-md bg-control p-3 text-small whitespace-pre-wrap">
          {prismSavedReport?.join("\n")}
        </pre>
      </Dialog>

      {/* The "Data File Imported" notice, in-app for the same Quirk-2
          reason as "Prism File Imported" above. Shown only when the import
          has something to say (assumptions it made, rows padded, sheets
          skipped); a clean import just opens the table. */}
      <Dialog
        open={dataImported !== null}
        onClose={dismissDataImported}
        onReturn={dismissDataImported}
        dismissLabel="OK"
        title="Data File Imported"
        description={
          <>
            {dataImported?.map((line, i) => (
              <React.Fragment key={i}>
                {line}
                <br />
              </React.Fragment>
            ))}
          </>
        }
      />

      {/* The Import dialog when no table is showing it (seq 429): the grid
          shows it over the live insertion point while a table is active,
          but an empty project, a graph, or the Gallery has no grid — the
          shell shows it instead, with no insertion point, so the import
          creates a new table. */}
      {pendingImport !== null && (activeNode?.type !== "table" || gallery) && (
        <React.Suspense fallback={null}>
          <ImportDialog
            offer={pendingImport}
            insertionPoint={null}
            onConfirm={(choices: ImportChoices, insertion: { r: number; c: number } | null) =>
              void confirmImport(choices, insertion)
            }
            onCancel={cancelImport}
            onChooseFile={() => {
              cancelImport();
              void documentActions.importData();
            }}
          />
        </React.Suspense>
      )}

      {/* The "Linked Data" notice, in-app for the same Quirk-2 reason as
          "Data File Imported" above: the linked sources a project open
          couldn't refresh (moved, deleted, unreadable), and the links that
          update by hand. The values stay as they were saved; use Edit ▸
          Update Linked Data to try again once the file is back. */}
      <Dialog
        open={linkedNotice !== null}
        onClose={dismissLinkedNotice}
        onReturn={dismissLinkedNotice}
        dismissLabel="OK"
        title="Linked Data"
        description={
          <>
            {linkedNotice?.map((line, i) => (
              <React.Fragment key={i}>
                {line}
                <br />
              </React.Fragment>
            ))}
          </>
        }
      />
      {/* The "Project Merged" notice (File ▸ Merge, seq 180), in-app for
          the same Quirk-2 reason as "Prism File Imported" above. */}
      <Dialog
        open={projectMerged !== null}
        onClose={dismissProjectMerged}
        onReturn={dismissProjectMerged}
        dismissLabel="OK"
        title="Project Merged"
        description={
          <>
            {projectMerged?.map((line, i) => (
              <React.Fragment key={i}>
                {line}
                <br />
              </React.Fragment>
            ))}
          </>
        }
      />

      <React.Suspense fallback={null}>
        {keepMounted(regenDialogOpen, "regen-graphs") && (
          <RegenerateGraphsDialog
            open={regenDialogOpen}
            onCancel={documentActions.dismissRegenDialog}
            onDone={documentActions.consumeRegenPlans}
          />
        )}
        {keepMounted(selector?.kind === "converter", "converter") && (
          <ConverterDialog onOpenRegenerate={() => documentActions.openRegenDialog()} />
        )}
        {keepMounted(selector?.kind === "export-all-graphs", "export-all-graphs") && <ExportAllDialog />}
        {keepMounted(selector?.kind === "export-all-data", "export-all-data") && <ExportAllDataDialog />}
        {keepMounted(selector?.kind === "export-table-data", "export-table-data") && <TableDataExportDialog />}
        {keepMounted(selector?.kind === "project-diff", "project-diff") && <ProjectDiffDialog />}
        {keepMounted(selector?.kind === "plate-import", "plate-import") && (
          <PlateImportDialog
            open={selector?.kind === "plate-import"}
            onClose={closeSelector}
            onImport={(result) => {
              createTableWithData(result.tableType, result.data, "Microplate import");
              closeSelector();
            }}
          />
        )}
        {keepMounted(selector?.kind === "export-preflight", "export-preflight") && (
          <ExportPreflightDialog open={selector?.kind === "export-preflight"} onClose={closeSelector} />
        )}
        {keepMounted(selector?.kind === "lab-workbench", "lab-workbench") && (
          <LabWorkbenchDialog
            open={selector?.kind === "lab-workbench"}
            onClose={closeSelector}
            onCreateTable={(table, name) => {
              createTableWithData("column", table, name);
              closeSelector();
            }}
          />
        )}
        {keepMounted(
          selector?.kind === "r-script-export" ||
            selector?.kind === "ro-crate" ||
            selector?.kind === "redacted-diag" ||
            selector?.kind === "office-relink",
          "r-script-export",
          "ro-crate",
          "redacted-diag",
          "office-relink",
        ) && <AppStateDialogs />}
        {keepMounted(selector?.kind === "ai-connections", "ai-connections") && <AiConnectionsDialog />}
        {keepMounted(selector?.kind === "marketplace", "marketplace") && <MarketplaceDialog />}
        {keepMounted(selector?.kind === "plugin-panel", "plugin-panel") && <PluginPanelDialog />}
        {keepMounted(selector?.kind === "preferences", "preferences") && <PreferencesDialog />}
      </React.Suspense>

      <FeedbackConsentDialog />

      <TelemetryConsentDialog />

      <SendFeedbackDialog />

      <CrashReportDialog />

      <WhatsNewDialog />

      <React.Suspense fallback={null}>
        {documentActions.guideOpen && (
          <StartupGuideDialog open={documentActions.guideOpen} onClose={documentActions.closeGuide} />
        )}
        {selector?.kind === "save-prompt" && (
          <SavePromptDialog onChoose={(choice, remember) => documentActions.resolveSavePrompt(choice, remember)} />
        )}
        {selector?.kind === "save-template" && (
          <TemplateDialog
            defaultName={documentActions.title}
            onSave={(kind, info) => void documentActions.saveTemplate(kind, info)}
          />
        )}
        {selector?.kind === "rename-project" && (
          <RenameDialog
            defaultName={documentActions.filePath ? fileName(documentActions.filePath) : documentActions.title}
            onRename={(name) => void documentActions.renameProject(name)}
          />
        )}
        {selector?.kind === "conflict" && documentActions.conflict !== null && (
          <ConflictDialog
            conflict={documentActions.conflict}
            onChoose={(choice) => void documentActions.resolveConflict(choice)}
          />
        )}
        {documentActions.backupRecovery !== null && (
          <BackupRecoveryDialog
            recovery={documentActions.backupRecovery}
            onChoose={(choice) => void documentActions.resolveBackupRecovery(choice)}
          />
        )}
      </React.Suspense>

      {/* The Welcome dialog (seq 167): the gallery + Graph Portfolio + recents
          on a fresh window (use-document decides when it auto-shows); File ▸
          Welcome… opens it on demand. A shared template (seq 167 remainder, M6)
          opens as a new untitled project, like any .pzt. */}
      <React.Suspense fallback={null}>
        {keepMounted(welcomeOpen, "welcome") && (
          <WelcomeDialog
            open={welcomeOpen}
            onClose={documentActions.closeWelcome}
            onApplyTemplate={(templateId) => documentActions.applyTemplate(templateId)}
            recents={documentActions.recents}
            onOpenRecent={(entry) =>
              entry.kind === "local" && !isFcsFile(entry.path) && !isWspFile(entry.path)
                ? openProjectsOrSay([entry.path], (gone) =>
                    documentActions.forgetRecent({ kind: "local", path: gone }),
                  )
                : documentActions.openRemoteEntry(entry)
            }
            openGraphs={listClonableGraphs({ nodes, rootOrder, childOrder })}
            onCloneGraph={(source, options) => void documentActions.cloneGraphFrom(source, options)}
            onListRecentGraphs={(path) => documentActions.listRecentGraphs(path)}
            onOpenSharedTemplate={(path) => openProjectsOrSay([path])}
            onOpenGuide={() => documentActions.openGuide()}
          />
        )}
      </React.Suspense>

      {/* A template's instructions on open (plan 38): Prism's popup, in-app
          — the native dialog's window lingered on macOS after dismissal
          (Quirk 2). The template opens untitled, so saving it asks for a name
          and the template file itself is never overwritten. */}
      <Dialog
        open={templateNotice !== null}
        onClose={dismissTemplateNotice}
        onReturn={dismissTemplateNotice}
        dismissLabel="OK"
        title={templateNotice?.name ?? "Template"}
        description={
          <>
            {templateNotice?.instructions ?? templateNotice?.description}
            <br />
            <br />
            This template opens as a new, unsaved project — saving it asks where to put it, and the template file itself is never changed.
          </>
        }
      />

      <React.Suspense fallback={null}>
        {keepMounted(selector?.kind === "remote-picker", "remote-picker") && (
          <RemotePickerDialog onPick={(handle) => documentActions.openRemoteHandle(handle)} onClose={closeSelector} />
        )}
        {keepMounted(selector?.kind === "cloud-settings", "cloud-settings") && (
          <CloudSettingsDialog onClose={closeSelector} />
        )}
        {shortcutsOpen && (
          <KeyboardShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
        )}
        {citeOpen && (
          <CiteDialog open={citeOpen} onClose={() => setCiteOpen(false)} />
        )}
      </React.Suspense>

      {/* Offline: the open document stays editable from its cache copy — a
          failed save never discards it. "Try Again" re-saves from the
          current project; "Save a Local Copy" saves to disk instead. */}
      <Dialog
        open={documentActions.offlineNotice !== null}
        onClose={() => void documentActions.resolveOfflineNotice("dismiss")}
        title={documentActions.offlineNotice?.mode === "open" ? "You're offline" : "Couldn't save — you're offline"}
        description={
          documentActions.offlineNotice?.mode === "open"
            ? documentActions.offlineNotice?.legacyCache
              ? "You're editing the copy saved on this computer. This copy is from before version tracking, so the next save will check with you before overwriting the cloud copy."
              : "You're editing the copy saved on this computer. Your changes will upload when you reconnect."
            : "The save didn't reach the cloud — you're offline. Your edits are still here."
        }
        footer={
          <>
            {documentActions.offlineNotice?.mode === "save" && (
              <Button variant="accent" onClick={() => void documentActions.resolveOfflineNotice("retry")}>
                Try Again
              </Button>
            )}
            <Button onClick={() => void documentActions.resolveOfflineNotice("local-copy")}>Save a Local Copy</Button>
          </>
        }
      />

      <UniversalModal
        open={selector?.kind === "new-graph"}
        title="New Graph"
        description="Choose a graph type."
        options={graphOptions}
        onSelect={(type) => {
          if (selector?.kind === "new-graph") createGraph(selector.tableId, type);
          closeSelector();
        }}
        onClose={closeSelector}
      />

      {/* Go to Sheet (seq 240, View ▸ Go to Sheet…): every sheet in
          outline order, grouped by section. */}
      <UniversalModal
        open={selector?.kind === "go-to-sheet"}
        title="Go to Sheet"
        description="Jump to a sheet in this project."
        options={goToEntries.map((e) => ({ value: e.id, label: `${e.section} — ${e.label}` }))}
        onSelect={(id) => {
          setActiveNode(id);
          closeSelector();
        }}
        onClose={closeSelector}
      />

      {/* Go to Linked Sheet (seq 240 remainder, O4): the active sheet's
          linked sheets — the same list View ▸ Go to Linked Sheet cycles. */}
      <UniversalModal
        open={selector?.kind === "go-to-linked"}
        title="Linked Sheets"
        description="Jump to a sheet linked to the active one."
        options={goToLinkedEntries}
        onSelect={(id) => {
          setActiveNode(id);
          closeSelector();
        }}
        onClose={closeSelector}
      />
      </div>
    </SearchProvider>
  );
}
