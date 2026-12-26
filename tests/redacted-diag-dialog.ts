/// <reference types="node" />
// Roadmap M7-3c unit tests: diagnostic bundle section toggles & redaction audit.
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildRedactedDiagnosticBundle,
  verifyBundleRedaction,
} from "../src/lib/redacted-diag";
import type { ProjectNode } from "../src/store/types";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const SECRET_CELL = "PATIENT_98765_CONFIDENTIAL";
const SECRET_EMAIL = "alice@example.org";
const SECRET_KEY = "sk-test-1234567890abcdefghijklmnop";
const SECRET_PATH = "/Users/alice/secret/project.hlx";

const PROJECT = {
  filePath: SECRET_PATH,
  rootOrder: ["t1"],
  childOrder: { t1: [] },
  nodes: {
    t1: {
      id: "t1",
      type: "table",
      name: "Secret Cohort",
      parentId: null,
      tableType: "column",
      data: {
        columns: ["Title", "Value"],
        rows: [["1", SECRET_CELL]],
      },
    } as unknown as ProjectNode,
  },
};

check("strips cell values, emails, paths, and API keys and passes privacy audit", () => {
  const bundle = buildRedactedDiagnosticBundle({
    generatedAt: "2026-12-26T00:00:00.000Z",
    platform: "darwin",
    arch: "arm64",
    project: PROJECT,
    errorLog: [`Failed reading ${SECRET_PATH} for ${SECRET_EMAIL} with key ${SECRET_KEY}`],
  });
  const json = JSON.stringify(bundle);
  const audit = verifyBundleRedaction(json, [
    SECRET_CELL,
    SECRET_EMAIL,
    SECRET_KEY,
    SECRET_PATH,
    "Secret Cohort",
  ]);
  strictEqual(audit.clean, true);
  strictEqual(audit.leaks.length, 0);
  ok(bundle.errorLog[0]!.includes("<REDACTED_PATH>"));
  ok(bundle.errorLog[0]!.includes("<REDACTED_EMAIL>"));
  ok(bundle.errorLog[0]!.includes("<REDACTED_SECRET>"));
});

check("omitting project or errorLog produces clean minimal bundle", () => {
  const bundle = buildRedactedDiagnosticBundle({
    generatedAt: "2026-12-26T00:00:00.000Z",
  });
  strictEqual(bundle.projectSummary.hasProject, false);
  strictEqual(bundle.projectSummary.tables.length, 0);
  strictEqual(bundle.errorLog.length, 0);
});

check("sweep176 C13: audit claim is honest and never prints leaked tokens", () => {
  const src = readFileSync("src/components/redacted-diag-dialog.tsx", "utf8");
  ok(src.includes("no sensitive tokens were supplied to check"));
  ok(src.includes("values withheld"));
  ok(!src.includes("audit.leaks.join"));
});

console.log(`\n${checks}/${checks} checks passed.`);
