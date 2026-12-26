/// <reference types="node" />
// M7-3b regression tests: structured GitHub issue templates & SUPPORT.md hygiene.
// Run: node --import tsx tests/community-templates.ts
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ok } from "node:assert/strict";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const TPL_DIR = `${ROOT}.github/ISSUE_TEMPLATE/`;

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("config.yml disables blank issues and routes Q&A and private reports", () => {
  const cfg = readFileSync(`${TPL_DIR}config.yml`, "utf8");
  ok(cfg.includes("blank_issues_enabled: false"));
  ok(cfg.includes("https://github.com/smitpatel316/Titer/discussions"));
  ok(cfg.includes("mailto:smit@muse.ai"));
});

check("all three issue form templates have required keys and privacy confirmation", () => {
  for (const file of ["bug_report.yml", "prism_compatibility.yml", "analysis_request.yml"]) {
    const full = `${TPL_DIR}${file}`;
    ok(existsSync(full), `missing ${file}`);
    const text = readFileSync(full, "utf8");
    ok(/^name:\s+\S+/m.test(text), `${file} missing name`);
    ok(/^description:\s+\S+/m.test(text), `${file} missing description`);
    ok(/^body:\s*$/m.test(text), `${file} missing body`);
    ok(text.includes("type: checkboxes"), `${file} missing checkboxes confirmation`);
    ok(/required:\s*true/.test(text), `${file} missing required validation`);
    ok(/confidential|patient|synthetic|private/i.test(text), `${file} missing privacy reminder`);
  }
});

check("SUPPORT.md links migration guide, sanitized error log guidance, and Discussions", () => {
  const sup = readFileSync(`${ROOT}SUPPORT.md`, "utf8");
  ok(sup.includes("docs/migrating-from-prism.md"));
  ok(sup.includes("sanitized error log"));
  ok(sup.includes("no in-app"));
  ok(sup.includes("redacted-bundle export yet"));
  ok(sup.includes("https://github.com/smitpatel316/Titer/discussions"));
  ok(sup.includes("https://github.com/smitpatel316/Titer/issues"));
  ok(sup.includes("<smit@muse.ai>") || sup.includes("mailto:smit@muse.ai"));
});

console.log(`\n${passed}/${passed} checks passed.`);
