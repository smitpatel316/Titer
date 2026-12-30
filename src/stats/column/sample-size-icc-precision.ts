// Bonett (2002) ICC Sample Size for CI Precision & Power vs Null (Roadmap S2-274).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  return z >= 0 ? 1 - pdf * poly : pdf * poly;
}

const Z_95 = 1.95996398454005;

export interface IccSampleSizeResult {
  nRequired: number;
  kRaters: number;
  iccTarget: number;
  ciWidth: number;
  powerVsNullPct: number;
  tableData: TableData;
}

export function computeSampleSizeIccPrecision(input: {
  iccTarget: number;
  kRaters: number;
  ciWidth: number;
  iccNull?: number;
}): Result<IccSampleSizeResult> {
  const { iccTarget, kRaters, ciWidth } = input ?? {};
  const iccNull = input?.iccNull ?? 0.5;
  if ([iccTarget, kRaters, ciWidth, iccNull].some((v) => !Number.isFinite(v)) ||
      !Number.isInteger(kRaters) || kRaters < 2 || kRaters > 100 ||
      iccTarget <= 0 || iccTarget >= 1 || ciWidth <= 0 || ciWidth >= 1 ||
      iccNull < 0 || iccNull >= iccTarget) {
    return { ok: false, error: "Require integer k in [2, 100], 0 <= ICC0 < ICC < 1, and CI width in (0, 1)." };
  }
  // Bonett (2002) Statistics in Medicine Eq. (4)
  const rawN = (8 * Z_95 * Z_95 * Math.pow(1 - iccTarget, 2) * Math.pow(1 + (kRaters - 1) * iccTarget, 2)) /
    (kRaters * (kRaters - 1) * ciWidth * ciWidth) + 1;
  if (!Number.isFinite(rawN)) return { ok: false, error: "Required n overflowed (CI width too small); widen the target CI width." };
  const nRequired = Math.max(4, Math.ceil(rawN));

  // Walter-Eliasziw / Fisher-transformed ICC power against null iccNull (one-sided 0.025 / two-sided 0.05)
  const fTransform = (r: number) => 0.5 * Math.log((1 + (kRaters - 1) * r) / (1 - r));
  const delta = fTransform(iccTarget) - fTransform(iccNull);
  const seZ = Math.sqrt(kRaters / (2 * (kRaters - 1) * Math.max(2, nRequired - 2)));
  const zPower = delta / seZ - Z_95;
  const powerVsNullPct = Math.min(99.9, Math.max(0.1, normalCdf(zPower) * 100));

  const tableData: TableData = {
    columns: ["Metric", "Value"],
    rows: [
      ["Planned ICC / Raters k", `${iccTarget.toFixed(2)} / ${kRaters}`],
      ["Target 95% CI width", ciWidth.toFixed(2)],
      ["Required subjects (n)", `${nRequired}`],
      [`Power vs ICC₀=${iccNull.toFixed(2)}`, `${powerVsNullPct.toFixed(1)}%`],
    ],
  };

  return finiteOk({ ok: true, nRequired, kRaters, iccTarget, ciWidth, powerVsNullPct, tableData });
}
