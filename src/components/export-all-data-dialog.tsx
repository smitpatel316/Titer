// File ▸ Export All Table Data… (seq 946, Helix 1.1.6 parity): every data
// table in the project at once — one Excel workbook, a sheet per table, or
// one CSV/TXT file per table in a folder. The three content options are the
// one-table Export dialog's (excluded values, decimal separator, column
// titles), applied per table.
//
// The batch itself is `runExportAllDataBatch` in `src/store/mcp-export.ts`,
// shared serializers with the one-table export, so a bulk file matches its
// one-at-a-time file. A table Excel cannot hold is listed in the preview
// with its reason, not failed; a failed write is listed per item and never
// stops the batch. The folder defaults to a `<project-stem> Exports` folder
// beside the project file (`defaultExportAllFolder`), as Export All Graphs.
import * as React from "react";
import { Button, Checkbox, Field, Input, Select } from "../ui/controls";
import { Dialog } from "../ui/dialog";
import { useProjectStore } from "../store/use-project-store";
import {
  planExportAllData,
  runExportAllDataBatch,
  type ExportAllDataBatchOutcome,
  type ExportAllDataFormat,
  type ExcludedValuesExport,
} from "../store/mcp-export";
import { defaultExportAllFolder } from "../lib/export-all";
import { fileTitle } from "../lib/paths";
import { loadDecimalSeparator, type DecimalSeparator } from "../lib/decimal-format";
import { DECIMAL_SEPARATOR_OPTIONS, EXCLUDED_VALUES_EXPORT_OPTIONS } from "../views/tables/table-data-export";
import { isNative, pickFolder } from "../native";
import { yieldToPaint } from "../lib/yield-to-paint";

/** Let the progress line paint before the batch starts. */
const paint = yieldToPaint;

const FORMAT_OPTIONS: { value: ExportAllDataFormat; label: string }[] = [
  { value: "xlsx", label: "Excel Workbook — one workbook, a sheet per table (.xlsx)" },
  { value: "csv", label: "CSV — one file per table (.csv)" },
  { value: "txt", label: "Tab-delimited Text — one file per table (.txt)" },
];

export function ExportAllDataDialog() {
  const { selector, closeSelector, nodes, rootOrder, childOrder, filePath } = useProjectStore();
  const [format, setFormat] = React.useState<ExportAllDataFormat>("xlsx");
  const [folder, setFolder] = React.useState("");
  const folderId = React.useId();
  const [excludedValues, setExcludedValues] = React.useState<ExcludedValuesExport>("blank");
  const [decimalSeparator, setDecimalSeparator] = React.useState<DecimalSeparator>(".");
  const [includeColumnTitles, setIncludeColumnTitles] = React.useState(true);
  const [progress, setProgress] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<ExportAllDataBatchOutcome | null>(null);
  const open = selector?.kind === "export-all-data";
  const defaultFolder = defaultExportAllFolder(filePath);

  // A fresh dialog every time it opens: workbook format, the stored
  // separator, and the defaults (blank excluded values, titles on).
  React.useEffect(() => {
    if (!open) return;
    setFormat("xlsx");
    setFolder(defaultFolder ?? "");
    setExcludedValues("blank");
    setDecimalSeparator(loadDecimalSeparator());
    setIncludeColumnTitles(true);
    setProgress(null);
    setError(null);
    setDone(null);
  }, [open, defaultFolder]);

  if (!open) return null;

  const project = { nodes, rootOrder, childOrder };
  const target = folder.trim() || defaultFolder || "";
  // The one workbook is named after the project (an unsaved project gets
  // "All tables.xlsx" from the planner's default).
  const combinedFileName = fileTitle(filePath ?? "") || undefined;
  const options = { format, includeColumnTitles, combinedFileName };
  // The plan is the preview: which sheets/files the batch will write, and
  // which tables Excel cannot hold. It throws when there is nothing to export.
  let plan: ReturnType<typeof planExportAllData> | null = null;
  let planError: string | null = null;
  try {
    plan = planExportAllData(project, options);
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
        ? `Exporting ${plan.items.length} ${plan.items.length === 1 ? "table" : "tables"} to one workbook…`
        : `Exporting ${plan.items.length} ${plan.items.length === 1 ? "file" : "files"}…`,
    );
    try {
      await paint();
      const outcome = await runExportAllDataBatch(
        project,
        { folder: target, format, combinedFileName, excludedValues, decimalSeparator, includeColumnTitles },
        {},
      );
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
      title="Export All Table Data"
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
            options={FORMAT_OPTIONS}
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
        <Field label="Excluded values">
          <Select
            value={excludedValues}
            onChange={(v) => {
              setExcludedValues(v);
              setDone(null);
            }}
            options={EXCLUDED_VALUES_EXPORT_OPTIONS}
          />
        </Field>
        <Field label="Decimal separator">
          <Select
            value={decimalSeparator}
            onChange={(v) => {
              setDecimalSeparator(v);
              setDone(null);
            }}
            options={DECIMAL_SEPARATOR_OPTIONS}
          />
        </Field>
        <label className="flex items-center gap-2 text-regular">
          <Checkbox
            checked={includeColumnTitles}
            onChange={(v) => {
              setIncludeColumnTitles(v);
              setDone(null);
            }}
          />
          Include column titles
        </label>
      </fieldset>
      {plan && !done && !progress && (
        <div className="flex flex-col gap-1 text-regular text-secondary">
          <p>
            {plan.singleFile
              ? `${plan.combinedFileName} · ${plan.items.length} ${plan.items.length === 1 ? "sheet" : "sheets"}`
              : `${plan.items.length} ${plan.items.length === 1 ? "file" : "files"}`}
            {plan.skipped.length > 0 && ` · ${plan.skipped.length} skipped`}
          </p>
          <details>
            <summary className="cursor-pointer">{plan.singleFile ? "Show sheets" : "Show files"}</summary>
            <ul className="mt-1 max-h-36 list-disc overflow-auto pl-5 break-words">
              {plan.items.map((item) => <li key={item.id}>{plan.singleFile ? item.sheetName : item.fileName}</li>)}
            </ul>
          </details>
          {plan.skipped.map((item) => (
            <p key={item.id} className="break-words">{item.reason}</p>
          ))}
        </div>
      )}
      {planError && <p className="text-regular text-support-red">{planError}</p>}
      {progress && <p role="status" className="text-regular">{progress}</p>}
      {error && <p role="alert" className="text-regular text-support-red">{error}</p>}
      {done && (
        <div className="flex flex-col gap-2">
          <p role="status" className="break-words text-regular">
            {done.format === "xlsx"
              ? `Exported ${done.exported_count} ${done.exported_count === 1 ? "table" : "tables"} to ${
                  done.combined_path ? `one workbook: “${done.combined_path}”` : `“${done.folder}”`
                }`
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
