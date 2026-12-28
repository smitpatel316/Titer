// Western Blot Densitometry & Loading-Control Normalization (D4-65).
// Background-subtracted target/loading ratios per lane, fold change
// versus the mean of control lanes.
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export interface DensitometryLane {
  name: string; target: number; loading: number; control?: boolean;
}

export function parseLaneText(
  text: string,
): { ok: true; lanes: DensitometryLane[] } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  const lanes: DensitometryLane[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t]/).map((s) => s.trim());
    if (parts.length < 3 || parts.length > 4)
      return { ok: false, error: `Row ${i + 1} must be "name, target, loading[, control]".` };
    if (i === 0 && parseStrictFinite(parts[1]) === null && parseStrictFinite(parts[2]) === null && /[a-zA-Z]/.test(parts[1])) {
      continue; // header row, e.g. "Lane, Target, Loading, Control"
    }
    const target = parseStrictFinite(parts[1]);
    const loading = parseStrictFinite(parts[2]);
    if (target === null || loading === null)
      return { ok: false, error: `Row ${i + 1} target/loading must be finite numbers.` };
    const control = parts.length === 4 ? /^(control|ctrl|yes|true|1)$/i.test(parts[3]) : false;
    if (parts.length === 4 && !control && !/^(no|false|0|-)$/i.test(parts[3]))
      return { ok: false, error: `Row ${i + 1} fourth field must mark control lanes ("control").` };
    lanes.push({ name: parts[0] || `Lane ${i + 1}`, target, loading, control });
  }
  if (lanes.length === 0) return { ok: false, error: "No valid lanes found." };
  return { ok: true, lanes };
}

export type DensitometryResult =
  | {
      ok: true;
      lanes: Array<{ name: string; normalized: number; foldChange: number; control: boolean }>;
      controlMean: number; tableData: TableData;
    }
  | { ok: false; error: string };

export function computeDensitometry(input: {
  lanes: DensitometryLane[]; background?: number;
}): DensitometryResult {
  const background = input.background ?? 0;
  if (!Number.isFinite(background) || background < 0)
    return { ok: false, error: "Background must be a finite value >= 0." };
  if (!Array.isArray(input.lanes) || input.lanes.length === 0)
    return { ok: false, error: "At least one lane is required." };
  const rows = [];
  for (const lane of input.lanes) {
    // MCP input is arbitrary JSON: a truthy non-boolean control
    // (e.g. the string "false") must not mark a lane as control.
    if (lane.control !== undefined && typeof lane.control !== "boolean")
      return { ok: false, error: `Lane "${lane.name}" control must be a boolean.` };
    if (!Number.isFinite(lane.target) || !Number.isFinite(lane.loading))
      return { ok: false, error: `Lane "${lane.name}" intensities must be finite.` };
    const t = lane.target - background;
    const l = lane.loading - background;
    if (!(l > 0))
      return { ok: false, error: `Lane "${lane.name}" loading signal must exceed background.` };
    if (t < 0)
      return { ok: false, error: `Lane "${lane.name}" target signal is below background.` };
    rows.push({ name: lane.name, normalized: t / l, control: !!lane.control });
  }
  const controls = rows.filter((r) => r.control);
  if (controls.length === 0)
    return { ok: false, error: "Mark at least one control lane for fold-change normalization." };
  const controlMean = controls.reduce((s, r) => s + r.normalized, 0) / controls.length;
  if (!(controlMean > 0))
    return { ok: false, error: "Control normalized signal is zero; fold change is undefined." };
  const lanes = rows.map((r) => ({ ...r, foldChange: r.normalized / controlMean }));
  return {
    ok: true, lanes, controlMean,
    tableData: {
      columns: ["Lane", "Target/Loading", "Fold vs control", "Control"],
      rows: lanes.map((r) => [
        r.name, r.normalized.toPrecision(4), r.foldChange.toPrecision(4), r.control ? "yes" : "",
      ]),
    },
  };
}
