// Window layout: side panels (sidebar, inspector), toolbars, and sidebar rows. The
// window's title bar is hidden (see tauri.conf.json), so the panel tops and every
// toolbar double as drag areas; the traffic lights sit centered in them.
import * as React from "react";
import { CaretRightIcon } from "@phosphor-icons/react";
import { cn } from "./controls";
import type { PaneId } from "../lib/pane-focus";
import { loadAutocompleteTitles, suggestSheetTitle } from "../lib/preferences";

/** Top bar of a pane: a title, tags saying what it is (gray pills), and buttons on the
 *  right. Dragging it moves the window. Its left inset is `--toolbar-inset`: room for the
 *  traffic lights when the sidebar is hidden. */
export function Toolbar({ title, tags = [], actions }: { title: string; tags?: string[]; actions?: React.ReactNode }) {
  return (
    <div
      data-tauri-drag-region
      className="flex h-13 shrink-0 items-center gap-2 pr-3 pl-[var(--toolbar-inset,16px)] transition-[padding] duration-200"
    >
      <div className="pointer-events-none flex min-w-0 flex-1 items-center gap-2">
        <h1 className="truncate text-strong">{title}</h1>
        {tags.map((tag) => (
          <span key={tag} className="shrink-0 rounded-full bg-control px-2 py-0.5 text-small-strong text-secondary">
            {tag}
          </span>
        ))}
      </div>
      {actions}
    </div>
  );
}

/** A full-height panel on one side of the window: the sidebar (left) or the inspector
 *  (right), `width` wide, or folded away. Its inner edge drags to resize, like a native
 *  split view: `onResize` gets the wanted width, and folds the panel when it is dragged
 *  past half its minimum (back to its width before the drag, for when it opens again).
 *  The content keeps its width while folding. The header holds the panel's button, at
 *  its right end. Its content scrolls, unless it scrolls a part of its own (`scrolls` false). */
export function SidePanel({
  side,
  open,
  width,
  minWidth,
  maxWidth,
  onResize,
  header,
  footer,
  scrolls = true,
  children,
  pane,
}: {
  side: "left" | "right";
  open: boolean;
  width: number;
  minWidth: number;
  maxWidth: number;
  onResize: (width: number, open: boolean) => void;
  header: React.ReactNode;
  footer?: React.ReactNode;
  scrolls?: boolean;
  children: React.ReactNode;
  /** The F6 pane-cycle stop this panel is (seq 300): Navigator, Inspector. */
  pane?: PaneId;
}) {
  const [resizing, setResizing] = React.useState(false);
  const start = React.useRef({ x: 0, width });
  const inner = React.useRef<HTMLDivElement>(null);
  // A double-click on the edge fits the panel to what it holds (the sidebar to its
  // longest name), as the Finder's columns do: its width as wide as its content would be.
  const fit = () => {
    const panel = inner.current;
    if (!panel) return;
    panel.style.width = "max-content";
    const wanted = Math.ceil(panel.getBoundingClientRect().width);
    panel.style.width = `${width}px`;
    onResize(Math.max(wanted, minWidth), true);
  };
  const resizeTo = (e: React.PointerEvent) => {
    const moved = side === "left" ? e.clientX - start.current.x : start.current.x - e.clientX;
    const wanted = start.current.width + moved;
    if (wanted < minWidth / 2) onResize(start.current.width, false);
    else onResize(wanted, true);
  };
  // The resize cursor stays on while the pointer strays over other elements.
  const setResizingTo = (on: boolean) => {
    setResizing(on);
    document.body.style.cursor = on ? "col-resize" : "";
  };

  return (
    <aside
      data-pane={pane}
      inert={!open && !resizing}
      style={{ width: open ? width : 0 }}
      className={cn(
        "relative flex shrink-0 overflow-hidden",
        side === "right" && "justify-end",
        open && (side === "left" ? "border-r border-separator" : "border-l border-separator"),
        !resizing && "transition-[width] duration-200",
      )}
    >
      <div ref={inner} style={{ width }} className="flex h-full shrink-0 flex-col">
        <div data-tauri-drag-region className="flex h-13 shrink-0 items-center justify-end px-3">
          {header}
        </div>
        <div className={cn("min-h-0 flex-1", scrolls ? "overflow-y-auto" : "flex flex-col")}>{children}</div>
        {footer && <div className="shrink-0 px-2 py-2">{footer}</div>}
      </div>
      {/* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex -- APG window splitter: a focusable separator resized with the arrow keys */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={side === "left" ? "Resize sidebar" : "Resize inspector"}
        aria-valuemin={minWidth}
        aria-valuemax={maxWidth}
        aria-valuenow={Math.min(maxWidth, Math.max(minWidth, width))}
        tabIndex={0}
        onKeyDown={(e) => {
          const step = e.key === "ArrowRight" ? 8 : e.key === "ArrowLeft" ? -8 : 0;
          if (!step) {
            // Consume the orthogonal arrows: unconsumed, they reach the
            // graph view's window handler and nudge a selected drawing.
            if (e.key === "ArrowUp" || e.key === "ArrowDown") e.preventDefault();
            return;
          }
          e.preventDefault();
          // → widens a left panel and narrows a right one, toward the sheet.
          onResize(width + (side === "left" ? step : -step), true);
        }}
        className={cn(
          "absolute inset-y-0 w-1.5 cursor-col-resize focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none",
          side === "left" ? "right-0" : "left-0",
        )}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = { x: e.clientX, width };
          setResizingTo(true);
        }}
        onPointerMove={(e) => resizing && resizeTo(e)}
        onPointerUp={() => setResizingTo(false)}
        onPointerCancel={() => setResizingTo(false)}
        onDoubleClick={fit}
      />
      {/* eslint-enable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */}
    </aside>
  );
}

type SidebarItemProps = Omit<React.ComponentProps<"div">, "title" | "onToggle"> & {
  icon: React.ReactNode;
  /** Its tags' colors, as dots after its name (the Finder's). */
  tags?: string[];
  title: string;
  /** The row's tooltip when it says more than the visible name: a child
   *  sheet's source ("Graph 1 — from Data 1", seq 318). The name itself
   *  stays the text and the rename value. */
  titleText?: string;
  selected: boolean;
  /** A sheet highlight (v2 item 18): its dot and its row's soft tint. The tint
   *  stays off the selected row, whose selection color already marks it. */
  highlight?: { swatch: string; tint: string };
  /** Whether its children show, for a row that has some; `onToggle`'s `all`: with ⌥,
   *  every row like it too. */
  open?: boolean;
  onToggle?: (all: boolean) => void;
  /** Its name being edited in place, and what to do with the name typed (unchanged if
   *  Escape). */
  renaming?: boolean;
  onRename?: (name: string) => void;
  /** The other sheets' titles, to complete the typed name from (seq 225
   *  remainder L5): offered while renaming, when title autocomplete is on. */
  suggestions?: string[];
  /** Muted text after the name, never part of it — an orphaned analysis shows
   *  "(orphaned)" here, so renaming still edits the bare name. */
  suffix?: string;
};

/** A sidebar row. With children, it gets a disclosure triangle. The selected row is
 *  gray, and blue while the sidebar has the keyboard (as in the Finder); its list is
 *  the `group` that holds the focus. */
export function SidebarItem({
  icon,
  tags,
  title,
  titleText,
  selected,
  highlight,
  open = true,
  onToggle,
  renaming,
  onRename,
  suggestions,
  suffix,
  children,
  className,
  ...props
}: SidebarItemProps) {
  const hasChildren = React.Children.count(children) > 0;
  return (
    <>
      <div
        style={!selected && highlight ? { backgroundColor: highlight.tint } : undefined}
        className={cn(
          "flex h-7 items-center gap-1.5 rounded-md pr-2 pl-1 text-regular",
          selected && "bg-separator group-focus:bg-accent group-focus:text-on-accent",
          className,
        )}
        {...props}
        role="treeitem"
        aria-selected={selected}
        aria-expanded={hasChildren ? open : undefined}
      >
        {highlight && (
          <span
            aria-label="Highlighted sheet"
            title="Highlighted sheet"
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: highlight.swatch }}
          />
        )}
        <button
          type="button"
          tabIndex={-1}
          aria-expanded={hasChildren ? open : undefined}
          aria-label={open ? "Collapse" : "Expand"}
          onClick={(e) => {
            e.stopPropagation();
            onToggle?.(e.altKey);
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          className={cn("text-secondary", selected && "group-focus:text-on-accent", !hasChildren && "invisible")}
        >
          <CaretRightIcon className={cn("size-3.5 transition-transform", open && "rotate-90")} />
        </button>
        <span className={cn("text-secondary", selected && "group-focus:text-on-accent group-focus:[&>svg]:text-on-accent")}>
          {icon}
        </span>
        {renaming ? (
          <NameField name={title} onDone={onRename!} suggestions={suggestions} />
        ) : (
          <>
            <span className="truncate" title={titleText ?? title}>
              {title}
            </span>
            {suffix && (
              <span className={cn("shrink-0 text-secondary", selected && "group-focus:text-on-accent")}>{suffix}</span>
            )}
          </>
        )}
        {tags && <TagDots colors={tags} ringed={selected && "focus"} />}
      </div>
      {hasChildren && open && <div className="pl-2">{children}</div>}
    </>
  );
}

/** An item's tags, as dots after its name (the Finder's), ringed in white on a row in the
 *  accent color so a blue dot still shows: always, or while its list has the keyboard. */
export function TagDots({ colors, ringed }: { colors: string[]; ringed?: "always" | "focus" | false }) {
  if (!colors.length) return null;
  return (
    // A little more room between them while ringed, so the rings don't touch.
    <span
      className={cn("flex shrink-0 gap-0.5", ringed === "always" && "gap-1", ringed === "focus" && "group-focus:gap-1")}
    >
      {colors.map((color) => (
        <span
          key={color}
          className={cn(
            "size-2 rounded-full",
            ringed === "always" && "ring-1 ring-white",
            ringed === "focus" && "group-focus:ring-1 group-focus:ring-white",
          )}
          style={{ background: color }}
        />
      ))}
    </span>
  );
}

/** A name edited in place, as in the Finder: Return or a click away keeps it, Escape
 *  puts it back. The keys and clicks stay in the field. While typing, the
 *  other sheets' titles complete the name (seq 225 remainder L5): a few
 *  characters in, the field offers the first title that starts with them —
 *  off while title autocomplete is off in Preferences. */
function NameField({
  name,
  onDone,
  suggestions,
}: {
  name: string;
  onDone: (name: string) => void;
  suggestions?: string[];
}) {
  const [typed, setTyped] = React.useState(name);
  const complete =
    loadAutocompleteTitles() && suggestions?.length
      ? suggestSheetTitle(typed, suggestions.filter((s) => s.trim() && s.trim().toLowerCase() !== name.trim().toLowerCase()))
      : null;
  return (
    <>
      <input
        autoFocus
        aria-label="Name"
        defaultValue={name}
        list="titer-sheet-titles"
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setTyped(e.currentTarget.value)}
        onBlur={(e) => onDone(e.currentTarget.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") e.currentTarget.value = name;
          if (e.key === "Escape" || (e.key === "Enter" && !e.nativeEvent.isComposing)) e.currentTarget.blur();
        }}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        className="h-5 min-w-0 flex-1 rounded-sm bg-surface px-1 text-primary outline-none ring-2 ring-accent"
      />
      {complete !== null && (
        <datalist id="titer-sheet-titles">
          <option value={complete} />
        </datalist>
      )}
    </>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div data-tauri-drag-region className="flex h-full flex-col items-center justify-center gap-1">
      <p className="text-strong">{title}</p>
      <p className="text-regular text-secondary">{description}</p>
    </div>
  );
}
