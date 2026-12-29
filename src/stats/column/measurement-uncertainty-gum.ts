// GUM measurement-uncertainty budget: combined standard uncertainty
// from component standard uncertainties (rectangular/triangular
// half-widths converted), sensitivity coefficients, contribution
// shares and expanded uncertainty k=2 (Roadmap S2-228).
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface UncertaintyComponent {
  name: string;
  value: number;
  sensitivity?: number;
  distribution?: "std" | "rect" | "tri";
}

export function parseUncertaintyText(raw: string): Result<{ components: UncertaintyComponent[] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 1) return { ok: false, error: "Provide component rows: name, uncertainty[, sensitivity[, std|rect|tri]]." };
  const components: UncertaintyComponent[] = [];
  for (const line of lines) {
    const parts = line.split(",").map((s) => s.trim());
    if (parts.length < 2 || parts.length > 4 || !parts[0]) {
      return { ok: false, error: `Row "${line}" must be: name, uncertainty[, sensitivity[, std|rect|tri]].` };
    }
    if (/^[+-]?(nan|inf)/i.test(parts[1]) || !Number.isFinite(Number(parts[1]))) {
      return { ok: false, error: `Component "${parts[0]}" uncertainty is not a finite number.` };
    }
    let sensitivity = 1;
    if (parts[2] !== undefined && parts[2] !== "") {
      if (/^[+-]?(nan|inf)/i.test(parts[2]) || !Number.isFinite(Number(parts[2]))) {
        return { ok: false, error: `Component "${parts[0]}" sensitivity is not a finite number.` };
      }
      sensitivity = Number(parts[2]);
    }
    let distribution: UncertaintyComponent["distribution"] = "std";
    if (parts[3] !== undefined && parts[3] !== "") {
      const d = parts[3].toLowerCase();
      if (d !== "std" && d !== "rect" && d !== "tri") {
        return { ok: false, error: `Component "${parts[0]}" distribution must be std, rect or tri.` };
      }
      distribution = d;
    }
    components.push({ name: parts[0], value: Number(parts[1]), sensitivity, distribution });
  }
  return { ok: true, components };
}

export interface GumResult {
  components: number;
  combined: number;
  expandedK2: number;
  contributions: { name: string; pct: number }[];
  tableData: TableData;
}

export function computeGumBudget(input: { components: UncertaintyComponent[] }): Result<GumResult> {
  const components = input?.components;
  if (!Array.isArray(components) || components.length < 1) return { ok: false, error: "Provide at least 1 component." };
  if (components.length > 1000) return { ok: false, error: "At most 1000 components are supported." };
  const terms: { name: string; term: number }[] = [];
  for (const c of components) {
    const sensitivity = c?.sensitivity ?? 1;
    const distribution = c?.distribution ?? "std";
    if (!c || typeof c.name !== "string" || !c.name
        || !Number.isFinite(c.value) || c.value < 0
        || !Number.isFinite(sensitivity)
        || !["std", "rect", "tri"].includes(distribution)) {
      return { ok: false, error: "Each component needs a name, finite non-negative uncertainty, finite sensitivity and std|rect|tri." };
    }
    const divisor = distribution === "rect" ? Math.sqrt(3) : distribution === "tri" ? Math.sqrt(6) : 1;
    terms.push({ name: c.name, term: Math.abs(sensitivity) * (c.value / divisor) });
  }
  const scale = Math.max(...terms.map((t) => t.term));
  if (!(scale > 0)) return { ok: false, error: "At least one component must have positive uncertainty." };
  const scaledSq = terms.map((t) => (t.term / scale) ** 2);
  const totalSq = scaledSq.reduce((a, b) => a + b, 0);
  const combined = scale * Math.sqrt(totalSq);
  const expandedK2 = 2 * combined;
  const contributions = terms.map((t, i) => ({ name: t.name, pct: (scaledSq[i] / totalSq) * 100 }));
  if (![combined, expandedK2, ...contributions.map((c) => c.pct)].every(Number.isFinite)) {
    return { ok: false, error: "Result is not finite; check input magnitudes." };
  }
  const tableData: TableData = {
    columns: ["GUM uncertainty budget", "Value"],
    rows: [
      ["Combined standard uncertainty uc", combined.toPrecision(5)],
      ["Expanded uncertainty (k=2, ~95%)", expandedK2.toPrecision(5)],
      ...contributions.map((c) => [`Contribution: ${c.name}`, `${c.pct.toFixed(1)}% of variance`]),
    ],
  };
  return { ok: true, components: components.length, combined, expandedK2, contributions, tableData };
}
