// Lipid Nanoparticle (LNP) Formulation Calculator (Roadmap D4-39).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type NpRatioResult =
  | {
      ok: true;
      phosphateNmol: number;
      ionizableNmol: number;
      ionizableMassUg: number;
      lipidToRnaMassRatio: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeNpRatio(input: {
  rnaMassUg: number;
  rnaNtMw?: number;
  npRatio: number;
  ionizableMw: number;
  aminesPerLipid?: number;
}): NpRatioResult {
  const { rnaMassUg, rnaNtMw = 330, npRatio, ionizableMw, aminesPerLipid = 1 } = input;
  if (
    !Number.isFinite(rnaMassUg) ||
    !Number.isFinite(rnaNtMw) ||
    !Number.isFinite(npRatio) ||
    !Number.isFinite(ionizableMw) ||
    !Number.isFinite(aminesPerLipid)
  ) {
    return { ok: false, error: "All N/P parameters must be finite numbers." };
  }
  if (rnaMassUg <= 0 || rnaNtMw <= 0 || npRatio <= 0 || ionizableMw <= 0 || aminesPerLipid <= 0) {
    return { ok: false, error: "RNA mass, MW, N/P ratio, and amines/lipid must be positive." };
  }

  const phosphateNmol = (rnaMassUg * 1000) / rnaNtMw;
  const ionizableNmol = (phosphateNmol * npRatio) / aminesPerLipid;
  const ionizableMassUg = (ionizableNmol * ionizableMw) / 1000;
  const lipidToRnaMassRatio = ionizableMassUg / rnaMassUg;

  return {
    ok: true,
    phosphateNmol,
    ionizableNmol,
    ionizableMassUg,
    lipidToRnaMassRatio,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["RNA mass", rnaMassUg.toFixed(2), "µg"],
        ["RNA phosphate (P)", phosphateNmol.toFixed(2), "nmol"],
        ["Target N/P ratio", npRatio.toFixed(2), "mol/mol"],
        ["Ionizable lipid needed", ionizableNmol.toFixed(2), "nmol"],
        ["Ionizable lipid mass", ionizableMassUg.toFixed(2), "µg"],
        ["Ionizable lipid : RNA mass", lipidToRnaMassRatio.toFixed(2), "w/w"],
      ],
    },
  };
}

export type FourLipidMixResult =
  | {
      ok: true;
      totalLipidNmol: number;
      components: { name: string; molPct: number; nmol: number; stockVolUl: number }[];
      totalStockVolUl: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeFourLipidMix(input: {
  ionizableNmol: number;
  molPctIonizable: number;
  molPctHelper: number;
  molPctChol: number;
  molPctPeg: number;
  stockConcMm: number;
}): FourLipidMixResult {
  const {
    ionizableNmol,
    molPctIonizable,
    molPctHelper,
    molPctChol,
    molPctPeg,
    stockConcMm,
  } = input;
  if (
    !Number.isFinite(ionizableNmol) ||
    !Number.isFinite(molPctIonizable) ||
    !Number.isFinite(molPctHelper) ||
    !Number.isFinite(molPctChol) ||
    !Number.isFinite(molPctPeg) ||
    !Number.isFinite(stockConcMm)
  ) {
    return { ok: false, error: "All lipid mix parameters must be finite numbers." };
  }
  if (
    ionizableNmol <= 0 ||
    molPctIonizable <= 0 ||
    molPctHelper <= 0 ||
    molPctChol <= 0 ||
    molPctPeg <= 0 ||
    stockConcMm <= 0
  ) {
    return { ok: false, error: "Molar quantities, percentages, and stock concentration must be > 0." };
  }
  const pctSum = molPctIonizable + molPctHelper + molPctChol + molPctPeg;
  if (Math.abs(pctSum - 100) > 0.05) {
    return {
      ok: false,
      error: `Lipid mol% must sum to 100% (currently ${pctSum.toFixed(2)}%).`,
    };
  }

  const totalLipidNmol = ionizableNmol / (molPctIonizable / 100);
  const specs = [
    ["Ionizable Lipid", molPctIonizable],
    ["Helper Lipid (DSPC/DOPE)", molPctHelper],
    ["Cholesterol", molPctChol],
    ["PEG-Lipid", molPctPeg],
  ] as const;

  const components = specs.map(([name, molPct]) => {
    const nmol = totalLipidNmol * (molPct / 100);
    const stockVolUl = nmol / stockConcMm; // nmol / (nmol/µL) = µL
    return { name, molPct, nmol, stockVolUl };
  });
  const totalStockVolUl = components.reduce((s, c) => s + c.stockVolUl, 0);

  return {
    ok: true,
    totalLipidNmol,
    components,
    totalStockVolUl,
    tableData: {
      columns: ["Component", "mol%", "Amount (nmol)", "Stock Volume (µL)"],
      rows: [
        ...components.map((c) => [
          c.name,
          c.molPct.toFixed(2),
          c.nmol.toFixed(2),
          c.stockVolUl.toFixed(2),
        ]),
        ["Total", pctSum.toFixed(2), totalLipidNmol.toFixed(2), totalStockVolUl.toFixed(2)],
      ],
    },
  };
}

export type MicrofluidicMixResult =
  | {
      ok: true;
      aqueousVolMl: number;
      organicVolMl: number;
      aqueousFlowMlMin: number;
      organicFlowMlMin: number;
      runTimeSec: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeMicrofluidicMixing(input: {
  totalVolMl: number;
  frrAqueousToOrganic: number;
  tfrMlMin: number;
}): MicrofluidicMixResult {
  const { totalVolMl, frrAqueousToOrganic, tfrMlMin } = input;
  if (
    !Number.isFinite(totalVolMl) ||
    !Number.isFinite(frrAqueousToOrganic) ||
    !Number.isFinite(tfrMlMin)
  ) {
    return { ok: false, error: "All mixing parameters must be finite numbers." };
  }
  if (totalVolMl <= 0 || frrAqueousToOrganic <= 0 || tfrMlMin <= 0) {
    return { ok: false, error: "Total volume, FRR, and TFR must be positive." };
  }

  const aqFrac = frrAqueousToOrganic / (frrAqueousToOrganic + 1);
  const orgFrac = 1 / (frrAqueousToOrganic + 1);
  const aqueousVolMl = totalVolMl * aqFrac;
  const organicVolMl = totalVolMl * orgFrac;
  const aqueousFlowMlMin = tfrMlMin * aqFrac;
  const organicFlowMlMin = tfrMlMin * orgFrac;
  const runTimeSec = (totalVolMl / tfrMlMin) * 60;

  return {
    ok: true,
    aqueousVolMl,
    organicVolMl,
    aqueousFlowMlMin,
    organicFlowMlMin,
    runTimeSec,
    tableData: {
      columns: ["Stream", "Volume (mL)", "Flow Rate (mL/min)"],
      rows: [
        ["Aqueous (RNA buffer)", aqueousVolMl.toFixed(3), aqueousFlowMlMin.toFixed(2)],
        ["Organic (ethanol lipids)", organicVolMl.toFixed(3), organicFlowMlMin.toFixed(2)],
        ["Total", totalVolMl.toFixed(3), `${tfrMlMin.toFixed(2)} (${runTimeSec.toFixed(1)} s)`],
      ],
    },
  };
}
