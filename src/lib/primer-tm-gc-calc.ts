// PCR Primer Tm / GC / Salt Correction (Roadmap D4-66).
// Wallace rule, basic unadjusted estimate, and SantaLucia (1998)
// unified nearest-neighbour Tm with monovalent + Mg2+ (von Ahsen
// equivalent) salt correction.
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

// Unified NN parameters: [dH kcal/mol, dS cal/(mol K)] per dinucleotide.
const NN: Record<string, [number, number]> = {
  AA: [-7.9, -22.2], TT: [-7.9, -22.2],
  AT: [-7.2, -20.4], TA: [-7.2, -21.3],
  CA: [-8.5, -22.7], TG: [-8.5, -22.7],
  GT: [-8.4, -22.4], AC: [-8.4, -22.4],
  CT: [-7.8, -21.0], AG: [-7.8, -21.0],
  GA: [-8.2, -22.2], TC: [-8.2, -22.2],
  CG: [-10.6, -27.2], GC: [-9.8, -24.4],
  GG: [-8.0, -19.9], CC: [-8.0, -19.9],
};

export type PrimerResult =
  | {
      ok: true; sequence: string; length: number; gcPct: number;
      wallaceTm: number; basicTm: number; nnTm: number;
      threePrimeGc: number; tableData: TableData;
    }
  | { ok: false; error: string };

export function computePrimerTm(input: {
  sequence: string; naMm?: number; mgMm?: number; dntpMm?: number; primerNm?: number;
}): PrimerResult {
  const sequence = (input.sequence ?? "").toUpperCase().replace(/[\s\d'-]/g, "");
  if (sequence.length < 8)
    return { ok: false, error: "Primer sequence must be at least 8 bases." };
  if (!/^[ACGT]+$/.test(sequence))
    return { ok: false, error: "Sequence may contain only A, C, G, T (degenerate bases not supported)." };
  const naMm = input.naMm ?? 50;
  const mgMm = input.mgMm ?? 1.5;
  const dntpMm = input.dntpMm ?? 0.2;
  const primerNm = input.primerNm ?? 250;
  if (![naMm, mgMm, dntpMm, primerNm].every(Number.isFinite) || naMm < 0 || mgMm < 0 || dntpMm < 0 || !(primerNm > 0))
    return { ok: false, error: "Salt/dNTP concentrations must be >= 0 and primer concentration > 0." };
  const len = sequence.length;
  const gc = [...sequence].filter((b) => b === "G" || b === "C").length;
  const gcPct = (gc / len) * 100;
  const wallaceTm = 2 * (len - gc) + 4 * gc;
  const basicTm = 64.9 + (41 * (gc - 16.4)) / len;
  // Nearest neighbour with initiation terms per terminal base pair.
  let dH = 0; let dS = 0;
  for (const end of [sequence[0], sequence[len - 1]]) {
    if (end === "G" || end === "C") { dH += 0.1; dS += -2.8; }
    else { dH += 2.3; dS += 4.1; }
  }
  for (let i = 0; i + 1 < len; i++) {
    const [h, s] = NN[sequence.slice(i, i + 2)];
    dH += h; dS += s;
  }
  // von Ahsen Mg2+ -> monovalent equivalent (mM), then SantaLucia salt
  // correction on dS: 0.368 * (len-1) * ln[Na+ eq] (mol/L).
  const naEqMm = naMm + 120 * Math.sqrt(Math.max(mgMm - dntpMm, 0));
  if (!(naEqMm > 0))
    return { ok: false, error: "Effective salt concentration is zero; Tm is undefined." };
  // Self-complementary sequences take the SantaLucia symmetry
  // correction: dS -= 1.4 cal/(mol K) and Ct (not Ct/4) in the
  // concentration term (CodeRabbit #817).
  const complement: Record<string, string> = { A: "T", C: "G", G: "C", T: "A" };
  const selfComplementary = [...sequence].every((b, i) => complement[b] === sequence[len - 1 - i]);
  const dSSalt = dS + (selfComplementary ? -1.4 : 0) + 0.368 * (len - 1) * Math.log(naEqMm / 1000);
  const R = 1.987; // cal/(mol K)
  const concTerm = selfComplementary ? primerNm * 1e-9 : (primerNm * 1e-9) / 4;
  const nnTm = (dH * 1000) / (dSSalt + R * Math.log(concTerm)) - 273.15;
  const threePrimeGc = [...sequence.slice(-5)].filter((b) => b === "G" || b === "C").length;
  return {
    ok: true, sequence, length: len, gcPct, wallaceTm, basicTm, nnTm, threePrimeGc,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Length / GC", `${len} nt / ${gcPct.toFixed(1)}%`, sequence],
        ["Tm nearest-neighbour", `${nnTm.toFixed(1)} °C`, `Na+ eq ${naEqMm.toFixed(0)} mM, primer ${primerNm} nM`],
        ["Tm basic (unadjusted estimate)", `${basicTm.toFixed(1)} °C`, "64.9 + 41(GC-16.4)/len, no salt/concentration correction"],
        ["Tm Wallace", `${wallaceTm.toFixed(1)} °C`, "2(A+T) + 4(G+C), short primers only"],
        ["3' GC clamp (last 5)", String(threePrimeGc), "1-3 is typical"],
      ],
    },
  };
}
