// siRNA / Plasmid Transfection Master Mix & ΔΔCt Knockdown Calculator (Roadmap D4-62).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type SirnaMixResult =
  | {
      ok: true;
      pmolPerWell: number;
      stockUlPerWell: number;
      totalStockUl: number;
      totalReagentUl: number;
      scaleFactor: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeSirnaMix(input: {
  targetNm: number;
  wellVolUl: number;
  stockUm: number;
  reagentPerWellUl: number;
  nWells: number;
  overagePct: number;
}): SirnaMixResult {
  const { targetNm, wellVolUl, stockUm, reagentPerWellUl, nWells, overagePct } = input;
  if (![targetNm, wellVolUl, stockUm, reagentPerWellUl, nWells, overagePct].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "All siRNA mix inputs must be finite numbers." };
  }
  if (targetNm <= 0 || wellVolUl <= 0 || stockUm <= 0 || reagentPerWellUl <= 0 || nWells < 1 || !Number.isInteger(nWells) || overagePct < 0) {
    return { ok: false, error: "Concentrations/volumes must be > 0, wells integer ≥ 1, and overage ≥ 0%." };
  }
  const pmolPerWell = (targetNm * wellVolUl) / 1000;
  const stockUlPerWell = pmolPerWell / stockUm;
  const scaleFactor = nWells * (1 + overagePct / 100);
  const totalStockUl = stockUlPerWell * scaleFactor;
  const totalReagentUl = reagentPerWellUl * scaleFactor;

  return {
    ok: true,
    pmolPerWell,
    stockUlPerWell,
    totalStockUl,
    totalReagentUl,
    scaleFactor,
    tableData: {
      columns: ["Component", "Per Well", `Master Mix (${nWells} + ${overagePct}%)`],
      rows: [
        ["siRNA pmol", `${pmolPerWell.toFixed(2)} pmol`, `${(pmolPerWell * scaleFactor).toFixed(2)} pmol`],
        ["siRNA stock volume", `${stockUlPerWell.toFixed(3)} µL`, `${totalStockUl.toFixed(2)} µL`],
        ["Transfection reagent", `${reagentPerWellUl.toFixed(2)} µL`, `${totalReagentUl.toFixed(2)} µL`],
      ],
    },
  };
}

export type PlasmidMixResult =
  | {
      ok: true;
      dnaUlPerWell: number;
      reagentUlPerWell: number;
      totalDnaUl: number;
      totalReagentUl: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computePlasmidMix(input: {
  dnaNgPerWell: number;
  stockNgUl: number;
  ratioUlPerUg: number;
  nWells: number;
  overagePct: number;
}): PlasmidMixResult {
  const { dnaNgPerWell, stockNgUl, ratioUlPerUg, nWells, overagePct } = input;
  if (![dnaNgPerWell, stockNgUl, ratioUlPerUg, nWells, overagePct].every((v) => Number.isFinite(v))) {
    return { ok: false, error: "All plasmid mix inputs must be finite numbers." };
  }
  if (dnaNgPerWell <= 0 || stockNgUl <= 0 || ratioUlPerUg <= 0 || nWells < 1 || !Number.isInteger(nWells) || overagePct < 0) {
    return { ok: false, error: "DNA/stock/ratio must be > 0, wells integer ≥ 1, and overage ≥ 0%." };
  }
  const dnaUlPerWell = dnaNgPerWell / stockNgUl;
  const reagentUlPerWell = (dnaNgPerWell / 1000) * ratioUlPerUg;
  const scale = nWells * (1 + overagePct / 100);
  const totalDnaUl = dnaUlPerWell * scale;
  const totalReagentUl = reagentUlPerWell * scale;

  return {
    ok: true,
    dnaUlPerWell,
    reagentUlPerWell,
    totalDnaUl,
    totalReagentUl,
    tableData: {
      columns: ["Component", "Per Well", `Master Mix (${nWells} + ${overagePct}%)`],
      rows: [
        ["Plasmid DNA volume", `${dnaUlPerWell.toFixed(2)} µL`, `${totalDnaUl.toFixed(2)} µL`],
        ["Transfection reagent", `${reagentUlPerWell.toFixed(2)} µL`, `${totalReagentUl.toFixed(2)} µL`],
      ],
    },
  };
}

export type KnockdownResult =
  | {
      ok: true;
      dCtTreated: number;
      dCtCtrl: number;
      ddCt: number;
      relExpr: number;
      knockdownPct: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeKnockdownDdCt(input: {
  ctTargetTreated: number;
  ctRefTreated: number;
  ctTargetCtrl: number;
  ctRefCtrl: number;
}): KnockdownResult {
  const { ctTargetTreated, ctRefTreated, ctTargetCtrl, ctRefCtrl } = input;
  if (![ctTargetTreated, ctRefTreated, ctTargetCtrl, ctRefCtrl].every((v) => Number.isFinite(v) && v >= 0)) {
    return { ok: false, error: "All Ct values must be finite numbers ≥ 0." };
  }
  const dCtTreated = ctTargetTreated - ctRefTreated;
  const dCtCtrl = ctTargetCtrl - ctRefCtrl;
  const ddCt = dCtTreated - dCtCtrl;
  const relExpr = 2 ** -ddCt;
  const knockdownPct = (1 - relExpr) * 100;

  return {
    ok: true,
    dCtTreated,
    dCtCtrl,
    ddCt,
    relExpr,
    knockdownPct,
    tableData: {
      columns: ["Metric", "Value", "Units / Notes"],
      rows: [
        ["ΔCt (treated / control)", `${dCtTreated.toFixed(2)} / ${dCtCtrl.toFixed(2)}`, "cycles"],
        ["ΔΔCt", ddCt.toFixed(2), "cycles"],
        ["Relative expression (2^−ΔΔCt)", relExpr.toFixed(4), "fold vs control"],
        ["% Knockdown", `${knockdownPct.toFixed(1)}%`, "1 − 2^−ΔΔCt"],
      ],
    },
  };
}
