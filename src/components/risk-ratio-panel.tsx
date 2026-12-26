// Interactive 2×2 Contingency Risk Ratio, Odds Ratio & Exact Fisher Panel (Roadmap S2-19).
import { useMemo, useState } from "react";
import { Input } from "../ui/controls";
import {
  computeContingencyRiskMetrics,
  type Contingency2x2,
} from "../stats/contingency/risk-ratios";

const fmtCi = (est: { value: number | null; ciLow: number | null; ciHigh: number | null }, d = 2) =>
  est.value === null
    ? "—"
    : est.ciLow !== null && est.ciHigh !== null
      ? `${est.value.toFixed(d)} [${est.ciLow.toFixed(d)}, ${est.ciHigh.toFixed(d)}]`
      : est.value.toFixed(d);

export function RiskRatioPanel({
  initialCounts = {
    exposedEvent: 40,
    exposedNoEvent: 60,
    unexposedEvent: 20,
    unexposedNoEvent: 80,
  },
}: {
  initialCounts?: Contingency2x2;
}) {
  const [a, setA] = useState(String(initialCounts.exposedEvent));
  const [b, setB] = useState(String(initialCounts.exposedNoEvent));
  const [c, setC] = useState(String(initialCounts.unexposedEvent));
  const [d, setD] = useState(String(initialCounts.unexposedNoEvent));
  const [cc, setCc] = useState(true);

  const result = useMemo(
    () =>
      computeContingencyRiskMetrics(
        {
          exposedEvent: Number(a),
          exposedNoEvent: Number(b),
          unexposedEvent: Number(c),
          unexposedNoEvent: Number(d),
        },
        { continuityCorrection: cc },
      ),
    [a, b, c, d, cc],
  );

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">2×2 Risk & Odds Ratios (Fisher Exact)</h2>
        <label className="flex items-center gap-1.5 text-small text-primary">
          <input
            type="checkbox"
            data-testid="rr-cc"
            checked={cc}
            onChange={(e) => setCc(e.target.checked)}
          />
          Haldane-Anscombe +0.5 on zero cell
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2 text-small sm:grid-cols-4">
        <label className="flex flex-col gap-1"><span className="text-secondary">Exposed + Event</span><Input type="number" data-testid="rr-a" value={a} onChange={(e) => setA(e.target.value)} /></label>
        <label className="flex flex-col gap-1"><span className="text-secondary">Exposed + No event</span><Input type="number" data-testid="rr-b" value={b} onChange={(e) => setB(e.target.value)} /></label>
        <label className="flex flex-col gap-1"><span className="text-secondary">Unexposed + Event</span><Input type="number" data-testid="rr-c" value={c} onChange={(e) => setC(e.target.value)} /></label>
        <label className="flex flex-col gap-1"><span className="text-secondary">Unexposed + No event</span><Input type="number" data-testid="rr-d" value={d} onChange={(e) => setD(e.target.value)} /></label>
      </div>

      {"error" in result ? (
        <div role="alert" data-testid="rr-error" className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red">
          {result.error}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 rounded-md border border-separator bg-control/50 p-2.5 text-small sm:grid-cols-4">
          <div>
            <div className="text-secondary">Relative Risk (95% CI)</div>
            <div data-testid="rr-rr" className="font-mono text-primary">{fmtCi(result.relativeRisk, 2)}</div>
          </div>
          <div>
            <div className="text-secondary">Odds Ratio (95% CI)</div>
            <div data-testid="rr-or" className="font-mono text-primary">{fmtCi(result.oddsRatio, 2)}</div>
          </div>
          <div>
            <div className="text-secondary">Fisher Exact P</div>
            <div data-testid="rr-fisher" className="font-mono text-primary">
              {result.fisherExactPValue < 0.0001 ? "< 0.0001" : result.fisherExactPValue.toFixed(4)}
            </div>
          </div>
          <div>
            <div className="text-secondary">{result.nnt.label}</div>
            <div className="font-mono text-primary">
              {result.nnt.value !== null ? result.nnt.value.toFixed(1) : "—"}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
