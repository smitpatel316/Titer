// File-menu export actions for the reproducibility libraries (sweep
// 173 B1, lane 2): Export RO-Crate Archive… and Export Provenance
// Manifest… — a save panel, the library build, one atomic write, and
// a plain alert either way. The MCP twins are titer_export_ro_crate
// and titer_read_provenance (src/store/mcp-repro.ts).
import { alert, pickSavePath, writeFile } from "../native";
import { fileTitle, sanitizeFileStem } from "./paths";
import { provenanceJsonText, roCrateExport } from "./repro-wiring";
import type { ProvenanceProjectInput } from "./provenance";

export interface ReproExportProject extends ProvenanceProjectInput {
  projectName?: string;
}

/** The archive/manifest title + default file stem: the script-set
 *  project name, else the saved file's title, else a plain default. */
export function reproExportStem(project: ReproExportProject): string {
  // The stem becomes the save panel's default file name: a projectName
  // like "../../etc/evil" must not inject a path, and the stem is
  // capped (sanitizeFileStem slices to 200 chars) (sweep 175 D16).
  const raw = project.projectName?.trim() || fileTitle(project.filePath ?? "") || "Titer Project";
  return sanitizeFileStem(raw, "Titer Project");
}

/** File ▸ Export RO-Crate Archive…: a FAIR RO-Crate 1.1 ZIP bundling
 *  project.hlx, provenance.json, report.md and one canonical CSV per
 *  table, checksummed in ro-crate-metadata.json. */
export async function exportRoCrateWithPanel(project: ReproExportProject): Promise<void> {
  const stem = reproExportStem(project);
  try {
    const path = await pickSavePath("Export RO-Crate Archive", `${stem} RO-Crate.zip`, "RO-Crate Archive", "zip");
    if (path === null) return;
    const { bytes, files } = await roCrateExport(
      { nodes: project.nodes, rootOrder: project.rootOrder, childOrder: project.childOrder },
      { title: stem },
    );
    await writeFile(path, bytes);
    await alert(
      "RO-Crate Archive Exported",
      `Wrote ${files.length} files (${bytes.byteLength} bytes) to “${path}”, including the project, its provenance manifest, a Markdown report and one CSV per table.`,
      "info",
    );
  } catch (err) {
    await alert(
      "Couldn't Export RO-Crate Archive",
      err instanceof Error ? err.message : String(err),
      "error",
    );
  }
}

/** File ▸ Export Provenance Manifest…: the deterministic provenance
 *  JSON — Titer/R/webR/package versions, per-table SHA-256 digests,
 *  excluded-cell counts and analysis parameters. */
export async function exportProvenanceWithPanel(project: ReproExportProject): Promise<void> {
  const stem = reproExportStem(project);
  try {
    const path = await pickSavePath(
      "Export Provenance Manifest",
      `${stem} Provenance.json`,
      "Provenance Manifest",
      "json",
    );
    if (path === null) return;
    const text = await provenanceJsonText({
      nodes: project.nodes,
      rootOrder: project.rootOrder,
      childOrder: project.childOrder,
    });
    await writeFile(path, text);
    await alert("Provenance Manifest Exported", `Wrote the provenance manifest to “${path}”.`, "info");
  } catch (err) {
    await alert(
      "Couldn't Export Provenance Manifest",
      err instanceof Error ? err.message : String(err),
      "error",
    );
  }
}
