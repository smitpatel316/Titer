// Sequential Bayesian Diagnostic Fagan Nomogram Chain (Roadmap S2-161).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export interface FaganTestStepInput {
  name?: string;
  sensitivity: number;
  specificity: number;
  result: "positive" | "negative";
}

export type FaganParseResult =
  | { ok: true; tests: FaganTestStepInput[] }
  | { ok: false; error: string };

export function parseFaganTestsText(text: string): FaganParseResult {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { ok: false, error: "Enter at least 1 test (name, Se, Sp, positive|negative)." };
  const tests: FaganTestStepInput[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\t;]+/).map((p) => p.trim());
    if (i === 0 && !/^-?\d/.test(parts[0] ?? "") && /[a-zA-Z]/.test(parts[0] ?? "") && !/^(nan|inf)/i.test(parts[0] ?? "")) {
      if (parts.length >= 2 && !/^-?\d/.test(parts[1] ?? "") && /[a-zA-Z]/.test(parts[1] ?? "")) continue;
    }
    if (parts.length < 4) return { ok: false, error: `Row ${i + 1}: expected "name, Se, Sp, positive|negative".` };
    if (/^(nan|inf(inity)?)$/i.test(parts[0])) return { ok: false, error: `Row ${i + 1}: invalid test name "${parts[0]}".` };
    const sensitivity = parseStrictFinite(parts[1]);
    const specificity = parseStrictFinite(parts[2]);
    const resTok = parts[3].toLowerCase();
    if (sensitivity === null || specificity === null) return { ok: false, error: `Row ${i + 1}: Se and Sp must be finite numbers.` };
    if (resTok !== "positive" && resTok !== "negative") {
      return { ok: false, error: `Row ${i + 1}: result must be "positive" or "negative".` };
    }
    tests.push({ name: parts[0] || `Test ${tests.length + 1}`, sensitivity, specificity, result: resTok });
  }
  if (tests.length === 0) return { ok: false, error: "Enter at least 1 diagnostic test." };
  return { ok: true, tests };
}

export type FaganResult =
  | {
      ok: true;
      preTestProb: number;
      postTestProb: number;
      combinedLr: number;
      steps: { name: string; result: "positive" | "negative"; lr: number; probBefore: number; probAfter: number }[];
      tableData: TableData;
    }
  | { ok: false; error: string };

export function computeBayesianFagan(input: {
  preTestProb: number;
  tests: FaganTestStepInput[];
}): FaganResult {
  const { preTestProb, tests } = input;
  if (!Number.isFinite(preTestProb) || preTestProb <= 0 || preTestProb >= 1) {
    return { ok: false, error: "preTestProb must lie strictly in (0, 1)." };
  }
  if (!Array.isArray(tests) || tests.length === 0 || tests.length > 10) {
    return { ok: false, error: "Provide between 1 and 10 diagnostic tests." };
  }

  let odds = preTestProb / (1 - preTestProb);
  let prob = preTestProb;
  let combinedLr = 1;
  const steps = [];

  for (let i = 0; i < tests.length; i++) {
    const t = tests[i];
    if (!t || (t.result !== "positive" && t.result !== "negative")) {
      return { ok: false, error: `Test ${i + 1}: result must be "positive" or "negative".` };
    }
    if (!Number.isFinite(t.sensitivity) || t.sensitivity <= 0 || t.sensitivity >= 1 || !Number.isFinite(t.specificity) || t.specificity <= 0 || t.specificity >= 1) {
      return { ok: false, error: `Test ${i + 1}: sensitivity and specificity must lie strictly in (0, 1).` };
    }
    const lr = t.result === "positive" ? t.sensitivity / (1 - t.specificity) : (1 - t.sensitivity) / t.specificity;
    const probBefore = prob;
    odds *= lr;
    combinedLr *= lr;
    prob = odds / (1 + odds);
    steps.push({ name: t.name?.trim() || `Test ${i + 1}`, result: t.result, lr, probBefore, probAfter: prob });
  }

  return {
    ok: true,
    preTestProb,
    postTestProb: prob,
    combinedLr,
    steps,
    tableData: {
      columns: ["Test", "Result", "LR", "Pre Prob", "Post Prob"],
      rows: steps.map((s) => [
        s.name,
        s.result,
        s.lr.toFixed(3),
        `${(s.probBefore * 100).toFixed(1)}%`,
        `${(s.probAfter * 100).toFixed(1)}%`,
      ]),
    },
  };
}
