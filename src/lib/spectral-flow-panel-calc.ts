// Spectral Flow Cytometry Stain Index, SSM & Antibody Master Mix Calculator (Roadmap D4-50).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type StainIndexResult =
  | {
      ok: true;
      stainIndex: number;
      grade: "Excellent" | "Good" | "Moderate" | "Dim";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeStainIndex(input: {
  mfiPos: number;
  mfiNeg: number;
  rsdNeg: number;
}): StainIndexResult {
  const { mfiPos, mfiNeg, rsdNeg } = input;
  if (!Number.isFinite(mfiPos) || !Number.isFinite(mfiNeg) || !Number.isFinite(rsdNeg)) {
    return { ok: false, error: "Positive MFI, negative MFI, and negative rSD must be finite." };
  }
  if (rsdNeg <= 0) {
    return { ok: false, error: "Negative population rSD must be strictly positive." };
  }
  const stainIndex = (mfiPos - mfiNeg) / (2 * rsdNeg);
  if (!Number.isFinite(stainIndex)) {
    return { ok: false, error: "Stain index is out of range (overflow); check magnitudes." };
  }
  const grade =
    stainIndex >= 50
      ? "Excellent"
      : stainIndex >= 20
        ? "Good"
        : stainIndex >= 5
          ? "Moderate"
          : "Dim";

  return {
    ok: true,
    stainIndex,
    grade,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Stain Index (SI)", stainIndex.toFixed(2), "(MFI+ − MFI−) / (2 · rSD−)"],
        ["Separation Grade", grade, "Panel fluorochrome quality"],
      ],
    },
  };
}

export type SpilloverSpreadResult =
  | {
      ok: true;
      spilloverPct: number;
      ssm: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeSpilloverSpread(input: {
  mfiPriPos: number;
  mfiPriNeg: number;
  mfiSecPos: number;
  mfiSecNeg: number;
  rsdSecPos: number;
  rsdSecNeg: number;
}): SpilloverSpreadResult {
  const { mfiPriPos, mfiPriNeg, mfiSecPos, mfiSecNeg, rsdSecPos, rsdSecNeg } = input;
  if (
    !Number.isFinite(mfiPriPos) ||
    !Number.isFinite(mfiPriNeg) ||
    !Number.isFinite(mfiSecPos) ||
    !Number.isFinite(mfiSecNeg) ||
    !Number.isFinite(rsdSecPos) ||
    !Number.isFinite(rsdSecNeg)
  ) {
    return { ok: false, error: "All spillover/SSM inputs must be finite numbers." };
  }
  const deltaPri = mfiPriPos - mfiPriNeg;
  if (!(deltaPri > 0)) {
    return { ok: false, error: "Primary positive MFI must exceed primary negative MFI." };
  }
  if (rsdSecPos < 0 || rsdSecNeg < 0) {
    return { ok: false, error: "Robust SD values must be non-negative." };
  }

  const spilloverPct = (100 * (mfiSecPos - mfiSecNeg)) / deltaPri;
  const deltaVar = Math.max(0, rsdSecPos * rsdSecPos - rsdSecNeg * rsdSecNeg);
  const ssm = Math.sqrt(deltaVar) / Math.sqrt(deltaPri);
  if (!Number.isFinite(spilloverPct) || !Number.isFinite(ssm)) {
    return { ok: false, error: "Spillover/SSM result is out of range (overflow); check magnitudes." };
  }

  return {
    ok: true,
    spilloverPct,
    ssm,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Spillover %", `${spilloverPct.toFixed(2)}%`, "ΔMFI_sec / ΔMFI_pri"],
        ["Spillover Spread (SSM)", ssm.toFixed(3), "√Δσ² / √ΔMFI_pri"],
      ],
    },
  };
}

export type AntibodyMixResult =
  | {
      ok: true;
      effSamples: number;
      totalAbUl: number;
      totalBufferUl: number;
      totalMixUl: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeAntibodyMasterMix(input: {
  samples: number;
  volumePerTestUl: number;
  abVolPerTestUl: number;
  overagePct?: number;
}): AntibodyMixResult {
  const { samples, volumePerTestUl, abVolPerTestUl, overagePct = 10 } = input;
  if (
    !Number.isFinite(samples) ||
    !Number.isFinite(volumePerTestUl) ||
    !Number.isFinite(abVolPerTestUl) ||
    !Number.isFinite(overagePct)
  ) {
    return { ok: false, error: "All antibody master mix inputs must be finite numbers." };
  }
  if (!Number.isInteger(samples) || samples < 1 || volumePerTestUl <= 0 || abVolPerTestUl <= 0 || overagePct < 0) {
    return { ok: false, error: "Samples ≥ 1, volumes > 0, and overage ≥ 0 required." };
  }
  if (abVolPerTestUl >= volumePerTestUl) {
    return { ok: false, error: "Antibody volume per test must be less than total test volume." };
  }

  const effSamples = samples * (1 + overagePct / 100);
  const totalAbUl = effSamples * abVolPerTestUl;
  const totalBufferUl = effSamples * (volumePerTestUl - abVolPerTestUl);
  const totalMixUl = effSamples * volumePerTestUl;
  if (![effSamples, totalAbUl, totalBufferUl, totalMixUl].every(Number.isFinite)) {
    return { ok: false, error: "Master mix result is out of range (overflow); check magnitudes." };
  }

  return {
    ok: true,
    effSamples,
    totalAbUl,
    totalBufferUl,
    totalMixUl,
    tableData: {
      columns: ["Component", "Per Test (µL)", `Total (${effSamples.toFixed(1)}×, µL)`],
      rows: [
        ["Antibody", abVolPerTestUl.toFixed(2), totalAbUl.toFixed(2)],
        ["Staining buffer", (volumePerTestUl - abVolPerTestUl).toFixed(2), totalBufferUl.toFixed(2)],
        ["Total master mix", volumePerTestUl.toFixed(2), totalMixUl.toFixed(2)],
      ],
    },
  };
}
