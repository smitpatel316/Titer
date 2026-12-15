// File ▸ Export All Graphs… (seq 179, Prism parity): every graph and
// figure (Titer's name for a Prism layout) in the project, one file each,
// in one folder, at one format and DPI — Prism's File > Export All Graphs.
// Seq 600: with PDF, "All to one file" writes the batch as ONE multipage
// PDF instead of one file per sheet, in sidebar order.
//
// The batch itself is `runExportAllBatch` in `src/store/mcp-export.ts`,
// shared with the `titer_export_all_graphs` MCP tool, so a batch file
// matches its one-at-a-time file. A figure with no panels is skipped and
// listed, not failed; a failed render is listed per item and never stops
// the batch. The folder defaults to a `<project-stem> Exports` folder
// beside the project file (`defaultExportAllFolder`); with no saved file
// yet the user types a folder, or saves first.
import * as React from "react";
import { Button, Checkbox, Field, Input, Select } from "../ui/controls";
import { Dialog } from "../ui/dialog";
import { useProjectStore } from "../store/use-project-store";
import { runExportAllBatch, type ExportAllBatchOutcome } from "../store/mcp-export";
import { defaultExportAllFolder, planExportAll } from "../lib/export-all";
import { fileTitle } from "../lib/paths";
import { EXPORT_FORMATS, RESOLUTIONS, type ExportFormat, type Resolution } from "../views/graphs/graph-export";
import { isNative, pickFolder } from "../native";
import { yieldToPaint } from "../lib/yield-to-paint";

/** Let the progress line paint before the batch starts. */
const paint = yieldToPaint;

export function ExportAllDialog() {
  const { selector, closeSelector, nodes, rootOrder, childOrder, activeNodeId, filePath } = useProjectStore();
  const [format, setFormat] = React.useState<ExportFormat>("png");
  const [dpi, setDpi] = React.useState<Resolution>("300");
  const [folder, setFolder] = React.useState("");
  const folderId = React.useId();
  const [includeGraphs, setIncludeGraphs] = React.useState(true);
  const [includeFigures, setIncludeFigures] = React.useState(true);
  /** Seq 600 — PDF only: one multipage file instead of one per sheet. */
  const [singleFile, setSingleFile] = React.useState(false);
  const [progress, setProgress] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<ExportAllBatchOutcome | null>(null);
  const open = selector?.kind === "export-all-graphs";
  const defaultFolder = defaultExportAllFolder(filePath);

  // A fresh dialog every time it opens: the folder starts at the default.
  React.useEffect(() => {
    if (!open) return;
    setFormat("png");
    setDpi("300");
    setFolder(defaultFolder ?? "");
    setIncludeGraphs(true);
    setIncludeFigures(true);
    setSingleFile(false);
    setProgress(null);
    setError(null);
    setDone(null);
  }, [open, defaultFolder]);

  if (!open) return null;

  const project = { nodes, rootOrder, childOrder, activeNodeId };
  const target = folder.trim() || defaultFolder || "";
  // The combined file is named after the project (an unsaved project
  // gets "combined.pdf").
  const combinedFileName = fileTitle(filePath ?? "") || "combined";
  const options = {
    format,
    dpi,
    includeGraphs,
    includeFigures,
    singleFile: format === "pdf" && singleFile,
    combinedFileName,
  };
  // The plan is the preview: which files the batch will write, and which
  // empty figures it will skip. It throws when there is nothing to export.
  let plan: ReturnType<typeof planExportAll> | null = null;
  let planError: string | null = null;
  try {
    plan = planExportAll(project, options);
  } catch (err) {
    planError = err instanceof Error ? err.message : String(err);
  }

  const browse = async () => {
    try {
      const picked = await pickFolder("Choose Export Folder", target);
      if (picked !== null) {
        setFolder(picked);
        setDone(null);
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't open the folder picker.");
    }
  };

  const exportAll = async () => {
    if (!plan || !target || progress) return;
    setError(null);
    setDone(null);
    setProgress(
      plan.singleFile
        ? `Exporting one PDF with ${plan.items.length} ${plan.items.length === 1 ? "page" : "pages"}…`
        : `Exporting ${plan.items.length} ${plan.items.length === 1 ? "file" : "files"}…`,
    );
    try {
      await paint();
      const outcome = await runExportAllBatch(project, { ...options, folder: target }, {});
      setDone(outcome);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The export couldn't be written.");
    } finally {
      setProgress(null);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={progress ? undefined : closeSelector}
      dismissLabel={done ? "Close" : undefined}
      title="Export All Graphs"
      footer={!done && (
        <Button variant="accent" disabled={progress !== null || !plan || !target} onClick={() => void exportAll()}>
          Export
        </Button>
      )}
    >
      <fieldset className="flex flex-col gap-3" disabled={progress !== null}>
        <Field label="Format">
          <Select
            value={format}
            onChange={(v) => {
              setFormat(v);
              setDone(null);
            }}
            options={EXPORT_FORMATS}
          />
        </Field>
        <Field label="Resolution">
          <Select
            value={dpi}
            onChange={(v) => {
              setDpi(v);
              setDone(null);
            }}
            options={RESOLUTIONS.map((r) => ({ value: r, label: `${r} DPI` }))}
          />
        </Field>
        <div className="flex flex-col gap-1">
          <label htmlFor={folderId} className="text-regular">Export folder</label>
          <div className="flex gap-2">
            <Input
              id={folderId}
              value={folder}
              placeholder={defaultFolder ?? "Choose or enter a folder"}
              onChange={(e) => {
                setFolder(e.target.value);
                setDone(null);
                setError(null);
              }}
            />
            {isNative && (
              <Button onClick={() => void browse()} aria-label="Browse for export folder">
                Browse…
              </Button>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-2 text-regular">
            <Checkbox
              checked={includeGraphs}
              onChange={(v) => {
                setIncludeGraphs(v);
                setDone(null);
              }}
            />
            Graphs
          </label>
          <label className="flex items-center gap-2 text-regular">
            <Checkbox
              checked={includeFigures}
              onChange={(v) => {
                setIncludeFigures(v);
                setDone(null);
              }}
            />
            Figures (layouts)
          </label>
          {format === "pdf" && (
            <label className="flex items-center gap-2 text-regular">
              <Checkbox
                checked={singleFile}
                onChange={(v) => {
                  setSingleFile(v);
                  setDone(null);
                }}
              />
              All to one file
            </label>
          )}
        </div>
      </fieldset>
      {plan && !done && !progress && (
        <div className="flex flex-col gap-1 text-regular text-secondary">
          <p>
            {plan.singleFile
              ? `${plan.combinedFileName} · ${plan.items.length} ${plan.items.length === 1 ? "page" : "pages"}`
              : `${plan.items.length} ${plan.items.length === 1 ? "file" : "files"}`}
            {plan.skipped.length > 0 && ` · ${plan.skipped.length} empty figures skipped`}
          </p>
          <details>
            <summary className="cursor-pointer">{plan.singleFile ? "Show pages" : "Show files"}</summary>
            <ul className="mt-1 max-h-36 list-disc overflow-auto pl-5 break-words">
              {plan.items.map((item) => <li key={item.id}>{plan.singleFile ? item.name : item.fileName}</li>)}
              {plan.skipped.map((item) => <li key={item.id}>{item.name} (no panels)</li>)}
            </ul>
          </details>
        </div>
      )}
      {planError && <p className="text-regular text-support-red">{planError}</p>}
      {progress && <p role="status" className="text-regular">{progress}</p>}
      {error && <p role="alert" className="text-regular text-support-red">{error}</p>}
      {done && (
        <div className="flex flex-col gap-2">
          <p role="status" className="break-words text-regular">
            {done.combined_path
              ? `Exported ${done.exported_count} ${done.exported_count === 1 ? "page" : "pages"} to one file: “${done.combined_path}”`
              : `Exported ${done.exported_count} ${done.exported_count === 1 ? "file" : "files"} to “${done.folder}”`}
            {done.skipped_count > 0 && `, skipped ${done.skipped_count}`}
            {done.failed_count > 0 && `, ${done.failed_count} failed`}.
          </p>
          {done.skipped.length > 0 && (
            <p className="text-regular text-secondary">
              Skipped: {done.skipped.map((s) => `${s.name} — ${s.reason}`).join("; ")}
            </p>
          )}
          {done.failed.length > 0 && (
            <p className="text-regular text-support-red">
              Failed: {done.failed.map((f) => `${f.name} — ${f.error}`).join("; ")}
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
