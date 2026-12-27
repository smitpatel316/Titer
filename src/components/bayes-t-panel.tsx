// Bayesian t-Test (JZS Cauchy Bayes Factor BF10 / BF01) Panel (Roadmap S2-37).
import { useMemo, useState } from "react";
import { runJzsBayesTTest, type BayesTDesign } from "../stats/column/bayes-t-suite";

function parseStrictList(raw: string): number[] | { error: string } {
  const tokens = raw.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
  const out: number[] = [];
  for (const tok of tokens) {
    const n = Number(tok);
    if (!Number.isFinite(n)) return { error: `Invalid numeric token "${tok}".` };
    out.push(n);
  }
  return out;
}

export function BayesTPanel() {
  const [design, setDesign] = useState<BayesTDesign>("two-sample");
  const [rScale, setRScale] = useState(String(Math.SQRT1_2.toFixed(4)));
  const [aText, setAText] = useState("10.2, 11.1, 10.8, 12.0, 11.5, 10.9, 11.8, 11.2");
  const [bText, setBText] = useState("8.1, 8.9, 8.4, 9.2, 8.7, 8.5, 9.0, 8.6");
  const [nullMean, setNullMean] = useState("10");
  const edited = aText !== "10.2, 11.1, 10.8, 12.0, 11.5, 10.9, 11.8, 11.2" || bText !== "8.1, 8.9, 8.4, 9.2, 8.7, 8.5, 9.0, 8.6" || nullMean !== "10";

  const result = useMemo(() => {
    const a = parseStrictList(aText);
    if ("error" in a) return a;
    if (design === "one-sample") {
      return runJzsBayesTTest({
        design,
        groupA: a,
        nullMean: Number(nullMean),
        rScale: Number(rScale),
      });
    }
    const b = parseStrictList(bText);
    if ("error" in b) return b;
    return runJzsBayesTTest({
      design,
      groupA: a,
      groupB: b,
      rScale: Number(rScale),
    });
  }, [design, rScale, aText, bText, nullMean]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Bayesian t-Test (JZS Cauchy BF₁₀ / BF₀₁)
        </h2>
        <div className="flex items-center gap-2">
          <select
            data-testid="bt-design"
            aria-label="Design"
            value={design}
            onChange={(e) => setDesign(e.target.value as BayesTDesign)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          >
            <option value="two-sample">Two-sample</option>
            <option value="paired">Paired</option>
            <option value="one-sample">One-sample</option>
          </select>
          <select
            data-testid="bt-prior"
            aria-label="Prior scale r"
            value={rScale}
            onChange={(e) => setRScale(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          >
            <option value={String(Math.SQRT1_2.toFixed(4))}>Medium (r = 0.707)</option>
            <option value="1">Wide (r = 1.000)</option>
            <option value="1.4142">Ultrawide (r = 1.414)</option>
          </select>
        </div>
      </div>

      {!edited && <p data-testid="bt-sample-note" className="text-secondary">{"Worked example data — edit the inputs to use your own data."}</p>}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Group A</span>
          <input data-testid="bt-a" value={aText} onChange={(e) => setAText(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
        </label>
        {design === "one-sample" ? (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Null mean (μ₀)</span>
            <input data-testid="bt-null" type="number" step="any" value={nullMean} onChange={(e) => setNullMean(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
          </label>
        ) : (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Group B</span>
            <input data-testid="bt-b" value={bText} onChange={(e) => setBText(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
          </label>
        )}
      </div>

      {"error" in result ? (
        <p role="alert" data-testid="bt-error" className="text-support-red">{result.error}</p>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">BF₁₀</div>
              <div data-testid="bt-bf10" className="text-regular-strong text-primary">
                {result.bf10 > 1000 ? result.bf10.toExponential(2) : result.bf10.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">BF₀₁</div>
              <div data-testid="bt-bf01" className="text-regular-strong text-primary">
                {result.bf01 > 1000 ? result.bf01.toExponential(2) : result.bf01.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Evidence grade</div>
              <div data-testid="bt-grade" className="text-regular-strong text-primary">
                {result.grade}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">P(H₁ | data, equal prior odds)</div>
              <div data-testid="bt-post" className="text-regular-strong text-primary">
                {(result.posteriorH1 * 100).toFixed(1)}%
              </div>
            </div>
          </div>
          <p data-testid="bt-summary" className="text-secondary">{result.summary}</p>
        </div>
      )}
    </section>
  );
}
