// Seahorse XF mitochondrial stress test: basal respiration,
// ATP-linked respiration, proton leak, maximal respiration, spare
// capacity and non-mitochondrial respiration from the four phase OCRs
// (basal, oligomycin, FCCP, rotenone + antimycin A) (Roadmap S2-254).
import type { TableData } from "../../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseOcrPhasesText(raw: string): Result<{ phases: number[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const phases: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 && /^ocr$/i.test(lines[i])) continue;
    const parts = lines[i].split(/[,;\t ]+/).filter(Boolean);
    if (parts.length !== 1 || !Number.isFinite(Number(parts[0])) || /^[+-]?(nan|inf)/i.test(parts[0]))
      return { ok: false, error: `Row ${i + 1} must be one finite OCR value.` };
    phases.push(Number(parts[0]));
  }
  if (phases.length !== 4)
    return { ok: false, error: "Provide exactly 4 OCR values: basal, oligomycin, FCCP, rotenone+antimycin." };
  return { ok: true, phases };
}
export interface SeahorseResult {
  basalRespiration: number; atpLinked: number; protonLeak: number;
  maximalRespiration: number; spareCapacity: number; nonMitochondrial: number;
  tableData: TableData;
}
export function computeSeahorseOcr(input: { phases: number[] }): Result<SeahorseResult> {
  const phases = input?.phases;
  if (!Array.isArray(phases) || phases.length !== 4)
    return { ok: false, error: "Provide exactly 4 phase OCR values." };
  if (phases.some((v) => !Number.isFinite(v) || v < 0))
    return { ok: false, error: "Phase OCR values must be non-negative (pmol/min)." };
  const [basal, oligo, fccp, nonMito] = phases;
  const basalRespiration = basal - nonMito;
  const atpLinked = basal - oligo;
  const protonLeak = oligo - nonMito;
  const maximalRespiration = fccp - nonMito;
  // Sweep192: fccp-basal directly; maximal-basalRespiration can overflow
  // when both terms are near +/-1e308 even though the difference is finite.
  const spareCapacity = fccp - basal;
  const vals = [basalRespiration, atpLinked, protonLeak, maximalRespiration, spareCapacity, nonMito];
  if (!vals.every(Number.isFinite)) return { ok: false, error: "Result is not finite; check magnitudes." };
  const warn = atpLinked < 0 || protonLeak < 0 || basalRespiration < 0 || spareCapacity < 0 || maximalRespiration < 0
    ? "Warning: a derived component is negative; check injection order/phase assignment."
    : "Phases in order basal, oligomycin, FCCP, rotenone+antimycin A.";
  return { ok: true, basalRespiration, atpLinked, protonLeak, maximalRespiration,
    spareCapacity, nonMitochondrial: nonMito, tableData: {
    columns: ["Seahorse OCR bioenergetics", "Value"],
    rows: [["Basal respiration", basalRespiration.toPrecision(5)],
      ["ATP-linked respiration", atpLinked.toPrecision(5)],
      ["Proton leak", protonLeak.toPrecision(5)],
      ["Maximal respiration", maximalRespiration.toPrecision(5)],
      ["Spare respiratory capacity", spareCapacity.toPrecision(5)],
      ["Non-mitochondrial respiration", nonMito.toPrecision(5)],
      ["Note", warn]],
  } };
}
