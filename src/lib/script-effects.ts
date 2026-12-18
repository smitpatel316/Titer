// Running a Prism script's effects (seq 228): the dialog and the open/close
// auto-run share this — the pure engine (lib/prism-script.ts) returns effects
// as data, and this executes them in order against the live project: rendering
// a graph or figure and writing it, writing a text file, saving the project,
// printing, or closing the dialog. A run that hits an error stops and changes
// nothing: the caller applies the doc only after the engine succeeds, so one
// bad line never leaves half a script applied.
import { printDocument, readText, writeFile } from "../native";
import { runScript, scriptImportFiles, type ScriptDoc, type ScriptEffect } from "./prism-script";
import { renderScriptGraph, renderScriptGraphPage } from "../views/graphs/script-graph-export";
import { assemblePdf, type PdfPageFragment } from "../lib/vector-export";
import { runOfficeSendBatch } from "../store/mcp-export";

/** One effect, against the run's project. Returns a warning line for the
 *  script log when the effect itself succeeded but deserves one (a PDF
 *  that fell back to raster); anything else is silent, and a failure
 *  throws for the caller's per-effect catch. `doc` is the run's project
 *  (the office send renders from it); `onSaveAs` saves the live project
 *  to a path, as File ▸ Save As… does. */
export async function executeEffect(
  effect: ScriptEffect,
  doc: ScriptDoc,
  onSave: () => void,
  onSaveAs: (path: string) => Promise<void>,
  closeSelector: () => void,
): Promise<string | void> {
  const nodes = doc.nodes;
  switch (effect.type) {
    case "export-graph": {
      const node = nodes[effect.graphId];
      if (!node) throw new Error("the graph is gone");
      const out = await renderScriptGraph(node, nodes, effect.format, effect.dpi, effect.clear, effect.mode, doc.filePath);
      await writeFile(effect.path, out.bytes);
      if (effect.format === "pdf" && !out.vector)
        return `“${node.name}” has content that can't be drawn as vectors (an image or gradient fill), so it was exported as a raster PDF instead of a vector one.`;
      return;
    }
    case "export-all-pdf": {
      // One multipage file (seq 600): every sheet becomes one page, in
      // order. A sheet that fails to render is named and skipped — the
      // batch continues with the rest, like the folder mode. A sheet
      // whose drawing can't be vector is a raster page of the same file,
      // warned about by name.
      const fragments: PdfPageFragment[] = [];
      const warnings: string[] = [];
      let failures = 0;
      let firstReason = "";
      for (const sheet of effect.sheets) {
        const node = nodes[sheet.graphId];
        if (!node) {
          failures++;
          firstReason = firstReason || "the graph is gone";
          warnings.push(`Couldn't export “${sheet.sheetName}”: the graph is gone — the batch continues with the other sheets.`);
          continue;
        }
        try {
          const page = await renderScriptGraphPage(node, nodes, effect.dpi, doc.filePath);
          fragments.push(page.fragment);
          if (!page.vector)
            warnings.push(
              `“${sheet.sheetName}” has content that can't be drawn as vectors (an image or gradient fill), so it is a raster page in the combined PDF instead of a vector one.`,
            );
        } catch (err) {
          failures++;
          const reason = err instanceof Error ? err.message : String(err);
          if (!firstReason) firstReason = reason;
          warnings.push(`Couldn't export “${sheet.sheetName}”: ${reason} — the batch continues with the other sheets.`);
        }
      }
      if (!fragments.length)
        throw new Error(
          `None of the ${effect.sheets.length} sheets could be exported${firstReason ? `: ${firstReason}` : ""}.`,
        );
      await writeFile(effect.path, assemblePdf(fragments));
      if (failures) warnings.push(`${failures} of the ${effect.sheets.length} sheets could not be exported.`);
      return warnings.length ? warnings.join("\n") : undefined;
    }
    case "write-text-file":
      await writeFile(effect.path, effect.text);
      return;
    case "save-project":
      onSave();
      return;
    case "send-to-office": {
      const node = nodes[effect.graphId];
      if (!node) throw new Error("the graph is gone");
      if (node.type !== "graph" && node.type !== "figure")
        throw new Error(`“${effect.graphId}” is not a graph or layout (it is a ${node.type}).`);
      // The current graph or layout, as a picture, at Prism's script
      // default of 300 DPI — the Gallery's send (seq 217) with the
      // defaults, rendered from the run's project.
      await runOfficeSendBatch(
        doc,
        {
          target: effect.target,
          dpi: "300",
          ...(node.type === "figure" ? { figureIds: [effect.graphId] } : { graphIds: [effect.graphId] }),
          path: effect.path,
        },
        {},
      );
      return;
    }
    case "save-project-as":
      await onSaveAs(effect.path);
      return;
    case "print":
      await printDocument();
      return;
    case "close-dialog":
      closeSelector();
      return;
  }
}

/** Run one script's text against a project doc — the dialog's run, without
 *  the dialog: pre-flights the files an Import names, runs the pure engine,
 *  and executes the effects in order. Returns the resulting doc (the input,
 *  unchanged, when the run stopped on an error) and the log lines. A stopped
 *  run's effects never execute. */
export async function runProjectScriptText(
  doc: ScriptDoc,
  text: string,
  onSave: () => void,
  onSaveAs: (path: string) => Promise<void>,
): Promise<{ doc: ScriptDoc; log: string[]; stopped: boolean }> {
  const files: Record<string, string> = {};
  for (const file of scriptImportFiles(text)) {
    try {
      files[file] = await readText(file);
    } catch {
      return { doc, log: [`Couldn't read "${file}".`], stopped: true };
    }
  }
  const result = runScript(doc, text, files);
  const log = [...result.log];
  if (result.stopped) return { doc, log, stopped: true };
  for (const effect of result.effects) {
    try {
      const warning = await executeEffect(effect, result.doc, onSave, onSaveAs, () => {});
      if (warning) log.push(warning);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      // A failed ExportAllPDF sheet is named and the batch continues with
      // the other sheets; any other failed effect keeps the plain line.
      if (effect.type === "export-graph" && effect.sheetName)
        log.push(`Couldn't export “${effect.sheetName}”: ${reason} — the batch continues with the other sheets.`);
      else log.push(`Couldn't run ${effect.type}: ${reason}`);
    }
  }
  return { doc: result.doc, log, stopped: false };
}
