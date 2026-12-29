// SILAC Incorporation, TMT Multiplexing & Trypsin Digestion Calculator (Roadmap D4-86).
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export type SilacResult =
  | {
      ok: true;
      hlRatio: number;
      incorporationPct: number;
      doublingsForTarget: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeSilacIncorporation(input: {
  heavyIntensity: number;
  lightIntensity: number;
  targetPct?: number;
}): SilacResult {
  const { heavyIntensity, lightIntensity, targetPct = 95 } = input;
  if (![heavyIntensity, lightIntensity, targetPct].every(Number.isFinite)) {
    return { ok: false, error: "Intensities and target % must be finite numbers." };
  }
  if (heavyIntensity <= 0 || lightIntensity <= 0) {
    return { ok: false, error: "Heavy and light intensities must be > 0." };
  }
  if (targetPct <= 50 || targetPct >= 99.99) {
    return { ok: false, error: "Target incorporation % must lie strictly in (50, 99.99)." };
  }
  const hlRatio = heavyIntensity / lightIntensity;
  const incorporationPct = (100 * heavyIntensity) / (heavyIntensity + lightIntensity);
  const doublingsForTarget = Math.max(0, Math.log2((1 - incorporationPct / 100) / (1 - targetPct / 100)));
  if (![hlRatio, incorporationPct, doublingsForTarget].every(Number.isFinite)) {
    return { ok: false, error: "Result is out of range (overflow); check input magnitudes." };
  }

  return {
    ok: true,
    hlRatio,
    incorporationPct,
    doublingsForTarget,
    tableData: {
      columns: ["Metric", "Value", "Units / Notes"],
      rows: [
        ["Heavy / Light Ratio", hlRatio.toFixed(2), "H / L"],
        ["Incorporation", `${incorporationPct.toFixed(2)}%`, incorporationPct >= targetPct ? "Target met" : "More passages needed"],
        [`Additional doublings for ${targetPct}%`, doublingsForTarget.toFixed(2), "from current incorporation"],
      ],
    },
  };
}

export type TmtResult =
  | {
      ok: true;
      reagentPerChannelUg: number;
      volPerChannelUl: number;
      totalProteinUg: number;
      totalReagentMg: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeTmtLabeling(input: {
  proteinUgPerChannel: number;
  channels: number;
  tmtToProteinRatio?: number;
  reagentConcUgUl?: number;
}): TmtResult {
  const { proteinUgPerChannel, channels, tmtToProteinRatio = 4, reagentConcUgUl = 20 } = input;
  if (![proteinUgPerChannel, channels, tmtToProteinRatio, reagentConcUgUl].every(Number.isFinite)) {
    return { ok: false, error: "All TMT inputs must be finite numbers." };
  }
  if (!Number.isInteger(channels) || channels < 2 || channels > 32) {
    return { ok: false, error: "Number of TMT channels must be an integer between 2 and 32." };
  }
  if (proteinUgPerChannel <= 0 || tmtToProteinRatio <= 0 || reagentConcUgUl <= 0) {
    return { ok: false, error: "Protein mass, ratio, and reagent concentration must be > 0." };
  }
  const reagentPerChannelUg = proteinUgPerChannel * tmtToProteinRatio;
  const volPerChannelUl = reagentPerChannelUg / reagentConcUgUl;
  const totalProteinUg = proteinUgPerChannel * channels;
  const totalReagentMg = (reagentPerChannelUg * channels) / 1000;

  return {
    ok: true,
    reagentPerChannelUg,
    volPerChannelUl,
    totalProteinUg,
    totalReagentMg,
    tableData: {
      columns: ["Parameter", "Value", "Units"],
      rows: [
        ["TMT per Channel", reagentPerChannelUg.toFixed(1), "µg"],
        ["TMT Vol per Channel", volPerChannelUl.toFixed(2), "µL"],
        ["Total Pooled Protein", totalProteinUg.toFixed(1), `µg (${channels}-plex)`],
        ["Total TMT Reagent", totalReagentMg.toFixed(3), `mg (${tmtToProteinRatio}:1 w/w, ${reagentConcUgUl} µg/µL stock)`],
      ],
    },
  };
}

export type DigestResult =
  | {
      ok: true;
      proteaseUg: number;
      proteaseUl: number;
      dttUl: number;
      iaaUl: number;
      finalPeptideUgUl: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeTrypsinDigest(input: {
  proteinUg: number;
  reactionVolUl: number;
  enzymeRatioDenom: number;
  enzymeStockUgUl: number;
}): DigestResult {
  const { proteinUg, reactionVolUl, enzymeRatioDenom, enzymeStockUgUl } = input;
  if (![proteinUg, reactionVolUl, enzymeRatioDenom, enzymeStockUgUl].every((v) => Number.isFinite(v) && v > 0)) {
    return { ok: false, error: "Protein mass, volume, ratio denominator, and stock conc. must be > 0." };
  }
  const proteaseUg = proteinUg / enzymeRatioDenom;
  const proteaseUl = proteaseUg / enzymeStockUgUl;
  // 5 mM DTT from 100 mM stock; 15 mM IAA from 200 mM stock
  const dttUl = (reactionVolUl * 5) / 100;
  const iaaUl = (reactionVolUl * 15) / 200;
  // reactionVolUl is the FINAL volume: DTT/IAA volumes are fractions
  // of it, so their final concentrations are 5 / 15 mM by construction.
  if (dttUl + iaaUl + proteaseUl >= reactionVolUl) {
    return { ok: false, error: "Reagent additions exceed the final reaction volume; increase it or concentrate the enzyme stock." };
  }
  const finalPeptideUgUl = proteinUg / reactionVolUl;

  return {
    ok: true,
    proteaseUg,
    proteaseUl,
    dttUl,
    iaaUl,
    finalPeptideUgUl,
    tableData: {
      columns: ["Reagent / Metric", "Amount", "Units"],
      rows: [
        ["Trypsin (1:" + enzymeRatioDenom + ")", `${proteaseUg.toFixed(2)} µg`, `${proteaseUl.toFixed(2)} µL`],
        ["100 mM DTT (→ 5 mM)", dttUl.toFixed(2), "µL"],
        ["200 mM IAA (→ 15 mM)", iaaUl.toFixed(2), "µL"],
        ["Final Peptide Conc.", finalPeptideUgUl.toFixed(3), "µg/µL"],
      ],
    },
  };
}
