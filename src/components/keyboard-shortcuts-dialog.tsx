import { useState } from "react";
import { Dialog } from "../ui/dialog";
import { filterShortcutGroups, formatShortcut } from "../lib/shortcuts-catalog";
import { isMac } from "../native";

/** Searchable reference dialog for Titer's keyboard shortcuts (Help ▸ Keyboard Shortcuts…). */
export function KeyboardShortcutsDialog({
  open,
  onClose,
  mac = isMac,
}: {
  open: boolean;
  onClose: () => void;
  mac?: boolean;
}) {
  const [query, setQuery] = useState("");
  const groups = filterShortcutGroups(query, mac);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dismissLabel="Close"
      title="Keyboard Shortcuts"
      description="Quick reference for Titer's menu and navigation shortcuts."
    >
      <div className="flex flex-col gap-4">
        <input
          type="text"
          role="searchbox"
          aria-label="Filter shortcuts"
          placeholder="Filter by action or key…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full rounded-md border border-separator bg-surface px-2.5 py-1.5 text-base focus:outline-2 focus:outline-accent"
        />
        {groups.length === 0 ? (
          <p data-testid="shortcuts-empty" className="py-4 text-center text-small text-secondary">
            No shortcuts match “{query.trim()}”.
          </p>
        ) : (
          <div className="flex max-h-96 flex-col gap-4 overflow-y-auto pr-1">
            {groups.map((group) => (
              <section key={group.category} aria-label={group.category}>
                <h3 className="mb-1.5 text-small-strong text-secondary">{group.category}</h3>
                <dl className="flex flex-col divide-y divide-separator/60 rounded-md border border-separator">
                  {group.items.map((item) => (
                    <div
                      key={`${group.category}:${item.label}`}
                      className="flex items-center justify-between gap-4 px-3 py-1.5 text-small"
                    >
                      <dt className="min-w-0">
                        <span className="text-primary">{item.label}</span>
                        {item.description && (
                          <span className="ml-2 text-secondary">{item.description}</span>
                        )}
                      </dt>
                      <dd className="shrink-0">
                        <kbd className="rounded border border-separator bg-control px-1.5 py-0.5 font-mono text-small-strong">
                          {formatShortcut(item.accelerator, mac)}
                        </kbd>
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        )}
      </div>
    </Dialog>
  );
}
