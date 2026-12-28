// Gibson Assembly, Golden Gate & T4 DNA Ligation Stoichiometry Calculator (Roadmap D4-60).
import type { TableData } from "../store/types";

const DS_DNA_FACTOR = 650; // g/mol per bp

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function ngToPmol(ng: number, bp: number): number {
  return (ng * 1000) / (bp * DS_DNA_FACTOR);
}

export function pmolToNg(pmol: number, bp: number): number {
  return (pmol * bp * DS_DNA_FACTOR) / 1000;
}

export type GibsonResult =
  | {
      ok: true;
      vectorPmol: number;
      inserts: { bp: number; pmol: number; ng: number }[];
      totalPmol: number;
      totalNg: number;
      status: "Optimal (0.05–0.20 pmol)" | "Low (<0.05 pmol)" | "High (>0.20 pmol)";
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeGibsonAssembly(input: {
  vectorBp: number;
  vectorNg: number;
  insertBps: number[];
  molarRatio: number;
}): GibsonResult {
  const { vectorBp, vectorNg, insertBps, molarRatio } = input;
  if (!Number.isFinite(vectorBp) || !Number.isFinite(vectorNg) || !Number.isFinite(molarRatio)) {
    return { ok: false, error: "Vector length, mass, and molar ratio must be finite numbers." };
  }
  if (vectorBp <= 0 || vectorNg <= 0 || molarRatio <= 0) {
    return { ok: false, error: "Vector bp, vector ng, and insert:vector ratio must be > 0." };
  }
  if (!Array.isArray(insertBps) || insertBps.length < 1 || insertBps.length > 5) {
    return { ok: false, error: "Provide 1 to 5 insert fragment lengths (bp)." };
  }
  if (!Number.isInteger(vectorBp) || insertBps.some((bp) => !Number.isInteger(bp) || bp <= 0)) {
    return { ok: false, error: "Vector and insert lengths must be positive whole numbers of bp." };
  }

  const vectorPmol = ngToPmol(vectorNg, vectorBp);
  const inserts = insertBps.map((bp) => {
    const pmol = vectorPmol * molarRatio;
    return { bp, pmol, ng: pmolToNg(pmol, bp) };
  });
  const totalPmol = vectorPmol + inserts.reduce((s, ins) => s + ins.pmol, 0);
  const totalNg = vectorNg + inserts.reduce((s, ins) => s + ins.ng, 0);
  if (![vectorPmol, totalPmol, totalNg, ...inserts.flatMap((ins) => [ins.pmol, ins.ng])].every(Number.isFinite)) {
    return { ok: false, error: "Computed Gibson values are not finite (inputs too large)." };
  }
  const status =
    totalPmol < 0.05
      ? "Low (<0.05 pmol)"
      : totalPmol <= 0.2
        ? "Optimal (0.05–0.20 pmol)"
        : "High (>0.20 pmol)";

  return {
    ok: true,
    vectorPmol,
    inserts,
    totalPmol,
    totalNg,
    status,
    tableData: {
      columns: ["Fragment", "Length (bp)", "pmol", "Mass (ng)"],
      rows: [
        ["Vector", String(vectorBp), vectorPmol.toFixed(4), vectorNg.toFixed(1)],
        ...inserts.map((ins, i) => [
          `Insert ${i + 1}`,
          String(ins.bp),
          ins.pmol.toFixed(4),
          ins.ng.toFixed(1),
        ]),
        ["Total", status, totalPmol.toFixed(4), totalNg.toFixed(1)],
      ],
    },
  };
}

export type GoldenGateResult =
  | {
      ok: true;
      vectorPmol: number;
      insertPmolEach: number;
      insertNgEach: number;
      totalDnaNg: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeGoldenGate(input: {
  vectorBp: number;
  vectorNg: number;
  nInserts: number;
  avgInsertBp: number;
  molarRatio: number;
}): GoldenGateResult {
  const { vectorBp, vectorNg, nInserts, avgInsertBp, molarRatio } = input;
  if (![vectorBp, vectorNg, nInserts, avgInsertBp, molarRatio].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "All Golden Gate parameters must be finite and > 0." };
  }
  if (!Number.isInteger(nInserts)) {
    return { ok: false, error: "Number of inserts must be a positive integer." };
  }
  if (!Number.isInteger(vectorBp)) {
    return { ok: false, error: "Vector length must be a positive whole number of bp." };
  }
  const vectorPmol = ngToPmol(vectorNg, vectorBp);
  const insertPmolEach = vectorPmol * molarRatio;
  const insertNgEach = pmolToNg(insertPmolEach, avgInsertBp);
  const totalDnaNg = vectorNg + nInserts * insertNgEach;
  if (![vectorPmol, insertPmolEach, insertNgEach, totalDnaNg].every(Number.isFinite)) {
    return { ok: false, error: "Computed Golden Gate values are not finite (inputs too large)." };
  }

  return {
    ok: true,
    vectorPmol,
    insertPmolEach,
    insertNgEach,
    totalDnaNg,
    tableData: {
      columns: ["Component", "pmol", "Mass (ng)"],
      rows: [
        ["Destination vector", vectorPmol.toFixed(4), vectorNg.toFixed(1)],
        [`Each insert (×${nInserts})`, insertPmolEach.toFixed(4), insertNgEach.toFixed(1)],
        ["Total DNA", (vectorPmol + nInserts * insertPmolEach).toFixed(4), totalDnaNg.toFixed(1)],
      ],
    },
  };
}

export type LigationResult =
  | {
      ok: true;
      insertNg: number;
      totalNg: number;
      vectorPmol: number;
      insertPmol: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeT4Ligation(input: {
  vectorBp: number;
  vectorNg: number;
  insertBp: number;
  molarRatio: number;
}): LigationResult {
  const { vectorBp, vectorNg, insertBp, molarRatio } = input;
  if (![vectorBp, vectorNg, insertBp, molarRatio].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "All ligation parameters must be finite and > 0." };
  }
  if (!Number.isInteger(vectorBp) || !Number.isInteger(insertBp)) {
    return { ok: false, error: "Vector and insert lengths must be positive whole numbers of bp." };
  }
  const insertNg = molarRatio * (insertBp / vectorBp) * vectorNg;
  const totalNg = vectorNg + insertNg;
  const vectorPmol = ngToPmol(vectorNg, vectorBp);
  const insertPmol = ngToPmol(insertNg, insertBp);
  if (![insertNg, totalNg, vectorPmol, insertPmol].every(Number.isFinite)) {
    return { ok: false, error: "Computed ligation values are not finite (inputs too large)." };
  }

  return {
    ok: true,
    insertNg,
    totalNg,
    vectorPmol,
    insertPmol,
    tableData: {
      columns: ["Component", "pmol", "Mass (ng)"],
      rows: [
        ["Vector", vectorPmol.toFixed(4), vectorNg.toFixed(1)],
        ["Insert", insertPmol.toFixed(4), insertNg.toFixed(1)],
        ["Total DNA", (vectorPmol + insertPmol).toFixed(4), totalNg.toFixed(1)],
      ],
    },
  };
}
