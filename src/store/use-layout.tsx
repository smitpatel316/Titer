// The window's layout: the sidebar and the right panel (each item's note, or a graph's or a
// grouped table's settings), each shown or not, and its width; which one the right panel shows. It belongs to this Mac,
// not to the project: kept in local storage, never in the .hlx file.
import * as React from "react";
import { clamp, type Limits } from "./types";

type Width = Limits & { initial: number };
export const SIDEBAR_WIDTH: Width = { min: 180, max: 400, initial: 224 };
export const INSPECTOR_WIDTH: Width = { min: 220, max: 480, initial: 256 };
/** The in-app terminal dock (2.0.22): its height, clamped while dragging. */
export const TERMINAL_HEIGHT: Width = { min: 120, max: 480, initial: 240 };
// The least room left between the panels for the table, analysis or graph.
const MIN_CONTENT = 360;

interface Layout {
  sidebar: boolean;
  sidebarWidth: number;
  inspector: boolean;
  inspectorWidth: number;
  /** What the right panel shows: the item's note, its settings (where it has some), or the AI Chat panel (seq 462). */
  panel: "notes" | "settings" | "ai-chat";
  /** The Gallery view (seq 229): every graph on one sheet, instead of the active item. */
  gallery: boolean;
  /** The in-app terminal dock (2.0.22): shown or not, and its height.
   *  The dock keeps the session when hidden — closing it only hides the
   *  panel, it never kills the shell. */
  terminal: boolean;
  terminalHeight: number;
}

const KEY = "titer.layout";
const INITIAL: Layout = {
  sidebar: true,
  sidebarWidth: SIDEBAR_WIDTH.initial,
  inspector: true,
  inspectorWidth: INSPECTOR_WIDTH.initial,
  panel: "settings",
  gallery: false,
  terminal: false,
  terminalHeight: TERMINAL_HEIGHT.initial,
};

export const clampWidth = (width: number, limits: Limits) => Math.round(clamp(width, limits));

function load(): Layout {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return {
      sidebar: typeof saved.sidebar === "boolean" ? saved.sidebar : INITIAL.sidebar,
      sidebarWidth:
        typeof saved.sidebarWidth === "number" ? clampWidth(saved.sidebarWidth, SIDEBAR_WIDTH) : INITIAL.sidebarWidth,
      inspector: typeof saved.inspector === "boolean" ? saved.inspector : INITIAL.inspector,
      inspectorWidth:
        typeof saved.inspectorWidth === "number"
          ? clampWidth(saved.inspectorWidth, INSPECTOR_WIDTH)
          : INITIAL.inspectorWidth,
      panel: saved.panel === "notes" ? "notes" : saved.panel === "ai-chat" ? "ai-chat" : "settings",
      gallery: saved.gallery === true,
      terminal: saved.terminal === true,
      terminalHeight:
        typeof saved.terminalHeight === "number"
          ? clampWidth(saved.terminalHeight, TERMINAL_HEIGHT)
          : INITIAL.terminalHeight,
    };
  } catch {
    return INITIAL;
  }
}

// The Format panel's sections open, kept for every graph and launch (Statistics at first).
const OPEN_KEY = "helix.graph.openSections";
function readOpen(): ReadonlySet<string> {
  try {
    const saved = localStorage.getItem(OPEN_KEY);
    return new Set(saved ? (JSON.parse(saved) as string[]) : ["Statistics"]);
  } catch {
    return new Set(["Statistics"]);
  }
}

/** The layout, with the panels' widths as shown (see `fitWidths`). */
type LayoutValue = Layout & {
  /** The Format panel's sections open (this Mac's), and the sidebar's tables folded (this
   *  window's): each one by its triangle, all at once by ⌥ or the View menu. */
  openSections: ReadonlySet<string>;
  setOpenSections: (open: ReadonlySet<string>) => void;
  /** Seq 956: open the Format panel at a section (double-clicked graph
   *  element) — unfolds it, shows the inspector on Settings, and bumps a
   *  nonce so the panel scrolls to and highlights it. */
  focusSection: { title: string; nonce: number } | null;
  openFormatSection: (title: string) => void;
  /** Sweep 158: the panel clears the request once handled, so a
   *  remount (panel/graph switch) does not scroll/focus again. */
  clearFocusSection: () => void;
  foldedTables: ReadonlySet<string>;
  setFoldedTables: (folded: ReadonlySet<string>) => void;
  setLayout: (patch: Partial<Layout>) => void;
  /** Whether the view shown has a right panel (every item), and settings in it (a graph, a
   *  grouped or XY table) — plus the always-available Auto-save section (`WithInspector`). */
  inspectorHere: boolean;
  setInspectorHere: (here: boolean) => void;
  settingsHere: boolean;
  setSettingsHere: (here: boolean) => void;
};

const LayoutContext = React.createContext<LayoutValue | null>(null);

/** The p-12 padding round the sheet in the graph and figure views, each side. */
const FIT_PADDING = 96;

/** The view-only zoom that fits a sheet of `graphW`×`graphH` into the visible pane
 *  (`availW`×`availH`): 1 when it fits, smaller when it doesn't, never above 1.
 *  The saved size is untouched — fitting only scales the view. */
export function fitZoom(availW: number, availH: number, graphW: number, graphH: number) {
  if (availW <= 0 || availH <= 0 || graphW <= 0 || graphH <= 0) return 1;
  return Math.min(1, availW / (graphW + FIT_PADDING), availH / (graphH + FIT_PADDING));
}

/** The panels' widths as shown: in a narrow window they give room back to the content,
 *  the inspector first, down to their minimum. Their chosen widths come back as it widens.
 *  `here`: whether the view shown has an inspector (a graph, a grouped table). */
export function fitWidths(
  { sidebar, sidebarWidth, inspector, inspectorWidth }: Omit<Layout, "panel">,
  windowWidth: number,
  here: boolean,
) {
  inspector &&= here;
  let over = (sidebar ? sidebarWidth : 0) + (inspector ? inspectorWidth : 0) + MIN_CONTENT - windowWidth;
  const shrink = (width: number, { min }: Limits) => {
    const cut = Math.max(0, Math.min(over, width - min));
    over -= cut;
    return width - cut;
  };
  const inspectorShown = inspector ? shrink(inspectorWidth, INSPECTOR_WIDTH) : inspectorWidth;
  const sidebarShown = sidebar ? shrink(sidebarWidth, SIDEBAR_WIDTH) : sidebarWidth;
  return { sidebarWidth: sidebarShown, inspectorWidth: inspectorShown };
}

export function LayoutProvider({ children }: { children: React.ReactNode }) {
  const [layout, setState] = React.useState(load);
  const [windowWidth, setWindowWidth] = React.useState(window.innerWidth);
  const [inspectorHere, setInspectorHere] = React.useState(false);
  const [settingsHere, setSettingsHere] = React.useState(false);
  const [openSections, setOpen] = React.useState(readOpen);
  const [focusSection, setFocusSection] = React.useState<{ title: string; nonce: number } | null>(null);
  const [foldedTables, setFoldedTables] = React.useState<ReadonlySet<string>>(new Set());
  const setOpenSections = React.useCallback((open: ReadonlySet<string>) => {
    setOpen(open);
    try {
      localStorage.setItem(OPEN_KEY, JSON.stringify([...open]));
    } catch {
      // Not saved: the next launch opens Statistics alone.
    }
  }, []);
  React.useEffect(() => {
    const onResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  React.useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(layout));
    } catch {
      // Not saved: the next launch starts from the defaults.
    }
  }, [layout]);
  const setLayout = React.useCallback((patch: Partial<Layout>) => setState((l) => ({ ...l, ...patch })), []);
  const openFormatSection = React.useCallback(
    (title: string) => {
      setState((l) => ({ ...l, inspector: true, panel: "settings" }));
      setOpen((prev) => {
        if (prev.has(title)) return prev;
        const next = new Set(prev);
        next.add(title);
        try {
          localStorage.setItem(OPEN_KEY, JSON.stringify([...next]));
        } catch {
          // Not saved: the section still opens for this session.
        }
        return next;
      });
      setFocusSection((prev) => ({ title, nonce: (prev?.nonce ?? 0) + 1 }));
    },
    [],
  );
  const clearFocusSection = React.useCallback(() => setFocusSection(null), []);
  // Resizing the window changes the layout only when the panels have to give room back:
  // otherwise the value stays the same object, and nothing redraws.
  const { sidebarWidth, inspectorWidth } = fitWidths(layout, windowWidth, inspectorHere);
  const value = React.useMemo(
    () => ({
      ...layout,
      sidebarWidth,
      inspectorWidth,
      setLayout,
      inspectorHere,
      setInspectorHere,
      settingsHere,
      setSettingsHere,
      openSections,
      setOpenSections,
      focusSection,
      openFormatSection,
      clearFocusSection,
      foldedTables,
      setFoldedTables,
    }),
    [
      layout,
      sidebarWidth,
      inspectorWidth,
      setLayout,
      inspectorHere,
      settingsHere,
      openSections,
      setOpenSections,
      focusSection,
      openFormatSection,
      clearFocusSection,
      foldedTables,
    ],
  );
  return <LayoutContext.Provider value={value}>{children}</LayoutContext.Provider>;
}

export function useLayout(): LayoutValue {
  const value = React.useContext(LayoutContext);
  if (!value) throw new Error("useLayout must be used inside <LayoutProvider>");
  return value;
}
