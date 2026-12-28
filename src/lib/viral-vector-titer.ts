// Viral Vector Titer (AAV qPCR, Lentivirus FACS MOI & In Vivo Dose) (Roadmap D4-41).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type AavTiterResult =
  | {
      ok: true;
      genomeFactor: 1 | 2;
      vgPerMl: number;
      log10VgPerMl: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeAavQpcrTiter(input: {
  copiesPerReaction: number;
  templateVolUl: number;
  dilutionFactor: number;
  genomeType: "ssAAV" | "scAAV";
}): AavTiterResult {
  const { copiesPerReaction, templateVolUl, dilutionFactor, genomeType } = input;
  if (
    !Number.isFinite(copiesPerReaction) ||
    !Number.isFinite(templateVolUl) ||
    !Number.isFinite(dilutionFactor)
  ) {
    return { ok: false, error: "Copies, template volume, and dilution factor must be finite." };
  }
  if (copiesPerReaction <= 0 || templateVolUl <= 0 || dilutionFactor < 1) {
    return { ok: false, error: "Copies > 0, template volume > 0, and dilution ≥ 1 required." };
  }

  if (genomeType !== "ssAAV" && genomeType !== "scAAV") {
    // Runtime enum validation (sibling of sweep-182 HTS direction): any
    // non-"ssAAV" value was silently treated as scAAV (factor 1).
    return { ok: false, error: `Genome type must be "ssAAV" or "scAAV", got "${String(genomeType)}".` };
  }
  // Against a dsDNA plasmid standard, 1 plasmid = 2 ssAAV single-stranded genomes (or 1 scAAV)
  const genomeFactor: 1 | 2 = genomeType === "ssAAV" ? 2 : 1;
  const vgPerMl = (copiesPerReaction / templateVolUl) * 1000 * dilutionFactor * genomeFactor;
  const log10VgPerMl = Math.log10(vgPerMl);
  if (!Number.isFinite(vgPerMl) || !Number.isFinite(log10VgPerMl) || vgPerMl <= 0) {
    return { ok: false, error: "AAV titer is out of range (overflow/underflow); check magnitudes." };
  }

  return {
    ok: true,
    genomeFactor,
    vgPerMl,
    log10VgPerMl,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Genome type", genomeType, `Factor = ${genomeFactor}× vs dsDNA std`],
        ["qPCR copies / rxn", copiesPerReaction.toExponential(2), `${templateVolUl} µL template`],
        ["Dilution factor", `${dilutionFactor}×`, "Pre-PCR dilution"],
        ["Titer (vg/mL)", vgPerMl.toExponential(3), `log10 = ${log10VgPerMl.toFixed(2)}`],
      ],
    },
  };
}

export type LentiTiterResult =
  | {
      ok: true;
      moi: number;
      tuMlLinear: number;
      tuMlPoisson: number;
      highMoiWarning: boolean;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeLentivirusFacsTiter(input: {
  cellsSeeded: number;
  percentPositive: number;
  virusVolUl: number;
  dilutionFactor: number;
}): LentiTiterResult {
  const { cellsSeeded, percentPositive, virusVolUl, dilutionFactor } = input;
  if (
    !Number.isFinite(cellsSeeded) ||
    !Number.isFinite(percentPositive) ||
    !Number.isFinite(virusVolUl) ||
    !Number.isFinite(dilutionFactor)
  ) {
    return { ok: false, error: "All lentivirus parameters must be finite numbers." };
  }
  if (!Number.isInteger(cellsSeeded) || cellsSeeded <= 0 || virusVolUl <= 0 || dilutionFactor < 1) {
    return { ok: false, error: "Cells > 0, virus volume > 0, and dilution ≥ 1 required." };
  }
  if (percentPositive <= 0 || percentPositive >= 100) {
    return { ok: false, error: "% positive cells must be strictly between 0 and 100." };
  }

  const frac = percentPositive / 100;
  const moi = -Math.log(1 - frac);
  const tuMlLinear = ((cellsSeeded * frac) / virusVolUl) * 1000 * dilutionFactor;
  const tuMlPoisson = ((cellsSeeded * moi) / virusVolUl) * 1000 * dilutionFactor;
  if (![moi, tuMlLinear, tuMlPoisson].every(Number.isFinite)) {
    return { ok: false, error: "Lentivirus titer is out of range (overflow); check magnitudes." };
  }
  const highMoiWarning = percentPositive > 20;

  return {
    ok: true,
    moi,
    tuMlLinear,
    tuMlPoisson,
    highMoiWarning,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Transduction (%+)", `${percentPositive.toFixed(1)}%`, highMoiWarning ? "High MOI (>20%)" : "Single-hit linear range"],
        ["Poisson MOI", moi.toFixed(4), "−ln(1 − f)"],
        ["Linear TU/mL", tuMlLinear.toExponential(3), "Naive estimate"],
        ["Poisson TU/mL", tuMlPoisson.toExponential(3), "MOI-corrected"],
      ],
    },
  };
}

export type InVivoDoseResult =
  | {
      ok: true;
      vgPerAnimal: number;
      volPerAnimalUl: number;
      totalVolUl: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeInVivoDose(input: {
  targetVgPerKg: number;
  animalWeightG: number;
  stockVgPerMl: number;
  animals: number;
}): InVivoDoseResult {
  const { targetVgPerKg, animalWeightG, stockVgPerMl, animals } = input;
  if (
    !Number.isFinite(targetVgPerKg) ||
    !Number.isFinite(animalWeightG) ||
    !Number.isFinite(stockVgPerMl) ||
    !Number.isFinite(animals)
  ) {
    return { ok: false, error: "All dosing parameters must be finite numbers." };
  }
  if (targetVgPerKg <= 0 || animalWeightG <= 0 || stockVgPerMl <= 0 || !Number.isInteger(animals) || animals < 1) {
    return { ok: false, error: "Dose, weight, stock titer, and animal count must be positive." };
  }

  const vgPerAnimal = targetVgPerKg * (animalWeightG / 1000);
  const volPerAnimalUl = (vgPerAnimal / stockVgPerMl) * 1000;
  const totalVolUl = volPerAnimalUl * animals;
  if (![vgPerAnimal, volPerAnimalUl, totalVolUl].every(Number.isFinite)) {
    return { ok: false, error: "In vivo dose is out of range (overflow); check magnitudes." };
  }

  return {
    ok: true,
    vgPerAnimal,
    volPerAnimalUl,
    totalVolUl,
    tableData: {
      columns: ["Metric", "Value", "Units"],
      rows: [
        ["Dose per animal", vgPerAnimal.toExponential(3), "vg/animal"],
        ["Volume per animal", volPerAnimalUl.toFixed(2), "µL"],
        [`Total volume (${animals} animals)`, totalVolUl.toFixed(2), "µL"],
      ],
    },
  };
}
