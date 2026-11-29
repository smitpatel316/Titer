import React from "react";
import { useProjectActions, useProjectStore } from "../store/use-project-store";

/** TITER-468: the VS Code-style tab bar across the top of the window.
 *
 * One tab per open project. Click to switch, × to close, drag to reorder,
 * "+" for a blank tab, middle-click to close. A dot marks a tab with
 * unsaved changes (it becomes the × on hover, so a dirty tab is still
 * one click to close — the close handler asks about the changes first).
 *
 * Closing is the AppShell's job (it owns the save sheet): the bar only
 * calls `onRequestCloseTab`, which activates the tab, waits a tick for
 * the store to follow, then runs the usual ask-to-save flow. */
export function TabBar({
  onRequestCloseTab,
  onRequestNewTab,
}: {
  onRequestCloseTab: (tabId: string) => void;
  onRequestNewTab: () => void;
}) {
  const store = useProjectStore();
  const actions = useProjectActions();
  const [dragId, setDragId] = React.useState<string | null>(null);

  const tabs = store.tabs;
  const activeTabId = store.activeTabId;

  return (
    <div
      className="flex h-9 shrink-0 select-none items-stretch overflow-x-auto border-b border-[var(--border-color)] bg-[var(--titlebar-bg)]"
      role="tablist"
      aria-label="Open projects"
    >
      {tabs.map((tab, index) => {
        const active = tab.id === activeTabId;
        return (
          <div
            key={tab.id}
            role="tab"
            aria-selected={active}
            draggable
            onDragStart={(e) => {
              setDragId(tab.id);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragEnd={() => setDragId(null)}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragId && dragId !== tab.id) actions.moveTab(dragId, index);
              setDragId(null);
            }}
            onMouseDown={(e) => {
              // Middle-click closes, like a browser.
              if (e.button === 1) {
                e.preventDefault();
                onRequestCloseTab(tab.id);
              }
            }}
            onClick={() => {
              if (!active) actions.activateTab(tab.id);
            }}
            title={tab.filePath ?? tab.title}
            className={`group flex min-w-0 max-w-56 flex-1 cursor-default items-center gap-1.5 border-r border-[var(--border-color)] px-2.5 text-[13px] ${
              active ? "bg-[var(--app-bg)] text-[var(--text-color)]" : "text-[var(--muted-text-color)] hover:bg-[var(--hover-bg)]"
            }`}
          >
            <span className="min-w-0 flex-1 truncate">{tab.title}</span>
            {tab.isDirty ? (
              <span
                role="button"
                aria-label={`Close ${tab.title} (unsaved changes)`}
                title="Unsaved changes — close asks what to do"
                onClick={(e) => {
                  e.stopPropagation();
                  onRequestCloseTab(tab.id);
                }}
                className="flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full text-[10px] leading-none"
              >
                <span className="inline-block h-2 w-2 rounded-full bg-[var(--text-color)] opacity-70 group-hover:hidden" />
                <span className="hidden text-[13px] leading-none group-hover:inline">×</span>
              </span>
            ) : (
              <span
                role="button"
                aria-label={`Close ${tab.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onRequestCloseTab(tab.id);
                }}
                className="flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded text-[13px] leading-none opacity-0 hover:bg-[var(--hover-bg)] group-hover:opacity-100"
              >
                ×
              </span>
            )}
          </div>
        );
      })}
      <button
        type="button"
        aria-label="New tab"
        title="New tab"
        onClick={onRequestNewTab}
        className="flex h-full w-9 shrink-0 items-center justify-center text-[15px] text-[var(--muted-text-color)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-color)]"
      >
        +
      </button>
    </div>
  );
}
