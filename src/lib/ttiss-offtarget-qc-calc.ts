// TTISS multiplexed tag-integration off-target planner, per-guide specificity QC, and library balance QC (Roadmap D4-430).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const t = raw.trim();
  if (!t || /^[+-]?0[xXbBoO]/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export interface TtissPoolMixInput {
  guideCount: number;
  ngPerGuidePlasmid: number;
  cas9PlasmidNg: number;
  dsodnPmol: number;
  replicates: number;
  overagePct: number;
}
export interface TtissPoolMixResult {
  totalGuidePoolNgPerRxn: number;
  totalDnaNgPerRxn: number;
  totalDsodnPmol: number;
  guideCount: number;
  replicates: number;
  verdict: string;
  tableData: TableData;
}
export function computeTtissPoolMix(input: TtissPoolMixInput): Result<TtissPoolMixResult> {
  const { guideCount, ngPerGuidePlasmid, cas9PlasmidNg, dsodnPmol, replicates, overagePct } = input;
  if (!Number.isInteger(guideCount) || guideCount < 2 || guideCount > 200) return { ok: false, error: "guideCount must be an integer 2-200." };
  if (!Number.isFinite(ngPerGuidePlasmid) || ngPerGuidePlasmid <= 0) return { ok: false, error: "ngPerGuidePlasmid must be > 0." };
  if (!Number.isFinite(cas9PlasmidNg) || cas9PlasmidNg <= 0) return { ok: false, error: "cas9PlasmidNg must be > 0." };
  if (!Number.isFinite(dsodnPmol) || dsodnPmol <= 0) return { ok: false, error: "dsodnPmol must be > 0." };
  if (!Number.isInteger(replicates) || replicates < 1 || replicates > 96) return { ok: false, error: "replicates must be an integer 1-96." };
  if (!Number.isFinite(overagePct) || overagePct < 0 || overagePct > 50) return { ok: false, error: "overagePct must be 0-50." };
  const totalGuidePoolNgPerRxn = guideCount * ngPerGuidePlasmid;
  const totalDnaNgPerRxn = totalGuidePoolNgPerRxn + cas9PlasmidNg;
  const factor = replicates * (1 + overagePct / 100);
  const totalDsodnPmol = dsodnPmol * factor;
  const verdict = totalDnaNgPerRxn <= 5000
    ? "PASS (total plasmid load <= 5 ug/transfection)"
    : "WARN (total plasmid DNA > 5 ug may increase cytotoxicity)";
  return finiteOk({
    ok: true, totalGuidePoolNgPerRxn, totalDnaNgPerRxn, totalDsodnPmol, guideCount, replicates, verdict,
    tableData: {
      columns: ["TTISS Multiplex Mix Parameter", "Value", "Notes"],
      rows: [
        ["Multiplexed sgRNAs", String(guideCount), `${ngPerGuidePlasmid.toFixed(1)} ng/guide`],
        ["Guide pool / rxn (ng)", totalGuidePoolNgPerRxn.toFixed(1), "Equimolar sgRNA pool"],
        ["Total plasmid DNA / rxn (ng)", totalDnaNgPerRxn.toFixed(1), verdict],
        ["Total dsODN tag (pmol)", totalDsodnPmol.toFixed(1), `${String(replicates)} reps + ${overagePct.toFixed(1)}% overage`],
      ],
    },
  });
}

export interface TtissGuideSpecInput {
  onTargetReads: number;
  offTargetReads: number;
  topOffTargetReads: number;
  minSpecPct: number;
}
export interface TtissGuideSpecResult {
  specificityIndexPct: number;
  topOffTargetSharePct: number;
  verdict: string;
  tableData: TableData;
}
export function computeTtissGuideSpec(input: TtissGuideSpecInput): Result<TtissGuideSpecResult> {
  const { onTargetReads, offTargetReads, topOffTargetReads, minSpecPct } = input;
  if (![onTargetReads, offTargetReads, topOffTargetReads].every((v) => Number.isInteger(v) && v >= 0)) {
    return { ok: false, error: "Read counts must be integers >= 0." };
  }
  if (topOffTargetReads > offTargetReads) return { ok: false, error: "topOffTargetReads cannot exceed total offTargetReads." };
  if (!Number.isFinite(minSpecPct) || minSpecPct < 0 || minSpecPct > 100) return { ok: false, error: "minSpecPct must be 0-100." };
  const scale = Math.max(onTargetReads, offTargetReads, 1);
  const sum = onTargetReads / scale + offTargetReads / scale;
  if (sum <= 0) return { ok: false, error: "Total assigned reads must be > 0." };
  const specificityIndexPct = ((onTargetReads / scale) / sum) * 100;
  const topOffTargetSharePct = ((topOffTargetReads / scale) / sum) * 100;
  const verdict = specificityIndexPct >= minSpecPct ? "PASS (guide meets specificity index)" : "FAIL (guide below specificity index)";
  return finiteOk({
    ok: true, specificityIndexPct, topOffTargetSharePct, verdict,
    tableData: {
      columns: ["TTISS Per-Guide QC Metric", "Value", "Notes"],
      rows: [
        ["Specificity index (%)", specificityIndexPct.toFixed(2), verdict],
        ["Top off-target read share (%)", topOffTargetSharePct.toFixed(2), "Dominant off-target hotspot fraction"],
      ],
    },
  });
}

export interface TtissBalanceQcInput {
  guidesExpected: number;
  guidesDetected: number;
  maxGuideReads: number;
  minGuideReads: number;
  maxFoldSpread: number;
}
export interface TtissBalanceQcResult {
  guideRecoveryPct: number;
  maxToMinFoldSpread: number;
  guidesDetected: number;
  verdict: string;
  tableData: TableData;
}
export function computeTtissBalanceQc(input: TtissBalanceQcInput): Result<TtissBalanceQcResult> {
  const { guidesExpected, guidesDetected, maxGuideReads, minGuideReads, maxFoldSpread } = input;
  if (!Number.isInteger(guidesExpected) || guidesExpected < 2) return { ok: false, error: "guidesExpected must be an integer >= 2." };
  if (!Number.isInteger(guidesDetected) || guidesDetected < 1 || guidesDetected > guidesExpected) {
    return { ok: false, error: "guidesDetected must be an integer in [1, guidesExpected]." };
  }
  if (!Number.isInteger(maxGuideReads) || maxGuideReads <= 0 || !Number.isInteger(minGuideReads) || minGuideReads <= 0 || maxGuideReads < minGuideReads) {
    return { ok: false, error: "maxGuideReads and minGuideReads must be integers > 0 with max >= min." };
  }
  if (!Number.isFinite(maxFoldSpread) || maxFoldSpread < 1) return { ok: false, error: "maxFoldSpread must be >= 1." };
  const guideRecoveryPct = (guidesDetected / guidesExpected) * 100;
  const maxToMinFoldSpread = maxGuideReads / minGuideReads;
  const verdict = guideRecoveryPct >= 90 && maxToMinFoldSpread <= maxFoldSpread
    ? "PASS (balanced multiplex guide representation)"
    : "FAIL (guide dropout or uneven multiplex amplification)";
  return finiteOk({
    ok: true, guideRecoveryPct, maxToMinFoldSpread, guidesDetected, verdict,
    tableData: {
      columns: ["TTISS Multiplex Balance Metric", "Value", "Notes"],
      rows: [
        ["Detected / expected guides", `${String(guidesDetected)} / ${String(guidesExpected)}`, `${guideRecoveryPct.toFixed(1)}% recovery`],
        ["Max / min guide read spread", `${maxToMinFoldSpread.toFixed(2)}x`, verdict],
      ],
    },
  });
}
