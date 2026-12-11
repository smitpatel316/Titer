// File ▸ Export Table Data… (seq 164 remainder, Prism parity): the
// table-data Export dialog — Prism's File > Export Data. The format
// first, then the three options Prism's dialog offers: how excluded
// values are written to the plain-text formats (blank, the value, or
// the value with an asterisk), which decimal separator the numbers
// take, and whether the column titles are written as a first row.
// Prism XML ignores the three (a machine format — it always keeps the
// excluded marker and the titles), so the dialog says so when XML is
// the format. Export opens the native save dialog; cancel there writes
// nothing. The serializers are shared with `titer_export_table_data`,
// so a file written from the menu is byte-identical to one written by
// the tool with the same options.
import * as React from "react";
import { Button, Checkbox, Field, Select } from "../ui/controls";
import { Dialog } from "../ui/dialog";
import { useProjectStore } from "../store/use-project-store";
import { loadDecimalSeparator, type DecimalSeparator } from "../lib/decimal-format";
import { logDiagnostic } from "../lib/error-log";
import {
  DECIMAL_SEPARATOR_OPTIONS,
  defaultTableDataExportIo,
  EXCLUDED_VALUES_EXPORT_OPTIONS,
  exportTableData,
  TABLE_DATA_EXPORT_FORMATS,
  type ExcludedValuesExport,
  type TableDataFormat,
} from "../views/tables/table-data-export";

export function TableDataExportDialog() {
  const { selector, closeSelector, nodes } = useProjectStore();
  const [format, setFormat] = React.useState<TableDataFormat>("csv");
  const [excludedValues, setExcludedValues] = React.useState<ExcludedValuesExport>("blank");
  const [decimalSeparator, setDecimalSeparator] = React.useState<DecimalSeparator>(".");
  const [includeColumnTitles, setIncludeColumnTitles] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const open = selector?.kind === "export-table-data";
  const initialFormat = open ? selector.format : "csv";

  // A fresh dialog every time it opens: the menu's format, the stored
  // separator, and the defaults (blank excluded values, titles on).
  React.useEffect(() => {
    if (!open) return;
    setFormat(initialFormat);
    setExcludedValues("blank");
    setDecimalSeparator(loadDecimalSeparator());
    setIncludeColumnTitles(true);
    setBusy(false);
    setError(null);
  }, [open, initialFormat]);

  if (!open) return null;

  const table = nodes[selector.tableId];
  if (!table) return null;

  const exportNow = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const written = await exportTableData(table, format, defaultTableDataExportIo, {
        excludedValues,
        decimalSeparator,
        includeColumnTitles,
      });
      if (written) closeSelector();
    } catch (err) {
      logDiagnostic("table-data-export", err);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : closeSelector}
      onReturn={busy ? undefined : () => void exportNow()}
      title="Export Table Data"
      description={table.name}
      footer={
        <Button variant="accent" disabled={busy} onClick={() => void exportNow()}>
          {busy ? "Exporting…" : "Export"}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Format">
          <Select
            value={format}
            disabled={busy}
            onChange={(v) => {
              setFormat(v);
              setError(null);
            }}
            options={TABLE_DATA_EXPORT_FORMATS.map((f) => ({ value: f.value, label: f.label }))}
          />
        </Field>
        {format === "xml" ? (
          <p className="text-regular text-secondary">Prism XML keeps column titles and marks excluded values.</p>
        ) : (
          <fieldset disabled={busy} className="flex flex-col gap-3">
            <Field label="Excluded values">
              <Select
                value={excludedValues}
                onChange={(v) => setExcludedValues(v)}
                options={EXCLUDED_VALUES_EXPORT_OPTIONS}
              />
            </Field>
            <Field label="Decimal separator">
              <Select
                value={decimalSeparator}
                onChange={(v) => setDecimalSeparator(v)}
                options={DECIMAL_SEPARATOR_OPTIONS}
              />
            </Field>
            <label className="flex items-center gap-2 text-regular">
              <Checkbox checked={includeColumnTitles} onChange={(v) => setIncludeColumnTitles(v)} />
              Include column titles
            </label>
          </fieldset>
        )}
        {error && (
          <p role="alert" className="text-regular text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
