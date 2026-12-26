// Batch FCS Gating Summary Table & Export dialog (Roadmap D4-1c).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button, Input } from "../ui/controls";
import type { TableData } from "../store/types";
import type { BatchGateSample } from "./batch-gate";
import {
  buildFilteredBatchGateReport,
  type BatchGateReport,
} from "./batch-gate-report";

export function FlowBatchDialog({
  open,
  onClose,
  samples,
  minEvents: initialMinEvents = 100,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  samples: readonly BatchGateSample[];
  minEvents?: number;
  onCreateTable: (table: TableData, report: BatchGateReport) => void;
}) {
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set());
  const [minEventsInput, setMinEventsInput] = useState<string>(String(initialMinEvents));

  const minEvents = useMemo(() => {
    const parsed = Number(minEventsInput);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  }, [minEventsInput]);

  const report = useMemo(
    () => buildFilteredBatchGateReport(samples, { excludedSamples: excluded, minEvents }),
    [samples, excluded, minEvents],
  );

  const toggleSample = (name: string) => {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const previewRows = report.summary.table.rows.slice(0, 8);
  const allWarnings = [
    ...report.lowEventSamples.map(
      (name) => `Low event count (< ${minEvents}) in tube "${name}".`,
    ),
    ...report.summary.warnings,
  ];

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Batch FCS Gating Summary"
      size="wide"
      dismissLabel="Close"
      footer={
        <Button
          variant="accent"
          data-testid="flow-batch-create"
          disabled={report.includedCount === 0}
          onClick={() => onCreateTable(report.summary.table, report)}
        >
          {`Create Summary Table (${report.includedCount} tube${report.includedCount === 1 ? "" : "s"})`}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-small">
          <span data-testid="flow-batch-counts" className="text-secondary">
            {report.includedCount} included, {report.excludedCount} excluded ({samples.length} total)
          </span>
          <label className="flex items-center gap-2 text-secondary">
            <span>Min events QC</span>
            <Input
              type="number"
              min={0}
              data-testid="flow-batch-min-events"
              className="w-24"
              value={minEventsInput}
              onChange={(e) => setMinEventsInput(e.target.value)}
            />
          </label>
        </div>

        <div className="overflow-x-auto rounded-md border border-separator">
          <table className="w-full border-collapse text-left text-small">
            <thead className="bg-control text-secondary">
              <tr>
                <th className="w-9 px-2 py-1.5">
                  <span className="sr-only">Include</span>
                </th>
                <th className="px-2 py-1.5">Tube</th>
                <th className="px-2 py-1.5">Group</th>
                <th className="px-2 py-1.5">Total events</th>
                <th className="px-2 py-1.5">QC</th>
              </tr>
            </thead>
            <tbody>
              {samples.map((s) => {
                const included = !excluded.has(s.sampleName);
                const low = !Number.isFinite(s.totalEvents) || s.totalEvents < minEvents;
                return (
                  <tr key={s.sampleName} className="border-t border-separator">
                    <td className="px-2 py-1.5">
                      <input
                        type="checkbox"
                        aria-label={`Include ${s.sampleName}`}
                        data-testid={`flow-batch-check-${s.sampleName}`}
                        checked={included}
                        onChange={() => toggleSample(s.sampleName)}
                      />
                    </td>
                    <td className="px-2 py-1.5 font-mono text-primary">{s.sampleName}</td>
                    <td className="px-2 py-1.5 text-secondary">{s.group ?? "—"}</td>
                    <td className="px-2 py-1.5 font-mono text-primary">{s.totalEvents}</td>
                    <td className="px-2 py-1.5">
                      {low ? (
                        <span className="inline-block rounded bg-support-red/15 px-1.5 py-0.5 text-small-strong text-support-red">
                          Low events
                        </span>
                      ) : (
                        <span className="inline-block rounded bg-control px-1.5 py-0.5 text-small-strong text-secondary">
                          OK
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {allWarnings.length > 0 && (
          <ul
            role="alert"
            data-testid="flow-batch-warnings"
            className="list-disc rounded-md border border-support-red/40 bg-support-red/10 py-2 pr-3 pl-6 text-small text-support-red"
          >
            {allWarnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        )}

        <div className="overflow-x-auto rounded-md border border-separator">
          <table
            data-testid="flow-batch-preview"
            className="w-full border-collapse text-left font-mono text-[11px]"
          >
            <thead className="bg-control text-secondary">
              <tr>
                {report.summary.table.columns.map((col) => (
                  <th key={col} className="whitespace-nowrap px-2 py-1">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {previewRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={Math.max(1, report.summary.table.columns.length)}
                    className="px-2 py-3 text-center text-secondary"
                  >
                    Select at least one tube to preview summary table.
                  </td>
                </tr>
              ) : (
                previewRows.map((row, rIdx) => (
                  <tr key={rIdx} className="border-t border-separator">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="whitespace-nowrap px-2 py-1 text-primary">
                        {cell ?? ""}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Dialog>
  );
}
