// Meta-Analysis Sensitivity & Influence Diagnostics Panel (Roadmap S2-5b).
import { useMemo, useState } from "react";
import type { MetaMethod, MetaStudy } from "../stats/column/meta-analysis";
import { computeMetaDiagnostics } from "../stats/column/meta-diagnostics";

const METHODS: { id: MetaMethod; label: string }[] = [
  { id: "fixed", label: "Fixed" },
  { id: "dl", label: "DL" },
  { id: "reml", label: "REML" },
];

export function MetaDiagnosticsPanel({
  studies,
  method: initialMethod = "reml",
}: {
  studies: readonly MetaStudy[];
  method?: MetaMethod;
}) {
  const [method, setMethod] = useState<MetaMethod>(initialMethod);
  const [sortByDelta, setSortByDelta] = useState(false);

  const result = useMemo(
    () => computeMetaDiagnostics(studies, method),
    [studies, method],
  );

  const rows = useMemo(() => {
    if ("error" in result) return [];
    const baujatByStudy = new Map(result.baujat.map((b) => [b.study, b]));
    const combined = result.leaveOneOut.map((r) => ({
      ...r,
      qContribution: baujatByStudy.get(r.omittedStudy)?.qContribution ?? 0,
    }));
    if (sortByDelta) {
      combined.sort((a, b) => Math.abs(b.deltaEstimate) - Math.abs(a.deltaEstimate));
    }
    return combined;
  }, [result, sortByDelta]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Meta-Analysis Diagnostics</h2>
        <div className="flex gap-1" role="tablist" aria-label="Estimator">
          {METHODS.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={method === m.id}
              data-testid={`meta-diag-method-${m.id}`}
              onClick={() => setMethod(m.id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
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

      {"error" in result ? (
        <div
          role="alert"
          data-testid="meta-diag-error"
          className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red"
        >
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 rounded-md border border-separator bg-control/50 p-2.5 text-small sm:grid-cols-4">
            <div>
              <div className="text-secondary">Pooled effect ({method.toUpperCase()})</div>
              <div data-testid="meta-diag-estimate" className="font-mono text-primary">
                {result.base.estimate.toFixed(3)}
              </div>
            </div>
            <div>
              <div className="text-secondary">I² heterogeneity</div>
              <div className="font-mono text-primary">{result.base.i2.toFixed(1)}%</div>
            </div>
            <div>
              <div className="text-secondary">Most influential</div>
              <div data-testid="meta-diag-influential" className="font-mono text-primary">
                {result.mostInfluentialStudy ?? "—"}
              </div>
            </div>
            <div>
              <div className="text-secondary">Rosenthal Fail-Safe N</div>
              <div data-testid="meta-diag-failsafe" className="font-mono text-primary">
                {result.failSafeN.rosenthalN} (bench {result.failSafeN.rosenthalThreshold})
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <label className="flex items-center gap-1.5 text-small text-secondary">
              <input
                type="checkbox"
                data-testid="meta-diag-sort"
                checked={sortByDelta}
                onChange={(e) => setSortByDelta(e.target.checked)}
              />
              Sort by |Δ estimate|
            </label>
          </div>

          <div className="overflow-x-auto rounded-md border border-separator">
            <table
              data-testid="meta-diag-table"
              className="w-full border-collapse text-left text-small"
            >
              <thead className="bg-control text-secondary">
                <tr>
                  <th className="px-2 py-1">Omitted study</th>
                  <th className="px-2 py-1">Estimate</th>
                  <th className="px-2 py-1">95% CI</th>
                  <th className="px-2 py-1">Δ Estimate</th>
                  <th className="px-2 py-1">I² (%)</th>
                  <th className="px-2 py-1">Baujat Q</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {rows.map((r) => (
                  <tr key={r.omittedStudy} className="border-t border-separator">
                    <td className="px-2 py-1 font-sans text-primary">{r.omittedStudy}</td>
                    <td className="px-2 py-1 text-primary">{r.estimate.toFixed(3)}</td>
                    <td className="px-2 py-1 text-secondary">
                      [{r.ciLow.toFixed(3)}, {r.ciHigh.toFixed(3)}]
                    </td>
                    <td className="px-2 py-1 text-primary">
                      {r.deltaEstimate >= 0 ? "+" : ""}
                      {r.deltaEstimate.toFixed(3)}
                    </td>
                    <td className="px-2 py-1 text-primary">{r.i2.toFixed(1)}</td>
                    <td className="px-2 py-1 text-primary">{r.qContribution.toFixed(2)}</td>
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
