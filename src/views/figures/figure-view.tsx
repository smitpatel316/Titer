// The figure editor: the grid on canvas, with a panel toolbar (add / remove /
// move / resize) and a properties panel (grid size, figure size, labels,
// title, shared legend, export DPI). The editor is the preview: panels render
// with the real graph renderers at editor scale, labels and titles drawn as
// they will export. Double-clicking a panel opens that graph's own editor;
// the figure editor itself never edits graph options — it only arranges graphs.
import * as React from "react";
import { Button, Field, Input, NumberInput, RadioList, Segmented, Select, Switch, cn } from "../../ui/controls";
import { Section, WithInspector } from "../../components/inspector";
import {
  DEFAULT_FIGURE_DPI,
  DEFAULT_FIGURE_SIZE,
  DEFAULT_LABEL_STYLE,
  FIGURE_ARRANGEMENT_PRESETS,
  FIGURE_IMAGE_MAX_DATA_URL,
  FIGURE_MAX_COLS,
  FIGURE_RESOLUTIONS,
  LABEL_POSITIONS,
  validFigureImageData,
} from "../../lib/figure";
import {
  applyFigurePreset,
  assignLabels,
  clampPanel,
  duplicateLabels,
  figureCellMenu,
  figurePanelMenu,
  hasEmptyCell,
  isGraphPanel,
  missingPanels,
  panelsOverlap,
  parseFigurePreset,
  placeFigurePanel,
  planFigureDrop,
  presetLabel,
  sharedLegendCheck,
  validateFigureSize,
} from "../../lib/figure";
import {
  DEFAULT_FONT_CHANGED_EVENT,
  lengthInUnit,
  lengthToInches,
  loadDefaultFont,
  loadMeasurementUnit,
  MEASUREMENT_UNIT_CHANGED_EVENT,
  P_VALUE_DIGITS_CHANGED_EVENT,
  P_VALUE_FORMAT_CHANGED_EVENT,
  type DefaultFont,
  type MeasurementUnit,
} from "../../lib/preferences";
import {
  beginFigureDrag,
  endFigureDrag,
  figureDropTargetFromPoint,
  getFigureDrag,
  getFigureDropHandler,
  registerFigureDropHandler,
  setFigureDragTarget,
  useFigureDrag,
  type FigureDropTargetRef,
} from "../../lib/figure-drag";
import type { FigureMenuItem } from "../../lib/figure";
import { linkedRefFor, pathBasename } from "../../lib/linked-image";
import { constrainToAxis } from "../../lib/layout-objects";
import { loadLinkedImageDataUrl } from "./linked-panel-image";
import { confirmReplace, pickImageFile, popupMenu } from "../../native";
import { useProjectStore } from "../../store/use-project-store";
import {
  clearSelectedText,
  closeSelectedTextDialog,
  setSelectedText,
  useSelectedText,
} from "../../store/selected-text";
import {
  cleanTextStyle,
  FIGURE_TEXT_ELEMENT_LABELS,
  figureTextStyle,
} from "../graphs/selected-text";
import { SelectedTextDialog } from "../graphs/selected-text-dialog";
import type { FigureTextElement, TextStyle } from "../../store/types";
import { useZoom, ZOOM_LIMITS, zoomInStep, zoomOutStep } from "../../store/use-zoom";
import { zoomKeyAction } from "../../lib/navigator-zoom";
import { fitZoom } from "../../store/use-layout";
import { GRAPHS } from "../graphs";
import { DEFAULT_GRAPH_OPTIONS, clamp, type FigurePanel, type ProjectNode, type Resolution } from "../../store/types";
import { PanelPlot } from "./panel-plot";
import { frozenFigureNodes } from "./panel-figure";
import { resultsPanelResult, resultsPanelTable } from "./results-panel";
import { DrawingObjectsLayer } from "../../components/drawing-objects";
import { AddFloatingNoteButton, FloatingNotesLayer } from "../../components/floating-notes";
import { graphDrawingObjectsExport } from "../../lib/drawing-object-export";
import { copyFigureImage, saveFigureImage, sendFigureToOffice } from "./figure-export";
import {
  OFFICE_DISPLAYS,
  OFFICE_INSERTS,
  readOfficeSendOptions,
  rememberOfficeSendOptions,
  type OfficeDisplay,
  type OfficeInsert,
  type OfficeTarget,
} from "../../lib/office-export";
import { officeEmbedData, officeProjectBytes } from "../../store/mcp-export";
import { isMacOs } from "../../lib/channel";
import { EXPORT_FORMATS, EXPORT_PRESETS, exportPreset, saveGraphImage, type ExportFormat, type ExportPreset } from "../graphs/graph-export";
import { colorModesFor, type ColorMode } from "../../lib/vector-export";
import { COLOR_DEPTHS, type ColorDepth } from "../../lib/raster-export";

/** Screen pixels per inch in the editor (the figure keeps its true aspect ratio). */
const SCREEN_PX_PER_IN = 72;

/** A panel's key in the editor: its graph's id, or its kind + cell for a
 *  panel with no graph (blank / image) — those remount when they move, which
 *  costs nothing: they hold no Plotly element. */
const panelKey = (panel: FigurePanel): string =>
  (panel.kind ?? "graph") === "graph" ? panel.graphId : `${panel.kind}-${panel.row}-${panel.col}`;

/** A file read as a data URL (for an image panel's embedded picture). */
const readAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Couldn't read the image file."));
    reader.readAsDataURL(file);
  });

export function FigureView({ node }: { node: ProjectNode }) {
  const { nodes, rootOrder, childOrder, updateFigure, setActiveNode, duplicateNode, filePath } = useProjectStore();
  const panels = React.useMemo(() => node.panels ?? [], [node.panels]);
  const grid = React.useMemo(() => node.grid ?? { rows: 1, cols: 1 }, [node.grid]);
  // Latest panels/grid for the async paths (Med #28): Link/Locate await a
  // native picker, and edits landing meanwhile must not be overwritten
  // by the render-time snapshot the closure captured.
  const panelsRef = React.useRef(panels);
  panelsRef.current = panels;
  const gridRef = React.useRef(grid);
  gridRef.current = grid;
  const nodesRef = React.useRef(nodes);
  nodesRef.current = nodes;
  const figureSize = node.figureSize ?? { ...DEFAULT_FIGURE_SIZE };
  const labelStyle = node.labelStyle ?? { ...DEFAULT_LABEL_STYLE };
  const figureTitle = node.figureTitle ?? "";
  const sharedLegend = node.sharedLegend ?? "none";
  const figureBackground = node.figureBackground ?? "#ffffff";
  const dpi = node.dpi ?? DEFAULT_FIGURE_DPI;

  const set = (patch: Parameters<typeof updateFigure>[1]) => updateFigure(node.id, patch);
  const setPanels = (next: FigurePanel[]) => set({ panels: next });

  // The measurement unit (Preferences ▸ Appearance, seq 225 remainder
  // L4): the size fields show the figure's size in it — re-read at once.
  const [measurementUnit, setMeasurementUnit] = React.useState<MeasurementUnit>(loadMeasurementUnit);
  React.useEffect(() => {
    const onUnit = () => setMeasurementUnit(loadMeasurementUnit());
    window.addEventListener(MEASUREMENT_UNIT_CHANGED_EVENT, onUnit);
    return () => window.removeEventListener(MEASUREMENT_UNIT_CHANGED_EVENT, onUnit);
  }, []);

  // The default font (Preferences ▸ Appearance, bug 140) and the P-value
  // format (Preferences ▸ Results): the panels draw their graphs' text in
  // them — re-read at once, and the panels rebuild below.
  const [defaultFont, setDefaultFont] = React.useState<DefaultFont>(loadDefaultFont);
  React.useEffect(() => {
    const onFont = () => setDefaultFont(loadDefaultFont());
    window.addEventListener(DEFAULT_FONT_CHANGED_EVENT, onFont);
    return () => window.removeEventListener(DEFAULT_FONT_CHANGED_EVENT, onFont);
  }, []);
  const [pValueTick, setPValueTick] = React.useState(0);
  React.useEffect(() => {
    const onPValue = () => setPValueTick((t) => t + 1);
    window.addEventListener(P_VALUE_FORMAT_CHANGED_EVENT, onPValue);
    window.addEventListener(P_VALUE_DIGITS_CHANGED_EVENT, onPValue);
    return () => {
      window.removeEventListener(P_VALUE_FORMAT_CHANGED_EVENT, onPValue);
      window.removeEventListener(P_VALUE_DIGITS_CHANGED_EVENT, onPValue);
    };
  }, []);

  // Drag-and-drop onto this figure (seq 307): a graph dragged from the
  // Navigator/sidebar, or one of this figure's own panels dragged onto
  // another cell. The drop goes through updateFigure, so Undo takes it back.
  const drag = useFigureDrag();
  const dropTarget = drag.target?.figureId === node.id ? drag.target : null;
  React.useEffect(() => {
    registerFigureDropHandler(async (source, target: FigureDropTargetRef) => {
      if (target.figureId !== node.id) return false;
      const graphIdsOf = (ns: typeof nodes) =>
        new Set(
          Object.values(ns)
            .filter((n) => n.type === "graph")
            .map((n) => n.id),
        );
      let plan = planFigureDrop(panels, grid, source, target, graphIdsOf(nodes));
      if (!plan) return false;
      if (plan.needsConfirm) {
        const approved = plan.needsConfirm;
        if (!(await confirmReplace(approved.title, approved.detail))) return false;
        // An edit landing during the confirm (e.g. an MCP figure update)
        // must not be overwritten by the plan computed before it (Med #28,
        // seq794): re-plan against the latest panels/grid/nodes and commit
        // that — or refuse the drop when the target no longer stands. The
        // re-plan of an unchanged occupied target still needs the confirm
        // the user just gave (same title/detail), so only a *different*
        // confirm than the approved one refuses (sweep 138: refusing any
        // needsConfirm made every confirmed replace drop fail).
        plan = planFigureDrop(panelsRef.current, gridRef.current, source, target, graphIdsOf(nodesRef.current));
        if (
          !plan ||
          (plan.needsConfirm &&
            (plan.needsConfirm.title !== approved.title || plan.needsConfirm.detail !== approved.detail))
        )
          return false;
      }
      setPanels(plan.panels);
      return true;
    });
    return () => registerFigureDropHandler(null);
    // The handler reads the panels as they are now; re-register on change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panels, grid, nodes, node.id]);

  // A panel's own drag: pointer-based, like the sidebar's reorder drag (no
  // HTML5 drag-and-drop). A click without movement is still a click — the
  // drag only starts once the pointer moves past a few pixels.
  const panelDragRef = React.useRef<{
    startX: number;
    startY: number;
    started: boolean;
    cleanup: (() => void) | null;
  } | null>(null);
  React.useEffect(() => () => panelDragRef.current?.cleanup?.(), []);
  const startPanelDrag = (e: React.PointerEvent, panel: FigurePanel) => {
    if (e.button !== 0 || !isGraphPanel(panel)) return;
    const dragState = { startX: e.clientX, startY: e.clientY, started: false, cleanup: null as (() => void) | null };
    panelDragRef.current = dragState;
    const onMove = (ev: PointerEvent) => {
      if (!dragState.started) {
        if (Math.hypot(ev.clientX - dragState.startX, ev.clientY - dragState.startY) < 4) return;
        dragState.started = true;
        beginFigureDrag({ kind: "panel", panel });
        document.body.style.cursor = "grabbing";
      }
      // Seq 967: Shift locks the drag to its dominant axis from the
      // drag start, so the drop target can only move along the
      // panel's row or its column, never diagonally.
      const at = ev.shiftKey
        ? (() => {
            const d = constrainToAxis(ev.clientX - dragState.startX, ev.clientY - dragState.startY);
            return { x: dragState.startX + d.dx, y: dragState.startY + d.dy };
          })()
        : { x: ev.clientX, y: ev.clientY };
      setFigureDragTarget(figureDropTargetFromPoint(at.x, at.y));
    };
    const onUp = () => {
      dragState.cleanup?.();
      panelDragRef.current = null;
      document.body.style.cursor = "";
      if (!dragState.started) return;
      const fig = getFigureDrag();
      if (fig.source && fig.target) void getFigureDropHandler()?.(fig.source, fig.target);
      endFigureDrag();
    };
    // Seq 967: Escape mid-drag cancels the drop — the panel stays
    // where it was and no undo step is recorded. Capture phase so no
    // other Escape handler also fires. A system pointercancel is a
    // cancel too, not a drop. Sweep 170: Escape also cancels before
    // the 4px drag threshold — the press is still a pending drag, and
    // ignoring the key let the later move + release drop the panel
    // anyway. endFigureDrag only runs once a drag actually began.
    const onCancel = () => {
      dragState.cleanup?.();
      panelDragRef.current = null;
      document.body.style.cursor = "";
      if (dragState.started) endFigureDrag();
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      onCancel();
    };
    dragState.cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey, true);
      dragState.cleanup = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey, true);
  };

  // The grid's empty cells, as drop targets while a drag runs (a graph
  // dropped on one becomes a new panel there).
  const emptyCells = React.useMemo(() => {
    const cells: { row: number; col: number }[] = [];
    for (let row = 0; row < grid.rows; row++)
      for (let col = 0; col < grid.cols; col++)
        if (
          !panels.some(
            (p) => row >= p.row && row < p.row + p.rowSpan && col >= p.col && col < p.col + p.colSpan,
          )
        )
          cells.push({ row, col });
    return cells;
  }, [panels, grid]);

  const [selectedKey, setSelectedKey] = React.useState<string | null>(null);
  const selected = panels.find((p) => panelKey(p) === selectedKey) ?? null;
  // Selected Text (2.0.20 F13): the text element picked on this figure, if
  // any — the Figure menu's Selected Text… item and the dialog read it.
  const selectedText = useSelectedText();
  const figureSelection =
    selectedText.selection?.nodeId === node.id && selectedText.selection.kind === "figure"
      ? selectedText.selection
      : null;
  // Switching sheets clears the text selection: it belongs to one figure.
  React.useEffect(() => {
    clearSelectedText();
  }, [node.id]);
  /** The picked text's ring, on its label or title span. */
  const textRing = (element: FigureTextElement, key?: string) =>
    figureSelection?.element === element && (key === undefined || figureSelection.panelKey === key)
      ? " ring-2 ring-accent rounded-sm"
      : "";
  /** Write the dialog's finished style: the figure title's own, the panel
   *  labels' shared font fields, or one panel's title — one store update,
   *  one Undo step. An emptied style clears its key, back to the defaults. */
  const applyFigureText = (element: FigureTextElement, panelKeyValue: string | undefined, style: TextStyle) => {
    const cleaned = cleanTextStyle(style);
    if (element === "figureTitle") set({ figureTitleStyle: cleaned });
    else if (element === "labels") {
      // The labels' size lives in fontSizePt, not in a fontSize field:
      // map the dialog's size onto it (clamped to the labels' 8–28 pt
      // range, as the Labels section and the file reader do) and keep
      // the stray fontSize key out of labelStyle — no renderer reads it
      // and the file reader drops it, so a typed size silently reverted.
      const { fontSize, ...rest } = cleaned ?? {};
      set({
        labelStyle: {
          position: labelStyle.position,
          fontSizePt:
            fontSize !== undefined
              ? Math.max(8, Math.min(28, Math.round(fontSize)))
              : labelStyle.fontSizePt,
          bold: labelStyle.bold,
          ...rest,
        },
      });
    }
    else
      setPanels(
        panels.map((p) => {
          if (panelKey(p) !== panelKeyValue) return p;
          const next = { ...p };
          if (cleaned) next.titleStyle = cleaned;
          else delete next.titleStyle;
          return next;
        }),
      );
  };
  const [addGraphId, setAddGraphId] = React.useState("");
  const [addAnalysisId, setAddAnalysisId] = React.useState("");
  // Panels a preset dropped from the grid (seq 308): their graphs are still
  // in the project, just unassigned — listed below the preset picker until
  // they are added back (here, or through "Add a graph…").
  const [unplacedPanels, setUnplacedPanels] = React.useState<FigurePanel[]>([]);
  const [exportFormat, setExportFormat] = React.useState<ExportFormat>("png");
  const [exportPresetChoice, setExportPresetChoice] = React.useState<"custom" | ExportPreset>("custom");
  const [colorMode, setColorMode] = React.useState<ColorMode>("color");
  // How a Send to Office goes in, and how it looks (seq 217): the
  // picture itself, a linked picture, or an embedded object with the
  // source data inside — in color, grayscale, or black and white.
  // Keynote takes the picture only; link and embed refuse there.
  // Remembered (seq 217 remainder): one send's choice is the next send's.
  const [officeInsert, setOfficeInsert] = React.useState<OfficeInsert>(
    () => readOfficeSendOptions().insert ?? "picture",
  );
  const [officeDisplay, setOfficeDisplay] = React.useState<OfficeDisplay>(
    () => readOfficeSendOptions().display ?? "color",
  );
  const chooseOfficeSend = (next: { insert: OfficeInsert; display: OfficeDisplay }) => {
    setOfficeInsert(next.insert);
    setOfficeDisplay(next.display);
    rememberOfficeSendOptions(next);
  };
  const [exportDepth, setExportDepth] = React.useState<ColorDepth>("24bit");
  const [exporting, setExporting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [sizeError, setSizeError] = React.useState<string | null>(null);
  // The drawn panel elements, for per-panel export (the graph's own export path).
  const plottedRef = React.useRef(new Map<string, HTMLElement>());
  // The view-only zoom, shared with the View ▸ Zoom menu (seq 239): the
  // figure is scaled to the visible pane until the user zooms by hand
  // (Ctrl+scroll), which sets an explicit zoom; Reset returns to the fit.
  // The saved figure size never changes — fitting only scales the view.
  const canvasRef = React.useRef<HTMLDivElement>(null);
  const { zoom, explicit: explicitZoom, setFit, setExplicit: setExplicitZoom } = useZoom(node.id);
  const zoomRef = React.useRef(zoom);
  zoomRef.current = zoom;

  // A frozen figure (seq 237) draws each panel from its snapshot: the
  // panels read their parent tables' data, so hand them the snapshot
  // tables instead of the live ones — and the snapshot graphs instead of
  // the live ones, so a graph re-frozen afterwards can't override the
  // figure's snapshot (Issue #73). Exports render from the same frozen
  // nodes (figure-export.ts calls frozenFigureNodes — Issues #50 / #73).
  const figureNodes = React.useMemo(
    () => frozenFigureNodes(node, nodes),
    [node, nodes],
  );

  // Ctrl+scroll zooms by hand, as in the graph view (seq 239).
  React.useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setExplicitZoom(clamp(zoomRef.current * (1 - e.deltaY * 0.01), ZOOM_LIMITS));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [setExplicitZoom]);

  const graphs = Object.values(nodes).filter((n) => n.type === "graph");
  const analyses = Object.values(nodes).filter((n) => n.type === "analysis");
  const available = graphs.filter((g) => !panels.some((p) => p.graphId === g.id));
  const missing = missingPanels(panels, figureNodes);
  const legend = sharedLegendCheck(panels, figureNodes);
  const dupes = duplicateLabels(panels);

  // Places a panel where its whole span fits (seq 724 fix): the
  // requested cell, else the first free rectangle, else a grid grown
  // by the span — never stacked on top of another panel. A duplicated
  // 2×1 panel in a nearly full 2×2 used to take the first free cell
  // and overlap its neighbour.
  const insertPanel = (panel: FigurePanel, at?: { row: number; col: number }) => {
    const panels = panelsRef.current;
    const grid = gridRef.current;
    const { panel: placed, grid: nextGrid } = placeFigurePanel(panels, grid, panel, at);
    const next = assignLabels([...panels, placed]);
    set({ panels: next, grid: nextGrid });
    setSelectedKey(panelKey(placed));
  };

  const addPanel = (graphId: string, at?: { row: number; col: number }) => {
    const graph = nodes[graphId];
    if (!graph) return;
    insertPanel(
      {
        graphId,
        graphName: graph.name,
        label: "",
        title: "",
        row: 0,
        col: 0,
        rowSpan: 1,
        colSpan: 1,
      },
      at,
    );
    setAddGraphId("");
  };

  // A results panel (seq 324): bound to an analysis node by id, drawing
  // its live results table — never a copy, so a recompute moves it.
  const addResultsPanel = (analysisId: string, at?: { row: number; col: number }) => {
    const analysis = nodes[analysisId];
    if (!analysis) return;
    setError(null);
    insertPanel(
      {
        graphId: "",
        kind: "results",
        analysisId,
        analysisName: analysis.name,
        label: "",
        title: "",
        row: 0,
        col: 0,
        rowSpan: 1,
        colSpan: 1,
      },
      at,
    );
    setAddAnalysisId("");
  };

  const addBlankPanel = (at?: { row: number; col: number }) => {
    setError(null);
    insertPanel({ graphId: "", kind: "blank", label: "", title: "", row: 0, col: 0, rowSpan: 1, colSpan: 1 }, at);
  };

  const addImagePanel = async (file: File, at?: { row: number; col: number }) => {
    setError(null);
    let dataUrl: string;
    try {
      dataUrl = await readAsDataUrl(file);
    } catch {
      setError("Couldn't read the image file.");
      return;
    }
    if (!validFigureImageData(dataUrl)) {
      setError(
        dataUrl.length > FIGURE_IMAGE_MAX_DATA_URL
          ? `That image is too large to embed (at most ${FIGURE_IMAGE_MAX_DATA_URL.toLocaleString()} characters as a data URL). Use Link Image… to reference the file instead, or a smaller image.`
          : "That file isn't an image Titer can embed.",
      );
      return;
    }
    insertPanel(
      {
        graphId: "",
        kind: "image",
        imageData: dataUrl,
        imageName: file.name,
        label: "",
        title: "",
        row: 0,
        col: 0,
        rowSpan: 1,
        colSpan: 1,
      },
      at,
    );
  };

  // A linked image panel (seq 725): the file stays where it is and the
  // panel stores its path — relative to the project when it can be, so
  // the two move together. An absolute path is flagged: it names a
  // place on this disk, and anyone opening the project elsewhere will
  // be asked to locate the image.
  const linkImage = async (at?: { row: number; col: number }) => {
    const path = await pickImageFile("Link an image");
    if (!path) return;
    const { ref: picked, absolute } = linkedRefFor(filePath, path);
    // The user just picked this file here: that click is the consent
    // the native containment boundary requires for an absolute target.
    const ref = absolute ? { ...picked, approvedAbsolute: true } : picked;
    setError(
      absolute
        ? `Linked by its full path (${path}) — that path is stored in the project and names this disk. Save the project near the image to link it relatively instead.`
        : null,
    );
    insertPanel(
      {
        graphId: "",
        kind: "image",
        image: ref,
        imageName: pathBasename(path),
        label: "",
        title: "",
        row: 0,
        col: 0,
        rowSpan: 1,
        colSpan: 1,
      },
      at,
    );
  };

  // A Locate that picks the same file must still retry the read
  // (Low#52): the per-panel retry count is part of the reload key below.
  const [locateRetries, setLocateRetries] = React.useState<Record<string, number>>({});
  const locateImage = async (panel: FigurePanel) => {
    // The panel's identity before the picker (sweep 131): an image
    // panel's key is its cell, so a move while the picker is open
    // changes the key and the match below found nothing — Locate
    // silently did nothing (or relinked whichever panel moved into
    // the vacated cell).
    const wasKey = panelKey(panel);
    const wasPath = panel.image?.path;
    const wasName = panel.imageName;
    const path = await pickImageFile("Locate the linked image");
    if (!path) return;
    const { ref: picked, absolute } = linkedRefFor(filePath, path);
    const ref = absolute ? { ...picked, approvedAbsolute: true } : picked;
    setError(
      absolute
        ? `Linked by its full path (${path}) — that path is stored in the project and names this disk.`
        : null,
    );
    // Match by panel key in the LATEST panels (Med #28): the object the
    // picker was opened from may have been recreated by a concurrent
    // edit, and the render-time array would overwrite that edit. When
    // the key no longer stands (the panel moved, sweep 131), fall
    // back to the unique image panel still pointing at the old file;
    // when even that fails, say so instead of silently doing nothing.
    const latest = panelsRef.current;
    let target = latest.find((p) => panelKey(p) === wasKey && p.kind === "image" && p.image?.path === wasPath);
    if (!target) {
      const candidates = latest.filter(
        (p) => p.kind === "image" && p.image?.path === wasPath && p.imageName === wasName,
      );
      if (candidates.length === 1) target = candidates[0];
    }
    if (!target) {
      setError("That panel moved or changed while you were locating its image, so nothing was relinked — try Locate again.");
      return;
    }
    const key = panelKey(target);
    setLocateRetries((prev) => ({ ...prev, [key]: (prev[key] ?? 0) + 1 }));
    setPanels(
      latest.map((p) =>
        p === target ? { ...p, image: ref, imageName: pathBasename(path), imageData: undefined } : p,
      ),
    );
  };

  // Duplicate Panel (seq 724): a graph panel's copy duplicates the graph
  // first (a graph appears in a figure only once); blank and image
  // panels copy as they are. The copy takes the first free cell and a
  // fresh label.
  const duplicatePanel = (panel: FigurePanel) => {
    setError(null);
    if (isGraphPanel(panel)) {
      const graph = nodes[panel.graphId];
      if (!graph) return;
      const copyId = duplicateNode(panel.graphId);
      insertPanel({ ...panel, graphId: copyId, graphName: graph.name, label: "", labelManual: false });
      // duplicateNode activates the graph copy (the store's duplicate
      // reducer sets activeNodeId); duplicating a panel must stay in
      // this figure, where the new panel is selected (sweep 127).
      setActiveNode(node.id);
    } else {
      insertPanel({ ...panel, label: "", labelManual: false });
    }
  };

  // Linked panels' pictures, loaded for display (seq 725): by panel key,
  // a data URL or the sentence saying why it couldn't be read. The
  // export loads its own and embeds them.
  const [linkedImages, setLinkedImages] = React.useState<Record<string, { url?: string; error?: string }>>({});
  const linkedKey = panels
    .filter((panel) => panel.kind === "image" && panel.image && !panel.imageData)
    .map((panel) => `${panelKey(panel)}:${panel.image!.path}:${locateRetries[panelKey(panel)] ?? 0}`)
    .join("|");
  React.useEffect(() => {
    let live = true;
    for (const panel of panels) {
      if (panel.kind !== "image" || !panel.image || panel.imageData) continue;
      const key = panelKey(panel);
      void loadLinkedImageDataUrl(panel, filePath)
        .then((url) => live && setLinkedImages((prev) => ({ ...prev, [key]: { url } })))
        .catch(
          (err: unknown) =>
            live &&
            setLinkedImages((prev) => ({
              ...prev,
              [key]: { error: err instanceof Error ? err.message : String(err) },
            })),
        );
    }
    return () => {
      live = false;
    };
    // Reload when the set of linked panels or the project's place changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedKey, filePath]);

  // The context menus (seq 724): native, like every other right-click in
  // the app. A panel's menu acts on that panel; an empty cell's adds
  // land in that cell. Keyboard: ContextMenu / Shift+F10 on a focused
  // panel or cell opens the same menu.
  const imageInputRef = React.useRef<HTMLInputElement>(null);
  const imageTargetRef = React.useRef<{ row: number; col: number } | undefined>(undefined);
  // Low#53: the cell menu marks its pick so the input's click handler
  // keeps that explicit target; an inspector (label) open clears any
  // target a canceled menu pick left behind instead of inheriting it.
  const imagePickFromMenuRef = React.useRef(false);
  const runMenuItem = (id: string, panel?: FigurePanel, at?: { row: number; col: number }) => {
    if (id.startsWith("add-graph:")) {
      const graphId = id.slice("add-graph:".length);
      if (graphId !== "none") addPanel(graphId, at);
    } else if (id.startsWith("add-results:")) {
      const analysisId = id.slice("add-results:".length);
      if (analysisId !== "none") addResultsPanel(analysisId, at);
    } else if (id === "open-graph" && panel) setActiveNode(panel.graphId);
    else if (id === "open-analysis" && panel?.analysisId) setActiveNode(panel.analysisId);
    else if (id === "locate-image" && panel) void locateImage(panel);
    else if (id === "add-image") {
      imageTargetRef.current = at;
      imagePickFromMenuRef.current = true;
      imageInputRef.current?.click();
    } else if (id === "add-linked-image") void linkImage(at);
    else if (id === "add-blank") addBlankPanel(at);
    else if (id === "duplicate-panel" && panel) duplicatePanel(panel);
    else if (id === "delete-panel" && panel) removePanel(panel);
    else if ((id === "panel-title" || id === "panel-label") && panel) {
      setSelectedKey(panelKey(panel));
      setSelectedText({
        nodeId: node.id,
        kind: "figure",
        element: id === "panel-title" ? "panelTitle" : "labels",
        ...(id === "panel-title" ? { panelKey: panelKey(panel) } : {}),
      });
    }
  };
  const showMenu = (
    items: FigureMenuItem[],
    panel: FigurePanel | undefined,
    at: { row: number; col: number } | undefined,
    event: { clientX: number; clientY: number },
  ) => {
    const toPopup = (list: FigureMenuItem[]): Parameters<typeof popupMenu>[0] =>
      list.map((item) =>
        "items" in item
          ? { text: item.label, items: toPopup(item.items) }
          : {
              text: item.label,
              ...(item.enabled === false ? { enabled: false } : {}),
              action: () => runMenuItem(item.id, panel, at),
            },
      );
    void popupMenu(toPopup(items), event);
  };
  const panelMenu = (panel: FigurePanel, event: { clientX: number; clientY: number }) => {
    setSelectedKey(panelKey(panel));
    showMenu(
      figurePanelMenu(
        panel,
        available,
        nodes[panel.graphId]?.name,
        analyses.map((a) => ({ id: a.id, name: a.name })),
      ),
      panel,
      undefined,
      event,
    );
  };
  const cellMenu = (row: number, col: number, event: { clientX: number; clientY: number }) =>
    showMenu(
      figureCellMenu(
        available,
        analyses.map((a) => ({ id: a.id, name: a.name })),
      ),
      undefined,
      { row, col },
      event,
    );
  const menuKey = (open: (event: { clientX: number; clientY: number }) => void) => (e: React.KeyboardEvent) => {
    if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      open({ clientX: rect.left + 24, clientY: rect.top + 24 });
    }
  };

  const removePanel = (panel: FigurePanel) => {
    setPanels(panels.filter((p) => p !== panel));
    if (selectedKey === panelKey(panel)) setSelectedKey(null);
  };

  const movePanel = (panel: FigurePanel, dr: number, dc: number) => {
    const row = panel.row + dr;
    const col = panel.col + dc;
    if (row < 0 || col < 0 || row + panel.rowSpan > grid.rows || col + panel.colSpan > grid.cols) return;
    const occupant = panels.find((p) => p !== panel && row < p.row + p.rowSpan && p.row < row + panel.rowSpan && col < p.col + p.colSpan && p.col < col + panel.colSpan);
    const next = panels.map((p) => {
      if (p === panel) return { ...p, row, col };
      if (occupant && p === occupant) return { ...p, row: panel.row, col: panel.col };
      return p;
    });
    setPanels(next);
  };

  const resizePanel = (panel: FigurePanel, rowSpan: number, colSpan: number) => {
    const next = { ...panel, rowSpan: Math.max(1, rowSpan), colSpan: Math.max(1, colSpan) };
    const clamped = clampPanel(next, grid);
    if (panels.some((p) => p !== panel && panelsOverlap(clamped, p))) {
      setError("That span would overlap another panel.");
      return;
    }
    setError(null);
    setPanels(panels.map((p) => (p === panel ? clamped : p)));
  };

  const setLabel = (panel: FigurePanel, label: string) => {
    const next = panels.map((p) =>
      p === panel ? { ...p, label, labelManual: label.trim() !== "" } : p,
    );
    if (duplicateLabels(next).length) {
      setError(`Two panels can't share the label “${label}”.`);
      return;
    }
    setError(null);
    setPanels(assignLabels(next));
  };

  const changeSize = (widthIn: number | null, heightIn: number | null) => {
    const size = { widthIn: widthIn ?? figureSize.widthIn, heightIn: heightIn ?? figureSize.heightIn };
    const checked = validateFigureSize(size);
    if (checked.reason) {
      setSizeError(checked.reason);
      return;
    }
    setSizeError(null);
    set({ figureSize: checked.size! });
  };

  const changeGrid = (rows: number | null, cols: number | null) => {
    const next = {
      rows: Math.max(1, Math.min(6, rows ?? grid.rows)),
      cols: Math.max(1, Math.min(FIGURE_MAX_COLS, cols ?? grid.cols)),
    };
    set({ grid: next, panels: panels.map((p) => clampPanel(p, next)) });
  };

  // A preset only changes the grid shape — it never deletes a graph. Panels
  // that no longer fit are listed as unplaced (their graphs stay in the
  // project), and a graph unplaced by an earlier pick stays listed until it
  // is back in the figure.
  const currentPreset = FIGURE_ARRANGEMENT_PRESETS.find((p) => p.rows === grid.rows && p.cols === grid.cols) ?? null;
  const unplacedKey = (p: FigurePanel): string =>
    (p.kind ?? "graph") === "graph" ? `graph-${p.graphId}` : `${p.kind}-${p.row}-${p.col}`;
  const unplacedName = (p: FigurePanel): string =>
    (p.kind ?? "graph") === "graph"
      ? (nodes[p.graphId]?.name ?? p.graphName ?? p.graphId)
      : p.kind === "image"
        ? (p.imageName ?? "Image panel")
        : "Blank panel";
  const visibleUnplaced = unplacedPanels.filter((p) =>
    (p.kind ?? "graph") === "graph" ? !panels.some((q) => q.graphId === p.graphId) : true,
  );
  const applyPreset = (preset: { rows: number; cols: number }) => {
    const next = applyFigurePreset(panels, preset);
    set({ grid: next.grid, panels: next.panels });
    setUnplacedPanels((prev) => {
      const backIn = new Set(next.panels.map(unplacedKey));
      const merged = prev.filter((p) => !backIn.has(unplacedKey(p)));
      for (const p of next.unplaced) if (!merged.some((q) => unplacedKey(q) === unplacedKey(p))) merged.push(p);
      return merged;
    });
  };
  const reAddUnplaced = (panel: FigurePanel) => {
    insertPanel(panel);
    setUnplacedPanels((prev) => prev.filter((p) => unplacedKey(p) !== unplacedKey(panel)));
  };

  const onExport = async () => {
    setExporting(true);
    try {
      await saveFigureImage(node, nodes, exportFormat, dpi, node.name, colorMode, { rootOrder, projectPath: filePath }, exportDepth);
    } finally {
      setExporting(false);
    }
  };

  // One-click Send to Word / PowerPoint for the whole layout (v2 item 19).
  const onSendToOffice = async (target: OfficeTarget) => {
    setExporting(true);
    try {
      await sendFigureToOffice(node, nodes, target, dpi, node.name, { rootOrder, projectPath: filePath }, {
        insert: officeInsert,
        display: officeDisplay,
        // An embedded object carries the panels' source tables with it
        // (seq 217) — the helper reads them off the project state.
        embeddedData:
          officeInsert === "embed"
            ? officeEmbedData({ nodes, rootOrder, childOrder, activeNodeId: node.id }, [], [node.id])
            : undefined,
        graphId: node.id,
        projectBytes:
          officeInsert === "embed"
            ? officeProjectBytes({ nodes, rootOrder, childOrder, activeNodeId: node.id })
            : undefined,
      });
    } finally {
      setExporting(false);
    }
  };

  const widthPx = Math.round(figureSize.widthIn * SCREEN_PX_PER_IN);
  const heightPx = Math.round(figureSize.heightIn * SCREEN_PX_PER_IN);
  const cellW = widthPx / grid.cols;
  const cellH = heightPx / grid.rows;

  React.useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const update = () => setFit(fitZoom(el.clientWidth, el.clientHeight, widthPx, heightPx));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [widthPx, heightPx, setFit]);

  const inspector = (
    <>
      <Section title="Panels">
        <div className="flex flex-col gap-2">
          <Select
            value={addGraphId}
            onChange={(v) => setAddGraphId(v)}
            placeholder={available.length ? "Add a graph…" : "All graphs are already in this figure"}
            options={available.map((g) => ({
              value: g.id,
              label: `${nodes[g.parentId ?? ""]?.name ?? ""} — ${g.name} (${GRAPHS[g.graphType!]?.label ?? g.graphType})`,
            }))}
          />
          <Button disabled={!addGraphId} onClick={() => addGraphId && addPanel(addGraphId)}>
            Add Panel
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" className="flex-1" onClick={() => addBlankPanel()}>
              Add Blank Panel
            </Button>
            <label className="flex-1">
              <span className="flex cursor-pointer items-center justify-center rounded border border-separator px-2 py-1 text-regular hover:bg-hover">
                Add Image Panel…
              </span>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*,.tif,.tiff"
                className="hidden"
                aria-label="Add an image panel"
                onClick={() => {
                  // Low#53: a menu open arrives marked (keep its target);
                  // any other open (the inspector label) starts clean, so
                  // a canceled menu pick's cell is never reused here.
                  if (imagePickFromMenuRef.current) {
                    imagePickFromMenuRef.current = false;
                  } else {
                    imageTargetRef.current = undefined;
                  }
                }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void addImagePanel(file, imageTargetRef.current);
                  imageTargetRef.current = undefined;
                }}
              />
            </label>
          </div>
          <Button variant="ghost" onClick={() => void linkImage()}>
            Link Image Panel…
          </Button>
          <Select
            value={addAnalysisId}
            onChange={(v) => setAddAnalysisId(v)}
            placeholder={analyses.length ? "Add a results panel…" : "No analyses in this project yet"}
            options={analyses.map((a) => ({
              value: a.id,
              label: `${nodes[a.parentId ?? ""]?.name ?? "—"} — ${a.name}`,
            }))}
          />
          <Button disabled={!addAnalysisId} onClick={() => addAnalysisId && addResultsPanel(addAnalysisId)}>
            Add Results Panel
          </Button>
          <p className="text-small text-secondary">
            A graph can appear in a figure only once — to use it twice, duplicate the graph first (or right-click
            its panel and Duplicate Panel). A blank panel is an empty cell for layout; an image panel embeds a
            picture (a gel, blot or photo) beside the graphs, or links the file by path when it is too large to
            embed — the export embeds it either way. A results panel shows a bound analysis&apos;s live results table:
            it updates when the analysis recomputes, and freezing the figure pins it like the graphs. Or drag a graph from the sidebar onto a panel — or drag a
            panel onto another — to arrange the figure. Right-click a panel or an empty cell for its menu.
          </p>
          {error && <p className="text-small text-support-red">{error}</p>}
          {selected && (
            <div className="flex flex-col gap-2 border-t border-separator pt-2">
              <Field label="Label">
                <Input
                  value={selected.label}
                  aria-label="Panel label"
                  onChange={(e) => setLabel(selected, e.target.value)}
                />
              </Field>
              <p className="text-small text-secondary">
                Labels are assigned A, B, C… in reading order; a label you type sticks to the panel when it moves.
              </p>
              <Field label="Panel title">
                <Input
                  value={selected.title}
                  aria-label="Panel title"
                  placeholder="Optional"
                  onChange={(e) =>
                    setPanels(panels.map((p) => (p === selected ? { ...p, title: e.target.value } : p)))
                  }
                />
              </Field>
              <Field label="Rows spanned">
                <NumberInput
                  value={selected.rowSpan}
                  aria-label="Rows spanned"
                  onChange={(v) => v !== null && resizePanel(selected, v, selected.colSpan)}
                />
              </Field>
              <Field label="Columns spanned">
                <NumberInput
                  value={selected.colSpan}
                  aria-label="Columns spanned"
                  onChange={(v) => v !== null && resizePanel(selected, selected.rowSpan, v)}
                />
              </Field>
              <div className="flex gap-1">
                <Button onClick={() => movePanel(selected, 0, -1)}>←</Button>
                <Button onClick={() => movePanel(selected, 0, 1)}>→</Button>
                <Button onClick={() => movePanel(selected, -1, 0)}>↑</Button>
                <Button onClick={() => movePanel(selected, 1, 0)}>↓</Button>
                {(selected.kind ?? "graph") === "graph" && (
                  <Button
                    onClick={() => {
                      const graph = nodes[selected.graphId];
                      if (graph) setActiveNode(graph.id);
                    }}
                  >
                    Open Graph
                  </Button>
                )}
                <Button variant="ghost" onClick={() => removePanel(selected)}>
                  Remove
                </Button>
              </div>
            </div>
          )}
        </div>
      </Section>
      <Section title="Layout">
        <div className="flex flex-col gap-2">
          <Field label="Rows">
            <NumberInput value={grid.rows} aria-label="Grid rows" onChange={(v) => changeGrid(v, null)} />
          </Field>
          <Field label="Columns">
            <NumberInput value={grid.cols} aria-label="Grid columns" onChange={(v) => changeGrid(null, v)} />
          </Field>
          <Field label="Arrangement preset">
            <Select
              value={currentPreset ? presetLabel(currentPreset) : ""}
              onChange={(v) => {
                const preset = parseFigurePreset(v);
                if (preset) applyPreset(preset);
              }}
              placeholder="Custom arrangement"
              options={FIGURE_ARRANGEMENT_PRESETS.map((p) => ({
                value: presetLabel(p),
                label: `${presetLabel(p)} — ${p.rows * p.cols} panel${p.rows * p.cols === 1 ? "" : "s"}`,
              }))}
            />
          </Field>
          {visibleUnplaced.length > 0 && (
            <div className="flex flex-col gap-1">
              <p className="text-small text-secondary">
                Unplaced by the preset — the graph is still in the project, just not in this figure:
              </p>
              {visibleUnplaced.map((p) => (
                <div key={unplacedKey(p)} className="flex items-center justify-between gap-2">
                  <span className="text-small">{unplacedName(p)}</span>
                  <Button variant="ghost" onClick={() => reAddUnplaced(p)}>
                    Add back
                  </Button>
                </div>
              ))}
            </div>
          )}
          <p className="text-small text-secondary">
            A preset only changes the grid — it never deletes a graph. A graph that no longer fits is listed above,
            ready to add back.
          </p>
          <Field label={`Width (${measurementUnit === "cm" ? "cm" : "in"})`}>
            <NumberInput
              value={lengthInUnit(figureSize.widthIn, measurementUnit)}
              aria-label={`Figure width in ${measurementUnit === "cm" ? "centimeters" : "inches"}`}
              onChange={(v) => changeSize(v === null ? null : lengthToInches(v, measurementUnit), null)}
            />
          </Field>
          <Field label={`Height (${measurementUnit === "cm" ? "cm" : "in"})`}>
            <NumberInput
              value={lengthInUnit(figureSize.heightIn, measurementUnit)}
              aria-label={`Figure height in ${measurementUnit === "cm" ? "centimeters" : "inches"}`}
              onChange={(v) => changeSize(null, v === null ? null : lengthToInches(v, measurementUnit))}
            />
          </Field>
          {sizeError && <p className="text-small text-support-red">{sizeError}</p>}
          <Field label="Figure title">
            <Input
              value={figureTitle}
              aria-label="Figure title"
              placeholder="Optional"
              onChange={(e) => set({ figureTitle: e.target.value })}
            />
          </Field>
          <Field label="Background color">
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={figureBackground}
                aria-label="Figure background color"
                onChange={(e) => set({ figureBackground: e.target.value })}
              />
              <span className="text-small text-secondary">{figureBackground}</span>
              {node.figureBackground && (
                <Button variant="ghost" onClick={() => set({ figureBackground: undefined })}>
                  White
                </Button>
              )}
            </div>
          </Field>
          <p className="text-small text-secondary">
            Blank cells and the margins around panels show the background color, in the editor and on export.
          </p>
        </div>
      </Section>
      <Section title="Labels">
        <div className="flex flex-col gap-2">
          <Field label="Position">
            <Select
              value={labelStyle.position}
              onChange={(v) => set({ labelStyle: { ...labelStyle, position: v } })}
              options={LABEL_POSITIONS}
            />
          </Field>
          <Field label="Font size (pt)">
            <NumberInput
              value={labelStyle.fontSizePt}
              aria-label="Label font size in points"
              onChange={(v) => v !== null && set({ labelStyle: { ...labelStyle, fontSizePt: Math.max(8, Math.min(28, v)) } })}
            />
          </Field>
          <Field label="Bold">
            <Switch checked={labelStyle.bold} onChange={(v) => set({ labelStyle: { ...labelStyle, bold: v } })} />
          </Field>
        </div>
      </Section>
      <Section title="Legend">
        <div className="flex flex-col gap-2">
          <Field label="Shared legend">
            <Switch
              checked={sharedLegend === "shared"}
              disabled={sharedLegend !== "shared" && !legend.ok}
              onChange={(v) => set({ sharedLegend: v ? "shared" : "none" })}
            />
          </Field>
          {!legend.ok && sharedLegend !== "shared" && (
            <p className="text-small text-secondary">{legend.reason}</p>
          )}
          {sharedLegend === "shared" && (
            <p className="text-small text-secondary">One legend below the grid; per-panel legends are hidden.</p>
          )}
        </div>
      </Section>
      <Section title="Export">
        <div className="flex flex-col gap-2">
          <Field label="Preset">
            <Segmented
              value={exportPresetChoice}
              onChange={(v) => {
                setExportPresetChoice(v);
                if (v !== "custom") {
                  const picked = exportPreset(v)!;
                  setExportFormat(picked.format);
                  set({ dpi: picked.dpi });
                }
              }}
              options={[
                { value: "custom" as const, label: "Custom" },
                ...EXPORT_PRESETS.map((p) => ({ value: p.value, label: p.label })),
              ]}
            />
          </Field>
          <RadioList
            value={exportFormat}
            onChange={(f) => {
              setExportPresetChoice("custom");
              setExportFormat(f);
              // CMYK has no form for PNG/JPEG/SVG/BMP: picking one of
              // those drops the colour back to Color. Monochrome has no
              // form outside TIFF: leaving TIFF drops it back too.
              if (colorMode === "cmyk" && f !== "eps" && f !== "pdf" && f !== "tiff") setColorMode("color");
              if (colorMode === "monochrome" && f !== "tiff") setColorMode("color");
            }}
            options={EXPORT_FORMATS}
          />
          <Field label="Colour">
            <Segmented
              value={colorMode}
              onChange={(v) => setColorMode(v)}
              // The modes offered depend on the format (seq 216): TIFF
              // takes all four, EPS/PDF take colour/grayscale/CMYK, the
              // rest take colour/grayscale.
              options={colorModesFor(exportFormat).map((m) => ({ value: m.value, label: m.label }))}
            />
          </Field>
          {exportFormat === "tiff" && colorMode === "color" && (
            <Field label="Colour depth">
              <Segmented
                value={exportDepth}
                onChange={(v) => setExportDepth(v)}
                options={COLOR_DEPTHS.map((d) => ({ value: d.value, label: d.label }))}
              />
            </Field>
          )}
          {exportFormat !== "svg" && exportFormat !== "eps" && exportFormat !== "pdf" && (
            <Field label="Resolution (DPI)">
              <Segmented
                value={dpi}
                onChange={(v) => {
                  setExportPresetChoice("custom");
                  set({ dpi: v });
                }}
                options={FIGURE_RESOLUTIONS.map((r) => ({ value: r as Resolution, label: `${r} DPI` }))}
              />
            </Field>
          )}
          <Button disabled={!panels.length || exporting} onClick={onExport}>
            {exporting
              ? "Exporting…"
              : exportFormat === "svg" || exportFormat === "eps" || exportFormat === "pdf"
                ? "Export Figure"
                : `Export Figure (${dpi} DPI)`}
          </Button>
          <Button
            variant="ghost"
            disabled={!panels.length || exporting}
            onClick={() => copyFigureImage(node, nodes, dpi, colorMode, { rootOrder, projectPath: filePath })}
          >
            Copy Figure (PDF)
          </Button>
          <Field label="Insert as">
            <Segmented
              value={officeInsert}
              onChange={(insert) => chooseOfficeSend({ insert, display: officeDisplay })}
              options={OFFICE_INSERTS}
            />
          </Field>
          <Field label="Display">
            <Segmented
              value={officeDisplay}
              onChange={(display) => chooseOfficeSend({ insert: officeInsert, display })}
              options={OFFICE_DISPLAYS}
            />
          </Field>
          <div className="flex gap-2">
            <Button
              variant="ghost"
              className="flex-1"
              disabled={!panels.length || exporting}
              onClick={() => void onSendToOffice("word")}
            >
              Send to Word…
            </Button>
            <Button
              variant="ghost"
              className="flex-1"
              disabled={!panels.length || exporting}
              onClick={() => void onSendToOffice("powerpoint")}
            >
              Send to PowerPoint…
            </Button>
            {isMacOs() && (
              <Button
                variant="ghost"
                className="flex-1"
                disabled={!panels.length || exporting}
                onClick={() => void onSendToOffice("keynote")}
              >
                Send to Keynote…
              </Button>
            )}
          </div>
          <p className="text-small text-secondary">
            Send to Word / PowerPoint saves a Word or PowerPoint file with the whole figure in it. As a picture it
            goes in as an image; as a link the picture is saved next to the document and referenced; as an embedded
            object the panels&apos; data travels inside the file. Keynote places the picture and always embeds it,
            so linked and embedded objects are for Word and PowerPoint only.
            {isMacOs() &&
              " Send to Keynote creates the presentation in Keynote instead (macOS only) — Keynote saves the .key file."}
          </p>
          {hasEmptyCell(panels, grid) && (
            <p className="text-small text-secondary">The figure has an empty cell — it exports blank.</p>
          )}
        </div>
      </Section>
    </>
  );

  return (
    <WithInspector
      title={node.name}
      tags={["Figure"]}
      node={node}
      actions={<AddFloatingNoteButton node={node} />}
      settings={inspector}
    >
      <div className="relative min-h-0 flex-1">
        {/* eslint-disable jsx-a11y/no-noninteractive-tabindex, jsx-a11y/no-noninteractive-element-interactions -- the figure's scroll canvas is deliberately focusable so keyboard users land on it, hear its name, and zoom it by keyboard; its panels keep their own semantics */}
        <div
          ref={canvasRef}
          role="region"
          tabIndex={0}
          aria-label="Figure canvas. Press + to zoom in, - to zoom out, 0 to reset the zoom."
          className="absolute inset-0 overflow-auto bg-desk focus-visible:shadow-[inset_0_0_0_2px_var(--color-accent)] focus-visible:outline-none"
          onKeyDown={(e) => {
            // Keyboard zoom (seq 319): the pinch's equivalent on the
            // canvas itself, ignored inside fields.
            const action = zoomKeyAction(e.key);
            if (!action) return;
            if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
            e.preventDefault();
            if (action === "in") setExplicitZoom(zoomInStep(zoomRef.current));
            // At or below the floor zoom-out would zoom IN to it (the
            // button is disabled there too): no-op. Only reset returns
            // to the fit; falling through would zoom IN from the floor.
            else if (action === "out") {
              if (zoomRef.current > ZOOM_LIMITS.min) setExplicitZoom(zoomOutStep(zoomRef.current));
            } else setExplicitZoom(null);
          }}
          onClick={(e) => {
            // Selected Text (2.0.20 F13): a click on the desk, outside the
            // panels and their text, clears the picked text (panel clicks
            // own their own clearing above).
            const t = e.target as Element;
            if (!t.closest?.("[data-text-element]") && !t.closest?.("[data-figure-drop]")) clearSelectedText();
          }}
        >
          {panels.length === 0 ? (
            <div
              className="flex h-full items-center justify-center"
              data-figure-drop
              data-figure-id={node.id}
              data-drop-row={0}
              data-drop-col={0}
            >
              <p className="text-regular text-secondary">
                {drag.source
                  ? "Drop a graph here to add the first panel."
                  : "This figure has no panels yet — add a graph above."}
              </p>
            </div>
          ) : (
            <div className="flex min-h-full w-max min-w-full items-center p-12">
              <div className="m-auto shrink-0">
                {figureTitle && (
                  <button
                    type="button"
                    data-text-element="figureTitle"
                    onClick={() => setSelectedText({ nodeId: node.id, kind: "figure", element: "figureTitle" })}
                    className={`mx-auto mb-2 block cursor-pointer text-center text-large-strong${textRing("figureTitle")}`}
                  >
                    {figureTitle}
                  </button>
                )}
                {panels.length === 1 && (
                  <p className="mb-2 text-center text-small text-secondary">
                    A figure with one panel is the same as the graph itself — export the graph instead?
                  </p>
                )}
                {missing.length > 0 && (
                  <p className="mb-2 text-center text-small text-support-red">
                    {missing.length} panel{missing.length === 1 ? "" : "s"} couldn&apos;t be drawn —{" "}
                    {missing.length === 1 ? "its" : "their"} graph is missing.
                  </p>
                )}
                {dupes.length > 0 && (
                  <p className="mb-2 text-center text-small text-support-red">
                    Duplicate label{ dupes.length === 1 ? "" : "s" }: {dupes.join(", ")}.
                  </p>
                )}
                {/* The grid at its saved size, scaled by the zoom: the wrapper takes the
                    scaled size, so the view scrolls to every edge of it. */}
                <div style={{ width: widthPx * zoom, height: heightPx * zoom }}>
                  <div
                    className="relative grid bg-white shadow-sheet"
                    style={{
                      width: widthPx,
                      height: heightPx,
                      transform: `scale(${zoom})`,
                      transformOrigin: "0 0",
                      gridTemplateColumns: `repeat(${grid.cols}, 1fr)`,
                      gridTemplateRows: `repeat(${grid.rows}, 1fr)`,
                      background: figureBackground,
                    }}
                  >
                  {panels.map((panel) => {
                    const graph = nodes[panel.graphId];
                    const isGraph = (panel.kind ?? "graph") === "graph";
                    const w = Math.round(panel.colSpan * cellW);
                    const h = Math.round(panel.rowSpan * cellH);
                    // The cell this panel's drop target covers, highlighted while a drag hovers it.
                    const dropHovered =
                      dropTarget !== null && dropTarget.row === panel.row && dropTarget.col === panel.col;
                    const boundAnalysis =
                      panel.kind === "results" && panel.analysisId ? nodes[panel.analysisId] : undefined;
                    const resultsResult =
                      panel.kind === "results" ? resultsPanelResult(panel, node, nodes) : undefined;
                    const resultsTable = resultsResult ? resultsPanelTable(resultsResult) : null;
                    return (
                      <div
                        key={panelKey(panel)}
                        role="button"
                        tabIndex={0}
                        aria-label={`Panel ${panel.label || `${panel.row + 1},${panel.col + 1}`}`}
                        data-figure-drop
                        data-figure-id={node.id}
                        data-drop-row={panel.row}
                        data-drop-col={panel.col}
                        className={cn(
                          "relative overflow-hidden ring-1 ring-separator",
                          selectedKey === panelKey(panel) && "ring-2 ring-accent",
                          dropHovered && "bg-accent/10 ring-2 ring-accent",
                          isGraph && "cursor-grab",
                        )}
                        style={{ gridRow: `${panel.row + 1} / span ${panel.rowSpan}`, gridColumn: `${panel.col + 1} / span ${panel.colSpan}` }}
                        onKeyDown={(e) => {
                          if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                            e.preventDefault();
                            setSelectedKey(panelKey(panel));
                            clearSelectedText();
                          } else if (e.target === e.currentTarget) {
                            menuKey((event) => panelMenu(panel, event))(e);
                          }
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          panelMenu(panel, e);
                        }}
                        onClick={(e) => {
                          setSelectedKey(panelKey(panel));
                          const hit = (e.target as Element).closest?.("[data-text-element]");
                          const kind = hit?.getAttribute("data-text-element");
                          if (kind === "labels")
                            setSelectedText({ nodeId: node.id, kind: "figure", element: "labels" });
                          else if (kind === "panelTitle")
                            setSelectedText({
                              nodeId: node.id,
                              kind: "figure",
                              element: "panelTitle",
                              panelKey: panelKey(panel),
                            });
                          else clearSelectedText();
                        }}
                        onDoubleClick={() => {
                          if (graph) setActiveNode(graph.id);
                          else if (boundAnalysis) setActiveNode(boundAnalysis.id);
                        }}
                        onPointerDown={(e) => startPanelDrag(e, panel)}
                      >
                        {!isGraph && panel.kind === "blank" ? (
                          <>
                            <div className="flex h-full w-full items-center justify-center">
                              <p className="text-small text-secondary">{panel.unknownKind ? `“${panel.unknownKind}” panel — kept, not drawn` : "Blank panel"}</p>
                            </div>
                            <span
                              data-text-element="labels"
                              className={`absolute top-1 left-2 text-regular font-bold${textRing("labels")}`}
                            >
                              {panel.label}
                            </span>
                            {panel.title && (
                              <span
                              data-text-element="panelTitle"
                              className={`absolute top-1 left-1/2 -translate-x-1/2 text-small font-bold${textRing("panelTitle", panelKey(panel))}`}
                            >
                              {panel.title}
                            </span>
                            )}
                          </>
                        ) : !isGraph && panel.kind === "image" ? (
                          <>
                            {panel.imageData || linkedImages[panelKey(panel)]?.url ? (
                              <img
                                src={panel.imageData ?? linkedImages[panelKey(panel)]!.url}
                                alt={panel.imageName ?? "Image panel"}
                                className="h-full w-full object-contain"
                              />
                            ) : panel.image ? (
                              <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center">
                                <p className="text-small text-secondary">
                                  {linkedImages[panelKey(panel)]?.error ??
                                    `Loading linked image “${panel.imageName ?? panel.image.path}”…`}
                                </p>
                                <Button
                                  variant="ghost"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void locateImage(panel);
                                  }}
                                >
                                  Locate…
                                </Button>
                              </div>
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <p className="text-small text-secondary">No image yet</p>
                              </div>
                            )}
                            <span
                              data-text-element="labels"
                              className={`absolute top-1 left-2 text-regular font-bold${textRing("labels")}`}
                            >
                              {panel.label}
                            </span>
                            {panel.title && (
                              <span
                              data-text-element="panelTitle"
                              className={`absolute top-1 left-1/2 -translate-x-1/2 text-small font-bold${textRing("panelTitle", panelKey(panel))}`}
                            >
                              {panel.title}
                            </span>
                            )}
                          </>
                        ) : !isGraph && panel.kind === "results" ? (
                          <>
                            {resultsTable && resultsTable.rows.length ? (
                              <div className="h-full w-full overflow-auto bg-white px-2 py-1">
                                <table className="w-full text-small">
                                  <thead>
                                    <tr>
                                      {resultsTable.header.map((h, i) => (
                                        <th key={i} className={`font-normal text-secondary ${i === 0 ? "text-left" : "text-right"}`}>
                                          {h}
                                        </th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {resultsTable.rows.map((r, ri) => (
                                      <tr key={ri}>
                                        <td className="text-secondary">{r[0]}</td>
                                        <td className="text-right">{r[1]}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            ) : (
                              <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-white px-2 text-center">
                                <p className="text-small text-secondary">
                                  {!boundAnalysis
                                    ? panel.analysisName
                                      ? `Analysis “${panel.analysisName}” is missing.`
                                      : "The analysis this panel showed is gone."
                                    : resultsResult
                                      ? "This result has no Statistic rows to show in a panel."
                                      : node.frozen
                                        ? "No result was computed when the figure was frozen."
                                        : "Not computed yet — run the analysis to fill this panel."}
                                </p>
                                {!boundAnalysis && (
                                  <Button variant="ghost" onClick={() => removePanel(panel)}>
                                    Remove Panel
                                  </Button>
                                )}
                              </div>
                            )}
                            <span
                              data-text-element="labels"
                              className={`absolute top-1 left-2 text-regular font-bold${textRing("labels")}`}
                            >
                              {panel.label}
                            </span>
                            {panel.title && (
                              <span
                                data-text-element="panelTitle"
                                className={`absolute top-1 left-1/2 -translate-x-1/2 text-small font-bold${textRing("panelTitle", panelKey(panel))}`}
                              >
                                {panel.title}
                              </span>
                            )}
                          </>
                        ) : !graph ? (
                          <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-white px-2 text-center">
                            <p className="text-regular">Graph deleted — pick a replacement</p>
                            <p className="text-small text-secondary">
                              {panel.graphName ? `“${panel.graphName}” is missing.` : "The graph this panel showed is gone."}
                            </p>
                            <Button variant="ghost" onClick={() => removePanel(panel)}>
                              Remove Panel
                            </Button>
                          </div>
                        ) : (
                          <>
                            <PanelPlot
                              graph={figureNodes[panel.graphId] ?? graph}
                              nodes={figureNodes}
                              width={w}
                              height={h}
                              hideLegend={sharedLegend === "shared" && legend.ok}
                              defaultFont={defaultFont}
                              pValueTick={pValueTick}
                              onPlot={(el) => {
                                if (el) plottedRef.current.set(panel.graphId, el);
                                else plottedRef.current.delete(panel.graphId);
                              }}
                            />
                            <span
                              data-text-element="labels"
                              className={`absolute top-1 left-2 text-regular font-bold${textRing("labels")}`}
                            >
                              {panel.label}
                            </span>
                            {panel.title && (
                              <span
                              data-text-element="panelTitle"
                              className={`absolute top-1 left-1/2 -translate-x-1/2 text-small font-bold${textRing("panelTitle", panelKey(panel))}`}
                            >
                              {panel.title}
                            </span>
                            )}
                            <button
                              type="button"
                              className="absolute right-1 bottom-1 rounded bg-black/60 px-1.5 py-0.5 text-small text-white"
                              title="Export this panel (the graph's own export)"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                const el = plottedRef.current.get(panel.graphId);
                                const options = { ...DEFAULT_GRAPH_OPTIONS, ...graph.graphOptions };
                                if (el)
                                  void saveGraphImage(
                                    el,
                                    { width: options.width, height: options.height },
                                    exportFormat,
                                    dpi,
                                    graph.name,
                                    colorMode,
                                    exportDepth,
                                    false,
                                    graphDrawingObjectsExport(graph),
                                  );
                              }}
                            >
                              Export panel
                            </button>
                          </>
                        )}
                      </div>
                    );
                  })}
                  {/* The grid's empty cells: drop targets while a drag runs — a
                      graph dropped on one becomes a new panel there. */}
                  {emptyCells.map(({ row, col }) => {
                    const hovered = dropTarget !== null && dropTarget.row === row && dropTarget.col === col;
                    return (
                      <div
                        key={`empty-${row}-${col}`}
                        data-figure-drop
                        data-figure-id={node.id}
                        data-drop-row={row}
                        data-drop-col={col}
                        role="button"
                        tabIndex={0}
                        aria-label={`Empty cell, row ${row + 1}, column ${col + 1}`}
                        onKeyDown={(e) => {
                          // A role=button stop owes Enter/Space activation:
                          // open the cell menu here, as the filled panels
                          // activate on Enter/Space. Shift+F10/ContextMenu
                          // (menuKey) still opens it for discoverability
                          // parity with the panels.
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            const rect = e.currentTarget.getBoundingClientRect();
                            cellMenu(row, col, { clientX: rect.left + 24, clientY: rect.top + 24 });
                          } else {
                            menuKey((event) => cellMenu(row, col, event))(e);
                          }
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          cellMenu(row, col, e);
                        }}
                        className={cn(
                          "relative flex items-center justify-center border border-dashed",
                          drag.source ? "border-separator" : "border-transparent",
                          hovered && "border-accent bg-accent/10 ring-2 ring-accent",
                        )}
                        style={{ gridRow: `${row + 1}`, gridColumn: `${col + 1}` }}
                      >
                        {drag.source && (
                          <p className="px-2 text-center text-small text-secondary">Drop a graph here</p>
                        )}
                      </div>
                    );
                  })}
                  {/* Drawing objects (seq 238), pinned to the figure in its own
                      px; they export with the figure (seq 418). */}
                  <DrawingObjectsLayer node={node} zoom={zoom} />
                </div>
                </div>
                {sharedLegend === "shared" && legend.entries && (
                  <div className="mt-2 flex justify-center gap-4 text-small">
                    {legend.entries.map((e) => (
                      <span key={e.name} className="flex items-center gap-1">
                        <span className="inline-block size-2.5" style={{ background: e.color }} />
                        {e.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
        {/* Floating notes, over the sheet (not inside the scaled grid, so
            they show on an empty figure too and stay reachable whatever
            the zoom/scroll); the exporters render the figure only, so
            they never reach an exported image. */}
        <FloatingNotesLayer node={node} />
        {/* The zoom cluster (seq 319), as in the graph view: − and +
            always shown; the level resets to the fit once zoomed. */}
        <div className="absolute right-3 bottom-3 z-20 flex items-center gap-1">
          <button
            type="button"
            onClick={() => setExplicitZoom(zoomOutStep(zoomRef.current))}
            disabled={zoom <= ZOOM_LIMITS.min}
            title="Zoom out (-)"
            aria-label={`Zoom out, current zoom ${Math.round(zoom * 100)} percent`}
            className="rounded-full bg-black/70 px-2 py-1 text-small text-white hover:bg-black/80 disabled:opacity-40"
          >
            −
          </button>
          {explicitZoom !== null ? (
            <button
              type="button"
              onClick={() => setExplicitZoom(null)}
              title="Reset zoom to fit"
              aria-label={`Reset zoom to fit, current zoom ${Math.round(zoom * 100)} percent`}
              className="rounded-full bg-black/70 px-2.5 py-1 text-small text-white hover:bg-black/80"
            >
              {Math.round(zoom * 100)}%
            </button>
          ) : (
            <span aria-hidden="true" className="rounded-full bg-black/70 px-2.5 py-1 text-small text-white">
              {Math.round(zoom * 100)}%
            </span>
          )}
          <button
            type="button"
            onClick={() => setExplicitZoom(zoomInStep(zoomRef.current))}
            disabled={zoom >= ZOOM_LIMITS.max}
            title="Zoom in (+)"
            aria-label={`Zoom in, current zoom ${Math.round(zoom * 100)} percent`}
            className="rounded-full bg-black/70 px-2 py-1 text-small text-white hover:bg-black/80 disabled:opacity-40"
          >
            +
          </button>
        </div>
        {/* Selected Text (2.0.20 F13): the dialog for the text element picked
            on this figure — one store update, one Undo step. */}
        {figureSelection && selectedText.dialogOpen && (
          <SelectedTextDialog
            label={FIGURE_TEXT_ELEMENT_LABELS[figureSelection.element]}
            style={figureTextStyle(
              node,
              figureSelection.element,
              figureSelection.element === "panelTitle"
                ? panels.find((p) => panelKey(p) === figureSelection.panelKey)
                : undefined,
            )}
            sizeUnit="pt"
            allowEmphasis
            onClose={closeSelectedTextDialog}
            onDone={(style) => applyFigureText(figureSelection.element, figureSelection.panelKey, style)}
          />
        )}
      </div>
    </WithInspector>
  );
}
