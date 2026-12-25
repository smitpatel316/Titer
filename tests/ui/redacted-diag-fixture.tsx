import {
  buildRedactedDiagnosticBundle,
  verifyBundleRedaction,
} from "../../src/lib/redacted-diag";
import type { ProjectNode } from "../../src/store/types";

const bundle = buildRedactedDiagnosticBundle({
  platform: "darwin",
  arch: "arm64",
  generatedAt: "2026-12-25T00:00:00Z",
  errorLog: ["ERR_X /Users/secret/file.hlx key=sk-secret1234567890abcdef"],
  project: {
    rootOrder: ["t1"],
    childOrder: { t1: [] },
    nodes: {
      t1: {
        id: "t1",
        type: "table",
        name: "PRIVATE_NAME",
        parentId: null,
        tableType: "column",
        data: { columns: ["Title", "VAL"], rows: [["MRN-1", "77.77"]] },
      } as unknown as ProjectNode,
    },
  },
});

const audit = verifyBundleRedaction(JSON.stringify(bundle), [
  "secret",
  "sk-secret1234567890abcdef",
  "PRIVATE_NAME",
  "MRN-1",
  "77.77",
]);
document.getElementById("result")!.textContent = JSON.stringify({
  clean: audit.clean,
  leaks: audit.leaks,
  rowCount: bundle.projectSummary.tables[0]!.rowCount,
});
