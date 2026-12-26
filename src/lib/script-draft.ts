// Deterministic workflow-to-script drafter using only commands supported by prism-script.ts (Roadmap A5-3b).
import type { ScriptDoc } from "./prism-script";

export type ScriptTemplateId =
  | "duplicate-and-export-table"
  | "retitle-and-export-graph"
  | "clear-and-import-csv"
  | "set-metadata-and-save";

export interface ScriptTemplateMeta {
  id: ScriptTemplateId;
  label: string;
  description: string;
}

export const SCRIPT_WORKFLOW_TEMPLATES: readonly ScriptTemplateMeta[] = [
  {
    id: "duplicate-and-export-table",
    label: "Duplicate & Export Table",
    description: "Duplicates the first data table and exports it as CSV.",
  },
  {
    id: "retitle-and-export-graph",
    label: "Retitle & Export Graph",
    description: "Updates the first graph title and exports PDF + SVG.",
  },
  {
    id: "clear-and-import-csv",
    label: "Clear & Import CSV",
    description: "Clears a data table and imports fresh CSV rows.",
  },
  {
    id: "set-metadata-and-save",
    label: "Set Metadata & Save",
    description: "Renames the project/sheet and saves the updated project.",
  },
];

export interface DraftScriptOptions {
  projectName?: string;
  sheetTitle?: string;
  graphTitle?: string;
  outputDir?: string;
  csvFile?: string;
}

const sanitizeQuoted = (value: string, fallback: string): string => {
  const cleaned = value.replace(/["\r\n]/g, "").trim();
  return cleaned || fallback;
};

/** Generate a valid Titer/Prism script from a structured workflow template. */
export function draftScriptFromTemplate(
  id: ScriptTemplateId,
  opts: DraftScriptOptions = {},
): string {
  const outDir = sanitizeQuoted(opts.outputDir ?? "/lab/out", "/lab/out");
  const csvFile = sanitizeQuoted(opts.csvFile ?? "plate.csv", "plate.csv");
  const projectName = sanitizeQuoted(opts.projectName ?? "Automated Assay", "Automated Assay");
  const sheetTitle = sanitizeQuoted(opts.sheetTitle ?? "Updated Table", "Updated Table");
  const graphTitle = sanitizeQuoted(opts.graphTitle ?? "Updated Figure", "Updated Figure");

  switch (id) {
    case "duplicate-and-export-table":
      return [
        "// Duplicate the first table and export it as CSV",
        "GoTo D 1",
        "DuplicateDataTable",
        `SetPath "${outDir}"`,
        `ExportTable "${csvFile}"`,
      ].join("\n");
    case "retitle-and-export-graph":
      return [
        "// Retitle the first graph and export publication PDF + SVG",
        "GoTo G 1",
        `SetGraphTitle "${graphTitle}"`,
        `SetPath "${outDir}"`,
        'ExportPDF "figure.pdf"',
        'ExportSVG "figure.svg"',
      ].join("\n");
    case "clear-and-import-csv":
      return [
        "// Replace table contents with fresh CSV rows",
        "GoTo D 1",
        "ClearTable",
        `Import "${csvFile}"`,
      ].join("\n");
    case "set-metadata-and-save":
      return [
        "// Standardize project and sheet titles, then save",
        `SetProjectName "${projectName}"`,
        "GoTo D 1",
        `SetSheetTitle "${sheetTitle}"`,
        "Save",
      ].join("\n");
  }
}

/** Deterministic keyword-based drafter turning a short workflow request into a valid script. */
export function draftScriptFromPrompt(prompt: string, doc?: ScriptDoc): string {
  const p = prompt.toLowerCase();
  const hasGraph = doc ? Object.values(doc.nodes).some((n) => n.type === "graph") : false;
  const quoted = /["“]([^"”]+)["”]/.exec(prompt)?.[1];

  if (/(graph|plot|figure|pdf|svg|retitle)/.test(p) && hasGraph) {
    return draftScriptFromTemplate("retitle-and-export-graph", {
      graphTitle: quoted ?? "Publication Figure",
    });
  }
  if (/(import|replace|clear)/.test(p) && /csv|data|plate/.test(p)) {
    return draftScriptFromTemplate("clear-and-import-csv", {
      csvFile: quoted ?? "data.csv",
    });
  }
  if (/(save|rename|metadata|project)/.test(p) && !/duplicate|export/.test(p)) {
    return draftScriptFromTemplate("set-metadata-and-save", {
      projectName: quoted ?? "Curated Assay",
      sheetTitle: quoted ?? "Primary Data",
    });
  }
  return draftScriptFromTemplate("duplicate-and-export-table", {
    csvFile: quoted ?? "export.csv",
  });
}
