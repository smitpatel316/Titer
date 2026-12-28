// The native menu bar of a project window, set by the window in front (the bar is
// the app's, not a window's) and set again when what it shows changes (active table
// type, selection, unsaved state, recent files, theme) or another window comes to
// the front. Its project-free parts are in menus.ts.
import { WIZARDS } from "./views/analyses/wizards";
import { changeParamsTargets } from "./views/analyses/change-params";
import * as React from "react";
import { alert, closeAll, isMac, isNative, newProject, onFocusChange, printDocument, setTheme, type Theme } from "./native";
import { THEME_CHANGED_EVENT, THEME_KEY, loadTheme } from "./lib/theme";
import { projectItems, separator as sep, setMenuBar } from "./menus";
import { adjacentProjectTab, useProjectStore } from "./store/use-project-store";
import { useLayout } from "./store/use-layout";
import { useDrawingSelection } from "./store/drawing-selection";
import { openSelectedTextDialog, useSelectedText } from "./store/selected-text";
import { zoomActualSize, zoomFitNode, zoomInNode, zoomOutNode } from "./store/use-zoom";
import { insertPictureObject, newDrawingObject } from "./components/drawing-objects";
import { removeWithConfirm, type DocumentActions } from "./store/use-document";
import { NODE_NAMES, type DrawingObjectKind, type GraphType, type NodeType } from "./store/types";
import { TABLE_TYPE_OPTIONS } from "./views/tables";
import { nestedImportShape } from "./views/tables/table-data";
import { TABLE_DATA_EXPORT_FORMATS } from "./views/tables/table-data-export";
import { analysisOptionsForTable, analysisOptionsKey } from "./views/analyses";
import { pluginHasQuestions } from "./views/analyses/plugin-wizard";
import { FLOW_GRAPH_OPTIONS, graphOptions } from "./views/graphs";
import { isFlowEnabled, subscribeFlowEnabled } from "./flow/feature-flag";
import { useStartAnalysis } from "./views/analyses/use-analysis-launcher";
import { SECTIONS } from "./views/graphs/format-panel";
import {
  linkedSheetIds,
  nextSheetId,
  pingPongTarget,
  sectionFirstSheetId,
  type GoToSheetEntry,
} from "./lib/sheet-navigation";
import { canRevertToSaved } from "./lib/revert";
import { copyTextToClipboard } from "./lib/clipboard-text";
import { formatProjectReportMarkdown } from "./lib/project-report";
import { exportProvenanceWithPanel } from "./lib/repro-export";
import { applyResimulation, simulateTableData } from "./stats/simulation/simulate";

/** Text-editing commands go to a focused text field natively, everything else to the
 *  table grid (whose idle input, marked `data-grid-idle`, doesn't count as a text field).
 *  Undo and Redo go to the field being typed in, else to the project (the store). */
export type EditCommand =
  | "delete"
  | "select-all"
  | "select-row"
  | "select-column"
  | "fill-down"
  | "exclude"
  | "find"
  | "find-next"
  | "find-previous"
  | "paste-special"
  | "paste-transpose"
  | "paste-transposed"
  | "paste-link"
  | "refresh-link"
  | "break-link";
const TEXT_COMMANDS: EditCommand[] = ["delete", "select-all"];

/** Where the keyboard is: a text field, the data grid, or elsewhere. */
function focusKind(): "text" | "grid" | null {
  const el = document.activeElement;
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return null;
  return el.hasAttribute("data-grid-idle") ? "grid" : "text";
}

function edit(command: EditCommand) {
  if (focusKind() === "text" && TEXT_COMMANDS.includes(command)) {
    document.execCommand(command === "select-all" ? "selectAll" : command);
  } else {
    window.dispatchEvent(new CustomEvent<EditCommand>("titer:edit", { detail: command }));
  }
}

// Edit ▸ Special Characters: superscripts and subscripts are Unicode's own characters
// (mm³, CO₂), so they read the same everywhere (grid, menus, graphs, files); a character
// without one stays as it is.
const SUPERSCRIPTS = pairs(
  "0123456789+-−=()abcdefghijklmnoprstuvwxyzABDEGHIJKLMNOPRTUVW",
  "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻᴬᴮᴰᴱᴳᴴᴵᴶᴷᴸᴹᴺᴼᴾᴿᵀᵁⱽᵂ",
);
const SUBSCRIPTS = pairs("0123456789+-−=()aehijklmnoprstuvx", "₀₁₂₃₄₅₆₇₈₉₊₋₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ");
function pairs(from: string, to: string): Record<string, string> {
  const into = [...to];
  return Object.fromEntries([...from].map((c, i) => [c, into[i]]));
}
// The Greek letters science writes most, then its symbols (µ, the micro sign units take),
// each with its name.
// prettier-ignore
const GREEK = [
  ["α", "Alpha"], ["β", "Beta"], ["γ", "Gamma"], ["δ", "Delta"], ["ε", "Epsilon"], ["η", "Eta"],
  ["θ", "Theta"], ["κ", "Kappa"], ["λ", "Lambda"], ["π", "Pi"], ["ρ", "Rho"], ["σ", "Sigma"],
  ["τ", "Tau"], ["φ", "Phi"], ["χ", "Chi"], ["ψ", "Psi"], ["ω", "Omega"],
  null, ["Δ", "Capital Delta"], ["Σ", "Capital Sigma"], ["Ω", "Capital Omega"],
] as const;
// prettier-ignore
const SYMBOLS = [
  ["µ", "Micro"], ["±", "Plus or Minus"], ["×", "Times"], ["°", "Degree"],
  ["≤", "Less Than or Equal To"], ["≥", "Greater Than or Equal To"],
] as const;

/** The text field typed in (a grid cell too: its idle field starts typing), if any. */
const textField = () => {
  const el = document.activeElement;
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el : null;
};
/** Types `text` in the text field, as the keyboard would (its Undo, its edit). */
const insert = (text: string) => textField() && document.execCommand("insertText", false, text);
/** A menu line typing character `c`, named. */
const character = ([c, name]: readonly [string, string]) => ({ text: `${c}\t${name}`, action: () => insert(c) });
/** The selected characters as superscripts or subscripts, selected still. */
function retype(map: Record<string, string>) {
  const field = textField();
  const [from, to] = [field?.selectionStart ?? 0, field?.selectionEnd ?? 0];
  if (!field || from === to) return;
  const text = [...field.value.slice(from, to)].map((c) => map[c] ?? c).join("");
  document.execCommand("insertText", false, text);
  field.setSelectionRange(from, from + text.length);
}

export function useAppMenu(doc: DocumentActions) {
  const store = useProjectStore();
  const startAnalysis = useStartAnalysis();
  const drawingSelection = useDrawingSelection();
  // The text element selected on the canvas (2.0.20 F13): the Graph and
  // Figure menus' Selected Text… items read it to enable themselves.
  const selectedText = useSelectedText();
  const { sidebar, inspector, panel, inspectorHere, settingsHere, gallery, terminal, setLayout, setOpenSections, setFoldedTables } =
    useLayout();
  // What the right panel shows, if shown: the note, the settings where there are some, or the AI Chat panel (seq 462).
  const shown = !inspector ? null : panel === "ai-chat" ? "ai-chat" : panel === "settings" && settingsHere ? "settings" : "notes";
  const panelItem = (view: "notes" | "settings" | "ai-chat", label: string, accelerator: string, enabled: boolean) => ({
    text: `${shown === view ? "Hide" : "Show"} ${label}`,
    accelerator,
    enabled,
    action: () => setLayout(shown === view ? { inspector: false } : { inspector: true, panel: view }),
  });
  const [theme, setThemeState] = React.useState(loadTheme);

  // Menu actions run long after the menu was built: read everything through this ref.
  const latest = React.useRef({ store, doc, startAnalysis });
  React.useEffect(() => {
    latest.current = { store, doc, startAnalysis };
  });

  React.useEffect(() => {
    setTheme(theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Not kept: the next launch follows the system.
    }
  }, [theme]);

  // The theme the Preferences dialog set (seq 225) re-reads at once, not
  // only when the window comes to the front.
  React.useEffect(() => {
    const onChanged = () => setThemeState(loadTheme());
    window.addEventListener(THEME_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(THEME_CHANGED_EVENT, onChanged);
  }, []);

  // Only the window in front sets the menu; it reads the theme again, which another window may have changed.
  const [focused, setFocused] = React.useState(false);
  React.useEffect(
    () =>
      onFocusChange((focus) => {
        setFocused(focus);
        if (focus) setThemeState(loadTheme());
      }),
    [],
  );

  const { activeTableId, activeNodeId, activeNode, isDirty, filePath, nodes, rootOrder, childOrder, recentNodeIds, undoName, redoName } =
    store;
  const canCycleTabs = store.tabs.length > 1;
  const cycleTab = (direction: "next" | "previous") => {
    const current = latest.current.store;
    const id = adjacentProjectTab(current.getTabEntries(), direction);
    if (id) current.activateTab(id);
  };

  // A text field being typed in has its own Undo, so the menu follows the focus.
  const [typing, setTyping] = React.useState(false);
  // Sweep 159: Cmd/Ctrl+B is note-bold only in a note field (the
  // textareas noteFormatKeyDown serves: the Inspector's "Notes" and
  // a floating note's "Note text"), not in every text field — track
  // that focus specifically, so the sidebar accelerator survives
  // typing anywhere else, as the shortcuts catalog describes.
  const [noteTyping, setNoteTyping] = React.useState(false);
  // Sweep 160: the sidebar tree's folder cursor, while the tree itself
  // holds focus (it publishes data-focused-folder-id). The menu
  // rebuilds when it changes, so Cmd/Ctrl+Backspace can live on a
  // dedicated Delete Folder item exactly while the cursor is on a
  // folder — a shared Delete Sheet action cannot tell a mouse click
  // from the accelerator, and used to delete the folder for both.
  const [folderCursorId, setFolderCursorId] = React.useState<string | null>(null);
  React.useEffect(() => {
    const readFolderCursor = () => {
      const el = document.activeElement;
      const id = el instanceof HTMLElement ? (el.dataset.focusedFolderId ?? null) : null;
      setFolderCursorId((prev) => (prev === id ? prev : id));
    };
    const update = () =>
      setTimeout(() => {
        setTyping(focusKind() === "text");
        const el = document.activeElement;
        setNoteTyping(
          el instanceof HTMLTextAreaElement &&
            (el.getAttribute("aria-label") === "Notes" ||
              el.getAttribute("aria-label") === "Note text"),
        );
        readFolderCursor();
      });
    readFolderCursor();
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);
    // Arrow keys move the cursor within the focused tree without a
    // focus change; the published attribute is the signal.
    const observer = new MutationObserver(readFolderCursor);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["data-focused-folder-id"],
      subtree: true,
    });
    return () => {
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
      observer.disconnect();
    };
  }, []);
  const tableType = activeTableId ? nodes[activeTableId]?.tableType : undefined;
  const summary = activeTableId ? nodes[activeTableId]?.data?.summary : undefined;
  const hasTable = activeTableId !== null;
  // FlowJo (seq 450): the flow toggle, read live — the menu rebuilds when
  // it flips (it subscribes, so a Preferences toggle reaches the bar).
  const flowOn = React.useSyncExternalStore(subscribeFlowEnabled, isFlowEnabled, isFlowEnabled);
  // The sample the Graph menu would plot: the active sample itself, or a
  // flow graph's parent sample.
  const activeSampleId =
    activeNode?.type === "sample"
      ? activeNode.id
      : activeNode?.type === "graph" && activeNode.parentId && nodes[activeNode.parentId]?.type === "sample"
        ? activeNode.parentId
        : null;
  // A frozen table takes no data edits (seq 165): the Edit menu's mutating
  // items go quiet while it is frozen, and the Freeze item below flips it.
  const activeTableFrozen = activeTableId ? Boolean(nodes[activeTableId]?.frozen) : false;
  // Convert Imported Nested Table (seq 305): the active Column table's
  // columns are the .prism importer's "Group_1" flattening of a Prism
  // nested table. Data-dependent, like the Analysis items — analysisKey
  // (below) changes with the table data, and this boolean rides the same
  // effect deps, so the native menu never goes stale (BUG-REPORT #16).
  const activeTableData = activeTableId ? nodes[activeTableId]?.data : undefined;
  const isNestedImport =
    hasTable &&
    tableType === "column" &&
    activeTableData !== undefined &&
    !("error" in nestedImportShape(activeTableData.columns));
  // Linked paste (Prism 11, seq 168): Update and Break act on the active table's link.
  const hasLink = activeTableId ? Boolean(nodes[activeTableId]?.data?.linkedPaste) : false;
  // Wand needs an example: another table with ≥ 1 analysis or graph child.
  const wandAvailable = Object.values(nodes).some(
    (n) =>
      n.type === "table" &&
      n.id !== activeTableId &&
      Object.values(nodes).some(
        (c) => c.parentId === n.id && (c.type === "analysis" || c.type === "graph"),
      ),
  );
  const tableCount = Object.values(nodes).filter((n) => n.type === "table").length;
  // The data-dependent Analysis items (three-way ANOVA, nested t-test/ANOVA)
  // change with the table data, not with any other dep below — without this
  // key the native menu goes stale once isDirty is true and consecutive edits
  // share an undoName (BUG-REPORT #16).
  const analysisKey = analysisOptionsKey(
    tableType,
    activeTableId ? nodes[activeTableId]?.data : undefined,
  );

  // A graph's Format panel shown, whose sections the View menu folds.
  const formatShown = activeNode?.type === "graph" && shown === "settings";

  // The drawing objects selected on the active sheet, for the Arrange menu.
  const selectedObjects =
    activeNode && drawingSelection.nodeId === activeNode.id
      ? (activeNode.drawingObjects ?? []).filter((o) => drawingSelection.ids.includes(o.id))
      : [];
  const canArrange = selectedObjects.length > 0;
  // Edit ▸ Copy/Paste transfer the selected drawing objects when this
  // sheet owns a drawing selection (Low#326); otherwise the native
  // items stand (the grid handles their DOM events).
  const drawingTransfer = Boolean(
    !typing &&
      activeNode &&
      drawingSelection.nodeId === activeNode.id &&
      (activeNode.type === "graph" || activeNode.type === "figure"),
  );
  const canGroup = selectedObjects.length >= 2;
  const canUngroup = selectedObjects.some((o) => o.groupId);
  // Align/distribute/lock (seq 419): locked objects never move, so the
  // gates count the movable selection align/distribute would act on.
  const movableSelected = selectedObjects.filter((o) => !o.locked);
  const canAlign = movableSelected.length >= 2;
  const canDistribute = movableSelected.length >= 3;
  const canUnlock = selectedObjects.some((o) => o.locked);

  /** Insert Text / Picture / Drawing (seq 238) on a graph or figure sheet. */
  const insertDrawingMenu = (kind: "graph" | "figure") => ({
    text: "Insert",
    enabled: activeNode?.type === kind,
    items: (
      [
        ["text", "Text Box"],
        ["rect", "Rectangle"],
        ["ellipse", "Ellipse"],
        ["line", "Line"],
        ["arrow", "Arrow"],
      ] as [DrawingObjectKind, string][]
    )
      .map(([objectKind, label]) => ({
        text: label,
        action: () => {
          const { activeNode: current, addDrawingObject } = latest.current.store;
          if (current?.type === kind)
            addDrawingObject(current.id, newDrawingObject(objectKind, current.drawingObjects ?? []));
        },
      }))
      .concat([
        {
          text: "Picture…",
          action: () => {
            const { activeNode: current, addDrawingObject } = latest.current.store;
            if (current?.type === kind)
              insertPictureObject(current.id, current.drawingObjects ?? [], addDrawingObject);
          },
        },
      ]),
  });

  /** Freeze / Unfreeze (seq 237) for the active graph or figure. */
  const freezeMenuItem = (kind: "graph" | "figure") => {
    const label = kind === "graph" ? "Graph" : "Figure";
    return {
      text: activeNode?.type === kind && activeNode.frozen ? `Unfreeze ${label}` : `Freeze ${label}`,
      enabled: activeNode?.type === kind,
      action: () => {
        const { activeNode: current, setGraphFrozen } = latest.current.store;
        if (current?.type === kind) setGraphFrozen(current.id, kind, !current.frozen);
      },
    };
  };

  /** The active sheet's zoom, for View ▸ Zoom (seq 239). */
  const zoomAction = (fn: (id: string) => void) => () => {
    const id = latest.current.store.activeNodeId;
    if (id) fn(id);
  };
  // Keyboard navigation (seq 240): the sheets linked to the active one,
  // and the sheet Previous Sheet walks back to.
  const linkedIds = activeNode ? linkedSheetIds(activeNode, nodes, childOrder) : [];
  const previousId = activeNodeId ? pingPongTarget(recentNodeIds, activeNodeId) : null;
  // Seq 240 remainder (H4/H5): the sheet Next Sheet walks forward to, and
  // the first sheet of each section for Go to Section.
  const nextId = nextSheetId(nodes, rootOrder, childOrder, activeNodeId);
  const sectionFirst: Record<GoToSheetEntry["section"], string | null> = {
    Data: sectionFirstSheetId("Data", nodes, rootOrder, childOrder),
    Results: sectionFirstSheetId("Results", nodes, rootOrder, childOrder),
    Graphs: sectionFirstSheetId("Graphs", nodes, rootOrder, childOrder),
    Layouts: sectionFirstSheetId("Layouts", nodes, rootOrder, childOrder),
    Info: sectionFirstSheetId("Info", nodes, rootOrder, childOrder),
    // Samples (seq 441 flow samples) is a sixth section: the map is a
    // full Record over the section union, so it must carry it even though
    // the Go to Section submenu below lists only the five classic ones.
    Samples: sectionFirstSheetId("Samples", nodes, rootOrder, childOrder),
  };
  // Change Parameters targets (seq 373 + F12): the active analysis itself,
  // or the analyses plotted on the active graph. The dep key below tracks
  // their identities and frozen states, so the menu rebuilds when a plotted
  // analysis freezes (Round 2 Issue 65's lesson: a stale enabled state).
  const changeTargets = changeParamsTargets(nodes, activeNode);
  const changeTargetsKey = changeTargets
    .map((t) => `${t.nodeId}:${nodes[t.nodeId]?.frozen ? 1 : 0}`)
    .join(",");
  // Re-run simulation (seq 243): the simulated table behind the active
  // graph — or the active table itself, when it is the simulated one.
  const simTableId =
    activeNode?.type === "graph" ? activeNode.parentId : activeNode?.type === "table" ? activeNode.id : null;
  const simSpec = simTableId ? nodes[simTableId]?.data?.simulation : undefined;
  const simSpecPresent = Boolean(simSpec);
  const selectedTextKind = selectedText.selection?.kind;
  const selectedTextNodeId = selectedText.selection?.nodeId;
  const menuSnapRef = React.useRef({
    activeNode,
    changeTargets,
    freezeMenuItem,
    insertDrawingMenu,
    nodes,
    panelItem,
    sectionFirst,
    selectedText,
  });
  menuSnapRef.current = {
    activeNode,
    changeTargets,
    freezeMenuItem,
    insertDrawingMenu,
    nodes,
    panelItem,
    sectionFirst,
    selectedText,
  };

  React.useEffect(() => {
    // Only a native window waits for focus (one shared app menu, set by
    // the window in front). A web build has no focus events —
    // onFocusChange is a no-op there, so `focused` would stay false
    // forever and the seq-780 fallback bar would never install (Low#226).
    if (isNative && !focused) return;
    const {
      activeNode,
      changeTargets,
      freezeMenuItem,
      insertDrawingMenu,
      nodes,
      panelItem,
      sectionFirst,
      selectedText,
    } = menuSnapRef.current;
    const run = (fn: (l: typeof latest.current, tableId: string) => void) => () => {
      const tableId = latest.current.store.activeTableId;
      if (tableId) fn(latest.current, tableId);
    };

    // Re-simulate the active graph's table with the next seed (seq 243):
    // a fresh draw of the same spec, titles and X column kept.
    const resimulate = async () => {
      const s = latest.current.store;
      const node = s.activeNode;
      const tableId = node?.type === "graph" ? node.parentId : node?.type === "table" ? node.id : null;
      const table = tableId ? s.nodes[tableId] : undefined;
      const oldData = table?.data;
      const spec = oldData?.simulation;
      if (!tableId || !oldData || !spec) return;
      try {
        const fresh = await simulateTableData({ ...spec, seed: spec.seed + 1 });
        s.updateTable(tableId, applyResimulation(oldData, fresh), "Simulate Again");
      } catch {
        // No error surface from a menu: a failed draw leaves the table as it was.
      }
    };

    // Each menu duplicates what it makes, the item selected when it is of its kind: a table
    // alone, or with its analyses and graphs.
    const duplicateItem = (type: NodeType) => {
      const enabled = activeNode?.type === type;
      const duplicate = (withChildren: boolean) => () => {
        const { activeNode, duplicateNode } = latest.current.store;
        if (activeNode?.type === type) duplicateNode(activeNode.id, withChildren);
      };
      return type === "table"
        ? {
            text: `Duplicate ${NODE_NAMES.table}`,
            enabled,
            items: [
              { text: "Table Only", action: duplicate(false) },
              { text: "Table, Analyses and Graphs", action: duplicate(true) },
            ],
          }
        : { text: `Duplicate ${NODE_NAMES[type]}`, enabled, action: duplicate(false) };
    };

    // Each menu deletes what it makes: the item selected, when it is of its kind (the last
    // table stays, so a project is never empty). ⌘⌫ goes to the one that can — unless the
    // sidebar folder cursor holds it (deleteFolderItem below, sweep 160): this item always
    // deletes the sheet its label names, however it was chosen.
    const deleteItem = (type: NodeType) => {
      const enabled = activeNode?.type === type && (type !== "table" || tableCount > 1);
      return {
        text: `Delete ${NODE_NAMES[type]}…`,
        // Sweep 160: no accelerator while disabled (the sole table) or
        // while the folder cursor holds ⌘⌫. In the grid the keydown
        // still clears the selected cells without the menu.
        ...(enabled && !folderCursorId ? { accelerator: "CmdOrCtrl+Backspace" } : {}),
        enabled,
        action: () => {
          // In the grid ⌘⌫ clears the selected cells; it never deletes the table from there.
          const focus = focusKind();
          if (focus === "grid") edit("delete");
          if (focus) return;
          // Sweep 160: the live folder cursor differs from the one this
          // menu was built for — the rebuild that moves ⌘⌫ to Delete
          // Folder is still in flight, so this invocation cannot be
          // told apart from the accelerator. Drop it rather than
          // delete the wrong thing; the next press lands correctly.
          const active = document.activeElement;
          const liveFolderId =
            active instanceof HTMLElement ? (active.dataset.focusedFolderId ?? null) : null;
          if (liveFolderId !== folderCursorId) return;
          const { activeNode, removeNode, nodes } = latest.current.store;
          if (
            activeNode?.type === type &&
            (type !== "table" ||
              Object.values(nodes).filter((n) => n.type === "table").length > 1)
          )
            void removeWithConfirm(
              activeNode,
              removeNode,
              type === "table" &&
                Object.values(nodes).some((n) => n.parentId === activeNode.id && n.type === "analysis")
                ? "Its analyses will be kept as orphaned results and its graphs will be deleted. You can undo this."
                : undefined,
            );
        },
      };
    };

    // Sweep 160: folder deletion has its own item, carrying
    // Cmd/Ctrl+Backspace only while the sidebar tree is focused on a
    // folder row. The sidebar handles the routed event (it owns the
    // cursor and the announcement); its keydown fallback still covers
    // the no-menu path, unchanged. Confirmation is as before: none,
    // as in the folder's context menu.
    const deleteFolderItem = {
      text: "Delete Folder",
      ...(folderCursorId ? { accelerator: "CmdOrCtrl+Backspace" } : {}),
      enabled: folderCursorId !== null,
      action: () => {
        const active = document.activeElement;
        const liveFolderId =
          active instanceof HTMLElement ? (active.dataset.focusedFolderId ?? null) : null;
        // Stale menu (cursor moved, rebuild in flight): drop, as above.
        if (!folderCursorId || liveFolderId !== folderCursorId) return;
        window.dispatchEvent(
          new CustomEvent("titer:delete-focused-folder", { detail: { folderId: folderCursorId } }),
        );
      },
    };

    const themeItem = (value: Theme, text: string) => ({
      text,
      checked: theme === value,
      action: () => setThemeState(value),
    });

    void setMenuBar([
      {
        text: "File",
        items: [
          ...projectItems(
            doc.recents,
            (entry) => latest.current.doc.forgetRecent(entry),
            () => latest.current.doc.clearRecents(),
            (entry) => latest.current.doc.openRemoteEntry(entry),
            // TITER-468: New Project opens a tab in this window; Close Tab
            // asks about the active tab's unsaved changes first. Seq 167
            // B1: New Project routes through Welcome, so the tab opens
            // with the Welcome dialog over it.
            {
              openTab: () => latest.current.store.openTab(),
              closeActiveTab: () => void latest.current.doc.closeTab(latest.current.store.activeTabId),
              openWelcome: () => latest.current.doc.openWelcome(),
            },
          ),
          { text: "Next Tab", accelerator: "Ctrl+Tab", enabled: canCycleTabs, action: () => cycleTab("next") },
          { text: "Previous Tab", accelerator: "Ctrl+Shift+Tab", enabled: canCycleTabs, action: () => cycleTab("previous") },
          // TITER-468: Cmd+N opens a tab now — a second window comes
          // from here instead.
          { text: "New Window", action: () => void newProject() },
          // The Welcome dialog (seq 167): the template gallery + Graph
          // Portfolio + recents. It auto-shows on a fresh first window; this
          // opens it on demand (also the only way back after "don't show").
          { text: "Welcome…", action: () => latest.current.doc.openWelcome() },
          { text: "Open from Cloud…", action: () => latest.current.doc.openRemotePicker() },
          {
            text: "Connected Storage…",
            action: () => latest.current.store.openSelector({ kind: "cloud-settings" }),
          },
          { text: "Import Prism File…", action: () => void latest.current.doc.importPrism() },
          { text: "Import Data File…", action: () => void latest.current.doc.importData() },
          { text: "Import FCS File…", action: () => void latest.current.doc.importFcs() },
          {
            text: "Import Microplate with Plate Map…",
            action: () => latest.current.store.openSelector({ kind: "plate-import" }),
          },
          { text: "Import FlowJo Workspace…", action: () => void latest.current.doc.importWsp() },
          { text: "Update Graphs in Word/PowerPoint…", action: () => void latest.current.doc.updateOfficeGraphs() },
          {
            // 2.30.0: inspect first, update only the graphs picked.
            text: "Inspect Word/PowerPoint Graphs…",
            action: () => latest.current.store.openSelector({ kind: "office-relink" }),
          },
          { text: "Merge…", action: () => void latest.current.doc.mergeProject() },
          {
            // Sweep 173 B1: diff against another .hlx sheet by sheet
            // and selectively merge the chosen changes (one undo step).
            text: "Compare with Project File…",
            action: () => latest.current.store.openSelector({ kind: "project-diff" }),
          },
          {
            text: "Convert…",
            action: () => latest.current.store.openSelector({ kind: "converter" }),
          },
          {
            text: "Run Script…",
            action: () => latest.current.store.openSelector({ kind: "script" }),
          },
          sep,
          { text: "Save", accelerator: "CmdOrCtrl+S", enabled: isDirty, action: () => latest.current.doc.save() },
          // B9 (Prism Mac): Duplicate is Shift-Command-S; Save As moves to
          // Option-Shift-Command-S on the Mac — Prism's own resolution
          // (hold Option to reveal Save As). Off the Mac, Prism Windows
          // has no Duplicate, so Save As keeps Ctrl+Shift+S and Duplicate
          // has no accelerator.
          { text: "Save As…", accelerator: isMac ? "CmdOrCtrl+Alt+Shift+S" : "CmdOrCtrl+Shift+S", action: () => latest.current.doc.save(true) },
          {
            text: "Duplicate",
            ...(isMac ? { accelerator: "CmdOrCtrl+Shift+S" } : {}),
            action: () => void latest.current.doc.duplicateProject(),
          },
          {
            // Revert to the last saved version (seq 306, Prism menus B11):
            // the unsaved changes go, the disk version comes back, the file
            // path stays. Disabled when clean or untitled — and for a
            // `.prism` / `.pzfx` file, whose reload would be a lossy import.
            text: "Revert to Saved…",
            enabled: canRevertToSaved({ isDirty, filePath, remote: doc.remote !== null }),
            action: () => void latest.current.doc.revertToSaved(),
          },
          {
            // A copy of the whole project (seq 234): the current file stays put.
            text: "Save a Copy…",
            action: () => void latest.current.doc.saveCopy(),
          },
          {
            // Rename the file on disk, same folder (seq 297): the project
            // follows it — new path, title and recent entry; unsaved
            // changes kept. No saved file yet, no rename (Save As… is the path).
            text: "Rename…",
            enabled: filePath !== null,
            action: () => latest.current.store.openSelector({ kind: "rename-project" }),
          },
          {
            // Move the file to another folder (seq 297): the project follows
            // it, as for Rename. Same no-saved-file rule.
            text: "Move To…",
            enabled: filePath !== null,
            action: () => void latest.current.doc.moveProject(),
          },
          {
            // One table's family as its own project (seq 233): the current file stays put.
            text: "Save Family As…",
            enabled: hasTable,
            action: () => void latest.current.doc.saveFamilyAs(),
          },
          {
            // Seq 164: the active table as a file — the MCP-only
            // `titer_export_table_data`, now in the menu. The menu opens
            // the Export dialog (seq 164 remainder: excluded-values
            // format, decimal separator, column titles); the dialog
            // calls the export with the chosen options. Same serializers,
            // same csv/xlsx/txt/xml formats; the save dialog picks the file.
            text: "Export Table Data",
            enabled: hasTable,
            items: TABLE_DATA_EXPORT_FORMATS.map((f) => ({
              text: f.label,
              action: () => {
                const id = latest.current.store.activeTableId;
                if (id) latest.current.store.openSelector({ kind: "export-table-data", tableId: id, format: f.value });
              },
            })),
          },
          sep,
          // Seq 227: Print prints the sheet as shown, on the paper Page Setup chose.
          { text: "Page Setup…", action: () => latest.current.store.openSelector({ kind: "preferences", section: "print" }) },
          {
            text: "Print…",
            accelerator: "CmdOrCtrl+P",
            // A throwing print() rejects (native.ts) — say so instead
            // of an unhandled rejection and a silently dead menu item
            // (sweep 140).
            action: () =>
              void printDocument().catch((err: unknown) =>
                void alert("Couldn't Print", err instanceof Error ? err.message : String(err), "error"),
              ),
          },
          sep,
          // Save Special (plan 38): a template / example / method file is this
          // project with a `template` envelope block, under a `.pzt`/`.pzm`
          // name. An example is saved from a graph, a method from a data
          // table (Prism's rules); a template from anywhere.
          {
            text: "Save As Template…",
            action: () => latest.current.store.openSelector({ kind: "save-template", templateKind: "template" }),
          },
          {
            text: "Save As Example…",
            enabled: activeNode?.type === "graph",
            action: () => latest.current.store.openSelector({ kind: "save-template", templateKind: "example" }),
          },
          {
            text: "Save As Method…",
            enabled: activeNode?.type === "table",
            action: () => latest.current.store.openSelector({ kind: "save-template", templateKind: "method" }),
          },
          sep,
          {
            text: "Export Print Preflight…",
            action: () => latest.current.store.openSelector({ kind: "export-preflight" }),
          },
          {
            text: "Export All Graphs…",
            enabled: Object.values(nodes).some((n) => n.type === "graph" || n.type === "figure"),
            action: () => latest.current.store.openSelector({ kind: "export-all-graphs" }),
          },
          {
            // Seq 946: every data table at once (one workbook, or one
            // CSV/TXT per table) — the bulk sibling of Export Table Data.
            text: "Export All Table Data…",
            enabled: Object.values(nodes).some((n) => n.type === "table"),
            action: () => latest.current.store.openSelector({ kind: "export-all-data" }),
          },
          {
            text: "Copy Project Report (Markdown)",
            enabled: Object.keys(nodes).length > 0,
            action: () => {
              const s = latest.current.store;
              const md = formatProjectReportMarkdown({
                filePath: s.filePath,
                nodes: s.nodes,
                rootOrder: s.rootOrder,
                childOrder: s.childOrder,
              });
              void copyTextToClipboard(md).then((ok) => {
                if (ok) {
                  void alert("Project Report Copied", "Copied the project Markdown report to the clipboard.", "info");
                } else {
                  void alert("Couldn't Copy Report", "Clipboard access was denied.", "error");
                }
              });
            },
          },
          {
            // Sweep 173 B1: the FAIR RO-Crate archive (project +
            // provenance + report + table CSVs, checksummed).
            text: "Export RO-Crate Archive…",
            // 2.30.0: the dialog exports (title/description/scripts
            // readme) and verifies an existing archive. Sweep 183:
            // no nodes>0 gate — verifying an archive someone sent
            // you must work from an empty project too.
            action: () => latest.current.store.openSelector({ kind: "ro-crate" }),
          },
          {
            // Sweep 173 B1: the provenance manifest on its own —
            // versions, table SHA-256 digests, analysis parameters.
            text: "Export Provenance Manifest…",
            enabled: Object.keys(nodes).length > 0,
            action: () => {
              const s = latest.current.store;
              void exportProvenanceWithPanel({
                nodes: s.nodes,
                rootOrder: s.rootOrder,
                childOrder: s.childOrder,
                filePath: s.filePath,
                projectName: s.projectName,
              });
            },
          },
          {
            // 2.30.0: every analysis as a standalone reproducible R
            // script, with package versions pinned.
            text: "Export R Scripts…",
            enabled: Object.values(nodes).some((n) => n.type === "analysis"),
            action: () => latest.current.store.openSelector({ kind: "r-script-export" }),
          },
          sep,
          { item: "CloseWindow" },
          // Close All (seq 235, macOS only): every project window, each
          // asking about its unsaved changes; Titer itself stays open.
          ...(isMac
            ? [
                sep,
                {
                  text: "Close All",
                  accelerator: "CmdOrCtrl+Alt+W",
                  action: () => void closeAll(),
                },
              ]
            : []),
        ],
      },
      {
        // Cut/Copy/Paste are native (WebKit turns them into DOM events the grid handles),
        // except when a drawing selection owns the sheet: then Copy/Paste transfer objects.
        text: "Edit",
        items: [
          {
            text: typing || !undoName ? "Undo" : `Undo ${undoName}`,
            accelerator: "CmdOrCtrl+Z",
            enabled: typing || Boolean(undoName),
            action: () => (focusKind() === "text" ? document.execCommand("undo") : latest.current.store.undo()),
          },
          {
            text: typing || !redoName ? "Redo" : `Redo ${redoName}`,
            accelerator: "CmdOrCtrl+Shift+Z",
            enabled: typing || Boolean(redoName),
            action: () => (focusKind() === "text" ? document.execCommand("redo") : latest.current.store.redo()),
          },
          sep,
          ...(drawingTransfer
            ? [
                {
                  // Seq 961: Cut transfers the selected drawings, then
                  // deletes them (drawing-objects.tsx).
                  text: "Cut",
                  action: () =>
                    window.dispatchEvent(new CustomEvent("titer:drawing-cut", { detail: { nodeId: activeNode?.id } })),
                },
                {
                  text: "Copy",
                  action: () =>
                    window.dispatchEvent(new CustomEvent("titer:drawing-copy", { detail: { nodeId: activeNode?.id } })),
                },
                {
                  text: "Paste",
                  action: () =>
                    window.dispatchEvent(new CustomEvent("titer:drawing-paste", { detail: { nodeId: activeNode?.id } })),
                },
              ]
            : [{ item: "Cut" as const }, { item: "Copy" as const }, { item: "Paste" as const }]),
          {
            // No accelerator: Cmd+T is Change Parameters (below), and the two
            // overlapped whenever a table with a change target was active —
            // the menu bar fires one key equivalent only. The grid's context
            // menu keeps its own Cmd+T for this command.
            text: "Paste Transposed",
            enabled: hasTable,
            action: () => edit("paste-transposed"),
          },
          {
            // Linked paste (Prism 11, seq 168): paste a data file as a link
            // at the selection, so the table updates when the file changes.
            text: "Paste Link…",
            enabled: hasTable,
            action: () => edit("paste-link"),
          },
          {
            text: "Update Linked Data",
            enabled: hasTable && hasLink,
            action: () => edit("refresh-link"),
          },
          {
            text: "Break Link",
            enabled: hasTable && hasLink,
            action: () => edit("break-link"),
          },
          sep,
          { text: "Delete", enabled: hasTable && !activeTableFrozen, action: () => edit("delete") },
          { text: "Select All", accelerator: "CmdOrCtrl+A", action: () => edit("select-all") },
          // Seq 231: the keys already select this way in the grid (Shift+Space
          // the rows, Ctrl+Space the columns); the menu names them.
          {
            text: "Select Row",
            accelerator: "Shift+Space",
            enabled: hasTable,
            action: () => edit("select-row"),
          },
          {
            text: "Select Column",
            accelerator: "Ctrl+Space",
            enabled: hasTable,
            action: () => edit("select-column"),
          },
          {
            // One sheet, nothing else (seq 236): a table's children stay behind.
            text: "Duplicate Current Sheet",
            enabled: activeNode !== null,
            action: () => {
              const { activeNode: current, duplicateNode } = latest.current.store;
              if (current) duplicateNode(current.id);
            },
          },
          sep,
          // Seq 230: Paste Special offers Values / Transpose; Paste Transposed
          // swaps the clipboard block's rows and columns at once. Both write
          // data, so a frozen table disables them like Fill Down (seq 165).
          {
            text: "Paste Special…",
            enabled: hasTable && !activeTableFrozen,
            action: () => edit("paste-special"),
          },
          {
            text: "Paste Transposed",
            accelerator: "CmdOrCtrl+Shift+V",
            enabled: hasTable && !activeTableFrozen,
            action: () => edit("paste-transpose"),
          },
          sep,
          { text: "Fill Down", accelerator: "CmdOrCtrl+D", enabled: hasTable && !activeTableFrozen, action: () => edit("fill-down") },
          sep,
          {
            text: "Exclude / Include",
            accelerator: "CmdOrCtrl+E",
            enabled: hasTable && !activeTableFrozen,
            action: () => edit("exclude"),
          },
          sep,
          {
            text: "Special Characters",
            items: [
              { text: "Superscript", accelerator: "Ctrl+CmdOrCtrl+=", action: () => retype(SUPERSCRIPTS) },
              { text: "Subscript", accelerator: "Ctrl+CmdOrCtrl+-", action: () => retype(SUBSCRIPTS) },
              sep,
              { text: "Greek Letters", items: GREEK.map((c) => (c ? character(c) : sep)) },
              { text: "Symbols", items: SYMBOLS.map(character) },
            ],
          },
          sep,
          { text: "Find…", accelerator: "CmdOrCtrl+F", action: () => edit("find") },
          { text: "Find Next", accelerator: "CmdOrCtrl+G", action: () => edit("find-next") },
          {
            text: "Find Previous",
            accelerator: "CmdOrCtrl+Shift+G",
            action: () => edit("find-previous"),
          },
          sep,
          {
            // Prism's Edit ▸ Freeze Sheet (seq 165): a frozen table takes no
            // data edits until unfrozen.
            text: activeNode?.type === "table" && activeNode.frozen ? "Unfreeze Table" : "Freeze Table",
            enabled: activeNode?.type === "table",
            action: run((l, id) => l.store.setTableFrozen(id, !l.store.nodes[id]?.frozen)),
          },
        ],
      },
      {
        text: "Table",
        items: [
          {
            text: "New Table…",
            accelerator: "CmdOrCtrl+Alt+T",
            action: () => latest.current.store.openSelector({ kind: "new-table" }),
          },
          {
            // A new table with its first graph, as one undo step (seq 232).
            text: "New Data Table and Graph",
            items: TABLE_TYPE_OPTIONS.map((o) => ({
              text: o.label,
              action: () => latest.current.store.createTableWithGraph(o.value),
            })),
          },
          sep,
          ...TABLE_TYPE_OPTIONS.map((o) => ({
            text: o.label,
            action: () => latest.current.store.createTable(o.value),
          })),
          sep,
          {
            text: "Duplicate Family",
            enabled: hasTable,
            action: run((l, id) => l.store.duplicateFamily(id)),
          },
          {
            // Column → Nested (seq 450): each dataset becomes a group, its
            // rows splitting into subgroups the dialog asks for.
            text: "Convert to Nested…",
            enabled: hasTable && tableType === "column" && !activeTableFrozen,
            action: run((l, id) => l.store.openSelector({ kind: "convert-to-nested", tableId: id })),
          },
          {
            // Imported nested → Nested (seq 305): the .prism importer's
            // "Group_1" subcolumns regroup into their groups — only when
            // the active Column table is shaped like one.
            text: "Convert Imported Nested Table…",
            enabled: isNestedImport && !activeTableFrozen,
            action: run((l, id) => l.store.openSelector({ kind: "convert-nested-import", tableId: id })),
          },
          duplicateItem("table"),
          deleteItem("table"),
          deleteFolderItem,
        ],
      },
      {
        text: "Analysis",
        items: [
          {
            text: "New Analysis…",
            accelerator: "CmdOrCtrl+Alt+A",
            enabled: hasTable,
            action: run((l, id) => l.store.openSelector({ kind: "new-analysis", tableId: id })),
          },
          ...(changeTargets.length > 1
            ? [
                {
                  // F12, several plotted analyses: one entry per analysis,
                  // by name — a submenu parent takes no accelerator.
                  text: "Change Parameters…",
                  items: changeTargets.map((t) => ({
                    text: t.label,
                    action: () => {
                      // Re-check at click time — the analysis may have frozen since the menu opened.
                      const s = latest.current.store;
                      if (changeParamsTargets(s.nodes, s.activeNode).some((x) => x.nodeId === t.nodeId))
                        s.openSelector({ kind: "edit-analysis-params", nodeId: t.nodeId });
                    },
                  })),
                },
              ]
            : [
                {
                  // Change Parameters (seq 373, F12): re-opens the active
                  // analysis in its wizard, pre-filled from the stored
                  // params — or, on a graph, the analysis plotted on it.
                  text: "Change Parameters…",
                  accelerator: "CmdOrCtrl+T",
                  enabled: changeTargets.length === 1,
                  action: () => {
                    // Re-check at click time — the node may have frozen since the menu opened.
                    const s = latest.current.store;
                    const live = changeParamsTargets(s.nodes, s.activeNode);
                    if (live.length === 1) s.openSelector({ kind: "edit-analysis-params", nodeId: live[0].nodeId });
                  },
                },
              ]),
          {
            // Creates data, not a result — so it sits next to New Analysis…,
            // not inside the picker (see plan 22).
            text: "Simulate data…",
            enabled: hasTable,
            action: run((l, id) => l.store.openSelector({ kind: "simulate-data", tableId: id })),
          },
          {
            // Sample size & power (seq 207): a guided calculator, not an
            // analysis — it needs no table and no project, so it has no
            // gate: it opens from a blank window too.
            text: "Sample size & power…",
            action: () => latest.current.store.openSelector({ kind: "sample-size-power" }),
          },
          {
            text: "Which test should I run?…",
            action: () => {
              const s = latest.current.store;
              const candidateId = s.activeNode?.type === "table" ? s.activeNode.id : s.activeNode?.parentId ?? undefined;
              s.openSelector({
                kind: "test-advisor",
                tableId: candidateId && s.nodes[candidateId]?.type === "table" ? candidateId : undefined,
              });
            },
          },
          {
            // Scientific Workbench & Calculators (sweep 176 C1): the hub
            // cataloguing the lab calculators and stats panels (ELISA,
            // qPCR, plate QC/layout, dose-response, log-rank, …). Like
            // sample size & power it needs no table, so no gate.
            text: "Scientific Workbench & Calculators…",
            action: () => latest.current.store.openSelector({ kind: "lab-workbench" }),
          },
          {
            // Wand (plan 37): analyze + graph this table like another table.
            text: "Use Wand…",
            enabled: hasTable && wandAvailable,
            action: run((l, id) => l.store.openSelector({ kind: "wand", tableId: id })),
          },
          {
            // Applies a `.pzm` method file's analyses and graphs to the
            // active table (plan 38).
            text: "Apply Method…",
            enabled: activeNode?.type === "table",
            action: () => void latest.current.doc.applyMethod(),
          },
          sep,
          ...(tableType
            ? analysisOptionsForTable(tableType, activeTableId ? nodes[activeTableId]?.data : undefined)
            : []
          ).map((o) => ({
            // A test with questions asks before running: "…".
            text:
              o.value === "transform" || WIZARDS[o.value] || pluginHasQuestions(o.value)
                ? `${o.label}…`
                : o.label,
            action: run((l, id) => l.startAnalysis(id, o.value)),
          })),
          sep,
          duplicateItem("analysis"),
          deleteItem("analysis"),
        ],
      },
      {
        text: "Graph",
        items: [
          {
            text: "New Graph…",
            accelerator: "CmdOrCtrl+Alt+G",
            enabled: hasTable || activeSampleId !== null,
            action: () => {
              const s = latest.current.store;
              const node = s.activeNode;
              const sampleId =
                node?.type === "sample"
                  ? node.id
                  : node?.type === "graph" && node.parentId && s.nodes[node.parentId]?.type === "sample"
                    ? node.parentId
                    : null;
              const id = s.activeTableId ?? sampleId;
              if (id) s.openSelector({ kind: "new-graph", tableId: id });
            },
          },
          sep,
          ...(tableType ? graphOptions(tableType, summary) : []).map((o) => ({
            text: o.label,
            action: run((l, id) => l.store.createGraph(id, o.value as GraphType)),
          })),
          // FlowJo (seq 450): the five flow graphs, on the active sample —
          // offered only while the flow toggle is on.
          ...(flowOn && activeSampleId
            ? FLOW_GRAPH_OPTIONS.map((o) => ({
                text: o.label,
                action: () => {
                  const s = latest.current.store;
                  const node = s.activeNode;
                  const sampleId =
                    node?.type === "sample"
                      ? node.id
                      : node?.type === "graph" && node.parentId && s.nodes[node.parentId]?.type === "sample"
                        ? node.parentId
                        : null;
                  if (sampleId) s.createGraph(sampleId, o.value as GraphType);
                },
              }))
            : []),
          sep,
          freezeMenuItem("graph"),
          insertDrawingMenu("graph"),
          {
            // Re-run the simulation behind the active graph's table (seq 243).
            text: "Simulate Again",
            accelerator: "F9",
            enabled: simSpecPresent,
            action: () => void resimulate(),
          },
          {
            // Change the active graph's type (seq 244): the current type is
            // not offered — picking it would be a no-op. A flow graph changes
            // between flow types (its sample is its parent, not a table).
            text: "Change Graph Type",
            enabled: activeNode?.type === "graph",
            items: (activeSampleId && activeNode?.type === "graph" && activeNode.graphType?.startsWith("flow-")
              ? FLOW_GRAPH_OPTIONS
              : tableType
                ? graphOptions(tableType, summary)
                : []
            ).map((o) => ({
              text: o.label,
              enabled: activeNode?.type === "graph" && activeNode.graphType !== o.value,
              action: () => {
                const id = latest.current.store.activeNodeId;
                if (id) latest.current.store.changeGraphType(id, o.value as GraphType);
              },
            })),
          },
          {
            // Selected Text (2.0.20 F13, Prism's Change > Selected Text):
            // format the text element selected on the canvas — font, size,
            // colour, bold / italic / underline for that element only.
            // Cmd+T is Change Parameters, so this takes Cmd+Shift+T, which
            // nothing else binds.
            text: "Selected Text…",
            accelerator: "CmdOrCtrl+Shift+T",
            enabled:
              activeNode?.type === "graph" &&
              selectedText.selection?.nodeId === activeNode.id &&
              selectedText.selection.kind === "graph",
            action: () => openSelectedTextDialog(),
          },
          sep,
          duplicateItem("graph"),
          deleteItem("graph"),
        ],
      },
      {
        text: "Figure",
        items: [
          {
            text: "New Figure…",
            accelerator: "CmdOrCtrl+Alt+F",
            enabled: Object.values(nodes).some((n) => n.type === "graph"),
            action: () => latest.current.store.createFigure(),
          },
          sep,
          freezeMenuItem("figure"),
          insertDrawingMenu("figure"),
          {
            // Selected Text (2.0.20 F13): as the Graph menu's, for the
            // figure title, the panel labels, or one panel's title.
            text: "Selected Text…",
            accelerator: "CmdOrCtrl+Shift+T",
            enabled:
              activeNode?.type === "figure" &&
              selectedText.selection?.nodeId === activeNode.id &&
              selectedText.selection.kind === "figure",
            action: () => openSelectedTextDialog(),
          },
          sep,
          duplicateItem("figure"),
          deleteItem("figure"),
        ],
      },
      {
        // Arrange (seq 238): what the selected drawing objects do — the
        // menu reads the layer's selection, so it stays dim with none.
        text: "Arrange",
        items: [
          {
            text: "Group",
            enabled: canGroup,
            action: () =>
              activeNode && latest.current.store.arrangeDrawingObjects(activeNode.id, "group", drawingSelection.ids),
          },
          {
            text: "Ungroup",
            enabled: canUngroup,
            action: () =>
              activeNode && latest.current.store.arrangeDrawingObjects(activeNode.id, "ungroup", drawingSelection.ids),
          },
          sep,
          {
            text: "Align Left",
            enabled: canAlign,
            action: () =>
              activeNode &&
              latest.current.store.arrangeDrawingObjects(activeNode.id, "align-left", drawingSelection.ids),
          },
          {
            text: "Align Center",
            enabled: canAlign,
            action: () =>
              activeNode &&
              latest.current.store.arrangeDrawingObjects(activeNode.id, "align-center", drawingSelection.ids),
          },
          {
            text: "Align Right",
            enabled: canAlign,
            action: () =>
              activeNode &&
              latest.current.store.arrangeDrawingObjects(activeNode.id, "align-right", drawingSelection.ids),
          },
          {
            text: "Align Top",
            enabled: canAlign,
            action: () =>
              activeNode &&
              latest.current.store.arrangeDrawingObjects(activeNode.id, "align-top", drawingSelection.ids),
          },
          {
            text: "Align Middle",
            enabled: canAlign,
            action: () =>
              activeNode &&
              latest.current.store.arrangeDrawingObjects(activeNode.id, "align-middle", drawingSelection.ids),
          },
          {
            text: "Align Bottom",
            enabled: canAlign,
            action: () =>
              activeNode &&
              latest.current.store.arrangeDrawingObjects(activeNode.id, "align-bottom", drawingSelection.ids),
          },
          {
            text: "Distribute Horizontally",
            enabled: canDistribute,
            action: () =>
              activeNode &&
              latest.current.store.arrangeDrawingObjects(activeNode.id, "distribute-horizontal", drawingSelection.ids),
          },
          {
            text: "Distribute Vertically",
            enabled: canDistribute,
            action: () =>
              activeNode &&
              latest.current.store.arrangeDrawingObjects(activeNode.id, "distribute-vertical", drawingSelection.ids),
          },
          {
            text: "Lock",
            enabled: canArrange,
            action: () =>
              activeNode &&
              latest.current.store.arrangeDrawingObjects(activeNode.id, "lock", drawingSelection.ids),
          },
          {
            text: "Unlock",
            enabled: canUnlock,
            action: () =>
              activeNode &&
              latest.current.store.arrangeDrawingObjects(activeNode.id, "unlock", drawingSelection.ids),
          },
          sep,
          {
            text: "Bring to Front",
            enabled: canArrange,
            action: () =>
              activeNode &&
              latest.current.store.arrangeDrawingObjects(activeNode.id, "bring-to-front", drawingSelection.ids),
          },
          {
            text: "Bring Forward",
            enabled: canArrange,
            action: () =>
              activeNode &&
              latest.current.store.arrangeDrawingObjects(activeNode.id, "bring-forward", drawingSelection.ids),
          },
          {
            text: "Send Backward",
            enabled: canArrange,
            action: () =>
              activeNode &&
              latest.current.store.arrangeDrawingObjects(activeNode.id, "send-backward", drawingSelection.ids),
          },
          {
            text: "Send to Back",
            enabled: canArrange,
            action: () =>
              activeNode &&
              latest.current.store.arrangeDrawingObjects(activeNode.id, "send-to-back", drawingSelection.ids),
          },
          sep,
          {
            text: "Duplicate",
            enabled: canArrange,
            action: () =>
              activeNode &&
              latest.current.store.arrangeDrawingObjects(activeNode.id, "duplicate", drawingSelection.ids),
          },
          {
            text: "Delete",
            enabled: canArrange,
            action: () =>
              activeNode &&
              latest.current.store.arrangeDrawingObjects(activeNode.id, "delete", drawingSelection.ids),
          },
        ],
      },
      {
        text: "Info Sheet",
        items: [
          {
            // Round 2 Issue 65: this used the Inspector's shortcut — Info
            // Sheet takes CmdOrCtrl+Shift+I instead.
            text: "New Info Sheet…",
            accelerator: "CmdOrCtrl+Shift+I",
            action: () => latest.current.store.createInfoSheet(),
          },
          {
            // Note Font (seq 225 remainder F16, Prism's Change ▸ Note Font):
            // the font the notes on this sheet are set in. Titer's note
            // font lives in Preferences (Appearance), so the menu opens
            // the dialog on that section. No accelerator: Cmd+T is Change
            // Parameters, Cmd+Alt+T is New Table.
            text: "Note Font…",
            enabled: activeNode?.type === "info",
            action: () => latest.current.store.openSelector({ kind: "preferences", section: "appearance" }),
          },
          sep,
          deleteItem("info"),
        ],
      },
      {
        text: "Settings",
        items: [
          // Seq 225: Preferences holds every setting — General, Appearance,
          // AI Connections, Feedback and Print — in one place. ⌘, is the
          // macOS Preferences key, so it opens Preferences, not AI Connections.
          {
            text: "Preferences…",
            accelerator: "CmdOrCtrl+,",
            action: () => latest.current.store.openSelector({ kind: "preferences" }),
          },
          {
            text: "AI Connections…",
            action: () => latest.current.store.openSelector({ kind: "ai-connections" }),
          },
          {
            text: "Marketplace…",
            action: () => latest.current.store.openSelector({ kind: "marketplace" }),
          },
        ],
      },
      {
        text: "View",
        items: [
          {
            text: sidebar ? "Hide Sidebar" : "Show Sidebar",
            // Sweep 158/159: while typing in a note, CmdOrCtrl+B is
            // note-bold (note-format.tsx) — drop the menu accelerator
            // so the key falls through to the note instead of
            // toggling the sidebar. Other text fields keep it. The
            // menu rebuilds on note-typing changes.
            ...(noteTyping ? {} : { accelerator: "CmdOrCtrl+B" }),
            action: () => setLayout({ sidebar: !sidebar }),
          },
          // 2.0.22: the in-app terminal dock — the computer's CLI inside
          // Titer. Closing it only hides the panel; the shell keeps
          // running, so reopening reattaches to the same session.
          {
            text: terminal ? "Hide Terminal" : "Show Terminal",
            action: () => setLayout({ terminal: !terminal }),
          },
          // Seq 229: the Gallery shows every graph on one sheet.
          {
            text: "Gallery",
            checked: gallery,
            action: () => setLayout({ gallery: !gallery }),
          },
          panelItem("notes", "Notes", "CmdOrCtrl+Alt+N", inspectorHere),
          panelItem("settings", "Inspector", "CmdOrCtrl+Alt+I", settingsHere),
          // Seq 462: the read-only AI Chat panel — always available, like Notes (it does not depend on the active sheet).
          panelItem("ai-chat", "AI Chat", "", inspectorHere),
          sep,
          // Every table, or every section of a graph's Format panel, at once (⌥ on a triangle too).
          { text: "Expand All Tables", enabled: tableCount > 0, action: () => setFoldedTables(new Set()) },
          {
            text: "Collapse All Tables",
            enabled: tableCount > 0,
            action: () =>
              setFoldedTables(
                new Set(
                  Object.values(latest.current.store.nodes)
                    .filter((n) => n.type === "table")
                    .map((n) => n.id),
                ),
              ),
          },
          { text: "Expand All Sections", enabled: formatShown, action: () => setOpenSections(new Set(SECTIONS)) },
          { text: "Collapse All Sections", enabled: formatShown, action: () => setOpenSections(new Set()) },
          sep,
          {
            // Keyboard navigation (seq 240): jump to any sheet, walk its
            // links, or walk back to the sheet before it.
            text: "Go to Sheet…",
            accelerator: "CmdOrCtrl+J",
            action: () => latest.current.store.openSelector({ kind: "go-to-sheet" }),
          },
          {
            text: "Go to Linked Sheet",
            accelerator: "CmdOrCtrl+L",
            enabled: linkedIds.length > 0,
            action: () => {
              const s = latest.current.store;
              const node = s.activeNode;
              if (!node) return;
              const linked = linkedSheetIds(node, s.nodes, s.childOrder);
              if (!linked.length) return;
              // Cycle: the next linked sheet after the last-visited one.
              const visited = s.recentNodeIds.filter((id) => linked.includes(id));
              const last = visited.at(-1);
              const next = last === undefined ? linked[0] : linked[(linked.indexOf(last) + 1) % linked.length];
              s.setActiveNode(next);
            },
          },
          {
            text: "Previous Sheet",
            accelerator: "CmdOrCtrl+Alt+Z",
            enabled: previousId !== null,
            action: () => {
              const s = latest.current.store;
              const target = s.activeNodeId ? pingPongTarget(s.recentNodeIds, s.activeNodeId) : null;
              if (target) s.setActiveNode(target);
            },
          },
          {
            // Keyboard navigation (seq 240 remainder, H5): the forward
            // counterpart of Previous Sheet — the next sheet in the
            // outline order, wrapping from the last back to the first.
            text: "Next Sheet",
            accelerator: "CmdOrCtrl+Alt+X",
            enabled: nextId !== null,
            action: () => {
              const s = latest.current.store;
              const target = nextSheetId(s.nodes, s.rootOrder, s.childOrder, s.activeNodeId);
              if (target) s.setActiveNode(target);
            },
          },
          {
            // Keyboard navigation (seq 240 remainder, H4): jump straight
            // to the first sheet of a section.
            text: "Go to Section",
            items: (["Data", "Results", "Graphs", "Layouts", "Info"] as const).map((section) => ({
              text: section,
              enabled: sectionFirst[section] !== null,
              action: () => {
                const s = latest.current.store;
                const target = sectionFirstSheetId(section, s.nodes, s.rootOrder, s.childOrder);
                if (target) s.setActiveNode(target);
              },
            })),
          },
          sep,
          {
            text: "Appearance",
            items: [themeItem("system", "Automatic"), themeItem("light", "Light"), themeItem("dark", "Dark")],
          },
          {
            // Manual zoom (seq 239): the graph zoom already existed by
            // gesture — the menu makes it explicit, and gives figures one.
            text: "Zoom",
            enabled: activeNode?.type === "graph" || activeNode?.type === "figure",
            items: [
              { text: "Zoom In", accelerator: "CmdOrCtrl+Plus", action: zoomAction(zoomInNode) },
              { text: "Zoom Out", accelerator: "CmdOrCtrl+-", action: zoomAction(zoomOutNode) },
              { text: "Actual Size", accelerator: "CmdOrCtrl+0", action: zoomAction(zoomActualSize) },
              { text: "Fit to Window", action: zoomAction(zoomFitNode) },
            ],
          },
          sep,
          { item: "Fullscreen" },
        ],
      },
    ],
    // Help ▸ Startup Guide… (seq 454): the first-run tour, re-openable on
    // demand. It opens through the document actions (like File ▸ Welcome…),
    // so the menu reads the live state when clicked.
    [
      { text: "Keyboard Shortcuts…", action: () => window.dispatchEvent(new CustomEvent("titer:open-shortcuts")) },
      { text: "Cite Titer…", action: () => window.dispatchEvent(new CustomEvent("titer:open-cite")) },
      { text: "Startup Guide…", action: () => latest.current.doc.openGuide() },
      {
        // 2.30.0: a privacy-redacted diagnostic bundle for bug reports.
        text: "Redacted Diagnostic Bundle…",
        action: () => latest.current.store.openSelector({ kind: "redacted-diag" }),
      },
    ],
  );
  }, [
    focused,
    canCycleTabs,
    tableType,
    summary,
    hasTable,
    flowOn,
    activeSampleId,
    activeTableFrozen,
    activeNode?.frozen,
    hasLink,
    wandAvailable,
    analysisKey,
    isNestedImport,
    // Round 2 Issue 65: the dep used to be a boolean (null check on the
    // active node id), so switching between two analysis nodes never
    // re-ran this effect and Change Parameters… kept the previous node's
    // enabled state. Track the node identity, its analysis type, and the
    // Change Parameters targets (identities + frozen states).
    activeNodeId,
    activeNode?.analysisType,
    changeTargetsKey,
    activeNode?.type,
    activeNode?.frozen,
    drawingSelection,
    drawingTransfer,
    activeNode?.graphType,
    linkedIds.length,
    previousId,
    nextId,
    sectionFirst.Data,
    sectionFirst.Results,
    sectionFirst.Graphs,
    sectionFirst.Layouts,
    sectionFirst.Info,
    sectionFirst.Samples,
    simSpecPresent,
    activeTableId,
    canArrange,
    canGroup,
    canUngroup,
    canAlign,
    canDistribute,
    canUnlock,
    terminal,
    selectedTextKind,
    selectedTextNodeId,
    setFoldedTables,
    setLayout,
    setOpenSections,
    tableCount,
    formatShown,
    inspectorHere,
    settingsHere,
    shown,
    isDirty,
    filePath,
    doc.recents,
    doc.remote,
    theme,
    sidebar,
    gallery,
    inspector,
    typing,
    noteTyping,
    folderCursorId,
    undoName,
    redoName,
  ]);
}
