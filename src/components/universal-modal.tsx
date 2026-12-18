import * as React from "react";
import { Dialog } from "../ui/dialog";
import { cn } from "../ui/controls";

export interface SelectorOption<T extends string = string> {
  value: T;
  label: string;
}

/** The options a filter text keeps: every label containing it, any case (seq 347).
 *  An empty filter keeps all; the count of what is kept is the dialog's own
 *  "N matches" line, so the filtering is never silent about what it hid. */
export function filterSelectorOptions<T extends string>(
  options: SelectorOption<T>[],
  query: string,
): SelectorOption<T>[] {
  const q = query.trim().toLowerCase();
  if (!q) return options;
  return options.filter((o) => o.label.toLowerCase().includes(q));
}

/** Above this many options the picker offers filter text (seq 347) — shorter
 *  lists (a dialog of graph types, say) stay one-keypress simple. */
const FILTER_MIN_OPTIONS = 8;

/** What filter-Enter picks (sweep 133): the FIRST match, never the
 *  hover-highlighted row — pointer drift over the list while typing
 *  retargeted Enter to a row the filter text did not name. Null
 *  when nothing matches or the Enter is an IME composition commit
 *  (picking then ate the composed text's confirmation). */
export function selectorEnterTarget<T extends string>(
  visible: SelectorOption<T>[],
  composing: boolean,
): T | null {
  if (composing) return null;
  return visible[0]?.value ?? null;
}

/** ↑↓ move the focus between the list's rows; Home/End jump to its ends. */
function moveFocus(e: React.KeyboardEvent<HTMLButtonElement>) {
  const rows = [...(e.currentTarget.closest("ul")?.querySelectorAll("button") ?? [])];
  const index = rows.indexOf(e.currentTarget);
  const next =
    e.key === "Home"
      ? 0
      : e.key === "End"
        ? rows.length - 1
        : e.key === "ArrowDown"
          ? index + 1
          : e.key === "ArrowUp"
            ? index - 1
            : -1;
  if (next < 0 || next >= rows.length) return;
  e.preventDefault();
  rows[next]?.focus();
}

/** The one pick-from-a-list dialog, reused for every table/analysis/graph choice.
 *  Picking only reports the choice: the owner closes it or moves to the next step.
 *  As a macOS list: one row highlighted, the first at opening (the dialog focuses it),
 *  moved by ↑↓ or the pointer; Return or a click picks it. With `detail`, the list sits
 *  on the left and the highlighted row's detail on the right. */
export function UniversalModal<T extends string>({
  open,
  title,
  description,
  options,
  detail,
  onSelect,
  onClose,
  header,
}: {
  open: boolean;
  title: string;
  description?: string;
  options: SelectorOption<T>[];
  detail?: (value: T) => React.ReactNode;
  onSelect: (value: T) => void;
  onClose: () => void;
  /** Shown above the list — the New Analysis picker's Recently used section (seq 298). */
  header?: React.ReactNode;
}) {
  const [shown, setShown] = React.useState<T>();
  const [query, setQuery] = React.useState("");
  // A fresh opening starts unfiltered with nothing highlighted (the dialog
  // itself may stay mounted between openings).
  React.useEffect(() => {
    if (open) {
      setQuery("");
      setShown(undefined);
    }
  }, [open]);
  const visible = filterSelectorOptions(options, query);
  const currentOption = visible.find((o) => o.value === shown) ?? visible[0];
  const current = currentOption?.value;
  const filter = options.length > FILTER_MIN_OPTIONS && (
    <div className="mb-2">
      <input
        type="text"
        value={query}
        autoFocus
        aria-label="Filter options"
        placeholder="Filter…"
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          // Sweep 129 L6: the filter takes focus first, so it must
          // hand the keyboard to the list — ArrowDown focuses the
          // first match, Enter picks it — instead of stranding the
          // user at type → Tab → arrows. Sweep 133: Enter picks the
          // first match (not the hover row) and never fires on an
          // IME composition commit.
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            e.currentTarget
              .closest("dialog")
              ?.querySelector<HTMLButtonElement>("ul button")
              ?.focus();
          } else if (e.key === "Enter") {
            const target = selectorEnterTarget(visible, e.nativeEvent.isComposing);
            if (target !== null) {
              e.preventDefault();
              onSelect(target);
            }
          }
        }}
        className="w-full rounded-md border border-separator bg-control px-2 py-1.5 text-regular outline-none"
      />
      {query.trim() && (
        <p role="status" className="mt-1 text-small text-secondary">
          {visible.length} of {options.length} matches
          {visible.length === 0 ? " — no option contains that text" : ""}
        </p>
      )}
    </div>
  );
  const list = visible.length ? (
    <ul className={cn("flex flex-col gap-0.5", detail ? "-ml-2 w-40 shrink-0" : "-mx-2")}>
      {visible.map((opt) => (
        <li key={opt.value}>
          <button
            type="button"
            // Its detail's row stays gray while a control beside it has the focus, as macOS
            // grays a list's selection.
            className={cn(
              "w-full rounded-md px-2 py-1.5 text-left text-regular outline-none hover:bg-accent hover:text-on-accent focus:bg-accent focus:text-on-accent",
              detail && opt.value === current && "bg-control",
            )}
            // Hover highlights (the detail follows) without taking focus:
            // focusing on mousemove stole keystrokes — any pointer drift
            // over the list while typing in the filter moved focus to a
            // row, and the next characters went nowhere useful. Sweep
            // 133: mouseenter also fires when the list re-renders under
            // a stationary pointer (filtering moves rows under it), so
            // highlight only on actual pointer movement.
            onMouseMove={(e) => {
              if (e.movementX !== 0 || e.movementY !== 0) setShown(opt.value);
            }}
            onFocus={() => setShown(opt.value)}
            onKeyDown={moveFocus}
            onClick={() => onSelect(opt.value)}
          >
            {opt.label}
          </button>
        </li>
      ))}
    </ul>
  ) : (
    <p className="text-small text-secondary">No options match.</p>
  );

  return (
    <Dialog open={open} onClose={onClose} title={title} description={description} size={detail ? "wide" : undefined} closesOutside>
      {header}
      {filter}
      {detail ? (
        <div className="flex gap-4">
          {list}
          {/* Every detail in the same cell, the highlighted one visible: the tallest sets the
              height, so the dialog never jumps as the highlight moves. */}
          <div className="grid flex-1 border-l border-separator pl-4">
            {visible.map((opt) => (
              <div key={opt.value} className={cn("[grid-area:1/1]", opt.value !== current && "invisible")}>
                {detail(opt.value)}
              </div>
            ))}
          </div>
        </div>
      ) : (
        list
      )}
    </Dialog>
  );
}
