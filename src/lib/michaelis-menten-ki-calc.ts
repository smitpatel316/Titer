// Enzyme Michaelis-Menten & Ki/IC50 Cheng-Prusoff Converter (D4-67).
// v = Vmax[S]/(Km+[S]); competitive Ki = IC50 / (1 + [S]/Km) and the
// inverse, plus apparent Km/Vmax under competitive inhibition.
import type { TableData } from "../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

function positive(name: string, v: number): string | null {
  return Number.isFinite(v) && v > 0 ? null : `${name} must be a finite value > 0.`;
}
function nonnegative(name: string, v: number): string | null {
  return Number.isFinite(v) && v >= 0 ? null : `${name} must be a finite value >= 0.`;
}

export type MmResult =
  | {
      ok: true; velocity: number; fractionVmax: number;
      substrateFor90Pct: number; tableData: TableData;
    }
  | { ok: false; error: string };

export function computeMichaelisMenten(input: {
  vmax: number; km: number; substrate: number;
}): MmResult {
  const err = positive("Vmax", input.vmax) ?? positive("Km", input.km) ?? nonnegative("[S]", input.substrate);
  if (err) return { ok: false, error: err };
  const velocity = (input.vmax * input.substrate) / (input.km + input.substrate);
  const fractionVmax = input.substrate / (input.km + input.substrate);
  return {
    ok: true, velocity, fractionVmax, substrateFor90Pct: 9 * input.km,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Velocity v", velocity.toPrecision(4), `Vmax[S]/(Km+[S]), [S]/Km = ${(input.substrate / input.km).toFixed(3)}`],
        ["Fraction of Vmax", fractionVmax.toFixed(4), ""],
        ["[S] for 90% Vmax", (9 * input.km).toPrecision(4), "9 x Km (same units as Km)"],
      ],
    },
  };
}

export type KiResult =
  | {
      ok: true; ki: number; ic50: number; shiftFactor: number;
      apparentKm: number | null; tableData: TableData;
    }
  | { ok: false; error: string };

export function computeChengPrusoff(input: {
  ic50?: number; ki?: number; substrate: number; km: number; inhibitor?: number;
}): KiResult {
  const err = nonnegative("[S]", input.substrate) ?? positive("Km", input.km);
  if (err) return { ok: false, error: err };
  const hasIc50 = input.ic50 !== undefined;
  const hasKi = input.ki !== undefined;
  if (hasIc50 === hasKi)
    return { ok: false, error: "Provide exactly one of IC50 or Ki." };
  const shiftFactor = 1 + input.substrate / input.km;
  let ki: number; let ic50: number;
  if (hasIc50) {
    const e = positive("IC50", input.ic50!);
    if (e) return { ok: false, error: e };
    ic50 = input.ic50!; ki = ic50 / shiftFactor;
  } else {
    const e = positive("Ki", input.ki!);
    if (e) return { ok: false, error: e };
    ki = input.ki!; ic50 = ki * shiftFactor;
  }
  let apparentKm: number | null = null;
  if (input.inhibitor !== undefined) {
    const e = nonnegative("[I]", input.inhibitor);
    if (e) return { ok: false, error: e };
    apparentKm = input.km * (1 + input.inhibitor / ki);
  }
  return {
    ok: true, ki, ic50, shiftFactor, apparentKm,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Ki (competitive)", ki.toPrecision(4), "IC50 / (1 + [S]/Km), same units as IC50"],
        ["IC50 at this [S]", ic50.toPrecision(4), `shift factor ${shiftFactor.toFixed(3)}x`],
        ...(apparentKm !== null
          ? [["Apparent Km with [I]", apparentKm.toPrecision(4), "Km(1 + [I]/Ki), Vmax unchanged"] as string[]]
          : []),
      ],
    },
  };
}
