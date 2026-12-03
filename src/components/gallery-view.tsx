// Gallery view (seq 229): one sheet showing every graph in the project, as
// Prism's Gallery does. A card names the graph, its chart type and its table;
// opening one shows that graph. The view is per-window, like the sidebar.
// (Seq 217) Tick several cards and send them together to Word / PowerPoint /
// Keynote — one document, one page or slide per graph — the same Send to
// Office the graph and figure views offer, with the same insert and
// display choices.
import * as React from "react";
import { EmptyState } from "../ui/layout";
import { Button, Select } from "../ui/controls";
import { useProjectStore } from "../store/use-project-store";
import { useLayout } from "../store/use-layout";
import { galleryItems } from "../lib/gallery";
import {
  OFFICE_DISPLAYS,
  OFFICE_INSERTS,
  officeDialogTitle,
  officeExtension,
  type OfficeDisplay,
  type OfficeInsert,
  type OfficeTarget,
} from "../lib/office-export";
import { runOfficeSendBatch } from "../store/mcp-export";
import { sanitizeExportAllStem } from "../lib/export-all";
import { alert, pickSavePath } from "../native";
import { isMacOs } from "../lib/channel";

const reason = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function GalleryView() {
  const { nodes, rootOrder, childOrder, activeNodeId, setActiveNode } = useProjectStore();
  const { setLayout } = useLayout();
  const items = React.useMemo(() => galleryItems(nodes, rootOrder, childOrder), [nodes, rootOrder, childOrder]);
  // Family groups (seq 240 remainder, G5): a graph's family is its table,
  // so the cards group under their table, in outline order.
  const families = React.useMemo(() => {
    const groups: { tableName: string; items: typeof items }[] = [];
    for (const item of items) {
      const group = groups.find((g) => g.tableName === item.tableName);
      if (group) group.items.push(item);
      else groups.push({ tableName: item.tableName, items: [item] });
    }
    return groups;
  }, [items]);
  const open = (id: string) => {
    setActiveNode(id);
    setLayout({ gallery: false });
  };
  // The graphs ticked for a multi-select send (seq 217). A tick never
  // opens the graph — the checkbox stops the card's click.
  const [selected, setSelected] = React.useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  // How a Send to Office goes in, and how it looks (seq 217).
  const [officeInsert, setOfficeInsert] = React.useState<OfficeInsert>("picture");
  const [officeDisplay, setOfficeDisplay] = React.useState<OfficeDisplay>("color");
  const [sending, setSending] = React.useState(false);
  const sendSelected = async (target: OfficeTarget) => {
    const ids = items.filter((item) => selected.has(item.id)).map((item) => item.id);
    if (ids.length === 0) return;
    const title = officeDialogTitle(target);
    if (target === "keynote" && officeInsert !== "picture")
      return alert(
        title,
        "Send to Keynote places the picture in Keynote — linked and embedded objects are for Word and PowerPoint. Send it as a picture, or pick Word or PowerPoint.",
        "error",
      );
    const ext = officeExtension(target);
    const first = items.find((item) => item.id === ids[0]);
    // A graph named "A / B" proposes "A - B", not an invalid save path —
    // the same stem sanitiser the graph and figure exports use.
    const fileName = ids.length === 1 && first ? `${sanitizeExportAllStem(first.name, "Graph")}.${ext}` : `Gallery.${ext}`;
    const path = await pickSavePath(
      title,
      fileName,
      target === "word" ? "Word Document" : target === "powerpoint" ? "PowerPoint Presentation" : "Keynote Presentation",
      ext,
    );
    if (!path) return;
    setSending(true);
    try {
      const out = await runOfficeSendBatch(
        { nodes, rootOrder, childOrder, activeNodeId },
        { target, dpi: "300", insert: officeInsert, display: officeDisplay, graphIds: ids, path },
        {},
      );
      setSelected(new Set());
      await alert(
        title,
        `Sent ${out.images.length} ${out.images.length === 1 ? "graph" : "graphs"} to ${out.path}.`,
        "info",
      );
    } catch (err) {
      await alert(title, reason(err), "error");
    } finally {
      setSending(false);
    }
  };

  if (items.length === 0)
    return (
      <EmptyState
        title="No Graphs Yet"
        description="Create a graph from a table — Graph ▸ New Graph… — and it will appear here."
      />
    );

  return (
    <div className="h-full overflow-auto p-6">
      <h1 className="mb-1 text-large-strong">Gallery</h1>
      <p className="mb-4 text-regular text-secondary">
        {items.length === 1 ? "1 graph" : `${items.length} graphs`} in this project. Select one to open it, or tick
        several to send them together to Word, PowerPoint or Keynote.
      </p>
      {selected.size > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg bg-surface p-3 ring-1 ring-separator">
          <span className="text-regular">
            {selected.size} selected
          </span>
          <Button variant="ghost" onClick={() => setSelected(new Set())}>
            Clear
          </Button>
          <Select value={officeInsert} onChange={setOfficeInsert} options={OFFICE_INSERTS} />
          <Select value={officeDisplay} onChange={setOfficeDisplay} options={OFFICE_DISPLAYS} />
          <Button disabled={sending} onClick={() => void sendSelected("word")}>
            Send to Word…
          </Button>
          <Button disabled={sending} onClick={() => void sendSelected("powerpoint")}>
            Send to PowerPoint…
          </Button>
          {isMacOs() && (
            <Button disabled={sending} onClick={() => void sendSelected("keynote")}>
              Send to Keynote…
            </Button>
          )}
        </div>
      )}
      {families.map((family) => (
        <section key={family.tableName} aria-label={`Family ${family.tableName}`} className="mb-6">
          <h2 className="mb-2 text-strong">Family: {family.tableName}</h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
            {family.items.map((item) => (
          <div
            key={item.id}
            className="relative rounded-lg bg-surface p-3 ring-1 ring-separator hover:ring-accent"
          >
            <input
              type="checkbox"
              aria-label={`Select ${item.name} to send`}
              checked={selected.has(item.id)}
              onChange={() => toggle(item.id)}
              className="absolute right-2 top-2"
            />
            <button
              type="button"
              onClick={() => open(item.id)}
              onDoubleClick={() => open(item.id)}
              className="block w-full pr-6 text-left"
            >
              <div className="truncate text-regular font-medium">{item.name}</div>
              <div className="truncate text-small text-secondary">{item.graphLabel}</div>
              <div className="truncate text-small text-secondary">from {item.tableName}</div>
            </button>
          </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
