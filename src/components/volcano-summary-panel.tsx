// Multiple-Testing Correction & Volcano Hit Classifier Panel (Roadmap S2-10).
import { useMemo, useState } from "react";
import { Button, Input } from "../ui/controls";
import {
  classifyVolcanoHits,
  type PAdjustMethod,
  type VolcanoClassifiedRow,
  type VolcanoFeatureInput,
} from "../stats/column/multiple-testing";

const METHODS: { id: PAdjustMethod; label: string }[] = [
  { id: "bh", label: "BH (FDR)" },
  { id: "by", label: "BY (FDR)" },
  { id: "holm", label: "Holm" },
  { id: "bonferroni", label: "Bonferroni" },
  { id: "sidak", label: "Sidak" },
];

const HIT_BADGE = {
  up: "bg-accent/15 text-accent",
  down: "bg-support-red/15 text-support-red",
  ns: "bg-control text-secondary",
} as const;

export function VolcanoSummaryPanel({
  inputs,
  onExportHits,
}: {
  inputs: readonly VolcanoFeatureInput[];
  onExportHits?: (hits: VolcanoClassifiedRow[]) => void;
}) {
  const [method, setMethod] = useState<PAdjustMethod>("bh");
  const [alphaText, setAlphaText] = useState("0.05");
  const [fcText, setFcText] = useState("1.0");
  const [sigOnly, setSigOnly] = useState(false);

  const result = useMemo(
    () =>
      classifyVolcanoHits(inputs, {
        method,
        alpha: Number(alphaText),
        fcThreshold: Number(fcText),
      }),
    [inputs, method, alphaText, fcText],
  );

  const displayedRows = useMemo(() => {
    if ("error" in result) return [];
    return sigOnly ? result.rows.filter((r) => r.hitClass !== "ns") : result.rows;
  }, [result, sigOnly]);

  const sigRows = useMemo(
    () => ("error" in result ? [] : result.rows.filter((r) => r.hitClass !== "ns")),
    [result],
  );

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Multiple-Testing & Volcano Hits</h2>
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Correction method">
          {METHODS.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={method === m.id}
              data-testid={`mt-method-${m.id}`}
              onClick={() => setMethod(m.id)}
              className={`rounded px-2 py-1 text-small-strong ${
                method === m.id
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-small">
        <label className="flex items-center gap-2 text-secondary">
          <span>α (FDR/FWER)</span>
          <Input
            type="number"
            step="0.01"
            data-testid="mt-alpha"
            className="w-20"
            value={alphaText}
            onChange={(e) => setAlphaText(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-2 text-secondary">
          <span>|log2FC| ≥</span>
          <Input
            type="number"
            step="0.25"
            min="0"
            data-testid="mt-fc"
            className="w-20"
            value={fcText}
            onChange={(e) => setFcText(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-1.5 text-primary">
          <input
            type="checkbox"
            data-testid="mt-sig-only"
            checked={sigOnly}
            onChange={(e) => setSigOnly(e.target.checked)}
          />
          Significant only
        </label>
        {onExportHits && (
          <Button
            variant="accent"
            size="small"
            data-testid="mt-export"
            disabled={sigRows.length === 0}
            onClick={() => onExportHits(sigRows)}
          >
            {`Export Significant Hits (${sigRows.length})`}
          </Button>
        )}
      </div>

      {"error" in result ? (
        <div
          role="alert"
          data-testid="mt-error"
          className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red"
        >
          {result.error}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-3 text-small">
            <span data-testid="mt-up" className="rounded bg-accent/15 px-2 py-0.5 text-small-strong text-accent">
              Up: {result.upCount}
            </span>
            <span data-testid="mt-down" className="rounded bg-support-red/15 px-2 py-0.5 text-small-strong text-support-red">
              Down: {result.downCount}
            </span>
            <span data-testid="mt-ns" className="rounded bg-control px-2 py-0.5 text-small-strong text-secondary">
              NS: {result.nsCount}
            </span>
          </div>

          <div className="overflow-x-auto rounded-md border border-separator">
            <table data-testid="mt-table" className="w-full border-collapse text-left text-small">
              <thead className="bg-control text-secondary">
                <tr>
                  <th className="px-2 py-1">Feature</th>
                  <th className="px-2 py-1">log2FC</th>
                  <th className="px-2 py-1">P-value</th>
                  <th className="px-2 py-1">Adjusted P</th>
                  <th className="px-2 py-1">Class</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {displayedRows.map((r) => (
                  <tr key={r.feature} className="border-t border-separator">
                    <td className="px-2 py-1 font-sans text-primary">{r.feature}</td>
                    <td className="px-2 py-1 text-primary">{r.log2Fc.toFixed(2)}</td>
                    <td className="px-2 py-1 text-secondary">{r.pValue.toExponential(2)}</td>
                    <td className="px-2 py-1 text-primary">{r.adjustedP.toExponential(2)}</td>
                    <td className="px-2 py-1 font-sans">
                      <span className={`inline-block rounded px-1.5 py-0.5 text-small-strong uppercase ${HIT_BADGE[r.hitClass]}`}>
                        {r.hitClass}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
