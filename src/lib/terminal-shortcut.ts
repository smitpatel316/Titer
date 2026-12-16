// Ctrl+` / Cmd+` toggles the terminal dock (app-shell, VS Code style).
// The predicate is pure and duck-typed — like pane-focus.ts's key filter —
// so the pin test in tests/checks.ts can run it without a DOM. A press
// while typing in a text field, a grid-adjacent input, a select or an
// editable must not steal the keystroke; inside the terminal itself the
// toggle still works (its hidden textarea is a text field too).
export interface TerminalToggleKeyEvent {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  target?: unknown;
}

const TERMINAL_VIEW = '[data-testid="terminal-view"]';

/** Whether the event's target is the grid's idle navigation input: focused
 *  while a cell is selected but not edited, so it is not text editing
 *  (the same exclusion `focusKind` in app-menu.ts makes). */
function isGridIdleInput(target: unknown): boolean {
  const t = target as { tagName?: string; hasAttribute?: unknown } | null;
  return (
    !!t &&
    typeof t === "object" &&
    t.tagName === "INPUT" &&
    typeof t.hasAttribute === "function" &&
    (t.hasAttribute as (name: string) => boolean)("data-grid-idle")
  );
}

/** Whether the event's target sits inside the terminal's view. */
function inTerminalView(target: unknown): boolean {
  const el = target as { closest?: unknown } | null;
  return typeof el?.closest === "function" && (el.closest(TERMINAL_VIEW) as unknown) !== null;
}

/** Whether the event's target is a text-editing surface (input, textarea,
 *  select, or contentEditable). */
export function isTextEditingTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const t = target as { tagName?: string; isContentEditable?: boolean };
  if (t.isContentEditable) return true;
  if (isGridIdleInput(target)) return false;
  return t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT";
}

/** The toggle rule: a bare Ctrl/Cmd+` outside text editing, or anywhere
 *  inside the terminal view. A plain backtick (typing) never toggles. */
export function shouldToggleTerminal(e: TerminalToggleKeyEvent): boolean {
  if (e.key !== "`" || (!e.ctrlKey && !e.metaKey)) return false;
  if (inTerminalView(e.target)) return true;
  return !isTextEditingTarget(e.target);
}
