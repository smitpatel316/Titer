/// <reference types="node" />
// M7-3 regression tests: privacy-guaranteed redacted diagnostic bundle.
// Run: node --import tsx tests/redacted-diag.ts
import { ok, strictEqual } from "node:assert/strict";
import {
  buildRedactedDiagnosticBundle,
  scrubSensitiveText,
  verifyBundleRedaction,
} from "../src/lib/redacted-diag";
import type { ProjectNode } from "../src/store/types";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("scrubSensitiveText removes paths, emails, and API tokens while keeping error codes", () => {
  const raw =
    "EACCES reading /Users/alice/Documents/SecretPatient.hlx and C:\\Users\\bob\\Lab\\trial.pzfx; " +
    "contact dr.jane@hospital.org; key=sk-proj1234567890abcdef; auth Bearer eyJhbGciOiJIUzI1NiJ9.abc";
  const clean = scrubSensitiveText(raw);
  ok(clean.includes("EACCES"));
  ok(!clean.includes("alice"));
  ok(!clean.includes("bob"));
  ok(!clean.includes("SecretPatient.hlx"));
  ok(!clean.includes("dr.jane@hospital.org"));
  ok(!clean.includes("sk-proj1234567890abcdef"));
  ok(!clean.includes("eyJhbGciOiJIUzI1NiJ9"));
});

check("diagnostic bundle leaks zero cell values, names, notes, paths, emails, or secrets", () => {
  const sensitiveProject = {
    filePath: "/Users/researcher/Private/PatientCohort99.hlx",
    rootOrder: ["t1"],
    childOrder: { t1: ["a1", "g1"] },
    nodes: {
      t1: {
        id: "t1",
        type: "table",
        name: "ONCOLOGY_TRIAL_COMPOUND_XYZ",
        parentId: null,
        tableType: "column",
        data: {
          columns: ["Title", "PATIENT_ID_COL", "BIOMARKER_SECRET"],
          rows: [
            ["MRN-99887766", "42.1987", "999.1234"],
            ["MRN-11223344", "13.3700", "888.5678"],
          ],
          // Real shape: exclusions live on data.excluded ("row,col"
          // keys) — the old fixture put them on the node, masking the
          // always-0 excludedCount (sweep 175 D7).
          excluded: ["0,1"],
        },
        floatingNotes: [{ id: "n1", text: "Confidential IRB note from Dr. Smith" }],
      } as unknown as ProjectNode,
      a1: {
        id: "a1",
        type: "analysis",
        name: "SECRET_ANALYSIS",
        parentId: "t1",
        analysisType: "compare-two-groups",
        cachedResult: { error: "Singular fit on MRN-99887766" },
      } as unknown as ProjectNode,
      g1: {
        id: "g1",
        type: "graph",
        name: "SECRET_PLOT",
        parentId: "t1",
        graphType: "mean-error",
      } as unknown as ProjectNode,
    },
  };

  const bundle = buildRedactedDiagnosticBundle({
    platform: "darwin",
    arch: "arm64",
    generatedAt: "2026-12-25T00:00:00Z",
    project: sensitiveProject,
    errorLog: [
      "ERR_OPEN /Users/researcher/Private/PatientCohort99.hlx",
      "ERR_AI Bearer tok_supersecretvalue12345 user=researcher@lab.edu",
    ],
  });

  strictEqual(bundle.projectSummary.tables.length, 1);
  strictEqual(bundle.projectSummary.tables[0]!.rowCount, 2);
  strictEqual(bundle.projectSummary.tables[0]!.colCount, 3);
  strictEqual(bundle.projectSummary.tables[0]!.excludedCount, 1);
  strictEqual(bundle.projectSummary.analyses[0]!.hasError, true);
  strictEqual(bundle.projectSummary.graphs[0]!.graphType, "mean-error");
  ok(bundle.errorLog[0]!.includes("ERR_OPEN"));

  const json = JSON.stringify(bundle);
  const audit = verifyBundleRedaction(json, [
    "researcher",
    "PatientCohort99",
    "ONCOLOGY_TRIAL_COMPOUND_XYZ",
    "PATIENT_ID_COL",
    "BIOMARKER_SECRET",
    "MRN-99887766",
    "42.1987",
    "999.1234",
    "Confidential IRB note",
    "SECRET_ANALYSIS",
    "SECRET_PLOT",
    "tok_supersecretvalue12345",
    "researcher@lab.edu",
  ]);
  strictEqual(audit.clean, true, `Leaks detected: ${audit.leaks.join(", ")}`);
});

check("sweep176 E1: Basic auth, compound secret keys, sk_live/ya29 scrubbed", () => {
  const clean = scrubSensitiveText(
    [
      "Authorization: Basic dXNlcjpwYXNzd29yZA==",
      "client_secret=cs-live-value-123 aws_secret_access_key=wJalrXUtnFEMIK7MDENG my_password=hunter2secret",
      '{"client_secret": "json-secret-value", "note": "ok"}',
      "stripe sk_live_51H7examplevalue google ya29.AHES6ZRexamplevalue",
      "https://example.com/cb?client_secret=query-secret-value&ok=1",
    ].join("\n"),
  );
  for (const leaked of [
    "dXNlcjpwYXNzd29yZA==", "cs-live-value-123", "wJalrXUtnFEMIK7MDENG",
    "hunter2secret", "json-secret-value", "sk_live_51H7examplevalue",
    "ya29.AHES6ZRexamplevalue", "query-secret-value",
  ])
    ok(!clean.includes(leaked), `leaked ${leaked} in: ${clean}`);
  ok(clean.includes("ok=1"));
});

check("sweep176 E2: forward-slash drive, UNC-forward, env-var, relative, spacey paths scrubbed", () => {
  const clean = scrubSensitiveText(
    [
      "open D:/Projects/Patient Cohort.hlx failed",
      "open //server/share/secret.hlx failed",
      "open $HOME/Documents/secret.hlx failed",
      String.raw`open %USERPROFILE%\Documents\secret.hlx failed`,
      "open Documents/Patient Secret.hlx failed",
      "open /Users/alice/My Documents/secret failed",
      'open "/Users/alice/My Documents/secret file" failed',
    ].join("\n"),
  );
  for (const leaked of ["Patient Cohort", "server/share", "secret.hlx", "Patient Secret", "My Documents", "alice"])
    ok(!clean.includes(leaked), `leaked ${leaked} in: ${clean}`);
});

console.log(`\n${passed}/${passed} checks passed.`);
