// PCR master-mix volumes: per-reaction component volumes scaled to a
// reaction count with overage (Roadmap S2-264).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface MasterMixInput { reactions: number; overagePct: number; volumesUl: number[] }
export function parseMasterMixText(raw: string): Result<MasterMixInput> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const nums: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^reactions\s*[,;\t ]\s*overage/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Row ${i + 1} must be finite numbers.` };
    nums.push(parts.map(Number));
  }
  if (nums.length < 2 || nums[0].length !== 2 || nums.slice(1).some((r) => r.length !== 1))
    return { ok: false, error: "First row: reactions, overage %; then one component volume (uL) per row." };
  return { ok: true, reactions: nums[0][0], overagePct: nums[0][1],
    volumesUl: nums.slice(1).map((r) => r[0]) };
}
export interface MasterMixResult {
  components: number; perReactionUl: number; totalUl: number;
  largestComponentUl: number; tableData: TableData;
}
export function computePcrMasterMixVolumes(input: MasterMixInput): Result<MasterMixResult> {
  const { reactions, overagePct, volumesUl } = input ?? ({} as MasterMixInput);
  if (!Number.isInteger(reactions) || reactions < 1 || reactions > 100000)
    return { ok: false, error: "Reactions must be an integer 1-100000." };
  if (!Number.isFinite(overagePct) || overagePct < 0 || overagePct > 200)
    return { ok: false, error: "Overage must lie in [0, 200] %." };
  if (!Array.isArray(volumesUl) || !volumesUl.length || volumesUl.length > 100)
    return { ok: false, error: "Provide 1-100 component volumes." };
  if (volumesUl.some((v) => !Number.isFinite(v) || v <= 0 || v > 10000))
    return { ok: false, error: "Component volumes must lie in (0, 10000] uL." };
  const factor = reactions * (1 + overagePct / 100);
  const perReactionUl = volumesUl.reduce((a, b) => a + b, 0);
  const totals = volumesUl.map((v) => v * factor);
  const totalUl = perReactionUl * factor;
  const largestComponentUl = Math.max(...totals);
  if (![perReactionUl, totalUl, largestComponentUl].every(Number.isFinite))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, components: volumesUl.length, perReactionUl, totalUl, largestComponentUl, tableData: {
    columns: ["PCR master mix", "Value"],
    rows: [["Components", String(volumesUl.length)],
      ["Volume per reaction (uL)", perReactionUl.toPrecision(5)],
      [`Total to prepare for ${reactions} reactions + ${overagePct}% overage (uL)`, totalUl.toPrecision(5)],
      ["Largest component total (uL)", largestComponentUl.toPrecision(5)],
      ...totals.map((t, i) => [`Component ${i + 1} total (uL)`, t.toPrecision(4)] as [string, string]),
      ["Note", "Template is usually added per tube, not to the master mix"]],
  } };
}
