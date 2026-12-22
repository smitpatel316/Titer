// Sheet-metadata jobs for the MCP dispatcher (seq 964 audit remainder):
// titer_update_sheet_metadata (a sheet's note, Finder-style tags and
// Navigator highlight — the sidebar's setNotes / setTags /
// setSheetHighlight store actions, which no tool reached) and
// titer_activate_node (make a sheet the active one, the sidebar's
// setActiveNode). Everything is validated before anything applies, so
// a bad tag colour cannot leave a note already written behind an error.
import type { McpJob } from "../native";
import { argsOf, jobErr, need } from "./mcp-job-helpers";
import {
  SHEET_HIGHLIGHTS,
  TAG_COLORS,
  type ProjectNode,
  type SheetHighlight,
  type TagColor,
} from "./types";

export interface SheetMetaJobState {
  nodes: Record<string, ProjectNode>;
  activeNodeId?: string | null;
}

export interface SheetMetaJobDeps {
  getState: () => SheetMetaJobState;
  setNotes?: (id: string, notes: string) => void;
  setTags?: (id: string, tags: TagColor[]) => void;
  setSheetHighlight?: (id: string, highlight: SheetHighlight | null) => void;
  setActiveNode?: (id: string | null) => void;
}

export interface SheetMetaJobOutcome {
  result: Record<string, unknown>;
}

function reqNode(job: McpJob, state: SheetMetaJobState, nodeId: unknown): ProjectNode {
  if (typeof nodeId !== "string" || nodeId === "")
    throw jobErr(job, `“node_id” must be a non-empty string.`);
  const node = state.nodes[nodeId];
  if (!node) throw jobErr(job, `no sheet with id “${nodeId}” — run titer_list_tables to see the sheets.`);
  return node;
}

export function executeUpdateSheetMetadata(job: McpJob, deps: SheetMetaJobDeps): SheetMetaJobOutcome {
  const args = argsOf(job);
  const state = deps.getState();
  const node = reqNode(job, state, args.node_id);

  // Validate everything first (sweep 159 discipline).
  let note: string | undefined;
  if (args.note !== undefined) {
    if (args.note !== null && typeof args.note !== "string")
      throw jobErr(job, `“note” must be a string, or null to clear it.`);
    note = args.note ?? "";
  }
  let tags: TagColor[] | undefined;
  if (args.tags !== undefined) {
    if (!Array.isArray(args.tags) || args.tags.some((t) => typeof t !== "string"))
      throw jobErr(job, `“tags” must be an array of tag colours.`);
    // Object.hasOwn, not `in`: "toString" is on the prototype, and
    // accepting it would filter down to [] and clear the tags (sweep 160).
    const bad = (args.tags as string[]).find((t) => !Object.hasOwn(TAG_COLORS, t));
    if (bad) throw jobErr(job, `“tags” colour “${bad}” is not one of ${Object.keys(TAG_COLORS).join(", ")}.`);
    // Stored in TAG_COLORS order, deduplicated, as the sidebar keeps them.
    tags = (Object.keys(TAG_COLORS) as TagColor[]).filter((c) => (args.tags as string[]).includes(c));
  }
  let highlight: SheetHighlight | null | undefined;
  if (args.highlight !== undefined) {
    if (
      args.highlight !== null &&
      (typeof args.highlight !== "string" ||
        !(SHEET_HIGHLIGHTS as readonly string[]).includes(args.highlight))
    )
      throw jobErr(job, `“highlight” must be one of ${SHEET_HIGHLIGHTS.join(", ")}, or null to clear it.`);
    highlight = args.highlight as SheetHighlight | null;
  }
  if (note === undefined && tags === undefined && highlight === undefined)
    throw jobErr(job, `nothing to update — pass “note”, “tags” and/or “highlight”.`);

  // Resolve every store action the update will need BEFORE mutating
  // anything (a missing setTags must not leave the note already
  // applied), and only apply/report fields that differ from the
  // sheet's current values — setTags dirties and adds an undo step
  // even for a same-value write (sweep 160). Tags compare as the
  // ordered, deduplicated arrays both sides are kept in.
  const currentTags = (Object.keys(TAG_COLORS) as TagColor[]).filter((c) =>
    (node.tags ?? []).includes(c),
  );
  const setNotes =
    note !== undefined && note !== (node.notes ?? "")
      ? need(job, deps.setNotes, "set a sheet note")
      : undefined;
  const setTags =
    tags !== undefined &&
    (tags.length !== currentTags.length || tags.some((t, i) => t !== currentTags[i]))
      ? need(job, deps.setTags, "set sheet tags")
      : undefined;
  const setSheetHighlight =
    highlight !== undefined && highlight !== (node.highlight ?? null)
      ? need(job, deps.setSheetHighlight, "set a sheet highlight")
      : undefined;
  const changed: string[] = [];
  if (setNotes && note !== undefined) {
    setNotes(node.id, note);
    changed.push("note");
  }
  if (setTags && tags !== undefined) {
    setTags(node.id, tags);
    changed.push("tags");
  }
  if (setSheetHighlight && highlight !== undefined) {
    setSheetHighlight(node.id, highlight);
    changed.push("highlight");
  }
  return {
    result: {
      project_id: job.project_id,
      node_id: node.id,
      node_name: node.name,
      changed,
      ...(note !== undefined ? { note } : {}),
      ...(tags !== undefined ? { tags } : {}),
      ...(highlight !== undefined ? { highlight } : {}),
    },
  };
}

export function executeActivateNode(job: McpJob, deps: SheetMetaJobDeps): SheetMetaJobOutcome {
  const args = argsOf(job);
  const state = deps.getState();
  const node = reqNode(job, state, args.node_id);
  need(job, deps.setActiveNode, "activate a sheet")(node.id);
  return {
    result: {
      project_id: job.project_id,
      node_id: node.id,
      node_name: node.name,
      previous_node_id: state.activeNodeId ?? null,
    },
  };
}
