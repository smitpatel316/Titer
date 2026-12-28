// Shell integration for the six app-state dialogs (2.30.0): R-script
// export, RO-Crate export/verify, redacted diagnostics, and the
// Word/PowerPoint re-link inspector. These need live project/graph/doc
// state — not hub calculator data — so the shell feeds them the real
// project and native save panels; nothing here invents inputs.
// (Hybrid export lives in the graph view, script preview in the Run
// Script dialog: those two need the plotted element / script doc.)
import * as React from "react";
import { useProjectActions, useProjectStore } from "../store/use-project-store";
import { alert, isNative, mcpErrorLog, pickOfficeFile, pickSavePath, readDataBytes, writeFile } from "../native";
import { reproExportStem } from "../lib/repro-export";
import { fileName } from "../lib/paths";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import { RScriptDialog } from "./r-script-dialog";
import { RoCrateDialog } from "./ro-crate-dialog";
import { RedactedDiagDialog } from "./redacted-diag-dialog";
import { OfficeRelinkDialog } from "./office-relink-dialog";
import type { ProjectRScriptInput } from "../lib/r-script-batch";
import {
  inspectOfficeDocument,
  updateOfficeDocumentGraphs,
  type OfficeDocumentInspection,
} from "../lib/office-relink";
import type { OfficeRelinkRow } from "../lib/office-relink-plan";
import { officeProjectBytes, renderOfficeRelinkUpdates } from "../store/mcp-export";
import pkg from "../../package.json" with { type: "json" };

async function saveTextWithPanel(title: string, filename: string, text: string, ext: string) {
  // A failed write must say so — a silent unhandled rejection reads as
  // a successful export (sweep 183 E).
  try {
    const path = await pickSavePath(title, filename, ext.toUpperCase(), ext);
    if (!path) return;
    await writeFile(path, text);
  } catch (err) {
    await alert(
      `Couldn't Save ${filename}`,
      err instanceof Error ? err.message : String(err),
      "error",
    );
  }
}

export function AppStateDialogs() {
  const store = useProjectStore();
  const actions = useProjectActions();
  const { selector, closeSelector, nodes } = store;
  const kind = selector?.kind;

  // Office re-link: the picked document + its inspection, held here so
  // the inspector dialog only ever sees a real inspection.
  const [office, setOffice] = React.useState<{
    path: string;
    bytes: Uint8Array;
    inspection: OfficeDocumentInspection;
  } | null>(null);
  const [officeBusy, setOfficeBusy] = React.useState(false);
  const [officeError, setOfficeError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (kind !== "office-relink") {
      setOffice(null);
      setOfficeError(null);
    }
  }, [kind]);

  // The diagnostic bundle's error log is the app's real captured log
  // (seq 452), loaded when the dialog opens — it was hardcoded empty,
  // so the "Include scrubbed error log" checkbox bundled nothing
  // (sweep 183 E). `action` (the project title) and `extended`
  // (local-only detail) never enter the bundle.
  const [errorLogLines, setErrorLogLines] = React.useState<string[]>([]);
  React.useEffect(() => {
    if (kind !== "redacted-diag" || !isNative) return;
    let cancelled = false;
    void mcpErrorLog()
      .then((entries) => {
        if (cancelled) return;
        setErrorLogLines(
          entries.map(
            (e) =>
              `${new Date(e.ts).toISOString()} ${e.kind} ${e.error_type}: ${e.message}` +
              (e.stack ? `\n${e.stack}` : ""),
          ),
        );
      })
      .catch(() => {
        if (!cancelled) setErrorLogLines([]);
      });
    return () => {
      cancelled = true;
    };
  }, [kind]);

  const state = actions.get();
  const project = {
    nodes: state.nodes,
    rootOrder: state.rootOrder,
    childOrder: state.childOrder,
    activeNodeId: state.activeNodeId,
    filePath: state.filePath,
    projectName: state.projectName,
    scripts: state.scripts,
    savedLayouts: state.savedLayouts,
    tableFolders: state.tableFolders,
    fileUnknowns: state.fileUnknowns,
    projectUnknowns: state.projectUnknowns,
  };

  const rScriptInputs = React.useMemo<ProjectRScriptInput[]>(() => {
    const inputs: ProjectRScriptInput[] = [];
    for (const node of Object.values(nodes)) {
      if (node.type !== "analysis" || !node.analysisType || !node.parentId) continue;
      const parent = nodes[node.parentId];
      if (!parent?.data) continue;
      inputs.push({
        analysisId: node.id,
        analysisType: node.analysisType,
        title: node.name,
        tableName: parent.name,
        data: parent.data,
        params: node.analysisParams,
      });
    }
    return inputs;
  }, [nodes]);
  // Analyses the exporter cannot even list (plugin analyses, or a
  // parent without table data) were silently absent from the counts
  // (sweep 183 E) — the dialog names how many were left out.
  const rScriptOmitted =
    Object.values(nodes).filter((n) => n.type === "analysis").length - rScriptInputs.length;

  const pickOffice = async () => {
    const path = await pickOfficeFile("Inspect Word/PowerPoint Graphs");
    if (!path) {
      closeSelector();
      return;
    }
    setOfficeBusy(true);
    setOfficeError(null);
    try {
      const bytes = await readDataBytes(path);
      const inspection = await inspectOfficeDocument(bytes);
      setOffice({ path, bytes, inspection });
    } catch (err) {
      setOfficeError(err instanceof Error ? err.message : String(err));
    } finally {
      setOfficeBusy(false);
    }
  };

  const relinkSelected = async (rows: OfficeRelinkRow[]) => {
    if (!office) return;
    setOfficeBusy(true);
    setOfficeError(null);
    try {
      const graphs = rows.map((r) => ({
        graphId: r.localGraphId ?? r.graphId,
        title: r.localTitle ?? r.embeddedTitle,
        // Replace the manifest slot the row came from: a title-matched
        // legacy slot has no graphId, so key by imageIndex — keying by
        // the local id matched no slot and the update silently failed
        // or partially applied (sweep 183 E).
        slotGraphId: r.graphId,
        imageIndex: r.imageIndex,
      }));
      const { updates, unmatched } = await renderOfficeRelinkUpdates(project, graphs, "300", {});
      if (updates.length === 0) {
        setOfficeError(
          `None of the selected graphs could be rendered from this project (${unmatched.join(", ")}).`,
        );
        return;
      }
      const updated = await updateOfficeDocumentGraphs(
        office.bytes,
        updates,
        office.inspection.hasEmbeddedProject ? officeProjectBytes(project) : undefined,
      );
      if (updated.updatedCount === 0) {
        setOfficeError("No graph pictures could be replaced, so the document was left untouched.");
        return;
      }
      await writeFile(office.path, updated.bytes);
      const skipped = rows.length - updated.updatedCount;
      await alert(
        "Graphs Updated",
        `Updated ${updated.updatedCount} graph${updated.updatedCount === 1 ? "" : "s"} in “${fileName(office.path)}”.` +
          (skipped > 0
            ? ` ${skipped} selected graph${skipped === 1 ? " was" : "s were"} not updated (${[...unmatched, ...updated.unmatchedIds].join(", ") || "no matching slot"}).`
            : ""),
        skipped > 0 ? "warning" : "info",
      );
      closeSelector();
    } catch (err) {
      setOfficeError(err instanceof Error ? err.message : String(err));
    } finally {
      setOfficeBusy(false);
    }
  };

  const extractEmbedded = async () => {
    if (!office?.inspection.projectBytes) return;
    try {
      const path = await pickSavePath("Extract Embedded Project", "embedded-project.hlx", "Titer Project", "hlx");
      if (!path) return;
      await writeFile(path, office.inspection.projectBytes);
      await alert("Project Extracted", `Wrote the embedded project to “${fileName(path)}”.`, "info");
    } catch (err) {
      setOfficeError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <>
      {kind === "r-script-export" && (
        <RScriptDialog
          open
          onClose={closeSelector}
          inputs={rScriptInputs}
          omittedCount={rScriptOmitted}
          onDownloadScript={(filename, script) =>
            void saveTextWithPanel("Save R Script", filename, script, "R")
          }
        />
      )}
      {kind === "ro-crate" && (
        <RoCrateDialog
          open
          onClose={closeSelector}
          project={project}
          defaultTitle={reproExportStem(project)}
          onBuildComplete={(result) => {
            void (async () => {
              try {
                const path = await pickSavePath(
                  "Export RO-Crate Archive",
                  `${reproExportStem(project)} RO-Crate.zip`,
                  "RO-Crate Archive",
                  "zip",
                );
                if (!path) return;
                await writeFile(path, result.bytes);
                await alert(
                  "RO-Crate Archive Exported",
                  `Wrote ${result.files.length} files (${result.bytes.byteLength} bytes) to “${fileName(path)}”.`,
                  "info",
                );
                closeSelector();
              } catch (err) {
                await alert(
                  "Couldn't Export RO-Crate Archive",
                  err instanceof Error ? err.message : String(err),
                  "error",
                );
              }
            })();
          }}
        />
      )}
      {kind === "redacted-diag" && (
        <RedactedDiagDialog
          open
          onClose={closeSelector}
          input={{
            appVersion: pkg.version,
            platform: typeof navigator !== "undefined" ? navigator.platform : undefined,
            project: {
              filePath: state.filePath,
              nodes: state.nodes,
              rootOrder: state.rootOrder,
              childOrder: state.childOrder,
            },
            errorLog: errorLogLines,
          }}
          forbiddenTokens={[
            ...(state.filePath ? [state.filePath, fileName(state.filePath)] : []),
            ...(state.projectName && state.projectName.trim().length >= 4 ? [state.projectName.trim()] : []),
          ]}
          onDownloadBundle={(filename, json) =>
            void saveTextWithPanel("Save Diagnostic Bundle", filename, json, "json")
          }
        />
      )}
      {kind === "office-relink" &&
        (office ? (
          <OfficeRelinkDialog
            open
            onClose={closeSelector}
            inspection={office.inspection}
            localGraphs={Object.values(nodes)
              .filter((n) => n.type === "graph" || n.type === "figure")
              .map((n) => ({ id: n.id, title: n.name }))}
            busy={officeBusy}
            error={officeError}
            onExtractProject={() => void extractEmbedded()}
            onRelinkSelected={(rows) => void relinkSelected(rows)}
          />
        ) : (
          <Dialog
            open
            onClose={closeSelector}
            title="Inspect Word/PowerPoint Graphs"
            description="Pick a Word or PowerPoint document Titer sent graphs to. Titer inspects its embedded graph manifest against this project's graphs before changing anything."
            footer={
              <Button variant="accent" disabled={officeBusy} onClick={() => void pickOffice()}>
                {officeBusy ? "Inspecting…" : "Choose document…"}
              </Button>
            }
          >
            {officeError && (
              <p role="alert" className="text-small text-support-red">
                {officeError}
              </p>
            )}
          </Dialog>
        ))}
    </>
  );
}
