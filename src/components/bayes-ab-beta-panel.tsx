// Bayesian Beta-Binomial A/B & Evidence Panel (Roadmap S2-86).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  analyzeBayesAbBeta,
  parseStrictFinite,
} from "../stats/contingency/bayes-ab-beta-suite";

export function BayesAbBetaPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [kAText, setKAText] = useState("10");
  const [nAText, setNAText] = useState("30");
  const [kBText, setKBText] = useState("20");
  const [nBText, setNBText] = useState("30");
  const [a0Text, setA0Text] = useState("1");
  const [b0Text, setB0Text] = useState("1");

  const result = useMemo(() => {
    const kA = parseStrictFinite(kAText);
    const nA = parseStrictFinite(nAText);
    const kB = parseStrictFinite(kBText);
    const nB = parseStrictFinite(nBText);
    const alpha0 = parseStrictFinite(a0Text);
    const beta0 = parseStrictFinite(b0Text);
    if (kA === null || nA === null || kB === null || nB === null || alpha0 === null || beta0 === null) {
      return { ok: false as const, error: "All count and prior inputs must be valid numbers." };
    }
    return analyzeBayesAbBeta({ kA, nA, kB, nB, alpha0, beta0 });
  }, [kAText, nAText, kBText, nBText, a0Text, b0Text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <h2 className="text-regular-strong text-primary">
        Bayesian Beta–Binomial A/B &amp; Evidence Test
      </h2>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
        <label className="flex flex-col gap-0.5 text-secondary">
          <span>Events A (kA)</span>
          <input data-testid="bab-ka-input" value={kAText} onChange={(e) => setKAText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
        <label className="flex flex-col gap-0.5 text-secondary">
          <span>Total A (nA)</span>
          <input data-testid="bab-na-input" value={nAText} onChange={(e) => setNAText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
        <label className="flex flex-col gap-0.5 text-secondary">
          <span>Events B (kB)</span>
          <input data-testid="bab-kb-input" value={kBText} onChange={(e) => setKBText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
        <label className="flex flex-col gap-0.5 text-secondary">
          <span>Total B (nB)</span>
          <input data-testid="bab-nb-input" value={nBText} onChange={(e) => setNBText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
        <label className="flex flex-col gap-0.5 text-secondary">
          <span>Prior α₀</span>
          <input data-testid="bab-a0-input" value={a0Text} onChange={(e) => setA0Text(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
        <label className="flex flex-col gap-0.5 text-secondary">
          <span>Prior β₀</span>
          <input data-testid="bab-b0-input" value={b0Text} onChange={(e) => setB0Text(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="bab-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">P(pB &gt; pA)</div>
              <div data-testid="bab-prob" className="text-regular-strong text-primary">
                {(result.probBGtA * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Bayes Factor BF₁₀</div>
              <div data-testid="bab-bf10" className="text-regular-strong text-primary">
                {result.bf10.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Expected Loss (B)</div>
              <div data-testid="bab-loss-b" className="text-regular-strong text-primary">
                {(result.expectedLossB * 100).toFixed(3)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">95% CrI (B − A)</div>
              <div data-testid="bab-cri" className="text-regular-strong text-primary">
                [{(result.diffCiLow * 100).toFixed(1)}%, {(result.diffCiHigh * 100).toFixed(1)}%]
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="bab-insert-btn"
              onClick={() => onCreateTable?.(result.tableData)}
            >
              Insert Table
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
