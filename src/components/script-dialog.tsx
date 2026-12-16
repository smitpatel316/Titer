// File ▸ Run Script… — Prism scripts (v2 item 6): automation without
// programming, as GraphPad Prism 10 documents it. The script runs through
// the pure engine (lib/prism-script.ts); the dialog only executes its
// effects — file writes, graph renders, save, print — in order, against
// the run's project, and shows the log. One run is one undo step, and a
// run that hits an error changes nothing.
//
// Seq 228: a script can be saved in the project (with its run-on-open /
// run-on-close hooks), so it travels with the file and runs when the
// project opens or closes, as Prism's saved scripts do.
import * as React from "react";
import { Button } from "../ui/controls";
import { Dialog } from "../ui/dialog";
import { useProjectActions, useProjectStore } from "../store/use-project-store";
import { readText } from "../native";
import { runScript, scriptImportFiles } from "../lib/prism-script";
import { executeEffect } from "../lib/script-effects";
import { SavedScriptsPanel } from "./script-dialog-saved";

const SAMPLE_SCRIPT = `// Prism script — reshape the first table and set an info constant.
// Rows: 0 is the title row, 1 the first data row. Columns: -1 the row
// titles, 0 the X column, 1 the first Y column. Resolutions: 100, 300,
// 600, 1200. See the command list below for the rest.
GoTo D, 1
SetYReplicates 3
SetInfo "Dose-response, run 1", 1
SetInfo "Assay", 1, 0
`;

const COMMANDS = `GoTo D|I|R|G|L [, n|name] — switch sheets (data, info, results, graph, layout); GoTo + is the next sheet
SetPath "folder" — where relative file names land
SetYReplicates # — replicates per Y data set (grouped, XY, nested)
ClearTable [row, col, subcol] — erase left-and-below the cell (no args: the whole table)
DeleteAllDataSets — erase every table and its analyses and graphs
SetInfo "value", row [, 0 name | 1 value | 2 notes] — info constants (notes append)
SetValueToInfo infoTable, infoRow, dataRow, dataCol [, subcol] — copy a cell into an info constant
InsertData row, col, subcol <Data> … </Data> — inline data, one CSV row per line
Import "file" [, row, col, subcol] — a CSV/text file into the current table
Copy / Paste — the current table's grid, through the script clipboard
DuplicateDataTable [CLEAR] — copy the current table (CLEAR: empty)
DuplicateFamily — copy the current table with its analyses and graphs
CreateLayout rows, cols [, orientation, startGraph, count] — a figure from the graphs
ExportTable ["file" | ALL] — the current table, or every table, as CSV
ExportPNG / ExportJPG / ExportSVG / ExportTIF / ExportBMP ["file"] [resolution] [mode] [CLEAR] — the current graph or layout (TIF modes: RGBhi, GRAY, MONO; CLEAR is transparent — graphs only, figures stay on white)
ExportPDF ["file"] [resolution] — the current graph or layout as a vector PDF (the resolution only matters if the graph falls back to a raster PDF)
ExportEPS ["file"] — the current graph or layout as vector PostScript
ExportAllPDF ["folder" | "file.pdf"] — every graph and layout in the project as vector PDFs: one file each in the folder, or one multipage file when the argument ends in .pdf (the folder defaults to SetPath; a sheet that fails warns and the batch continues)
SendToWord ["file"] / SendToPP ["file"] — the current graph or layout to Word / PowerPoint (the file defaults to SetPath)
SetGraphTitle "title" — SetXTitle / SetYTitle / SetAxisTitle X|Y, "title"
SetAxisLimits X|Y, min, max [, step] [, segment 0|1|2] — ApplyColorScheme "name"
OpenOutput ["file"] — WTitle, WVersion, WText, WDate, WCell row, col, WRow row, WCol col, WSheet — CloseOutput
ForEach # | ForEach Sheet … Next — loops (%N the loop number, %S the sheet name)
SetProjectName "name" — SetSheetTitle "name" [K] — SetScriptDialogTitle "title"
Save — SaveAs ["file"] — the project under a new name (.hlx unless the name ends .prism/.pzfx) — Print — Beep — RecalcAll — CloseScriptDialog`;

export function ScriptDialog({ onSave, onSaveAs }: { onSave: () => void; onSaveAs: (path: string) => Promise<void> }) {
  const { selector, closeSelector, scripts } = useProjectStore();
  const { get, applyScript, setScripts } = useProjectActions();
  const [script, setScript] = React.useState(SAMPLE_SCRIPT);
  const [log, setLog] = React.useState<string[]>([]);
  const [running, setRunning] = React.useState(false);
  const [title, setTitle] = React.useState("Run Script");

  if (selector?.kind !== "script") return null;

  const run = async () => {
    if (running) return;
    setRunning(true);
    setLog([]);
    try {
      const state = get();
      const doc = {
        nodes: state.nodes,
        rootOrder: state.rootOrder,
        childOrder: state.childOrder,
        activeNodeId: state.activeNodeId,
        projectName: state.projectName,
        filePath: state.filePath,
      };
      // Pre-flight: read every file an Import names, so the engine stays pure.
      const files: Record<string, string> = {};
      for (const file of scriptImportFiles(script)) {
        try {
          files[file] = await readText(file);
        } catch {
          setLog([`Couldn't read "${file}".`]);
          return;
        }
      }
      const result = runScript(doc, script, files);
      const lines = [...result.log];
      if (result.dialogTitle !== undefined) setTitle(result.dialogTitle || "Run Script");
      if (result.stopped) {
        setLog(lines);
        return;
      }
      // One undo step per run — but only when the run changed something.
      if (JSON.stringify(result.doc) !== JSON.stringify(doc)) applyScript(result.doc);
      else lines.push("No changes.");
      for (const effect of result.effects) {
        try {
          const warning = await executeEffect(effect, result.doc, onSave, onSaveAs, closeSelector);
          if (warning) lines.push(warning);
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err);
          if (effect.type === "export-graph" && effect.sheetName)
            lines.push(`Couldn't export “${effect.sheetName}”: ${reason} — the batch continues with the other sheets.`);
          else lines.push(`Couldn't run ${effect.type}: ${reason}`);
        }
      }
      setLog(lines);
    } finally {
      setRunning(false);
    }
  };

  // ── Saved in this project (seq 228) ────────────────────────────────
  // The save panel owns its own state (name + run-on-open/close) in
  // ./script-dialog-saved — it must live in a component that only mounts
  // while the dialog is open, so no hook ever follows this component's
  // early return above (Issue 13: conditional hooks crashed React).
  const saved = scripts ?? [];

  return (
    <Dialog
      open
      onClose={running ? undefined : closeSelector}
      onReturn={!running ? () => void run() : undefined}
      title={title}
      description="A Prism script runs against this project. A run that hits an error changes nothing; a good run is one undo step."
      footer={
        <>
          <Button
            onClick={() => {
              setScript(SAMPLE_SCRIPT);
              setLog([]);
            }}
          >
            Load sample
          </Button>
          <Button variant="accent" disabled={running} onClick={() => void run()}>
            {running ? "Running…" : "Run Script"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <textarea
          value={script}
          onChange={(e) => setScript(e.target.value)}
          spellCheck={false}
          rows={12}
          className="w-full rounded border border-default bg-surface p-2 font-mono text-small"
          aria-label="Prism script"
        />
        <details>
          <summary className="cursor-pointer text-small text-secondary">Commands</summary>
          <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap text-small text-secondary">{COMMANDS}</pre>
        </details>
        <SavedScriptsPanel
          script={script}
          setScript={setScript}
          setLog={setLog}
          saved={saved}
          setScripts={setScripts}
        />
        {log.length > 0 && (
          <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded bg-surface p-2 text-small">
            {log.join("\n")}
          </pre>
        )}
      </div>
    </Dialog>
  );
}
