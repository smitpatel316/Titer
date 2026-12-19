// The Format panel's Match section (Prism's Magic): a graph takes what the
// user switches on of another graph of the project, its example, in the
// panel's order; a property that would change nothing is grayed. The pure
// matching lives in lib/graph-match.ts, shared with graph unify (seq 458).
import * as React from "react";
import { CaretUpDownIcon, MagicWandIcon } from "@phosphor-icons/react";
import { Button } from "../../ui/controls";
import { Row, Section } from "../../components/inspector";
import { popupMenu } from "../../native";
import { separator } from "../../menus";
import { useOutline, useProjectActions, useProjectStore } from "../../store/use-project-store";
import type { GraphOptions } from "../../store/types";
import {
  asMatched,
  batchMatched,
  examplesFor,
  matched,
  PROPERTIES,
  same,
  type Matched,
  type Property,
} from "../../lib/graph-match";
import {
  deleteSavedExample,
  loadSavedExamples,
  saveGraphExample,
  savedExampleAsMatched,
  type SavedGraphExample,
} from "../../lib/saved-graph-examples";
import { Toggle } from "./panel-controls";
import { MatchPreview } from "./match-preview";
import { BatchMagicDialog, type BatchMagicGroup } from "./batch-magic-dialog";

/** Whether taking property `p` of `example` changes `target`. */
function changes(p: Property, target: Matched, example: Matched) {
  const next = matched(target, example, [p.id]);
  return (
    (p.keys ?? []).some((k) => !same(next[k], target.options[k])) ||
    (!!p.series && !same(next.series, target.options.series))
  );
}

// The properties last switched on, this Mac's (local storage); at first, all but the `off` ones.
const TICKED_KEY = "titer.graph.match";
const USUAL = PROPERTIES.filter((p) => !p.off).map((p) => p.id);
function readTicked(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(TICKED_KEY) ?? "null");
    return Array.isArray(saved) ? saved : USUAL;
  } catch {
    return USUAL;
  }
}

/** The Match section: examples are the project's other graphs plus
 *  graphs saved as examples on this machine (seq 353), so the section
 *  shows even in a one-graph project. */
export function MatchSection({
  graphId,
  set,
  ...fold
}: {
  graphId: string;
  set: (options: GraphOptions) => void;
  collapsed: boolean;
  onToggle: (all: boolean) => void;
}) {
  const { nodes } = useProjectStore();
  const { updateGraphs, unifyGraphs } = useProjectActions();
  const { tables } = useOutline();
  const [exampleId, setExampleId] = React.useState<string | null>(null);
  const [ticked, setTicked] = React.useState(readTicked);
  const [batchOpen, setBatchOpen] = React.useState(false);
  const [saved, setSaved] = React.useState<SavedGraphExample[]>(loadSavedExamples);
  // A popup already open ignores further clicks (QAB-1 re-entrancy guard).
  const popupOpen = React.useRef(false);

  const others = examplesFor(graphId, tables, nodes);

  // A flow graph's parent is a sample, not a data table: asMatched
  // would read series off a table that is not there. Match is for
  // table graphs only (the old no-other-graphs early return masked
  // this in one-graph flow projects).
  const graphNode = nodes[graphId];
  const parentTable = graphNode?.parentId ? nodes[graphNode.parentId] : undefined;
  if (!graphNode?.graphType || !parentTable?.data || !parentTable.tableType) return null;

  const target = asMatched(graphNode, nodes);
  // A saved example's id rides behind a prefix no node id carries.
  const savedExample = exampleId?.startsWith("saved:")
    ? saved.find((e) => `saved:${e.id}` === exampleId)
    : undefined;
  const exampleNode = exampleId && !savedExample ? nodes[exampleId] : undefined; // none once deleted
  const example = savedExample
    ? savedExampleAsMatched(savedExample)
    : exampleNode && asMatched(exampleNode, nodes);
  const offered = example ? PROPERTIES.filter((p) => changes(p, target, example)).map((p) => p.id) : [];
  const chosen = ticked.filter((id) => offered.includes(id));
  const tick = (id: string, on: boolean) => {
    const next = on ? [...ticked, id] : ticked.filter((t) => t !== id);
    setTicked(next);
    try {
      localStorage.setItem(TICKED_KEY, JSON.stringify(next));
    } catch {
      // Not kept: the next time starts from the usual ones.
    }
  };
  const choose = async (event: React.MouseEvent) => {
    if (popupOpen.current) return;
    popupOpen.current = true;
    try {
      // Anchor on the button's live rect, not the click's coordinates: an AX
      // press on a button below the fold scrolls it into view, and the
      // event's clientX/clientY may still hold the pre-scroll position —
      // far off-screen. muda then parks the main thread in NSMenu's tracking
      // loop with an invisible menu and destroys every window (BUG-2). Scroll
      // the button into view first (instant), then read where it actually is.
      // Read synchronously, before the first await: React nulls currentTarget
      // once the handler returns.
      const button = event.currentTarget;
      button.scrollIntoView({ behavior: "instant", block: "nearest" });
      const rect = button.getBoundingClientRect();
      await popupMenu(
        [
          ...(saved.length
            ? [
                { text: "Saved examples", enabled: false },
                ...saved.map((e) => ({
                  text: e.name,
                  checked: exampleId === `saved:${e.id}`,
                  action: () => setExampleId(`saved:${e.id}`),
                })),
                ...(others.length ? [separator] : []),
              ]
            : []),
          ...others.flatMap(({ table, graphs }, i) => [
            ...(i > 0 ? [separator] : []),
            { text: table, enabled: false },
            ...graphs.map((g) => ({ text: g.name, checked: g.id === exampleId, action: () => setExampleId(g.id) })),
          ]),
        ],
        { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 },
      );
    } finally {
      popupOpen.current = false;
    }
  };

  // Batch Magic: every other graph but the example, grouped by table in
  // sidebar order — the current graph first in its table's group. A graph
  // the ticked properties would not change is flagged, for the dialog to gray.
  const batchGroups: BatchMagicGroup[] = example
    ? (() => {
        const groups: { table: string; graphs: { id: string; name: string; matched: Matched }[] }[] = others.map(
          ({ table, graphs }) => ({
            table,
            graphs: graphs
              .filter((g) => g.id !== exampleId)
              .map((g) => ({ id: g.id, name: g.name, matched: asMatched(nodes[g.id], nodes) })),
          }),
        );
        const tableName = nodes[target.table]?.name ?? "";
        const group = groups.find((g) => g.table === tableName);
        const current = { id: graphId, name: nodes[graphId].name, matched: target };
        if (group) group.graphs.unshift(current);
        else groups.unshift({ table: tableName, graphs: [current] });
        return groups
          .filter((g) => g.graphs.length)
          .map(({ table, graphs }) => ({
            table,
            graphs: graphs.map(({ id, name, matched: m }) => ({
              id,
              name,
              wouldChange: !same(matched(m, example, chosen), m.options),
            })),
          }));
      })()
    : [];
  const applyBatch = (ids: string[], unify: boolean) => {
    if (!example) return;
    if (unify) {
      // Unify (seq 458): the selected graphs take the example's style and
      // stay linked, so later style changes propagate between them.
      unifyGraphs(exampleId!, ids);
    } else {
      const updates = batchMatched(
        ids.map((id) => ({ id, matched: asMatched(nodes[id], nodes) })),
        example,
        chosen,
      );
      if (updates.length) updateGraphs(updates);
    }
    setBatchOpen(false);
  };

  return (
    <Section title="Match" icon={<MagicWandIcon />} {...fold}>
      <Row label="Graph">
        <button
          type="button"
          className="flex h-7 w-full items-center gap-2 rounded-md bg-control px-2 text-regular"
          onClick={async (event) => {
            await choose(event);
          }}
        >
          <span className="truncate">{savedExample?.name ?? exampleNode?.name ?? "Choose…"}</span>
          <span className="flex-1" />
          <CaretUpDownIcon className="size-3.5 shrink-0 text-secondary" />
        </button>
      </Row>
      {example && (
        <>
          {/* What Apply would make of the graph, live: it follows the example
              and the ticked properties, so the match can be checked by eye. */}
          <MatchPreview graphId={graphId} options={matched(target, example, chosen)} />
          {PROPERTIES.map((p) => (
            <Toggle
              key={p.id}
              label={p.label}
              checked={offered.includes(p.id) && ticked.includes(p.id)}
              disabled={!offered.includes(p.id)}
              onChange={(on) => tick(p.id, on)}
            />
          ))}
          <Button variant="accent" disabled={!chosen.length} onClick={() => set(matched(target, example, chosen))}>
            Apply
          </Button>
          {!savedExample && (
            <>
              <Button
                disabled={!example}
                title="Take the example graph's style and stay linked: later style changes to either graph apply to the other (data, title and axis ranges stay its own)."
                onClick={() => {
                  if (!example || !exampleId) return;
                  unifyGraphs(exampleId, [graphId]);
                }}
              >
                Unify
              </Button>
              <Button disabled={!chosen.length} onClick={() => setBatchOpen(true)}>
                Apply to Multiple Graphs…
              </Button>
            </>
          )}
          {savedExample && (
            <Button
              onClick={() => {
                setSaved(deleteSavedExample(savedExample.id));
                setExampleId(null);
              }}
            >
              Delete Saved Example
            </Button>
          )}
          {batchOpen && exampleNode && (
            <BatchMagicDialog
              exampleName={exampleNode.name}
              properties={PROPERTIES.filter((p) => chosen.includes(p.id)).map((p) => p.label)}
              groups={batchGroups}
              currentId={graphId}
              onClose={() => setBatchOpen(false)}
              onApply={applyBatch}
            />
          )}
        </>
      )}
      <Button
        title="Save this graph's style as a Match example on this machine, offered in every project (Prism Magic's saved examples)."
        onClick={() => setSaved(saveGraphExample(nodes[graphId].name, target))}
      >
        Save This Graph as Example
      </Button>
    </Section>
  );
}
