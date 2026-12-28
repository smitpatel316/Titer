// Shell integration for the six app-state dialogs (2.30.0): R-script
// export, RO-Crate export/verify, redacted diagnostics, and the
// Word/PowerPoint re-link inspector. These need live project/graph/doc
// state — not hub calculator data — so the shell feeds them the real
// project and native save panels; nothing here invents inputs.
// (Hybrid export lives in the graph view, script preview in the Run
// Script dialog: those two need the plotted element / script doc.)
import * as React from "react";
import { useProjectActions, useProjectStore } from "../store/use-project-store";
import {
  alert,
  isNative,
  mcpErrorLog,
  pickOfficeFile,
  pickSavePath,
  readDataBytes,
  writeFile,
} from "../native";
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
  const path = await pickSavePath(title, filename, ext.toUpperCase(), ext);
  if (!path) return;
  await writeFile(path, text);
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

  // Redacted diagnostics: feed the dialog the real local error log
  // (seq 452, newest first) so its "Include scrubbed error log"
  // toggle has something to include — sweep 183 found the shell
  // passing a hard-coded empty array, so the bundle's errorLog was
  // always empty. The entry `action` (can carry the project title)
  // and `extended` (local-only detail, never sent) are deliberately
  // not forwarded; the bundle builder scrubs paths/secrets from the
  // message/stack text and caps each line.
  const [errorLogLines, setErrorLogLines] = React.useState<string[]>([]);
  React.useEffect(() => {
    if (kind !== "redacted-diag") {
      setErrorLogLines([]);
      return;
    }
    if (!isNative) return;
    let cancelled = false;
    mcpErrorLog()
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
        // No log readable (web build, shell hiccup): the bundle
        // simply carries an empty errorLog, as before.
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
      await alert(
        "Graphs Updated",
        `Updated ${updated.updatedCount} graph${updated.updatedCount === 1 ? "" : "s"} in “${fileName(office.path)}”.`,
        "info",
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
    const path = await pickSavePath("Extract Embedded Project", "embedded-project.hlx", "Titer Project", "hlx");
    if (!path) return;
    await writeFile(path, office.inspection.projectBytes);
    await alert("Project Extracted", `Wrote the embedded project to “${path}”.`, "info");
  };

  return (
    <>
      {kind === "r-script-export" && (
        <RScriptDialog
          open
          onClose={closeSelector}
          inputs={rScriptInputs}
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
          defaultTitle={state.projectName?.trim() || "Titer Reproducible Archive"}
          onBuildComplete={(result) => {
            void (async () => {
              const path = await pickSavePath(
                "Export RO-Crate Archive",
                "titer-ro-crate.zip",
                "RO-Crate Archive",
                "zip",
              );
              if (!path) return;
              await writeFile(path, result.bytes);
              await alert(
                "RO-Crate Archive Exported",
                `Wrote ${result.files.length} files (${result.bytes.byteLength} bytes) to “${path}”.`,
                "info",
              );
              closeSelector();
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
            ...(state.filePath ? [state.filePath] : []),
            ...(state.projectName && state.projectName.trim().length >= 4
              ? [state.projectName.trim()]
              : []),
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
