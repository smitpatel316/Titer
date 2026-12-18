// FlowJo track, seq 635 (2.0.15): the FCS export surface (TS side).
//
// The Rust writer (`src-tauri/src/flow_export.rs`, `flow_export_fcs`
// command) writes a gated population — or a whole sample — as a new
// FCS 3.1 file from the event store's BASE columns (compensated when
// applied, else raw — never display-transformed values). This module
// is the TS half: the export file name, the invoke client, and the
// summary shape the command returns. Event data never crosses here —
// only the summary (path, counts, spillover flag).
//
// Opt-in, off by default: `exportFcs` itself does not check the toggle
// (the MCP dispatch branch and the sample view do); the function is
// only reachable through the flow-gated paths.

import type { FlowParameterMeta, FlowPopulationRef } from "./sample";

/** What the Rust `flow_export_fcs` command returns (camelCase wire
 *  format — see the `rename_all = "camelCase"` on the Rust struct). */
export interface FlowFcsExportSummary {
  path: string;
  sampleId: string;
  populationId: string | null;
  populationName: string | null;
  eventCount: number;
  totalEvents: number;
  parameters: string[];
  /** `"preserved"` when a spillover matrix was written as $SPILLOVER,
   *  `"none"` when the sample carries no matrix. */
  spillover: string;
  /** The $TIMESTEP written (seconds per Time tick; the written Time
   *  column is ticks again), or null when the sample carries none. */
  timeStep: number | null;
  bytes: number;
}

/** The arguments the `flow_export_fcs` command takes (camelCase wire
 *  format — Tauri maps these onto the Rust snake_case parameters). */
export interface FlowFcsExportArgs {
  sampleId: string;
  populationId?: string | null;
  populations?: FlowPopulationRef[];
  path: string;
  /** The $FIL value; omitted it is the written file's name. */
  name?: string | null;
  parameters?: FlowParameterMeta[];
  sourceFluorochromes?: string[] | null;
  sourceSpillover?: number[][] | null;
  /** The sample's $TIMESTEP (seconds per tick); the stored Time column
   *  is seconds, the export writes ticks + this keyword (seq 715). */
  timeStep?: number | null;
}

/** The export file's name: the sample's name for a whole-sample export,
 *  `Sample - Population` for a gated one. A `/` (or `\`) in a name must
 *  not become a path — it is a dash, like the MCP default-path stem
 *  rule. Control characters (a NUL in a sample name, say) are dropped:
 *  no filesystem accepts them in a file name, so they would fail the
 *  export with an opaque error instead of naming the file. Sweep 134:
 *  the Windows-reserved characters (`<>:"|?*`) get the same dash, a
 *  trailing dot/space is trimmed (Windows strips it, renaming the
 *  file under the export), a reserved device stem (CON, PRN, …) is
 *  prefixed (with any extension — Windows reserves `CON.txt` too,
 *  sweep 135), and a part that cleans to empty (a control-only
 *  population name) leaves no dangling ` - ` separator. The extension
 *  is always `.fcs`. */
export function fcsExportFileName(sampleName: string, populationName?: string | null): string {
  const clean = (s: string) =>
    s
      .replace(/[/\\<>:"|?*]/g, "-")
      // eslint-disable-next-line no-control-regex -- intentional ASCII control-character sanitizer
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .trim()
      .replace(/[. ]+$/, "");
  const parts = [clean(sampleName), populationName ? clean(populationName) : ""].filter(Boolean);
  let base = parts.join(" - ") || "export";
  // Sweep 136: Windows also ignores trailing spaces/dots in the stem
  // before the extension ("CON .txt" is still CON) and reserves
  // CONIN$/CONOUT$ and the superscript COM¹²³/LPT¹²³ forms.
  const stem = base.split(".")[0]!.replace(/[. ]+$/, "");
  if (/^(con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])$/i.test(stem)) base = `_${base}`;
  return `${base}.fcs`;
}

/** Export one gated population (or the whole sample) as a new FCS 3.1
 *  file, via the Tauri command. The `@tauri-apps/api` import is dynamic
 *  so this module also loads in node (tests) and in plain web dev,
 *  where the command does not exist. */
export async function exportFcs(args: FlowFcsExportArgs): Promise<FlowFcsExportSummary> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<FlowFcsExportSummary>("flow_export_fcs", {
    sampleId: args.sampleId,
    populationId: args.populationId ?? null,
    populations: args.populations ?? [],
    path: args.path,
    name: args.name ?? null,
    parameters: (args.parameters ?? []).map((p) => ({
      name: p.name,
      ...(p.range !== undefined ? { range: p.range } : {}),
      ...(p.stain !== undefined ? { stain: p.stain } : {}),
    })),
    sourceFluorochromes: args.sourceFluorochromes ?? null,
    sourceSpillover: args.sourceSpillover ?? null,
    timeStep: args.timeStep ?? null,
  });
}
