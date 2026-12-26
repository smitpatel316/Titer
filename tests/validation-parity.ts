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
  strictEqual(sum.total, sum.exactMatch + sum.toleranceMatch + sum.documentedDivergence);
  ok(sum.documentedDivergence >= 1);
});

check("formatParityCatalogMarkdown is deterministic and includes headers", () => {
  const md1 = formatParityCatalogMarkdown(VALIDATION_PARITY_CATALOG);
  const md2 = formatParityCatalogMarkdown(VALIDATION_PARITY_CATALOG);
  strictEqual(md1, md2);
  ok(md1.includes("| Analysis | Oracle | Metric | Tolerance | Status | Test |"));
  ok(md1.includes("`tests/nested-reml.ts`"));
});

console.log(`\n${passed}/${passed} checks passed.`);
