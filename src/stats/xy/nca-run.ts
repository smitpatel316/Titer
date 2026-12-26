// NCA (non-compartmental pharmacokinetics) as a first-class analysis
// (post-2.23.0 wiring of the pure engine in nca-pk.ts): an XY table
// whose X column is time and each Y data set one concentration
// profile. Linear-up/log-down trapezoidal AUC/AUMC, automatic
// terminal lambda_z, half-life, extrapolation, MRT, and CL/F + Vz/F
// when a dose is given.
import type { AnalysisOutcome, Column, NcaParams, StatRow } from "../types";
import { runNcaPk } from "./nca-pk";


// Pure-TS descriptives: these engines need no R, so the analysis must
// not boot webR just to describe its input columns.
const describePure = (cols: Column[]) =>
  cols.map((c) => {
    const v = c.values;
    const n = v.length;
    const mean = n ? v.reduce((a, b) => a + b, 0) / n : null;
    const sd = n > 1 && mean != null ? Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : null;
    const sorted = [...v].sort((a, b) => a - b);
    const median = n ? (n % 2 ? sorted[(n - 1) / 2]! : (sorted[n / 2 - 1]! + sorted[n / 2]!) / 2) : null;
    return { name: c.name, mean, sd, sem: sd != null ? sd / Math.sqrt(n) : null, median, n, sum: v.reduce((a, b) => a + b, 0) };
  });

const row = (label: string, value: number | null | undefined): StatRow => ({
  label,
  value: value ?? null,
});

export async function runNcaAnalysis(
  columns: Column[],
  params: NcaParams = {},
): Promise<AnalysisOutcome> {
  const [xCol, ...yCols] = columns;
  if (!xCol || yCols.length === 0) {
    return { error: "NCA needs an XY table: X = time, each Y data set = one concentration profile." };
  }
  const stats: StatRow[] = [];
  const notes: string[] = [];
  for (const y of yCols) {
    const times: number[] = [];
    const concs: number[] = [];
    const n = Math.max(xCol.byRow.length, y.byRow.length);
    for (let i = 0; i < n; i++) {
      const t = xCol.byRow[i];
      const c = y.byRow[i];
      if (t == null && c == null) continue;
      if (t == null || c == null) {
        return { error: `"${y.name}": every row needs both a time and a concentration (one is blank).` };
      }
      times.push(t);
      concs.push(c);
    }
    const r = runNcaPk(times, concs, {
      dose: params.dose,
      route: params.route,
      aucMethod: params.aucMethod,
    });
    if ("error" in r) return { error: `"${y.name}": ${r.error}` };
    const p = yCols.length > 1 ? `${y.name}: ` : "";
    stats.push(
      row(`${p}Cmax`, r.cmax),
      row(`${p}Tmax`, r.tmax),
      row(`${p}Clast`, r.clast),
      row(`${p}Tlast`, r.tlast),
      ...(r.c0 !== undefined ? [row(`${p}C0 (back-extrapolated)`, r.c0)] : []),
      row(`${p}AUC0-last`, r.aucLast),
      row(`${p}AUMC0-last`, r.aumcLast),
      row(`${p}lambda_z`, r.lambdaZ),
      row(`${p}lambda_z points`, r.terminalCount),
      row(`${p}lambda_z adjusted R²`, r.adjR2),
      row(`${p}Half-life`, r.halfLife),
      row(`${p}AUC0-inf (observed Clast)`, r.aucInfObs),
      row(`${p}AUC0-inf (predicted Clast)`, r.aucInfPred),
      row(`${p}AUC extrapolated (%)`, r.pctExtrapObs),
      row(`${p}MRT0-last`, r.mrtLast),
      row(`${p}MRT0-inf`, r.mrtInf),
      // IV bolus has no bioavailability factor: CL/Vz, not CL/F, Vz/F.
      ...(r.clObs !== undefined
        ? [row(`${p}${params.route === "iv-bolus" ? "CL" : "CL/F"}`, r.clObs)]
        : []),
      ...(r.vzObs !== undefined
        ? [row(`${p}${params.route === "iv-bolus" ? "Vz" : "Vz/F"}`, r.vzObs)]
        : []),
      ...(r.vssObs !== undefined ? [row(`${p}Vss`, r.vssObs)] : []),
    );
    notes.push(...r.notes.map((note) => (yCols.length > 1 ? `${y.name}: ${note}` : note)));
  }
  return {
    testType: "nca-pk",
    subtitle: "Non-compartmental pharmacokinetics (NCA)",
    stats,
    groups: describePure(columns),
    notes:
      "AUC/AUMC by the " +
      (params.aucMethod === "linear" ? "linear" : "linear-up/log-down") +
      " trapezoidal rule; lambda_z is the terminal log-linear slope chosen by adjusted R² (at least 3 points), " +
      "half-life = ln2/lambda_z, and AUC0-inf extrapolates Clast/lambda_z beyond the last sample. " +
      (params.dose === undefined
        ? `Give a dose in the wizard to also get ${params.route === "iv-bolus" ? "CL and Vz" : "CL/F and Vz/F"}.`
        : `Dose ${params.dose} (${params.route === "iv-bolus" ? "IV bolus" : "extravascular"}).`) +
      (notes.length ? " " + notes.join(" ") : ""),
  };
}
