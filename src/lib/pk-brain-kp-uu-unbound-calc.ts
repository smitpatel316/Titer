// CNS total Kp, unbound Kp,uu, and CSF-to-unbound-plasma exposure ratio (Roadmap D4-221).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface KpTotalResult {
  kp: number;
  logKp: number;
  tableData: TableData;
}

export function computeKpTotalPartition(input: {
  aucBrain: number;
  aucPlasma: number;
}): Result<KpTotalResult> {
  const { aucBrain, aucPlasma } = input ?? {};
  if (!Number.isFinite(aucBrain) || !Number.isFinite(aucPlasma) || aucBrain <= 0 || aucPlasma <= 0) {
    return { ok: false, error: "Brain and plasma exposures/concentrations must be finite and > 0." };
  }
  const kp = aucBrain / aucPlasma;
  const logKp = Math.log10(kp);
  if (!Number.isFinite(kp) || !Number.isFinite(logKp)) {
    return { ok: false, error: "Kp overflowed (exposures too disparate to represent)." };
  }

  const tableData: TableData = {
    columns: ["CNS Total Partition K_p", "Value"],
    rows: [
      ["K_p (Brain / Plasma)", kp.toFixed(4)],
      ["log₁₀(K_p)", logKp.toFixed(3)],
    ],
  };

  return finiteOk({ ok: true, kp, logKp, tableData });
}

export interface KpuuResult {
  kpuu: number;
  bbbTier: string;
  tableData: TableData;
}

export function computeKpuuUnboundBrain(input: {
  kp: number;
  fuBrain: number;
  fuPlasma: number;
}): Result<KpuuResult> {
  const { kp, fuBrain, fuPlasma } = input ?? {};
  if (!Number.isFinite(kp) || kp <= 0 || !Number.isFinite(fuBrain) || fuBrain <= 0 || fuBrain > 1 ||
      !Number.isFinite(fuPlasma) || fuPlasma <= 0 || fuPlasma > 1) {
    return { ok: false, error: "Require K_p > 0 and unbound fractions fu_brain, fu_plasma in (0, 1]." };
  }
  // kp * (fuBrain/fuPlasma): kp*fuBrain alone can overflow/underflow
  // even when the unbound ratio itself is representable.
  const kpuu = kp * (fuBrain / fuPlasma);
  if (!Number.isFinite(kpuu)) {
    return { ok: false, error: "Kp,uu overflowed (inputs too disparate to represent)." };
  }
  const bbbTier = kpuu >= 0.5 ? "Free passive / CNS-penetrant (≥0.5)" : kpuu >= 0.1 ? "Moderate efflux (0.1–0.5)" : "Strong efflux / restricted (<0.1)";

  const tableData: TableData = {
    columns: ["CNS Unbound K_p,uu", "Value"],
    rows: [
      ["K_p,uu = K_p × (fu_brain / fu_plasma)", kpuu.toFixed(4)],
      ["BBB Disposition Tier", bbbTier],
    ],
  };

  return finiteOk({ ok: true, kpuu, bbbTier, tableData });
}

export interface CsfRatioResult {
  csfToCuPlasma: number;
  pctEquilibrium: number;
  tableData: TableData;
}

export function computeCsfUnboundRatio(input: {
  cCsf: number;
  cPlasmaTotal: number;
  fuPlasma: number;
}): Result<CsfRatioResult> {
  const { cCsf, cPlasmaTotal, fuPlasma } = input ?? {};
  if (!Number.isFinite(cCsf) || cCsf < 0 || !Number.isFinite(cPlasmaTotal) || cPlasmaTotal <= 0 ||
      !Number.isFinite(fuPlasma) || fuPlasma <= 0 || fuPlasma > 1) {
    return { ok: false, error: "Require C_CSF >= 0, C_plasma > 0, and fu_plasma in (0, 1]." };
  }
  const cuPlasma = cPlasmaTotal * fuPlasma;
  // (cCsf/cPlasma)/fu, not cCsf/(cPlasma*fu): the product underflows
  // to 0 for tiny-but-finite plasma/fu, fabricating Inf/NaN ratios.
  const csfToCuPlasma = cCsf / cPlasmaTotal / fuPlasma;
  const pctEquilibrium = csfToCuPlasma * 100;
  if (!Number.isFinite(csfToCuPlasma) || !Number.isFinite(pctEquilibrium)) {
    return { ok: false, error: "CSF ratio overflowed (inputs too disparate to represent)." };
  }

  const tableData: TableData = {
    columns: ["CSF-to-Unbound-Plasma Ratio", "Value"],
    rows: [
      ["Unbound Plasma C_u,p", cuPlasma.toFixed(4)],
      ["C_CSF / C_u,p Ratio", csfToCuPlasma.toFixed(4)],
      ["Equilibrium (%)", `${pctEquilibrium.toFixed(1)}%`],
    ],
  };

  return finiteOk({ ok: true, csfToCuPlasma, pctEquilibrium, tableData });
}
