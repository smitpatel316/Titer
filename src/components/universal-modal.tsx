import * as React from "react";
import { Dialog } from "../ui/dialog";
import { cn } from "../ui/controls";

export interface SelectorOption<T extends string = string> {
  value: T;
  label: string;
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
  const current = shown ?? options[0]?.value;
  const list = (
    <ul className={cn("flex flex-col gap-0.5", detail ? "-ml-2 w-40 shrink-0" : "-mx-2")}>
      {options.map((opt) => (
        <li key={opt.value}>
          <button
            type="button"
            // Its detail's row stays gray while a control beside it has the focus, as macOS
            // grays a list's selection.
            className={cn(
              "w-full rounded-md px-2 py-1.5 text-left text-regular outline-none focus:bg-accent focus:text-on-accent",
              detail && opt.value === current && "bg-control",
            )}
            onMouseMove={(e) => e.currentTarget.focus()}
            onFocus={() => setShown(opt.value)}
            onKeyDown={moveFocus}
            onClick={() => onSelect(opt.value)}
          >
            {opt.label}
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <Dialog open={open} onClose={onClose} title={title} description={description} size={detail ? "wide" : undefined} closesOutside>
      {header}
      {detail ? (
        <div className="flex gap-4">
          {list}
          {/* Every detail in the same cell, the highlighted one visible: the tallest sets the
              height, so the dialog never jumps as the highlight moves. */}
          <div className="grid flex-1 border-l border-separator pl-4">
            {options.map((opt) => (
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
