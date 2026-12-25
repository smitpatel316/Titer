import React from "react";
import { PlusIcon, XIcon } from "@phosphor-icons/react";
import { useProjectActions, useProjectStore } from "../store/use-project-store";
import { shouldOpenTabOnTabBarDoubleClick } from "../lib/tab-bar-double-click";

/** TITER-468: the VS Code-style tab bar across the top of the window.
 *
 * One tab per open project. Click to switch, × to close, drag to reorder,
 * "+" for a blank tab, middle-click to close, double-click the empty
 * area of the bar for a blank tab (never a tab or its × — see
 * lib/tab-bar-double-click). A dot marks a tab with
 * unsaved changes (it becomes the × on hover, so a dirty tab is still
 * one click to close — the close handler asks about the changes first).
 *
 * Closing is the AppShell's job (it owns the save sheet): the bar only
 * calls `onRequestCloseTab`, which activates the tab, waits a tick for
 * the store to follow, then runs the usual ask-to-save flow.
 *
 * Redesign (UI polish, 2.0.16): Phosphor icons instead of raw × / + text
 * glyphs; the close target is a real 20×20px button with a visible focus
 * ring; the active tab carries a 2px top accent line (the sidebar's
 * insertion-line technique); the new-tab button is pinned outside the
 * scroll region so it never scrolls away; dragging fades the dragged tab
 * and shows the sidebar's Finder-style insertion line on the drop side;
 * tabs are keyboard-reachable (Enter/Space activates). */
export function TabBar({
  onRequestCloseTab,
  onRequestNewTab,
}: {
  /** Ask the shell to close a tab; resolves when the ask-to-save flow
   *  settles (closed, or cancelled and the tab stays). */
  onRequestCloseTab: (tabId: string) => void | Promise<void>;
  onRequestNewTab: () => void;
}) {
  const store = useProjectStore();
  const actions = useProjectActions();
  const [dragId, setDragId] = React.useState<string | null>(null);
  const [dropTarget, setDropTarget] = React.useState<{ id: string; position: "before" | "after" } | null>(null);
  // Seq 783 remainder: the polite announcement for a keyboard reorder
  // (Alt+Arrow below), mirroring the sidebar announcer's contract.
  const [moveNote, setMoveNote] = React.useState("");
  const tabRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  // Sweep 129 L3: a keyboard close unmounts the focused tab and focus
  // fell to <body>. Remember which tab the keyboard asked to close
  // (and where it sat); when it actually leaves the bar — the
  // ask-to-save flow may keep it — focus the tab that took its place.
  const keyboardClose = React.useRef<{ id: string; index: number } | null>(null);

  const tabs = store.tabs;
  const activeTabId = store.activeTabId;

  const tabsRef = React.useRef(tabs);
  tabsRef.current = tabs;

  React.useEffect(() => {
    const pending = keyboardClose.current;
    if (!pending || tabs.some((t) => t.id === pending.id)) return;
    keyboardClose.current = null;
    const replacement = tabs[Math.min(pending.index, tabs.length - 1)];
    if (replacement) tabRefs.current[replacement.id]?.focus();
  }, [tabs]);

  // Keyboard close (sweep 131): when the shell's ask-to-save flow
  // settles with the tab still here, the close was cancelled — clear
  // the pending record (a stale one would steal focus on some later,
  // unrelated close) and put focus back on the tab. When the tab did
  // close, the effect above already cleared it and focused the
  // replacement, so this is a no-op.
  const requestKeyboardClose = (tab: (typeof tabs)[number], index: number) => {
    keyboardClose.current = { id: tab.id, index };
    const settle = () => {
      if (keyboardClose.current?.id !== tab.id) return;
      if (!tabsRef.current.some((t) => t.id === tab.id)) return;
      keyboardClose.current = null;
      tabRefs.current[tab.id]?.focus();
    };
    try {
      void Promise.resolve(onRequestCloseTab(tab.id)).then(settle, settle);
    } catch {
      settle();
    }
  };

  const focusAndActivate = (targetIndex: number) => {
    const target = tabs[targetIndex];
    if (!target) return;
    if (target.id !== activeTabId) actions.activateTab(target.id);
    tabRefs.current[target.id]?.focus();
  };

  // Double-click the empty area opens a blank tab, like a browser.
  // One handler pair on the outer bar (events from the scroll region
  // and tabs bubble up to it); the guard admits only a double-click
  // whose target is a container itself AND whose two presses both
  // started there — tabs, close buttons and "+" are excluded, and
  // double-clicking a × (which closes on the first click, leaving
  // the second to land on empty area) opens nothing. The bar is not
  // a Tauri drag region, so the window never claims the gesture as
  // drag/maximise (the guard also refuses a surface that ever
  // becomes one). Single clicks have no handler and are unchanged.
  const barRef = React.useRef<HTMLDivElement | null>(null);
  const scrollRegionRef = React.useRef<HTMLDivElement | null>(null);
  const mouseDownsOnEmptyArea = React.useRef<boolean[]>([]);
  const emptySurfaces = (): unknown[] => [barRef.current, scrollRegionRef.current];
  const onBarMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    mouseDownsOnEmptyArea.current = [
      ...mouseDownsOnEmptyArea.current.slice(-1),
      emptySurfaces().includes(e.target),
    ];
  };
  const onEmptyAreaDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (
      !shouldOpenTabOnTabBarDoubleClick({
        target: e.target,
        emptySurfaces: emptySurfaces(),
        mouseDownsOnEmptyArea: mouseDownsOnEmptyArea.current,
      })
    ) {
      return;
    }
    e.preventDefault();
    onRequestNewTab();
  };

  // The sidebar's Finder-style insertion line (project-sidebar's
  // dropClass), turned vertical for a horizontal bar: the line sits on
  // the side the drop will land, and the drop lands there — the moveTab
  // index honours `dropTarget.position`, the same before/after rule the
  // sidebar's `move` uses. It replaces the active tab's top accent line
  // while dragging (one inset shadow wins).
  const dropLineClass = (id: string): string => {
    if (dropTarget?.id !== id) return "";
    return dropTarget.position === "before"
      ? "shadow-[inset_2px_0_0_0_var(--color-accent)]"
      : "shadow-[inset_-2px_0_0_0_var(--color-accent)]";
  };

  return (
    <>
    {/* eslint-disable jsx-a11y/interactive-supports-focus -- the
        double-click-empty-area gesture is a mouse-only enhancement;
        the keyboard path to a new tab is the "+" button / File ▸ New
        Tab, and the tablist's roving tabindex belongs to the tabs */}
    <div
      ref={barRef}
      className="flex h-9 shrink-0 select-none items-stretch border-b border-separator bg-control"
      role="tablist"
      aria-label="Open projects"
      onMouseDown={onBarMouseDown}
      onDoubleClick={onEmptyAreaDoubleClick}
    >
      {/* eslint-enable jsx-a11y/interactive-supports-focus */}
      <div ref={scrollRegionRef} className="flex min-w-0 flex-1 items-stretch overflow-x-auto">
        {tabs.map((tab, index) => {
          const active = tab.id === activeTabId;
          const dragging = dragId === tab.id;
          const dropLine = dropLineClass(tab.id);
          return (
            <div
              key={tab.id}
              // Mouse-only drag wrapper; the tab button inside carries
              // role="tab" and Alt+Arrow is the keyboard equivalent.
              role="presentation"
              draggable
              onDragStart={(e) => {
                setDragId(tab.id);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragEnd={() => {
                setDragId(null);
                setDropTarget(null);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                const rect = e.currentTarget.getBoundingClientRect();
                const position = e.clientX < rect.left + rect.width / 2 ? "before" : "after";
                setDropTarget((prev) =>
                  prev?.id === tab.id && prev.position === position ? prev : { id: tab.id, position },
                );
              }}
              onDragLeave={(e) => {
                // Leaving for a child (title, close button) is not
                // leaving the tab — without this the line flickers.
                if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                setDropTarget((prev) => (prev?.id === tab.id ? null : prev));
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragId && dragId !== tab.id) {
                  // The insertion line is drawn on the side the pointer is
                  // on, so the drop lands there: "after" inserts past the
                  // target, "before" just ahead of it (the sidebar's
                  // `move` does the same). `moveTab` takes a post-removal
                  // index, so a target right of the dragged tab has
                  // already shifted one slot left by the time it is
                  // removed — without that shift the tab lands one slot
                  // from where the line promised.
                  const from = tabs.findIndex((t) => t.id === dragId);
                  const targetIdx = from >= 0 && from < index ? index - 1 : index;
                  const position = dropTarget?.id === tab.id ? dropTarget.position : "before";
                  actions.moveTab(dragId, position === "after" ? targetIdx + 1 : targetIdx);
                }
                setDragId(null);
                setDropTarget(null);
              }}
              onMouseDown={(e) => {
                // Middle-click closes, like a browser.
                if (e.button === 1) {
                  e.preventDefault();
                  onRequestCloseTab(tab.id);
                }
              }}
              title={tab.filePath ?? tab.title}
              className={`group flex min-w-0 max-w-56 flex-1 cursor-default items-center gap-1.5 border-r border-separator px-2.5 text-regular ${
                active ? "bg-surface text-primary" : "text-secondary hover:bg-control hover:text-primary"
              } ${dropLine || (active ? "shadow-[inset_0_2px_0_0_var(--color-accent)]" : "")} ${
                dragging ? "opacity-50" : ""
              }`}
            >
              {/* Sweep 131: the tab and its close button are SIBLINGS.
                  The close button used to nest inside role="tab" —
                  nested interactive content, which assistive tech
                  cannot present sanely. */}
              <button
                type="button"
                ref={(el) => {
                  if (el) tabRefs.current[tab.id] = el;
                  else delete tabRefs.current[tab.id];
                }}
                role="tab"
                aria-selected={active}
                aria-keyshortcuts="Delete"
                tabIndex={active ? 0 : -1}
                onKeyDown={(e) => {
                  // Seq 783: Delete closes the focused tab (the close button
                  // itself is a mouse target, out of the tab order — see
                  // tabIndex={-1} below). The shell's ask-to-save flow runs
                  // either way, through onRequestCloseTab.
                  if (e.key === "Delete" || e.key === "Backspace") {
                    e.preventDefault();
                    requestKeyboardClose(tab, index);
                  } else if (e.altKey && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
                    // Seq 783 remainder: Alt+Arrow is the keyboard equivalent
                    // of dragging the tab — moveTab swaps with the neighbour
                    // (clamped at the ends, no wrap), focus stays on the
                    // moved tab, and the move is announced.
                    e.preventDefault();
                    const target =
                      e.key === "ArrowRight"
                        ? Math.min(index + 1, tabs.length - 1)
                        : Math.max(index - 1, 0);
                    if (target !== index) {
                      actions.moveTab(tab.id, target);
                      tabRefs.current[tab.id]?.focus();
                      setMoveNote(`${tab.title} moved to position ${target + 1} of ${tabs.length}`);
                    }
                  } else if (e.key === "Enter" || e.key === " ") {
                    // The tab is a real button now; keep its native
                    // activation from double-firing with this handler.
                    e.preventDefault();
                    if (!active) actions.activateTab(tab.id);
                  } else if (e.key === "ArrowRight" && tabs.length > 1) {
                    e.preventDefault();
                    focusAndActivate((index + 1) % tabs.length);
                  } else if (e.key === "ArrowLeft" && tabs.length > 1) {
                    e.preventDefault();
                    focusAndActivate((index - 1 + tabs.length) % tabs.length);
                  } else if (e.key === "Home" && tabs.length > 0) {
                    e.preventDefault();
                    focusAndActivate(0);
                  } else if (e.key === "End" && tabs.length > 0) {
                    e.preventDefault();
                    focusAndActivate(tabs.length - 1);
                  }
                }}
                onClick={() => {
                  if (!active) actions.activateTab(tab.id);
                }}
                className="flex min-w-0 flex-1 cursor-default items-center self-stretch rounded-md text-left focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span className="min-w-0 flex-1 truncate">{tab.title}</span>
              </button>
              {tab.isDirty ? (
                // Seq 783: tabIndex={-1} — the close targets are mouse
                // affordances, not tab stops; the roving tabindex belongs
                // to the tabs alone (Delete on a focused tab closes it).
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={`Close ${tab.title} (unsaved changes)`}
                  title="Unsaved changes — close asks what to do"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRequestCloseTab(tab.id);
                  }}
                  className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md hover:bg-separator focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="inline-block h-2 w-2 rounded-full bg-accent group-hover:hidden group-focus-within:hidden" />
                  <XIcon className="hidden size-3.5 group-hover:inline group-focus-within:inline" />
                </button>
              ) : (
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={`Close ${tab.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRequestCloseTab(tab.id);
                  }}
                  className={`flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md hover:bg-separator focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-accent ${
                    active ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                  }`}
                >
                  <XIcon className="size-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <button
        type="button"
        aria-label="New tab"
        title="New tab"
        onClick={onRequestNewTab}
        className="flex size-7 shrink-0 items-center justify-center self-center rounded-md text-secondary hover:bg-separator hover:text-primary focus-visible:ring-2 focus-visible:ring-accent"
      >
        <PlusIcon className="size-4" />
      </button>
    </div>
    <div role="status" aria-live="polite" data-testid="tabbar-announcer" className="sr-only">
      {moveNote}
    </div>
    </>
  );
}
