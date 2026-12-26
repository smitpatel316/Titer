// Normality & Variance-Homogeneity Assumptions Diagnostics Panel (Roadmap S2-28).
import { useMemo, useState } from "react";
import { runAssumptionDiagnostics } from "../stats/column/assumption-diagnostics";

function parseStrictList(raw: string): number[] | { error: string } {
  const tokens = raw.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
  const out: number[] = [];
  for (const tok of tokens) {
    // A9: decimal only; Number() would silently accept 0x10 / 0b101.
    if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(tok)) {
      return { error: `Invalid numeric token "${tok}".` };
    }
    const num = Number(tok);
    if (!Number.isFinite(num)) {
      return { error: `Invalid numeric token "${tok}".` };
    }
    out.push(num);
  }
  return out;
}

function fmtP(p: number): string {
  // A8: never print a tiny p-value as exactly 0.0000.
  return p < 0.0001 ? "< 0.0001" : p.toFixed(4);
}

const BADGE_LABEL = {
  "parametric-pooled": "Parametric (Pooled)",
  "parametric-welch": "Parametric (Welch)",
  nonparametric: "Nonparametric",
} as const;

export function AssumptionDiagnosticsPanel() {
  const [groupAText, setGroupAText] = useState("10.1, 9.8, 10.3, 10.0, 9.9, 10.2, 10.4, 9.7");
  const [groupBText, setGroupBText] = useState("12.2, 11.9, 12.1, 12.4, 12.0, 11.8, 12.3, 12.1");

  const result = useMemo(() => {
    const a = parseStrictList(groupAText);
    if ("error" in a) return { error: `Group A: ${a.error}` };
    const b = parseStrictList(groupBText);
    if ("error" in b) return { error: `Group B: ${b.error}` };
    return runAssumptionDiagnostics([
      { name: "Group A", values: a },
      { name: "Group B", values: b },
    ]);
  }, [groupAText, groupBText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Assumptions Diagnostics (Normality &amp; Equal Variance)
        </h2>
        {"error" in result ? (
          <span
            data-testid="ad-badge"
            className="rounded bg-support-red/15 px-2 py-0.5 text-small-strong text-support-red"
          >
            Invalid input
          </span>
        ) : (
          <span
            data-testid="ad-badge"
            className={`rounded px-2 py-0.5 text-small-strong ${
              result.recommendation === "parametric-pooled"
                ? "bg-accent/15 text-accent"
                : "bg-control text-primary"
            }`}
          >
            {BADGE_LABEL[result.recommendation]}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Group A values</span>
          <textarea
            data-testid="ad-group-a"
            rows={2}
            value={groupAText}
            onChange={(e) => setGroupAText(e.target.value)}
            className="rounded-md border border-separator bg-control p-2 font-mono text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Group B values</span>
          <textarea
            data-testid="ad-group-b"
            rows={2}
            value={groupBText}
            onChange={(e) => setGroupBText(e.target.value)}
            className="rounded-md border border-separator bg-control p-2 font-mono text-primary"
          />
        </label>
      </div>

      {"error" in result ? (
        <p data-testid="ad-error" role="alert" className="text-support-red">
          {result.error}
        </p>
      ) : (
        <>
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-separator text-secondary">
                <th scope="col" className="py-1">Group</th>
                <th scope="col" className="py-1">n</th>
                <th scope="col" className="py-1">Skew</th>
                <th scope="col" className="py-1">JB p</th>
                <th scope="col" className="py-1">K² p</th>
                <th scope="col" className="py-1">Status</th>
              </tr>
            </thead>
            <tbody>
              {result.groups.map((g) => (
                <tr key={g.name} className="border-b border-separator/50">
                  <td className="py-1 text-primary">{g.name}</td>
                  <td className="py-1">{g.n}</td>
                  <td className="py-1">{g.skewness.toFixed(2)}</td>
                  <td className="py-1">{fmtP(g.jarqueBeraP)}</td>
                  <td className="py-1">{g.dagostinoP !== null ? fmtP(g.dagostinoP) : "—"}</td>
                  <td className={g.normalPassed ? "py-1 text-accent" : "py-1 text-support-red"}>
                    {g.sd === 0 ? "Constant" : g.normalPassed ? "Pass" : "Flag"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Levene (mean) p</div>
              <div data-testid="ad-levene-p" className="text-regular-strong text-primary">
                {fmtP(result.levene.pValue)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Brown-Forsythe p</div>
              <div data-testid="ad-bf-p" className="text-regular-strong text-primary">
                {fmtP(result.brownForsythe.pValue)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Bartlett p</div>
              <div data-testid="ad-bartlett-p" className="text-regular-strong text-primary">
                {result.bartlett ? fmtP(result.bartlett.pValue) : "—"}
              </div>
            </div>
          </div>

          <p data-testid="ad-summary" className="text-secondary">
            {result.summary}
          </p>
        </>
      )}
    </section>
  );
}
