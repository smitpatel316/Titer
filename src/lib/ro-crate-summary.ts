// Pure preview & verification summarizers for FAIR RO-Crate 1.1 archives (Roadmap D4-5b).
import { orderNodesDeterministic, type ProvenanceProjectInput } from "./provenance";
import { safeArchiveSegment, sanitizeExtraPath, type RoCrateInspectionResult } from "./ro-crate";

export interface RoCrateContentPreview {
  tableCount: number;
  analysisCount: number;
  graphCount: number;
  expectedFiles: string[];
}

export interface RoCrateVerifyFileRow {
  path: string;
  status: "verified" | "missing" | "tampered";
  expectedSha256?: string;
  actualSha256?: string;
}

export interface RoCrateVerificationSummary {
  overall: "valid" | "invalid";
  totalChecked: number;
  rows: RoCrateVerifyFileRow[];
  errors: string[];
}

/** Compute deterministic file list and node counts for an RO-Crate export preview. */
export function summarizeRoCrateProject(
  project: ProvenanceProjectInput,
  extraPaths: readonly string[] = [],
): RoCrateContentPreview {
  const ordered = orderNodesDeterministic(project);
  let tableCount = 0;
  let analysisCount = 0;
  let graphCount = 0;

  const used = new Set<string>(["ro-crate-metadata.json", "project.hlx", "provenance.json", "report.md"]);
  const expectedFiles = ["ro-crate-metadata.json", "project.hlx", "provenance.json", "report.md"];

  for (const node of ordered) {
    if (node.type === "table") {
      tableCount++;
      if (node.data) {
        const safe = safeArchiveSegment(node.name, node.id);
        const taken = new Set([...used].map((u) => u.toLowerCase()));
        let candidate = `tables/${safe}.csv`;
        let n = 2;
        while (taken.has(candidate.toLowerCase())) {
          candidate = `tables/${safe}_${n++}.csv`;
        }
        used.add(candidate);
        expectedFiles.push(candidate);
      }
    } else if (node.type === "analysis") {
      analysisCount++;
    } else if (node.type === "graph") {
      graphCount++;
    }
  }

  for (const extra of extraPaths) {
    // Same sanitize/conflict rules as the builder (E17): the preview
    // used to echo "../../etc" or "my file.svg" verbatim, promising
    // files the archive will not contain (or an export that fails).
    const safePath = sanitizeExtraPath(extra);
    if ([...used].some((u) => u.toLowerCase() === safePath.toLowerCase())) continue;
    for (const u of used) {
      const ul = u.toLowerCase();
      const nl = safePath.toLowerCase();
      if (ul.startsWith(`${nl}/`) || nl.startsWith(`${ul}/`))
        throw new Error(`Archive path "${safePath}" conflicts with "${u}" (file vs directory).`);
    }
    used.add(safePath);
    expectedFiles.push(safePath);
  }

  return { tableCount, analysisCount, graphCount, expectedFiles };
}

/** Flatten an RO-Crate inspection result into per-file verification rows. */
export function summarizeRoCrateInspection(
  inspection: RoCrateInspectionResult,
): RoCrateVerificationSummary {
  const tamperedByPath = new Map(inspection.mismatchedFiles.map((m) => [m.path, m]));
  const rows: RoCrateVerifyFileRow[] = [];

  for (const path of inspection.checkedFiles) {
    const mismatch = tamperedByPath.get(path);
    if (mismatch) {
      rows.push({
        path,
        status: "tampered",
        expectedSha256: mismatch.expected,
        actualSha256: mismatch.actual,
      });
    } else {
      rows.push({ path, status: "verified" });
    }
  }

  for (const path of inspection.missingFiles) {
    rows.push({ path, status: "missing" });
  }

  return {
    overall: inspection.valid ? "valid" : "invalid",
    totalChecked: inspection.checkedFiles.length,
    rows,
    errors: [...inspection.errors],
  };
}
