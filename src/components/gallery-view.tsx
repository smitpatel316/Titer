// Gallery view (seq 229): one sheet showing every graph in the project, as
// Prism's Gallery does. A card names the graph, its chart type and its table;
// opening one shows that graph. The view is per-window, like the sidebar.
// (Seq 217) Tick several cards and send them together to Word / PowerPoint /
// Keynote — one document, one page or slide per graph — the same Send to
// Office the graph and figure views offer, with the same insert and
// display choices.
import * as React from "react";
import { EmptyState } from "../ui/layout";
import { Button, Input, Select } from "../ui/controls";
import { useProjectActions, useProjectStore } from "../store/use-project-store";
import { useLayout } from "../store/use-layout";
import {
  applyGalleryPalette,
  applyGalleryResize,
  galleryBatchHighlight,
  galleryBatchPrint,
  galleryBatchRename,
  galleryExportPlan,
  galleryItems,
  galleryThumbnail,
  type GalleryItem,
} from "../lib/gallery";
import { PALETTES } from "../lib/palettes";
import { loadPrintSettings, printPageCss } from "../lib/print-settings";
import { SHEET_HIGHLIGHTS, SHEET_HIGHLIGHT_STYLE, type SheetHighlight } from "../store/types";
import { EXPORT_FORMATS, RESOLUTIONS, type ExportFormat, type Resolution } from "../views/graphs/graph-export";
import {
  OFFICE_DISPLAYS,
  OFFICE_INSERTS,
  officeDialogTitle,
  officeExtension,
  type OfficeDisplay,
  type OfficeInsert,
  type OfficeTarget,
} from "../lib/office-export";
import { graphDrawSize, renderGraphImage, runExportAllBatch, runOfficeSendBatch } from "../store/mcp-export";
import { sanitizeExportAllStem } from "../lib/export-all";
import { alert, pickFolder, pickSavePath, printDocument } from "../native";
import { isMacOs } from "../lib/channel";

const reason = (err: unknown) => (err instanceof Error ? err.message : String(err));

type GalleryNodes = Parameters<typeof galleryItems>[0];

function GalleryThumbnail({
  graph,
  nodes,
  rootOrder,
}: {
  graph: GalleryNodes[string];
  nodes: GalleryNodes;
  rootOrder: string[];
}) {
  const container = React.useRef<HTMLDivElement>(null);
  const [visible, setVisible] = React.useState(false);
  const [image, setImage] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!container.current || visible) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setVisible(true);
    });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [visible]);
  React.useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let url: string | undefined;
    const { width, height } = graphDrawSize(graph);
    const size = galleryThumbnail(width, height);
    void renderGraphImage(
      graph,
      nodes,
      "png",
      "100",
      { width: size.widthPx, height: size.heightPx },
      undefined,
      "color",
      rootOrder,
    ).then(
      ({ bytes }) => {
        if (cancelled) return;
        url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
        setImage(url);
      },
      () => {
        if (!cancelled) setImage(null);
      },
    );
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [graph, nodes, rootOrder, visible]);
  return (
    <div ref={container} className="mb-2 flex h-28 items-center justify-center overflow-hidden">
      {image && <img src={image} alt="" className="max-h-full max-w-full object-contain" />}
    </div>
  );
}

async function printGallery(items: GalleryItem[], nodes: GalleryNodes, rootOrder: string[], fileName?: string) {
  const plan = galleryBatchPrint(
    items,
    items.map(({ id }) => id),
    loadPrintSettings(),
  );
  const body = document.createElement("section");
  body.className = "titer-gallery-print";
  const css = document.createElement("style");
  css.textContent = `${printPageCss(plan.settings, { fileName })}
    @media screen { .titer-gallery-print { display: none; } }
    @media print {
      body > :not(.titer-gallery-print) { display: none !important; }
      .titer-gallery-print figure { break-inside: avoid; margin: 0; }
      .titer-gallery-print figure + figure { break-before: page; }
      .titer-gallery-print img { display: block; max-width: 100%; max-height: 80vh; }
    }`;
  body.append(css);
  const urls: string[] = [];
  const cleanup = () => {
    body.remove();
    urls.forEach((url) => URL.revokeObjectURL(url));
    window.removeEventListener("afterprint", cleanup);
  };
  try {
    for (const { id, name } of plan.items) {
      const graph = nodes[id];
      const { bytes } = await renderGraphImage(
        graph,
        nodes,
        "png",
        "150",
        graphDrawSize(graph),
        undefined,
        "color",
        rootOrder,
      );
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
      urls.push(url);
      const image = new Image();
      image.src = url;
      await image.decode();
      const page = document.createElement("figure");
      const title = document.createElement("figcaption");
      title.textContent = name;
      page.append(title, image);
      body.append(page);
    }
    document.body.append(body);
    window.addEventListener("afterprint", cleanup, { once: true });
    await printDocument();
  } finally {
    // printDocument also resolves on its afterprint-never-fired
    // timeout (native.ts); cleanup must not wait for an event that
    // may never come, or the print-only sheet (and its CSS hiding
    // every other body child) stays in the DOM and hijacks the next
    // ordinary print (sweep 140). Idempotent after a real afterprint.
    cleanup();
  }
}

export function GalleryView() {
  const { nodes, rootOrder, childOrder, activeNodeId, filePath, setActiveNode } = useProjectStore();
  const actions = useProjectActions();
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
  const selection = items.filter(({ id }) => selected.has(id));
  const ids = selection.map(({ id }) => id);
  const [operation, setOperation] = React.useState<"rename" | "resize" | "palette" | "highlight" | "export">();
  const [names, setNames] = React.useState<Record<string, string>>({});
  const [width, setWidth] = React.useState("640");
  const [height, setHeight] = React.useState("480");
  const [palette, setPalette] = React.useState(PALETTES[0].name);
  const [highlight, setHighlight] = React.useState<SheetHighlight | "">("");
  const [format, setFormat] = React.useState<ExportFormat>("png");
  const [dpi, setDpi] = React.useState<Resolution>("300");
  const [feedback, setFeedback] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const apply = async () => {
    setFeedback("");
    setBusy(true);
    try {
      if (operation === "rename") {
        const plan = galleryBatchRename(items, ids, names);
        if (plan.skipped.length) throw new Error(plan.skipped.map(({ reason }) => reason).join(" "));
        for (const { id, name } of plan.renamed) actions.renameNode(id, name);
      } else if (operation === "resize" || operation === "palette") {
        const changed =
          operation === "resize"
            ? applyGalleryResize(nodes, ids, Number(width), Number(height))
            : applyGalleryPalette(nodes, ids, palette);
        actions.updateGraphs(
          ids.flatMap((id) => {
            const options = changed.nodes[id]?.graphOptions;
            return options ? [{ id, options }] : [];
          }),
        );
      } else if (operation === "highlight") {
        const chosen = highlight || null;
        const plan = galleryBatchHighlight(nodes, ids, chosen);
        plan.highlighted.forEach((id) => actions.setSheetHighlight(id, chosen));
      } else if (operation === "export") {
        const plan = galleryExportPlan(items, ids, { format, dpi });
        const folder = await pickFolder("Export selected graphs", "");
        if (typeof folder !== "string" || !folder) return;
        const result = await runExportAllBatch(
          { nodes, rootOrder, childOrder, activeNodeId },
          {
            folder,
            format: plan.format,
            dpi: plan.dpi,
            includeFigures: false,
            graphIds: plan.items.map(({ id }) => id),
          },
          {},
        );
        setFeedback(
          `Exported ${result.exported_count} of ${ids.length} graphs.${
            result.failed.length ? " " + result.failed.map(({ name, error }) => `${name}: ${error}`).join(" ") : ""
          }`,
        );
      }
      setOperation(undefined);
    } catch (error) {
      setFeedback(reason(error));
    } finally {
      setBusy(false);
    }
  };

  const duplicate = () => {
    const result = actions.duplicateGalleryGraphs(ids);
    setFeedback(
      "error" in result
        ? result.error
        : `Duplicated ${result.duplicated.length} graphs.${
            result.skipped.length ? " " + result.skipped.map(({ reason }) => reason).join(" ") : ""
          }`,
    );
  };
  const print = async () => {
    setBusy(true);
    setFeedback("");
    try {
      await printGallery(selection, nodes, rootOrder, filePath?.split(/[\\/]/).at(-1));
    } catch (error) {
      setFeedback(reason(error));
    } finally {
      setBusy(false);
    }
  };
  // How a Send to Office goes in, and how it looks (seq 217).
  const [officeInsert, setOfficeInsert] = React.useState<OfficeInsert>("picture");
  const [officeDisplay, setOfficeDisplay] = React.useState<OfficeDisplay>("color");
  const [sending, setSending] = React.useState(false);
  const sendSelected = async (target: OfficeTarget) => {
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
      target === "word"
        ? "Word Document"
        : target === "powerpoint"
          ? "PowerPoint Presentation"
          : "Keynote Presentation",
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
        {items.length === 1 ? "1 graph" : `${items.length} graphs`} in this project.
      </p>
      {feedback && (
        <p className="mb-3 text-secondary" role="status">
          {feedback}
        </p>
      )}
      {ids.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg bg-surface p-3 ring-1 ring-separator">
          <span className="text-regular">{ids.length} selected</span>
          <Button
            variant="ghost"
            onClick={() => {
              setSelected(new Set());
              setOperation(undefined);
            }}
          >
            Clear
          </Button>
          <Button
            disabled={busy}
            onClick={() => {
              setNames(Object.fromEntries(selection.map(({ id, name }) => [id, name])));
              setOperation("rename");
            }}
          >
            Rename…
          </Button>
          <Button disabled={busy} onClick={duplicate}>
            Duplicate
          </Button>
          <Button disabled={busy} onClick={() => setOperation("resize")}>
            Resize…
          </Button>
          <Button disabled={busy} onClick={() => setOperation("palette")}>
            Palette…
          </Button>
          <Button disabled={busy} onClick={() => setOperation("highlight")}>
            Highlight…
          </Button>
          <Button disabled={busy} onClick={() => void print()}>
            Print…
          </Button>
          <Button disabled={busy} onClick={() => setOperation("export")}>
            Export…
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
      {ids.length > 0 && operation && (
        <form
          className="mb-4 flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void apply();
          }}
        >
          {operation === "rename" &&
            selection.map(({ id, name }) => (
              <label key={id} className="flex flex-col">
                {name}
                <Input
                  value={names[id] ?? ""}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setNames((current) => ({ ...current, [id]: value }));
                  }}
                  required
                />
              </label>
            ))}
          {operation === "resize" && (
            <>
              <label>
                Width (px){" "}
                <Input
                  type="number"
                  min={1}
                  value={width}
                  onChange={(event) => setWidth(event.currentTarget.value)}
                  required
                />
              </label>
              <label>
                Height (px){" "}
                <Input
                  type="number"
                  min={1}
                  value={height}
                  onChange={(event) => setHeight(event.currentTarget.value)}
                  required
                />
              </label>
            </>
          )}
          {operation === "palette" && (
            <label>
              Palette{" "}
              <Select
                value={palette}
                onChange={setPalette}
                options={PALETTES.map(({ name }) => ({ value: name, label: name }))}
              />
            </label>
          )}
          {operation === "highlight" && (
            <label>
              Highlight{" "}
              <Select
                value={highlight}
                onChange={setHighlight}
                options={[
                  { value: "", label: "None" },
                  ...SHEET_HIGHLIGHTS.map((color) => ({ value: color, label: color })),
                ]}
              />
            </label>
          )}
          {operation === "export" && (
            <>
              <label>
                Format <Select value={format} onChange={setFormat} options={EXPORT_FORMATS} />
              </label>
              <label>
                DPI{" "}
                <Select value={dpi} onChange={setDpi} options={RESOLUTIONS.map((value) => ({ value, label: value }))} />
              </label>
            </>
          )}
          <Button type="submit" disabled={busy}>
            {operation === "export" ? "Choose Folder…" : "Apply"}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setOperation(undefined)}>
            Cancel
          </Button>
        </form>
      )}
      {families.map((family) => (
        <section key={family.tableName} aria-label={`Family ${family.tableName}`} className="mb-6">
          <h2 className="mb-2 text-strong">Family: {family.tableName}</h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
            {family.items.map((item) => (
              <div
                key={item.id}
                className="relative rounded-lg bg-surface p-3 ring-1 ring-separator hover:ring-accent"
                style={{
                  borderLeft: nodes[item.id]?.highlight
                    ? `3px solid ${SHEET_HIGHLIGHT_STYLE[nodes[item.id].highlight!].swatch}`
                    : undefined,
                }}
              >
                <input
                  type="checkbox"
                  aria-label={`Select ${item.name}`}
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
                  <GalleryThumbnail graph={nodes[item.id]} nodes={nodes} rootOrder={rootOrder} />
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
