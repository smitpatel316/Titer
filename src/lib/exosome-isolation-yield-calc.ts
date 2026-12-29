// Exosome / extracellular-vesicle isolation: particle concentration
// with dilution, recovery yield and particle:protein purity ratio
// (Roadmap D4-165).
import type { TableData } from "../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const finite = (vals: number[]) => vals.every(Number.isFinite);
const NOT_FINITE = "Result is not finite; check input magnitudes.";

export interface ConcentrationResult { particlesPerMl: number; tableData: TableData }
export function computeExosomeConcentration(input: { measuredPerMl: number; dilutionFactor?: number }): Result<ConcentrationResult> {
  const measuredPerMl = input?.measuredPerMl;
  const dilutionFactor = input?.dilutionFactor ?? 100;
  if (!Number.isFinite(measuredPerMl) || measuredPerMl < 0 || !Number.isFinite(dilutionFactor) || dilutionFactor <= 0) {
    return { ok: false, error: "Measured concentration must be non-negative and dilution factor positive." };
  }
  if (dilutionFactor < 1) return { ok: false, error: "Dilution factor must be at least 1." };
  const particlesPerMl = measuredPerMl * dilutionFactor;
  if (!finite([particlesPerMl])) return { ok: false, error: NOT_FINITE };
  return { ok: true, particlesPerMl, tableData: {
    columns: ["Exosome particle concentration", "Value"],
    rows: [["Stock concentration", `${particlesPerMl.toExponential(3)} particles/mL`],
           ["Assumptions", `NTA dilution factor ${dilutionFactor}x`]],
  } };
}

export interface RecoveryResult { recoveryPct: number; tableData: TableData }
export function computeExosomeRecovery(input: { recoveredParticles: number; inputParticles?: number }): Result<RecoveryResult> {
  const recoveredParticles = input?.recoveredParticles;
  const inputParticles = input?.inputParticles ?? 1e11;
  if (!Number.isFinite(recoveredParticles) || recoveredParticles < 0 || !Number.isFinite(inputParticles) || inputParticles <= 0) {
    return { ok: false, error: "Recovered particle count must be non-negative and input count positive." };
  }
  const recoveryPct = (recoveredParticles / inputParticles) * 100;
  if (!finite([recoveryPct])) return { ok: false, error: NOT_FINITE };
  return { ok: true, recoveryPct, tableData: {
    columns: ["Exosome recovery yield", "Value"],
    rows: [["Recovery", `${recoveryPct.toPrecision(4)}%`],
           ...(recoveryPct > 100 ? [["Warning", "Recovery above 100%: check input count or dilution factors"]] : []),
           ["Assumptions", `Input ${inputParticles.toExponential(2)} particles`]],
  } };
}

export interface PurityResult { particlesPerUg: number; tableData: TableData }
export function computeExosomePurity(input: { proteinUgMl: number; particlesPerMl?: number }): Result<PurityResult> {
  const proteinUgMl = input?.proteinUgMl;
  const particlesPerMl = input?.particlesPerMl ?? 1e11;
  if (!Number.isFinite(proteinUgMl) || proteinUgMl <= 0 || !Number.isFinite(particlesPerMl) || particlesPerMl < 0) {
    return { ok: false, error: "Protein concentration must be positive and particle concentration non-negative." };
  }
  const particlesPerUg = particlesPerMl / proteinUgMl;
  if (!finite([particlesPerUg])) return { ok: false, error: NOT_FINITE };
  return { ok: true, particlesPerUg, tableData: {
    columns: ["Exosome purity ratio", "Value"],
    rows: [["Particle:protein ratio", `${particlesPerUg.toExponential(3)} particles/ug`],
           ["Assumptions", `Particles ${particlesPerMl.toExponential(2)}/mL; ratio is a rough purity guide, not a release criterion`]],
  } };
}
