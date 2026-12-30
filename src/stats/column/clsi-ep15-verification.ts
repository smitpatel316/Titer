// CLSI EP15-A3 Precision Upper Verification Limits (UVL) (Roadmap S2-275).
import type { TableData } from "../../store/types";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function chi2QuantileApprox(p: number, df: number): number {
  // Wilson-Hilferty transformation; exact z for alpha/2 = 0.025 (Bonferroni 2-test 0.05)
  const z = p >= 0.99 ? 2.32634787404084 : p >= 0.975 ? 1.95996398454005 : 1.64485362695147;
  const term = 1 - 2 / (9 * df) + z * Math.sqrt(2 / (9 * df));
  return df * Math.pow(Math.max(0.01, term), 3);
}

export interface ClsiEp15Result {
  uvlR: number;
  uvlWl: number;
  rPass: boolean;
  wlPass: boolean;
  overallPass: boolean;
  tableData: TableData;
}

export function computeClsiEp15Verification(input: {
  sRObs: number;
  sRClaim: number;
  sWlObs: number;
  sWlClaim: number;
  dfR?: number;
  dfWl?: number;
}): Result<ClsiEp15Result> {
  const { sRObs, sRClaim, sWlObs, sWlClaim } = input ?? {};
  const dfR = input?.dfR ?? 20;
  const dfWl = input?.dfWl ?? 24;
  if ([sRObs, sRClaim, sWlObs, sWlClaim, dfR, dfWl].some((v) => !Number.isFinite(v)) ||
      sRObs < 0 || sRClaim <= 0 || sWlObs < 0 || sWlClaim <= 0 || dfR < 2 || dfWl < 2) {
    return { ok: false, error: "Require claimed SD/CV > 0, observed >= 0, and df >= 2." };
  }
  if ([sRObs, sRClaim, sWlObs, sWlClaim].some((v) => v > 1e15)) {
    return { ok: false, error: "SD/CV magnitudes over 1e15 are not representable verification limits; rescale units." };
  }
  const uvlR = sRClaim * Math.sqrt(chi2QuantileApprox(0.975, dfR) / dfR);
  const uvlWl = sWlClaim * Math.sqrt(chi2QuantileApprox(0.975, dfWl) / dfWl);
  const rPass = sRObs <= uvlR;
  const wlPass = sWlObs <= uvlWl;
  const overallPass = rPass && wlPass;
  if (!Number.isFinite(uvlR) || !Number.isFinite(uvlWl)) {
    return { ok: false, error: "UVL overflowed to a non-finite value; rescale the claimed SD/CV." };
  }

  const tableData: TableData = {
    columns: ["Component", "Obs / Claim", "UVL / Verdict"],
    rows: [
      [`Repeatability (df=${dfR})`, `${sRObs.toFixed(3)} / ${sRClaim.toFixed(3)}`, `${uvlR.toFixed(3)} (${rPass ? "PASS" : "FAIL"})`],
      [`Within-Lab (df=${dfWl})`, `${sWlObs.toFixed(3)} / ${sWlClaim.toFixed(3)}`, `${uvlWl.toFixed(3)} (${wlPass ? "PASS" : "FAIL"})`],
      ["EP15-A3 Overall", overallPass ? "VERIFIED" : "EXCEEDS UVL", "Bonferroni α=0.05/2"],
    ],
  };

  return finiteOk({ ok: true, uvlR, uvlWl, rPass, wlPass, overallPass, tableData });
}
