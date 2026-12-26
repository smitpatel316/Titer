/// <reference types="node" />
// S2-6 regression tests: validation parity catalog integrity & deterministic Markdown export.
// Run: node --import tsx tests/validation-parity.ts
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ok, strictEqual } from "node:assert/strict";
import {
  filterParityCatalog,
  formatParityCatalogMarkdown,
  summarizeParityCatalog,
  VALIDATION_PARITY_CATALOG,
} from "../src/lib/validation-parity";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("every parity entry references an existing repo test file", () => {
  ok(VALIDATION_PARITY_CATALOG.length >= 10);
  for (const e of VALIDATION_PARITY_CATALOG) {
    ok(existsSync(`${ROOT}${e.testFile}`), `missing test file ${e.testFile} for ${e.id}`);
  }
});

check("filterParityCatalog and summarizeParityCatalog report exact counts", () => {
  const prismNested = filterParityCatalog(VALIDATION_PARITY_CATALOG, {
    oracle: "Prism 11.2",
    query: "nested",
  });
  strictEqual(prismNested.length, 2);
  const sum = summarizeParityCatalog(VALIDATION_PARITY_CATALOG);
  // Sweep 175 E10: exact status counts, not inequalities.
  strictEqual(sum.total, 10);
  strictEqual(sum.exactMatch, 2);
  strictEqual(sum.toleranceMatch, 7);
  strictEqual(sum.documentedDivergence, 1);
  strictEqual(new Set(VALIDATION_PARITY_CATALOG.map((e) => e.id)).size,
    VALIDATION_PARITY_CATALOG.length, "parity entry ids must be unique");
  // NCA/synergy are analytic checks, not R/CRAN comparisons.
  for (const id of ["nca-pk", "drug-synergy"]) {
    strictEqual(VALIDATION_PARITY_CATALOG.find((e) => e.id === id)?.oracle,
      "Analytic (closed-form)");
  }
});

check("formatParityCatalogMarkdown is deterministic and includes headers", () => {
  const md1 = formatParityCatalogMarkdown(VALIDATION_PARITY_CATALOG);
  const md2 = formatParityCatalogMarkdown(VALIDATION_PARITY_CATALOG);
  strictEqual(md1, md2);
  ok(md1.includes("| Analysis | Oracle | Metric | Tolerance | Status | Test |"));
  ok(md1.includes("`tests/nested-reml.ts`"));
  const piped = formatParityCatalogMarkdown([{ ...VALIDATION_PARITY_CATALOG[0]!,
    analysis: "A | B\nC", metric: "x|y" }]);
  ok(piped.includes("A \\| B C") && piped.includes("x\\|y"),
    "markdown cells must escape pipes and flatten newlines");
});

console.log(`\n${passed}/${passed} checks passed.`);
