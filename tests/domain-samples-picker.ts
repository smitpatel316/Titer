/// <reference types="node" />
// M7-2b regression tests: domain samples catalog & Prism extension matcher.
// Run: node --import tsx tests/domain-samples-picker.ts
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ok, strictEqual } from "node:assert/strict";
import { DOMAIN_SAMPLES, isPrismExtension } from "../src/lib/domain-samples";

const SAMPLES_DIR = fileURLToPath(new URL("../samples/", import.meta.url));

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("every DOMAIN_SAMPLES entry points to an existing samples/*.hlx file", () => {
  strictEqual(DOMAIN_SAMPLES.length, 4);
  for (const s of DOMAIN_SAMPLES) {
    ok(existsSync(`${SAMPLES_DIR}${s.filename}`), `missing samples/${s.filename}`);
    ok(s.analyses.length >= 1);
  }
});

check("isPrismExtension accepts Prism formats and rejects unrelated extensions", () => {
  for (const f of ["study.prism", "assay.PZFX", "template.pzt", "master.prismt", "legacy.pzm"]) {
    strictEqual(isPrismExtension(f), true, f);
  }
  for (const f of ["data.csv", "book.xlsx", "project.hlx", "noext", "fake.prism.txt"]) {
    strictEqual(isPrismExtension(f), false, f);
  }
});

console.log(`\n${passed}/${passed} checks passed.`);
