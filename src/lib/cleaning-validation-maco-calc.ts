// Cleaning-validation carryover limits: maximum allowable carryover
// (MACO) by the dose criterion, the per-swab limit for a sampled
// area with recovery, and the rinse-water concentration limit
// (Roadmap D4-167).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const NOT_FINITE = "Result is not finite; check input magnitudes.";

export interface MacoResult { macoMg: number; tableData: TableData }
export function computeMaco(input: {
  nextBatchKg: number; minDailyDosePrevMg?: number; maxDailyDoseNextMg?: number; safetyFactor?: number;
}): Result<MacoResult> {
  const batchKg = input?.nextBatchKg;
  const tddPrev = input?.minDailyDosePrevMg ?? 10;
  const tddNext = input?.maxDailyDoseNextMg ?? 500;
  const sf = input?.safetyFactor ?? 1000;
  if (![batchKg, tddPrev, tddNext, sf].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Batch size, daily doses and safety factor must be positive." };
  }
  // MACO = TDD_prev x batch_next / (SF x TDD_next); batch kg -> mg.
  const macoMg = (tddPrev * batchKg * 1e6) / (sf * tddNext);
  if (!Number.isFinite(macoMg)) return { ok: false, error: NOT_FINITE };
  return { ok: true, macoMg, tableData: {
    columns: ["Cleaning-validation MACO (dose criterion)", "Value"],
    rows: [["MACO", `${macoMg.toPrecision(4)} mg into the next batch`],
           ["Assumptions", `Prev min daily dose ${tddPrev} mg; next max daily dose ${tddNext} mg; safety factor ${sf}`]],
  } };
}

export interface SwabResult { ugPerSwab: number; tableData: TableData }
export function computeSwabLimit(input: {
  totalSurfaceCm2: number; macoMg?: number; swabAreaCm2?: number; recovery?: number;
}): Result<SwabResult> {
  const area = input?.totalSurfaceCm2;
  const maco = input?.macoMg ?? 2000;
  const swab = input?.swabAreaCm2 ?? 25;
  const recovery = input?.recovery ?? 0.8;
  if (![area, maco, swab].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Surface areas and MACO must be positive." };
  }
  if (!Number.isFinite(recovery) || recovery <= 0 || recovery > 1) {
    return { ok: false, error: "Recovery must be a fraction in (0, 1]." };
  }
  if (swab > area) return { ok: false, error: "Swab area cannot exceed total product-contact area." };
  const ugPerSwab = maco * 1000 * (swab / area) * recovery;
  if (!Number.isFinite(ugPerSwab)) return { ok: false, error: NOT_FINITE };
  return { ok: true, ugPerSwab, tableData: {
    columns: ["Cleaning-validation swab limit", "Value"],
    rows: [["Limit per swab", `${ugPerSwab.toPrecision(4)} ug/swab`],
           ["Assumptions", `MACO ${maco} mg over ${area} cm2; swab ${swab} cm2; recovery ${recovery}; limit is for the measured (uncorrected) amount — do not also divide the assay result by recovery`]],
  } };
}

export interface RinseResult { mgPerL: number; tableData: TableData }
export function computeRinseLimit(input: { rinseVolumeL: number; macoMg?: number }): Result<RinseResult> {
  const vol = input?.rinseVolumeL;
  const maco = input?.macoMg ?? 2000;
  if (![vol, maco].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Rinse volume and MACO must be positive." };
  }
  const mgPerL = maco / vol;
  if (!Number.isFinite(mgPerL)) return { ok: false, error: NOT_FINITE };
  return { ok: true, mgPerL, tableData: {
    columns: ["Cleaning-validation rinse limit", "Value"],
    rows: [["Rinse concentration limit", `${mgPerL.toPrecision(4)} mg/L`],
           ["Assumptions", `MACO ${maco} mg in ${vol} L final rinse`]],
  } };
}
