// Nucleic-acid purity from A260/A280 and A260/A230 ratios per sample:
// DNA/RNA concentration from A260 and purity verdicts (Roadmap S2-262).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface PurityRow { a260: number; a280: number; a230: number }
export function parsePurityText(raw: string): Result<{ samples: PurityRow[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const samples: PurityRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^a260\s*[,;\t ]\s*a280/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.length !== 3 || parts.some((p) => !Number.isFinite(Number(p)) || /^[+-]?(nan|inf)/i.test(p)))
      return { ok: false, error: `Row ${i + 1} must be A260, A280, A230.` };
    samples.push({ a260: Number(parts[0]), a280: Number(parts[1]), a230: Number(parts[2]) });
  }
  if (!samples.length) return { ok: false, error: "Provide at least one sample." };
  return { ok: true, samples };
}
export interface PurityResult {
  n: number; meanRatio280: number; meanRatio230: number;
  meanDnaNgUl: number; pureCount: number; tableData: TableData;
}
export function computeA260Purity(input: { samples: PurityRow[] }): Result<PurityResult> {
  const samples = input?.samples;
  if (!Array.isArray(samples) || !samples.length) return { ok: false, error: "Provide at least one sample." };
  if (samples.length > 10000) return { ok: false, error: "At most 10000 samples are supported." };
  if (samples.some((s) => ![s?.a260, s?.a280, s?.a230].every((v) => Number.isFinite(v) && v >= 0 && v <= 1000)))
    return { ok: false, error: "Absorbances must lie in [0, 1000]." };
  if (samples.some((s) => s.a280 === 0 || s.a230 === 0))
    return { ok: false, error: "A280 and A230 must be positive to form ratios." };
  const r280 = samples.map((s) => s.a260 / s.a280);
  const r230 = samples.map((s) => s.a260 / s.a230);
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const meanRatio280 = mean(r280), meanRatio230 = mean(r230);
  const meanDnaNgUl = 50 * mean(samples.map((s) => s.a260));
  const pureCount = samples.filter((_, i) => r280[i] >= 1.7 && r280[i] <= 2.1 && r230[i] >= 1.8).length;
  if (![meanRatio280, meanRatio230, meanDnaNgUl].every(Number.isFinite))
    return { ok: false, error: "Result is not finite; check magnitudes." };
  return { ok: true, n: samples.length, meanRatio280, meanRatio230, meanDnaNgUl, pureCount, tableData: {
    columns: ["A260 purity ratios", "Value"],
    rows: [["Samples", String(samples.length)],
      ["Mean A260/A280", meanRatio280.toPrecision(4)],
      ["Mean A260/A230", meanRatio230.toPrecision(4)],
      ["Mean dsDNA (ng/uL, 50 x A260)", meanDnaNgUl.toPrecision(5)],
      ["Samples passing purity (1.7-2.1 and A230 ratio >=1.8)", `${pureCount} / ${samples.length}`],
      ["Note", "Pure dsDNA ~1.8, RNA ~2.0 for A260/A280; low A260/A230 suggests chaotrope/phenol carryover"]],
  } };
}
