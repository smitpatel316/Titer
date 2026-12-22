export interface ShortcutItem {
  label: string;
  accelerator: string;
  description?: string;
  /** Only listed on macOS (e.g. Duplicate, Close All — see app-menu.ts). */
  macOnly?: boolean;
  /** Only listed off macOS (Windows/Linux). Save As is the mirror case:
   *  macOS keeps CmdOrCtrl+Shift+S for Duplicate, so Save As moves to
   *  CmdOrCtrl+Alt+Shift+S there and keeps CmdOrCtrl+Shift+S elsewhere. */
  windowsOnly?: boolean;
}

export interface ShortcutGroup {
  category: string;
  items: ShortcutItem[];
}

/** Curated keyboard shortcuts matching `src/app-menu.ts` accelerators. */
export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    category: "File & Tabs",
    items: [
      { label: "New Project", accelerator: "CmdOrCtrl+N", description: "Start a new project" },
      { label: "Open…", accelerator: "CmdOrCtrl+O", description: "Open a project" },
      { label: "Save", accelerator: "CmdOrCtrl+S", description: "Save the active project" },
      { label: "Save As…", accelerator: "CmdOrCtrl+Alt+Shift+S", macOnly: true, description: "Save the project under a new name" },
      { label: "Save As…", accelerator: "CmdOrCtrl+Shift+S", windowsOnly: true, description: "Save the project under a new name" },
      { label: "Duplicate", accelerator: "CmdOrCtrl+Shift+S", macOnly: true, description: "Duplicate the project" },
      { label: "Print…", accelerator: "CmdOrCtrl+P", description: "Print the active sheet" },
      { label: "Close All", accelerator: "CmdOrCtrl+Alt+W", macOnly: true, description: "Close all open project windows" },
      { label: "Next Tab", accelerator: "Ctrl+Tab", description: "Cycle to the next project tab" },
      { label: "Previous Tab", accelerator: "Ctrl+Shift+Tab", description: "Cycle to the previous project tab" },
    ],
  },
  {
    category: "Editing & Data Grid",
    items: [
      { label: "Undo", accelerator: "CmdOrCtrl+Z" },
      { label: "Redo", accelerator: "CmdOrCtrl+Shift+Z" },
      { label: "Select All", accelerator: "CmdOrCtrl+A" },
      { label: "Select Row", accelerator: "Shift+Space" },
      { label: "Select Column", accelerator: "Ctrl+Space" },
      { label: "Paste Transposed", accelerator: "CmdOrCtrl+Shift+V" },
      { label: "Fill Down", accelerator: "CmdOrCtrl+D", description: "Fill the selection down from the row above" },
      { label: "Exclude / Include", accelerator: "CmdOrCtrl+E", description: "Toggle cell exclusion" },
      { label: "Superscript", accelerator: "Ctrl+CmdOrCtrl+=" },
      { label: "Subscript", accelerator: "Ctrl+CmdOrCtrl+-" },
      { label: "Delete Sheet", accelerator: "CmdOrCtrl+Backspace" },
      {
        label: "Bold (in a note)",
        accelerator: "CmdOrCtrl+B",
        description: "Bold the selected note text while typing in a note; otherwise toggles the sidebar",
      },
      { label: "Italic (in a note)", accelerator: "CmdOrCtrl+I", description: "Italicise the selected note text" },
      { label: "Underline (in a note)", accelerator: "CmdOrCtrl+U", description: "Underline the selected note text" },
    ],
  },
  {
    category: "Navigation & Search",
    items: [
      { label: "Find…", accelerator: "CmdOrCtrl+F", description: "Search project sheets, tables, info sheets, and notes" },
      { label: "Find Next", accelerator: "CmdOrCtrl+G" },
      { label: "Find Previous", accelerator: "CmdOrCtrl+Shift+G" },
      { label: "Go to Sheet…", accelerator: "CmdOrCtrl+J" },
      { label: "Go to Linked Sheet", accelerator: "CmdOrCtrl+L" },
      { label: "Previous Sheet", accelerator: "CmdOrCtrl+Alt+Z" },
      { label: "Next Sheet", accelerator: "CmdOrCtrl+Alt+X" },
    ],
  },
  {
    category: "Sheets & Analyses",
    items: [
      { label: "New Table…", accelerator: "CmdOrCtrl+Alt+T" },
      { label: "New Analysis…", accelerator: "CmdOrCtrl+Alt+A" },
      { label: "Change Parameters…", accelerator: "CmdOrCtrl+T" },
      { label: "New Graph…", accelerator: "CmdOrCtrl+Alt+G" },
      { label: "New Figure…", accelerator: "CmdOrCtrl+Alt+F" },
      { label: "New Info Sheet…", accelerator: "CmdOrCtrl+Shift+I" },
      { label: "Selected Text…", accelerator: "CmdOrCtrl+Shift+T", description: "Format selected graph or figure text" },
      { label: "Simulate Again", accelerator: "F9" },
    ],
  },
  {
    category: "View & Zoom",
    items: [
      {
        label: "Toggle Sidebar",
        accelerator: "CmdOrCtrl+B",
        description: "Show or hide the sidebar (in a note, Cmd/Ctrl+B bolds instead)",
      },
      { label: "Show/Hide Notes", accelerator: "CmdOrCtrl+Alt+N", description: "Toggle the Notes panel" },
      { label: "Inspector", accelerator: "CmdOrCtrl+Alt+I", description: "Toggle the Inspector panel" },
      { label: "Preferences…", accelerator: "CmdOrCtrl+," },
      { label: "Zoom In", accelerator: "CmdOrCtrl+Plus" },
      { label: "Zoom Out", accelerator: "CmdOrCtrl+-" },
      { label: "Actual Size", accelerator: "CmdOrCtrl+0" },
    ],
  },
  {
    category: "Help",
    items: [
      { label: "User Guide", accelerator: "F1", description: "Open the Titer User Guide" },
    ],
  },
];

/** Format a Tauri menu accelerator string for display on macOS or Windows/Linux. */
export function formatShortcut(accelerator: string, mac: boolean): string {
  const parts = accelerator.split("+");
  const seenModifiers = new Set<string>();
  const mapped: string[] = [];
  for (const token of parts) {
    const display = (() => {
      switch (token) {
        case "CmdOrCtrl":
          return mac ? "⌘" : "Ctrl";
        case "Ctrl":
          return mac ? "⌃" : "Ctrl";
        case "Alt":
          return mac ? "⌥" : "Alt";
        case "Shift":
          return mac ? "⇧" : "Shift";
        case "Backspace":
          return mac ? "⌫" : "Backspace";
        case "Plus":
          return "+";
        default:
          return token;
      }
    })();
    // Dedupe identical modifiers: Ctrl+CmdOrCtrl+= is Ctrl+= off macOS
    // (both tokens render "Ctrl"), never Ctrl+Ctrl+=. On macOS ⌃ and ⌘
    // are distinct and both stay.
    if (["CmdOrCtrl", "Ctrl", "Alt", "Shift"].includes(token)) {
      if (seenModifiers.has(display)) continue;
      seenModifiers.add(display);
    }
    mapped.push(display);
  }
  return mac ? mapped.join("") : mapped.join("+");
}

/** Case-insensitively filter shortcut groups by label, category, description, or formatted key. */
export function filterShortcutGroups(query: string, mac: boolean): ShortcutGroup[] {
  const q = query.trim().toLowerCase();
  const out: ShortcutGroup[] = [];
  for (const group of SHORTCUT_GROUPS) {
    // Platform first: macOnly/windowsOnly entries never list on the
    // other platform, filtered or not (sweep 157).
    const platformItems = group.items.filter((item) =>
      mac ? !item.windowsOnly : !item.macOnly,
    );
    if (!q) {
      if (platformItems.length > 0) out.push({ category: group.category, items: platformItems });
      continue;
    }
    const groupMatches = group.category.toLowerCase().includes(q);
    const items = groupMatches
      ? platformItems
      : platformItems.filter((item) => {
          const keys = formatShortcut(item.accelerator, mac).toLowerCase();
          return (
            item.label.toLowerCase().includes(q) ||
            (item.description?.toLowerCase().includes(q) ?? false) ||
            keys.includes(q) ||
            item.accelerator.toLowerCase().includes(q)
          );
        });
    if (items.length > 0) out.push({ category: group.category, items });
  }
  return out;
}
