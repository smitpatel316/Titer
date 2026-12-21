export interface ShortcutItem {
  label: string;
  accelerator: string;
  description?: string;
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
      { label: "Save", accelerator: "CmdOrCtrl+S", description: "Save the active project" },
      { label: "Duplicate", accelerator: "CmdOrCtrl+Shift+S", description: "Duplicate the project (macOS)" },
      { label: "Print…", accelerator: "CmdOrCtrl+P", description: "Print the active sheet" },
      { label: "Close All", accelerator: "CmdOrCtrl+Alt+W", description: "Close all open project windows" },
      { label: "Next Tab", accelerator: "Ctrl+Tab", description: "Cycle to the next project tab" },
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
      { label: "Exclude / Include", accelerator: "CmdOrCtrl+E", description: "Toggle cell exclusion" },
      { label: "Superscript", accelerator: "Ctrl+CmdOrCtrl+=" },
      { label: "Subscript", accelerator: "Ctrl+CmdOrCtrl+-" },
      { label: "Delete Sheet", accelerator: "CmdOrCtrl+Backspace" },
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
      { label: "Toggle Sidebar", accelerator: "CmdOrCtrl+B" },
      { label: "Preferences…", accelerator: "CmdOrCtrl+," },
      { label: "Zoom In", accelerator: "CmdOrCtrl+Plus" },
      { label: "Zoom Out", accelerator: "CmdOrCtrl+-" },
      { label: "Actual Size", accelerator: "CmdOrCtrl+0" },
    ],
  },
];

/** Format a Tauri menu accelerator string for display on macOS or Windows/Linux. */
export function formatShortcut(accelerator: string, mac: boolean): string {
  const parts = accelerator.split("+");
  const mapped = parts.map((token) => {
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
  });
  return mac ? mapped.join("") : mapped.join("+");
}

/** Case-insensitively filter shortcut groups by label, category, description, or formatted key. */
export function filterShortcutGroups(query: string, mac: boolean): ShortcutGroup[] {
  const q = query.trim().toLowerCase();
  if (!q) return SHORTCUT_GROUPS;
  const out: ShortcutGroup[] = [];
  for (const group of SHORTCUT_GROUPS) {
    const groupMatches = group.category.toLowerCase().includes(q);
    const items = groupMatches
      ? group.items
      : group.items.filter((item) => {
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
