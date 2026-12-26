// Batch R script bundle builder over formatAnalysisRScript (Roadmap D4-4b).
import { formatAnalysisRScript, type RScriptExportInput, type RScriptExportResult } from "./r-script-export";
import { PACKAGE_REGISTRY, R_VERSION, WEBR_VERSION } from "../stats/webr";
import type { AnalysisType } from "../stats/types";

export interface ProjectRScriptInput extends RScriptExportInput {
  analysisId: string;
}

export interface ProjectRScriptEntry {
  analysisId: string;
  title: string;
  analysisType: AnalysisType;
  filename: string;
  result: RScriptExportResult;
}

export interface ProjectRScriptBundle {
  rVersion: string;
  webrVersion: string;
  entries: ProjectRScriptEntry[];
  supportedCount: number;
  refusedCount: number;
  allPackages: { name: string; version: string | null }[];
}

function slugifyRFilename(raw: string, fallback: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return cleaned || fallback;
}

/** Generate reproducible standalone R scripts and deduplicated filenames for a batch of analyses. */
export function buildProjectRScripts(
  inputs: readonly ProjectRScriptInput[],
): ProjectRScriptBundle {
  const usedNames = new Set<string>();
  const pkgSet = new Set<string>();
  let supportedCount = 0;
  let refusedCount = 0;

  const entries: ProjectRScriptEntry[] = inputs.map((item, idx) => {
    const title = item.title?.trim() || item.analysisType;
    const base = slugifyRFilename(title, `analysis-${idx + 1}`);
    let stem = base;
    let n = 2;
    while (usedNames.has(stem)) {
      stem = `${base}-${n++}`;
    }
    usedNames.add(stem);

    const result = formatAnalysisRScript(item);
    if (result.supported) {
      supportedCount++;
      for (const pkg of result.packages) pkgSet.add(pkg);
    } else {
      refusedCount++;
    }

    return {
      analysisId: item.analysisId,
      title,
      analysisType: item.analysisType,
      filename: `${stem}.R`,
      result,
    };
  });

  const allPackages = [...pkgSet]
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({
      name,
      version: PACKAGE_REGISTRY.find((p) => p.name === name)?.version ?? null,
    }));

  return {
    rVersion: R_VERSION,
    webrVersion: WEBR_VERSION,
    entries,
    supportedCount,
    refusedCount,
    allPackages,
  };
}
