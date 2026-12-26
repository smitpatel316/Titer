// Meta-Analysis Sensitivity & Influence Diagnostics Panel (Roadmap S2-5b).
import { useEffect, useMemo, useRef, useState } from "react";
import type { MetaMethod, MetaStudy } from "../stats/column/meta-analysis";
import { computeMetaDiagnostics } from "../stats/column/meta-diagnostics";
import { SampleDataBanner, workbenchTextareaCls } from "./sample-data-banner";

// Sweep 176 A1/C1/C3: reachable from the workbench hub with no host
// data, so studies are editable paste-in text seeded from the props —
// or a labelled sample.
const SAMPLE_TEXT = [
  "Study A, 0.40, 0.12",
  "Study B, 0.42, 0.11",
  "Study C, 0.38, 0.13",
  "Study D, 0.41, 0.12",
  "Study E, 1.85, 0.10",
].join("\n");

const studiesToText = (studies: readonly MetaStudy[]): string =>
  studies.map((s) => `${s.name}, ${s.effect}, ${s.se}`).join("\n");

function parseStudiesText(text: string): { studies: MetaStudy[]; error: string | null } {
  const studies: MetaStudy[] = [];
  for (const line of text.split(/\n+/)) {
    const t = line.trim();
    if (!t) continue;
    const fields = t.split(",").map((f) => f.trim());
    const effect = Number(fields[fields.length - 2]);
    const se = Number(fields[fields.length - 1]);
    const name = fields.slice(0, -2).join(", ");
    if (!name || fields.length < 3 || !Number.isFinite(effect) || !Number.isFinite(se)) {
      return { studies: [], error: `Study line "${t}" is not "name, effect, standard error" with numeric effect/SE.` };
    }
    studies.push({ name, effect, se });
  }
  return { studies, error: null };
}

const METHODS: { id: MetaMethod; label: string }[] = [
  { id: "fixed", label: "Fixed" },
  { id: "dl", label: "DL" },
  { id: "reml", label: "REML" },
];

export function MetaDiagnosticsPanel({
  studies: studiesProp,
  method: initialMethod = "reml",
}: {
  studies?: readonly MetaStudy[];
  method?: MetaMethod;
}) {
  const isSample = studiesProp === undefined;
  const seedText = studiesProp ? studiesToText(studiesProp) : SAMPLE_TEXT;
  const [text, setText] = useState(seedText);
  const sampleUnedited = isSample && text === seedText;
  useEffect(() => {
    setText(seedText);
    // Content signature: an equivalent recreated prop must not clobber edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedText]);

  const [method, setMethod] = useState<MetaMethod>(initialMethod);
  const [sortByDelta, setSortByDelta] = useState(false);

  // Sweep 176 C16: follow a changed initial method from the host, but
  // never override the user's own tab choice on a plain re-render.
  const lastInitialMethod = useRef(initialMethod);
  useEffect(() => {
    if (lastInitialMethod.current !== initialMethod) {
      lastInitialMethod.current = initialMethod;
      setMethod(initialMethod);
    }
  }, [initialMethod]);

  const parsed = useMemo(() => parseStudiesText(text), [text]);
  const result = useMemo(
    () =>
      parsed.error
        ? { error: parsed.error }
        : computeMetaDiagnostics(parsed.studies, method),
    [parsed, method],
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

      {sampleUnedited && <SampleDataBanner testId="meta-diag-sample-banner" />}
      <label className="flex flex-col gap-1 text-small">
        <span className="text-secondary">Studies — one per line: name, effect, standard error</span>
        <textarea
          data-testid="meta-diag-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className={workbenchTextareaCls}
        />
      </label>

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
