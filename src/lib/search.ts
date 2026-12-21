// The project's search (Edit ▸ Find, ⌘F): every text it holds, in the sidebar's order.
// Items' names and notes, floating notes; info sheets' constants (name, value, notes)
// and info notes; tables' column and group names, row titles and
// cells as typed; graphs' titles, reference lines' and drawings' texts. Analyses' results are R's, computed
// again each time: not searched. Any case, anywhere in the text. Filters typed anywhere in
// it, any case (`FILTERS`: "#t Ki", "ki #T"), keep some items or texts; alone, they list them.
import { ANALYSES } from "../stats";
import { isGrouped, leadOf } from "./dataset";
import { seriesKeyOf } from "./columns";
import { TAG_COLORS, type NodeType, type ProjectNode, type TagColor } from "../store/types";

/** The filters, as the search field's menu names them: the items of a kind, the texts of a
 *  kind (notes, cells: the values typed in tables), or the items of a tag. */
export const FILTERS = {
  t: "Tables",
  a: "Analyses",
  g: "Graphs",
  f: "Figures",
  i: "Info sheets",
  n: "Notes",
  c: "Cells",
  ...(Object.fromEntries(Object.keys(TAG_COLORS).map((c) => [c, c])) as Record<TagColor, TagColor>),
};
export type Filter = keyof typeof FILTERS;
const KINDS: Partial<Record<Filter, NodeType>> = {
  t: "table",
  a: "analysis",
  g: "graph",
  f: "figure",
  i: "info",
};

/** A search's text and its filters: "#" and a filter's letters, as a word of their own. */
export function parseQuery(query: string): { text: string; filters: Filter[] } {
  const filters: Filter[] = [];
  const words = query
    .trim()
    .split(/\s+/)
    .filter((word) => {
      const filter = /^#(\w+)$/.exec(word)?.[1].toLowerCase();
      if (filter === undefined || !Object.hasOwn(FILTERS, filter)) return true;
      if (!filters.includes(filter as Filter)) filters.push(filter as Filter);
      return false;
    });
  return { text: words.join(" "), filters };
}

/** What a result shows once its item is open: a cell (or a whole column), or a drawing. */
export type Target = { cell: { r: number; c: number }; column?: boolean } | { drawing: number };

export interface Hit {
  nodeId: string;
  /** Where in the item ("Name", "Dose, row 3", "Y axis title"…). */
  where: string;
  text: string;
  target?: Target;
}

/** More are left out: a search that finds this many is too broad to read. */
export const MAX_HITS = 500;

/** The texts holding the query's text in the items listed (`order`: the sidebar's), at most
 *  `MAX_HITS`: those its filters keep (kinds and tags: any of them; texts: notes or cells
 *  alone). Filters without text list the items they keep, or their notes. */
export function searchProject(nodes: Record<string, ProjectNode>, order: string[], query: string): Hit[] {
  const { text, filters } = parseQuery(query);
  const q = text.toLowerCase();
  const hits: Hit[] = [];
  if (!q && !filters.length) return hits;
  const kinds = filters.flatMap((f) => KINDS[f] ?? []);
  const tags = filters.filter((f): f is TagColor => Object.hasOwn(TAG_COLORS, f));
  const [notes, cells] = [filters.includes("n"), filters.includes("c")];
  const any = !notes && !cells; // every kind of text
  const add = (nodeId: string, where: string, text: string | null | undefined, target?: Target) => {
    if (hits.length < MAX_HITS && text?.toLowerCase().includes(q)) hits.push({ nodeId, where, text, target });
  };
  for (const id of order) {
    const node = nodes[id];
    if (!node) continue;
    if (kinds.length && !kinds.includes(node.type)) continue;
    if (tags.length && !tags.some((c) => node.tags?.includes(c))) continue;
    if (cells && !notes && !node.data) continue; // cells alone: tables alone
    if (!q) {
      // A listing: each item kept, by its name, or by its note — a sheet
      // whose only note is a floating note or info sheet note lists by it.
      const constantNote = node.info?.constants.find((c) => c.notes);
      if (notes && !node.notes && node.floatingNotes?.length)
        add(id, "Floating note", node.floatingNotes[0].text);
      else if (notes && !node.notes && node.info?.notes)
        add(id, "Info notes", node.info.notes);
      else if (notes && !node.notes && constantNote)
        add(
          id,
          constantNote.name.trim() ? `Constant (${constantNote.name.trim()}) notes` : "Constant notes",
          constantNote.notes,
        );
      else add(id, notes ? "Note" : "Name", notes ? node.notes : node.name);
      continue;
    }
    if (any) add(id, "Name", node.name);
    // An analysis is findable by its test's name too (seq 347): a node renamed
    // "Untitled" still answers to "anova". One hit carrying the displayed test
    // label, the spaced words, and the raw type id — so "One-way ANOVA",
    // "one way anova", and "anova" each match once.
    if (any && node.type === "analysis") {
      const raw = node.analysisType ?? node.pluginAnalysisId ?? "";
      if (raw) {
        const spaced = raw.replace(/-/g, " ");
        const label = raw in ANALYSES ? ANALYSES[raw as keyof typeof ANALYSES].label : undefined;
        const labelSpaced = label?.replace(/-/g, " ");
        add(id, "Analysis", label && labelSpaced && label.toLowerCase() !== labelSpaced.toLowerCase()
          ? `${label} / ${labelSpaced} (${raw})`
          : `${label ?? spaced} (${raw})`);
      }
    }
    if (any || notes) add(id, "Note", node.notes);
    const data = node.data;
    if (data) {
      // A grouped table's sub-columns are named by their group ("A, Y1"): the group is searched once.
      const lead = isGrouped(data) ? leadOf(data) : data.columns.length;
      const shown = (name: string) => name.replace(":", ", ");
      const groups = new Set<string>();
      if (any)
        data.columns.forEach((name, c) => {
          const target = { cell: { r: 0, c }, column: true };
          if (c === 0) return; // the row titles' column
          if (c < lead) add(id, "Column", name, target);
          else if (!groups.has(seriesKeyOf(name))) {
            groups.add(seriesKeyOf(name));
            add(id, "Group", seriesKeyOf(name), target);
          }
        });
      if (any || cells)
        data.rows.forEach((row, r) =>
          row.forEach((cell, c) => {
            if (c === 0 && !any) return; // a row's title is no cell's value
            add(id, c === 0 ? `Row ${r + 1} title` : `${shown(data.columns[c] ?? "")}, row ${r + 1}`, cell, {
              cell: { r, c },
            });
          }),
        );
    }
    const o = node.graphOptions;
    if (o && any) {
      add(id, "Title", o.title);
      add(id, "X axis title", o.xLabel);
      add(id, "Y axis title", o.yLabel);
      add(id, "Right Y axis title", o.y2Label);
      o.refLines?.forEach((l) => add(id, "Reference line", l.label));
      o.drawings?.forEach((d, i) => add(id, "Drawing", d.text, { drawing: i }));
    }
    if (any) node.drawingObjects?.forEach((d, i) => add(id, "Drawing", d.text, { drawing: i }));
    if (node.info) {
      if (any) {
        for (const c of node.info.constants) {
          add(id, "Constant name", c.name);
          add(id, c.name.trim() ? `Constant (${c.name.trim()})` : "Constant value", c.value);
        }
        // Sweep 156: a constant's own notes are project text too.
        for (const c of node.info.constants) {
          if (c.notes) add(id, c.name.trim() ? `Constant (${c.name.trim()}) notes` : "Constant notes", c.notes);
        }
      }
      if (notes && !any) {
        for (const c of node.info.constants) {
          if (c.notes) add(id, c.name.trim() ? `Constant (${c.name.trim()}) notes` : "Constant notes", c.notes);
        }
      }
      if (any || notes) add(id, "Info notes", node.info.notes);
    }
    if (any || notes) node.floatingNotes?.forEach((f) => add(id, "Floating note", f.text));
  }
  return hits;
}
