// BCA / Bradford Protein Assay Standard Curve & Sample Interpolator (Roadmap D4-11).
import type { TableData } from "../store/types";

export type ProteinFitModel = "linear" | "quadratic";

export interface ProteinStandardPoint {
  concentration: number;
  od: number;
}

export interface ProteinUnknownSample {
  name: string;
  od: number;
  dilutionFactor?: number;
}

export interface ProteinStandardRecovery {
  concentration: number;
  netOd: number;
  predictedOd: number;
  backCalcConc: number | null;
  recoveryPct: number | null;
}

export interface ProteinSampleResult {
  name: string;
  rawOd: number;
  netOd: number;
  rawConc: number | null;
  dilutionFactor: number;
  finalConc: number | null;
  flag: "ok" | "below-range" | "above-range" | "no-root";
}

export interface ProteinAssayResult {
  model: ProteinFitModel;
  blankMean: number;
  coefficients: number[]; // linear: [a, b], quadratic: [c0, c1, c2]
  equation: string;
  rSquared: number;
  minStdConc: number;
  maxStdConc: number;
  standards: ProteinStandardRecovery[];
  samples: ProteinSampleResult[];
  warnings: string[];
  table: TableData;
}

function solve3x3(A: number[][], b: number[]): number[] | null {
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < 3; col++) {
    let pivot = col;
    for (let r = col + 1; r < 3; r++) {
      if (Math.abs(M[r]![col]!) > Math.abs(M[pivot]![col]!)) pivot = r;
    }
    if (Math.abs(M[pivot]![col]!) < 1e-12) return null;
    [M[col], M[pivot]] = [M[pivot]!, M[col]!];
    const div = M[col]![col]!;
    for (let c = col; c < 4; c++) M[col]![c] = M[col]![c]! / div;
    for (let r = 0; r < 3; r++) {
      if (r === col) continue;
      const factor = M[r]![col]!;
      for (let c = col; c < 4; c++) {
        M[r]![c] = M[r]![c]! - factor * M[col]![c]!;
      }
    }
  }
  return [M[0]![3]!, M[1]![3]!, M[2]![3]!];
}

function invertModel(
  model: ProteinFitModel,
  coeffs: readonly number[],
  y: number,
  minX: number,
  maxX: number,
): number | null {
  if (model === "linear") {
    const [a, b] = coeffs;
    if (Math.abs(b!) < 1e-12) return null;
    return (y - a!) / b!;
  }
  const [c0, c1, c2] = coeffs;
  if (Math.abs(c2!) < 1e-12) {
    if (Math.abs(c1!) < 1e-12) return null;
    return (y - c0!) / c1!;
  }
  const disc = c1! * c1! - 4 * c2! * (c0! - y);
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const r1 = (-c1! + sqrtD) / (2 * c2!);
  const r2 = (-c1! - sqrtD) / (2 * c2!);
  const mid = 0.5 * (minX + maxX);
  const inBand = [r1, r2].filter((r) => r >= -1e-9 && r <= maxX * 1.5);
  const pool = inBand.length > 0 ? inBand : [r1, r2];
  return pool.reduce((best, r) => (Math.abs(r - mid) < Math.abs(best - mid) ? r : best));
}

export function analyzeProteinAssay(
  rawStandards: readonly ProteinStandardPoint[],
  unknowns: readonly ProteinUnknownSample[],
  opts?: { model?: ProteinFitModel; subtractBlank?: boolean },
): ProteinAssayResult | { error: string } {
  const model = opts?.model ?? "linear";
  const subtractBlank = opts?.subtractBlank ?? true;

  if (rawStandards.length < (model === "quadratic" ? 4 : 3)) {
    return {
      error: `At least ${model === "quadratic" ? 4 : 3} standard points are required for ${model} fit.`,
    };
  }
  if (rawStandards.some((s) => !Number.isFinite(s.concentration) || !Number.isFinite(s.od))) {
    return { error: "All standard concentrations and OD values must be finite numbers." };
  }
  if (rawStandards.some((s) => s.concentration < 0)) {
    return { error: "Standard concentrations cannot be negative." };
  }

  const blanks = rawStandards.filter((s) => s.concentration === 0).map((s) => s.od);
  const blankMean =
    subtractBlank && blanks.length > 0
      ? blanks.reduce((a, b) => a + b, 0) / blanks.length
      : 0;

  const xs = rawStandards.map((s) => s.concentration);
  const ys = rawStandards.map((s) => s.od - blankMean);
  const minStdConc = Math.min(...xs);
  const maxStdConc = Math.max(...xs);
  if (maxStdConc <= minStdConc) {
    return { error: "Standards must span at least two distinct concentrations." };
  }

  const n = xs.length;
  let coefficients: number[];
  let equation: string;
  let predict: (x: number) => number;

  if (model === "linear") {
    const mx = xs.reduce((a, b) => a + b, 0) / n;
    const my = ys.reduce((a, b) => a + b, 0) / n;
    let sxx = 0;
    let sxy = 0;
    for (let i = 0; i < n; i++) {
      const dx = xs[i]! - mx;
      sxx += dx * dx;
      sxy += dx * (ys[i]! - my);
    }
    if (sxx <= 0) return { error: "Standard concentrations have zero variance." };
    const b = sxy / sxx;
    const a = my - b * mx;
    coefficients = [a, b];
    equation = `y = ${b.toFixed(5)}·x + ${a.toFixed(4)}`;
    predict = (x) => a + b * x;
  } else {
    let sx = 0, sx2 = 0, sx3 = 0, sx4 = 0, sy = 0, sxy = 0, sx2y = 0;
    for (let i = 0; i < n; i++) {
      const x = xs[i]!;
      const y = ys[i]!;
      const x2 = x * x;
      sx += x;
      sx2 += x2;
      sx3 += x2 * x;
      sx4 += x2 * x2;
      sy += y;
      sxy += x * y;
      sx2y += x2 * y;
    }
    const solved = solve3x3(
      [
        [n, sx, sx2],
        [sx, sx2, sx3],
        [sx2, sx3, sx4],
      ],
      [sy, sxy, sx2y],
    );
    if (!solved) return { error: "Quadratic fit matrix is singular; add distinct concentrations." };
    coefficients = solved;
    const [c0, c1, c2] = solved;
    equation = `y = ${c2!.toExponential(2)}·x² + ${c1!.toFixed(5)}·x + ${c0!.toFixed(4)}`;
    predict = (x) => c0! + c1! * x + c2! * x * x;
  }

  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  const ssTot = ys.reduce((acc, y) => acc + (y - meanY) ** 2, 0);
  const ssRes = ys.reduce((acc, y, i) => acc + (y - predict(xs[i]!)) ** 2, 0);
  const rSquared = ssTot > 0 ? Math.max(0, 1 - ssRes / ssTot) : 1;

  const warnings: string[] = [];
  if (rSquared < 0.99) {
    warnings.push(`Low standard-curve fit quality (R² = ${rSquared.toFixed(4)} < 0.99).`);
  }

  const standards: ProteinStandardRecovery[] = rawStandards.map((s, i) => {
    const netOd = ys[i]!;
    const predictedOd = predict(s.concentration);
    const backCalcConc = invertModel(model, coefficients, netOd, minStdConc, maxStdConc);
    const recoveryPct =
      s.concentration > 0 && backCalcConc !== null
        ? (backCalcConc / s.concentration) * 100
        : null;
    if (recoveryPct !== null && (recoveryPct < 80 || recoveryPct > 120)) {
      warnings.push(
        `Standard ${s.concentration} back-calculated recovery is ${recoveryPct.toFixed(1)}% (outside 80–120%).`,
      );
    }
    return {
      concentration: s.concentration,
      netOd,
      predictedOd,
      backCalcConc,
      recoveryPct,
    };
  });

  for (const u of unknowns) {
    if (
      u.dilutionFactor !== undefined &&
      (!Number.isFinite(u.dilutionFactor) || u.dilutionFactor <= 0)
    ) {
      return {
        error: `Sample "${u.name}" has invalid dilution factor (${u.dilutionFactor}); must be finite and > 0.`,
      };
    }
  }

  const samples: ProteinSampleResult[] = unknowns.map((u) => {
    const dilutionFactor = u.dilutionFactor ?? 1;
    const netOd = u.od - blankMean;
    const rawConc = Number.isFinite(u.od)
      ? invertModel(model, coefficients, netOd, minStdConc, maxStdConc)
      : null;
    let flag: ProteinSampleResult["flag"] = "ok";
    if (rawConc === null || !Number.isFinite(rawConc)) {
      flag = "no-root";
      warnings.push(`Sample "${u.name}" could not be interpolated from the standard curve.`);
    } else if (rawConc < minStdConc - 1e-9) {
      flag = "below-range";
      warnings.push(`Sample "${u.name}" is below the standard range (${rawConc.toFixed(2)} < ${minStdConc}).`);
    } else if (rawConc > maxStdConc + 1e-9) {
      flag = "above-range";
      warnings.push(`Sample "${u.name}" exceeds the standard range (${rawConc.toFixed(2)} > ${maxStdConc}).`);
    }
    const finalConc = rawConc !== null && Number.isFinite(rawConc) ? rawConc * dilutionFactor : null;
    return {
      name: u.name,
      rawOd: u.od,
      netOd,
      rawConc,
      dilutionFactor,
      finalConc,
      flag,
    };
  });

  const table: TableData = {
    columns: ["Sample", "Raw OD", "Net OD", "Interp Conc", "Dilution", "Final Conc", "Flag"],
    rows: samples.map((s) => [
      s.name,
      s.rawOd.toFixed(4),
      s.netOd.toFixed(4),
      // Significant figures: toFixed(2) would export 0.004 mg/mL as "0.00".
      s.rawConc !== null ? String(Number(s.rawConc.toPrecision(6))) : "",
      String(s.dilutionFactor),
      s.finalConc !== null ? String(Number(s.finalConc.toPrecision(6))) : "",
      s.flag,
    ]),
  };

  return {
    model,
    blankMean,
    coefficients,
    equation,
    rSquared,
    minStdConc,
    maxStdConc,
    standards,
    samples,
    warnings,
    table,
  };
}
