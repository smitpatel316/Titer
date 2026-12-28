// GRIM & GRIMMER Granularity Consistency Audit (Roadmap S2-150).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type GrimAuditResult =
  | {
      ok: true;
      mean: number;
      sd: number | null;
      n: number;
      decimals: number;
      items: number;
      nMax: number;
      grimConsistent: boolean;
      grimmerConsistent: boolean | null;
      candidateSums: number[];
      nearestLowerMean: number;
      nearestUpperMean: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeGrimGrimmerAudit(input: {
  mean: number;
  sd?: number;
  n: number;
  decimals?: number;
  items?: number;
}): GrimAuditResult {
  const { mean, sd, n, decimals = 2, items = 1 } = input;
  if (!Number.isFinite(mean)) {
    return { ok: false, error: "Reported mean must be a finite number." };
  }
  if (!Number.isInteger(n) || n < 2) {
    return { ok: false, error: "Sample size n must be an integer ≥ 2." };
  }
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 4) {
    return { ok: false, error: "Decimal places must be an integer between 0 and 4." };
  }
  if (!Number.isInteger(items) || items < 1) {
    return { ok: false, error: "Items per participant must be an integer ≥ 1." };
  }
  if (sd !== undefined && (!Number.isFinite(sd) || sd < 0)) {
    return { ok: false, error: "Reported SD must be finite and ≥ 0 when provided." };
  }

  const M = n * items;
  const halfUlp = 0.5 * Math.pow(10, -decimals);
  const eps = 1e-12;
  const nMax = Math.pow(10, decimals) / items;

  if (!Number.isFinite(mean * M)) return { ok: false, error: "Mean x n x items overflows double precision." };
  const sumLo = Math.ceil((mean - halfUlp - eps) * M);
  const sumHi = Math.floor((mean + halfUlp + eps) * M);
  if (sumHi - sumLo > 10000) return { ok: false, error: "Too many candidate sums; GRIM is uninformative at this n/decimals." };
  const candidateSums: number[] = [];
  for (let s = sumLo; s <= sumHi; s++) candidateSums.push(s);
  const grimConsistent = candidateSums.length > 0;
  const nearestLowerMean = Math.floor(mean * M) / M;
  const nearestUpperMean = Math.ceil(mean * M) / M;

  let grimmerConsistent: boolean | null = null;
  if (sd !== undefined && items === 1) {
    if (!grimConsistent) {
      grimmerConsistent = false;
    } else {
      const sdLo = Math.max(0, sd - halfUlp);
      const sdHi = sd + halfUlp;
      grimmerConsistent = false;
      for (const S of candidateSums) {
        const sSqMin = (n - 1) * sdLo * sdLo + (S * S) / n;
        const sSqMax = (n - 1) * sdHi * sdHi + (S * S) / n;
        // Euclidean division for min integer sum-of-squares with sum S (works for negative S)
        const q = Math.floor(S / n);
        const r = S - q * n;
        const minIntSS = (n - r) * q * q + r * (q + 1) * (q + 1);
        const lo = Math.max(Math.ceil(sSqMin - 1e-9), minIntSS);
        const hi = Math.floor(sSqMax + 1e-9);
        const parity = ((S % 2) + 2) % 2;
        if (n === 2) {
          // Exact, O(1), no S*S (which rounds wrong at |S| ~1e8 and whose
          // root search froze at sd ~1e154): values a, S-a have sample
          // SD = |2a-S|/sqrt(2), so d = |2a-S| must lie in the SD
          // interval scaled by sqrt(2) with d % 2 === S % 2.
          const dLo = Math.max(0, Math.ceil(sdLo * Math.SQRT2 - 1e-9));
          const d = dLo % 2 === parity ? dLo : dLo + 1;
          if (d <= sdHi * Math.SQRT2 + 1e-9) grimmerConsistent = true;
        } else if (hi >= lo) {
          // O(1) parity existence (never loop over a huge SD range).
          const first = (((lo % 2) + 2) % 2) === parity ? lo : lo + 1;
          if (first <= hi) grimmerConsistent = true;
        }
        if (grimmerConsistent) break;
      }
    }
  }

  return {
    ok: true,
    mean,
    sd: sd ?? null,
    n,
    decimals,
    items,
    nMax,
    grimConsistent,
    grimmerConsistent,
    candidateSums,
    nearestLowerMean,
    nearestUpperMean,
    tableData: {
      columns: ["Check", "Verdict", "Detail"],
      rows: [
        [
          "GRIM (Mean)",
          grimConsistent ? "PASS" : "FAIL",
          grimConsistent
            ? `Integer sum(s): ${candidateSums.join(", ")}`
            : `Nearest: ${nearestLowerMean.toFixed(decimals)} / ${nearestUpperMean.toFixed(decimals)}`,
        ],
        [
          "GRIMMER (SD)",
          grimmerConsistent === null ? "N/A" : grimmerConsistent ? "PASS" : "FAIL",
          sd === undefined
            ? "SD omitted"
            : items > 1
              ? "Requires items = 1"
              : `SD = ${sd.toFixed(decimals)} (±${halfUlp})`,
        ],
        ["Granularity Ceiling", `N_max = ${nMax.toFixed(1)}`, `n = ${n}, items = ${items}, dp = ${decimals}`],
      ],
    },
  };
}
