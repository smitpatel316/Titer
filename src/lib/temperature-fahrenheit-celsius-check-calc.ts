// Batch 222: Convert temperature between Fahrenheit and Celsius, both directions, bounded below by absolute zero.
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
const fmt = (x: number): string => String(Number(x.toPrecision(6)));

export function computeTfcCelsius(input: { fahrenheit?: number }): Result<{ celsius: number; tableData: TableData }> {
  const fahrenheit = input?.fahrenheit ?? 98.6;
  if (!(fahrenheit >= -459.67 && fahrenheit <= 10000))
    return { ok: false, error: "Require fahrenheit in [-459.67, 10000] (not below absolute zero)." };
  const celsius = (fahrenheit - 32) * 5 / 9;
  return finiteOk({ ok: true, celsius, tableData: { columns: ["Temperature Fahrenheit / Celsius", "Value"], rows: [["Temperature (Celsius)", fmt(celsius)]] } });
}
export function computeTfcFahrenheit(input: { celsius?: number }): Result<{ fahrenheit: number; tableData: TableData }> {
  const celsius = input?.celsius ?? 37;
  if (!(celsius >= -273.15 && celsius <= 10000))
    return { ok: false, error: "Require celsius in [-273.15, 10000] (not below absolute zero)." };
  const fahrenheit = celsius * 9 / 5 + 32;
  if (fahrenheit > 10000) return { ok: false, error: "Implied Fahrenheit temperature exceeds the supported maximum 10000." };
  return finiteOk({ ok: true, fahrenheit, tableData: { columns: ["Temperature Fahrenheit / Celsius", "Value"], rows: [["Temperature (Fahrenheit)", fmt(fahrenheit)]] } });
}
