// Interactive Outlier Detection Suite Panel: Grubbs, Tukey IQR & Modified Z (Roadmap S2-17).
import { useMemo, useState } from "react";
import { detectOutliers, type OutlierMethod } from "../stats/column/outlier-suite";
import { invalidTokensMessage, parseStrictNumberList } from "../lib/strict-numeric-list";

const METHODS: { id: OutlierMethod; label: string }[] = [
  { id: "grubbs", label: "Grubbs" },
  { id: "tukey", label: "Tukey IQR" },
  { id: "modified-z", label: "Modified Z" },
];

export function OutlierSuitePanel({
  initialValues = [10, 10.2, 9.8, 10.1, 9.9, 50],
}: {
  initialValues?: readonly number[];
}) {
  const [method, setMethod] = useState<OutlierMethod>("grubbs");
  const [text, setText] = useState(initialValues.join(", "));

  // Sweep 176 C4: invalid tokens are named, never silently dropped.
  const parsed = useMemo(() => parseStrictNumberList(text), [text]);
  const inputError = invalidTokensMessage(parsed.invalid, "Values");
  const result = useMemo(
    () =>
      inputError
        ? { error: inputError }
        : detectOutliers(parsed.values, { method }),
    [inputError, parsed, method],
  );

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Outlier Detection Suite</h2>
        <div className="flex gap-1" role="tablist" aria-label="Outlier method">
          {METHODS.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={method === m.id}
              data-testid={`os-method-${m.id}`}
              onClick={() => setMethod(m.id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                method === m.id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <label className="flex flex-col gap-1 text-small">
        <span className="text-secondary">Values (comma or newline separated)</span>
        <textarea
          rows={2}
          data-testid="os-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded-md border border-separator bg-control p-2 font-mono text-small text-primary outline-none focus:ring-2 focus:ring-accent"
        />
      </label>

      {"error" in result ? (
        <div role="alert" data-testid="os-error" className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-small">
            <span
              data-testid="os-count"
              className={`rounded px-2 py-0.5 text-small-strong ${
                result.outlierCount > 0
                  ? "bg-support-red/15 text-support-red"
                  : "bg-accent/15 text-accent"
              }`}
            >
              {result.outlierCount} outlier{result.outlierCount === 1 ? "" : "s"} flagged
            </span>
            <span className="font-mono text-secondary">{result.thresholdLabel}</span>
          </div>

          <div className="overflow-x-auto rounded-md border border-separator">
            <table className="w-full border-collapse text-left text-small">
              <thead className="bg-control text-secondary">
                <tr>
                  <th className="px-2 py-1">Subset</th>
                  <th className="px-2 py-1">n</th>
                  <th className="px-2 py-1">Mean</th>
                  <th className="px-2 py-1">SD</th>
                  <th className="px-2 py-1">Median</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                <tr className="border-t border-separator">
                  <td className="px-2 py-1 font-sans text-primary">All values</td>
                  <td className="px-2 py-1 text-primary">{result.before.n}</td>
                  <td data-testid="os-before-mean" className="px-2 py-1 text-primary">{result.before.mean.toFixed(2)}</td>
                  <td className="px-2 py-1 text-primary">{result.before.sd.toFixed(2)}</td>
                  <td className="px-2 py-1 text-primary">{result.before.median.toFixed(2)}</td>
                </tr>
                {result.after && (
                  <tr className="border-t border-separator">
                    <td className="px-2 py-1 font-sans text-primary">After removing outliers</td>
                    <td className="px-2 py-1 text-primary">{result.after.n}</td>
                    <td data-testid="os-after-mean" className="px-2 py-1 text-primary">{result.after.mean.toFixed(2)}</td>
                    <td className="px-2 py-1 text-primary">{result.after.sd.toFixed(2)}</td>
                    <td className="px-2 py-1 text-primary">{result.after.median.toFixed(2)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
