// Albendazole echinococcosis/neurocysticercosis weight-tiered dosing, fatty-meal check, and LFT/ANC gate (Roadmap D4-407).
import { finiteOk } from "./finite-result";
import type { TableData } from "../store/types";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
export function parseStrictFinite(raw: string): number | null { const s = raw.trim(); if (!s || /^[+-]?0[xXbBoO]/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; }

export function computeAlbWtDose(input: { weightKg?: number }): Result<{ dailyMg: number; bidMg: number; schedule: string; tableData: TableData }> {
  const wt = input?.weightKg ?? 65;
  if (!Number.isFinite(wt) || wt < 10 || wt > 200) return { ok: false, error: "Weight must be finite in [10, 200] kg." };
  const dailyMg = wt >= 60 ? 800 : Math.min(800, wt * 15);
  const bidMg = dailyMg / 2;
  const schedule = wt >= 60 ? "400 mg PO BID with fatty meal (>= 60 kg standard tier)" : `${bidMg.toFixed(0)} mg PO BID (15 mg/kg/day divided q12h, cap 800 mg/day)`;
  return finiteOk({ ok: true, dailyMg, bidMg, schedule, tableData: { columns: ["Albendazole Dosing", "Value"], rows: [["Weight (kg)", String(wt)], ["Daily total", `${dailyMg.toFixed(0)} mg/day`], ["Per-dose BID", `${bidMg.toFixed(0)} mg q12h`], ["Schedule", schedule]] } });
}

export function computeAlbMealQc(input: { mealFatG?: number }): Result<{ mealFatG: number; status: string; tableData: TableData }> {
  const fat = input?.mealFatG ?? 45;
  if (!Number.isFinite(fat) || fat < 0 || fat > 150) return { ok: false, error: "Meal fat content must be finite in [0, 150] g." };
  const status = fat >= 40 ? "OPTIMAL (>= 40 g fat boosts albendazole sulfoxide AUC ~5-fold)" : "SUBOPTIMAL (< 40 g fat — co-administer with fatty meal for systemic tissue levels)";
  return finiteOk({ ok: true, mealFatG: fat, status, tableData: { columns: ["Albendazole Meal Check", "Value"], rows: [["Meal fat (g)", String(fat)], ["Status", status]] } });
}

export function computeAlbLabGate(input: { altUlnRatio?: number; ancKUl?: number }): Result<{ altUlnRatio: number; ancKUl: number; status: string; tableData: TableData }> {
  const alt = input?.altUlnRatio ?? 1.2;
  const anc = input?.ancKUl ?? 2.8;
  if (!Number.isFinite(alt) || alt < 0 || alt > 50) return { ok: false, error: "ALT/ULN ratio must be finite in [0, 50]." };
  if (!Number.isFinite(anc) || anc < 0 || anc > 50) return { ok: false, error: "ANC must be finite in [0, 50] K/µL." };
  const status = (alt >= 3 || anc < 1.0) ? "HOLD ALBENDAZOLE (hepatotoxicity >= 3x ULN or severe neutropenia)" : (alt >= 2 || anc < 1.5) ? "MONITOR WEEKLY LFTs & CBC" : "CONTINUE (check LFTs and CBC every 2 weeks)";
  return finiteOk({ ok: true, altUlnRatio: alt, ancKUl: anc, status, tableData: { columns: ["Albendazole LFT/CBC Gate", "Value"], rows: [["ALT (x ULN)", alt.toFixed(2)], ["ANC (K/µL)", anc.toFixed(2)], ["Status", status]] } });
}
