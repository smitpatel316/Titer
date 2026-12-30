// CRISPR prime editing pegRNA Tm, PE3 nick spacing & plasmid ratios (Roadmap D4-256).
import type { TableData } from "../store/types";
import { finiteOk } from "./finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function parseStrictFinite(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface PegRnaTmResult {
  extensionLen: number;
  pbsTmC: number;
  tableData: TableData;
}

export function computePegRnaPbsRttTm(input: {
  pbsLen: number;
  pbsGcPct: number;
  rttLen: number;
}): Result<PegRnaTmResult> {
  const { pbsLen, pbsGcPct, rttLen } = input ?? {};
  if (
    !Number.isFinite(pbsLen) || pbsLen < 5 ||
    !Number.isFinite(pbsGcPct) || pbsGcPct < 0 || pbsGcPct > 100 ||
    !Number.isFinite(rttLen) || rttLen < 5
  ) {
    return { ok: false, error: "Require PBS >= 5 nt, GC% in [0, 100], and RTT >= 5 nt." };
  }
  const nGc = (pbsLen * pbsGcPct) / 100;
  const nAt = pbsLen - nGc;
  const pbsTmC = pbsLen <= 13 ? 2 * nAt + 4 * nGc : 64.9 + (41 * (nGc - 16.4)) / pbsLen;
  const extensionLen = pbsLen + rttLen;
  const tableData: TableData = {
    columns: ["Prime Editing pegRNA Design", "Value"],
    rows: [
      ["PBS / RTT Length", `${pbsLen} nt / ${rttLen} nt (${extensionLen} nt total)`],
      ["Estimated PBS Tm", `${pbsTmC.toFixed(1)} °C`],
    ],
  };
  return finiteOk({ ok: true, extensionLen, pbsTmC, tableData });
}

export interface Pe3NickResult {
  distanceBp: number;
  optimalWindow: boolean;
  tableData: TableData;
}

export function computePe3NickDistance(input: {
  pegrnaCutPos: number;
  nickCutPos: number;
}): Result<Pe3NickResult> {
  const { pegrnaCutPos, nickCutPos } = input ?? {};
  if (!Number.isFinite(pegrnaCutPos) || !Number.isFinite(nickCutPos)) {
    return { ok: false, error: "Cut positions must be finite base-pair coordinates." };
  }
  const distanceBp = Math.abs(nickCutPos - pegrnaCutPos);
  const optimalWindow = distanceBp >= 40 && distanceBp <= 90;
  const tableData: TableData = {
    columns: ["PE3 Nicking Guide Check", "Value"],
    rows: [
      ["Nick-to-pegRNA Distance", `${distanceBp} bp`],
      ["Window Assessment", optimalWindow ? "Optimal (40–90 bp)" : "Outside typical 40–90 bp"],
    ],
  };
  return finiteOk({ ok: true, distanceBp, optimalWindow, tableData });
}

export interface PrimePlasmidResult {
  totalDnaNg: number;
  peToPegRatio: number;
  nickToPegRatio: number;
  tableData: TableData;
}

export function computePrimePlasmidRatio(input: {
  peMaxNg: number;
  pegrnaNg: number;
  nickNg: number;
}): Result<PrimePlasmidResult> {
  const { peMaxNg, pegrnaNg, nickNg } = input ?? {};
  if (
    !Number.isFinite(peMaxNg) || peMaxNg <= 0 ||
    !Number.isFinite(pegrnaNg) || pegrnaNg <= 0 ||
    !Number.isFinite(nickNg) || nickNg < 0
  ) {
    return { ok: false, error: "Require PE/pegRNA mass > 0 ng and nicking plasmid >= 0 ng." };
  }
  const totalDnaNg = peMaxNg + pegrnaNg + nickNg;
  const peToPegRatio = peMaxNg / pegrnaNg;
  const nickToPegRatio = nickNg / pegrnaNg;
  const tableData: TableData = {
    columns: ["Prime Editing Plasmid Mix", "Value"],
    rows: [
      ["Total DNA", `${totalDnaNg.toFixed(0)} ng`],
      ["PE : pegRNA : ngRNA (mass)", `${peToPegRatio.toFixed(2)} : 1.00 : ${nickToPegRatio.toFixed(2)}`],
    ],
  };
  return finiteOk({ ok: true, totalDnaNg, peToPegRatio, nickToPegRatio, tableData });
}
