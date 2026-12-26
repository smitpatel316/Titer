// Batch FCS Gating Summary Table & Export dialog (Roadmap D4-1c).
import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button, Input } from "../ui/controls";
import type { TableData } from "../store/types";
import type { BatchGateSample } from "./batch-gate";
import {
  buildFilteredBatchGateReport,
  type BatchGateReport,
} from "./batch-gate-report";
import { parseStrictNumber } from "../lib/strict-numeric-list";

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
  // Sweep 176 C15: samples are identified by position, not name —
  // duplicate tube names must not toggle (or exclude) together.
  const [excluded, setExcluded] = useState<Set<number>>(() => new Set());
  const [minEventsInput, setMinEventsInput] = useState<string>(String(initialMinEvents));

  // Reset per open / sample set (sweep 176 C15/C16): exclusions and
  // the QC threshold never carry into the next batch.
  const samplesSignature = samples
    .map((s) => `${s.sampleName}\u0000${s.group ?? ""}\u0000${s.totalEvents}`)
    .join("\u0001");
  const appliedSignatureRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      appliedSignatureRef.current = null;
      return;
    }
    if (appliedSignatureRef.current === samplesSignature) return;
    appliedSignatureRef.current = samplesSignature;
    setExcluded(new Set());
    setMinEventsInput(String(initialMinEvents));
    // initialMinEvents is read at reset time only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, samplesSignature]);

  // Blank/invalid/negative min-events is an error, never a silent 0
  // that removes the low-event QC warnings (sweep 176 C15).
  const minEventsParsed = parseStrictNumber(minEventsInput);
  const minEventsError =
    minEventsParsed === null || minEventsParsed < 0
      ? "Min events QC is required — enter a non-negative number (blank does not mean 0)."
      : null;
  const minEvents = minEventsError ? 0 : minEventsParsed!;

  const includedSamples = useMemo(
    () => samples.filter((_, i) => !excluded.has(i)),
    [samples, excluded],
  );
  const report = useMemo(
    () => buildFilteredBatchGateReport(includedSamples, { minEvents }),
    [includedSamples, minEvents],
  );

  const toggleSample = (index: number) => {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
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
          disabled={includedSamples.length === 0 || minEventsError !== null}
          onClick={() => onCreateTable(report.summary.table, report)}
        >
          {`Create Summary Table (${includedSamples.length} tube${includedSamples.length === 1 ? "" : "s"})`}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-small">
          <span data-testid="flow-batch-counts" className="text-secondary">
            {includedSamples.length} included, {samples.length - includedSamples.length} excluded ({samples.length} total)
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
              {samples.map((s, i) => {
                const included = !excluded.has(i);
                const low = !Number.isFinite(s.totalEvents) || s.totalEvents < minEvents;
                const duplicateName = samples.some((o, j) => j !== i && o.sampleName === s.sampleName);
                return (
                  <tr key={i} className="border-t border-separator">
                    <td className="px-2 py-1.5">
                      <input
                        type="checkbox"
                        aria-label={`Include ${s.sampleName}`}
                        data-testid={`flow-batch-check-${s.sampleName}${duplicateName ? `-${i}` : ""}`}
                        checked={included}
                        onChange={() => toggleSample(i)}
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

        {minEventsError && (
          <p
            role="alert"
            data-testid="flow-batch-min-events-error"
            className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red"
          >
            {minEventsError}
          </p>
        )}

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
