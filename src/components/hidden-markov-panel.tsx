// 2-State Gaussian Hidden Markov Model (Viterbi) Panel (Roadmap S2-137).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  decodeGaussianHmm2,
  parseObservationSeries,
  parseStrictFinite,
} from "../stats/xy/hidden-markov-viterbi";

const DEFAULT_OBS =
  "0.1, -0.3, 0.2, 0.0, -0.2, 0.3, 5.1, 4.9, 5.3, 4.8, 5.2, 5.0, 0.2, -0.1, 0.0, 0.3";

export function HiddenMarkovPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [obsText, setObsText] = useState(DEFAULT_OBS);
  const [mu0, setMu0] = useState("0");
  const [sd0, setSd0] = useState("0.6");
  const [mu1, setMu1] = useState("5");
  const [sd1, setSd1] = useState("0.6");
  const [p00, setP00] = useState("0.9");
  const [p11, setP11] = useState("0.9");

  const result = useMemo(() => {
    const parsed = parseObservationSeries(obsText);
    if (!parsed.ok) return parsed;
    const nums = [mu0, sd0, mu1, sd1, p00, p11].map(parseStrictFinite);
    if (nums.some((v) => v === null)) {
      return { ok: false as const, error: "All HMM parameters must be finite numbers." };
    }
    const [vmu0, vsd0, vmu1, vsd1, vp00, vp11] = nums as number[];
    return decodeGaussianHmm2({
      observations: parsed.values,
      mu0: vmu0,
      sd0: vsd0,
      mu1: vmu1,
      sd1: vsd1,
      p00: vp00,
      p11: vp11,
    });
  }, [obsText, mu0, sd0, mu1, sd1, p00, p11]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          2-State Gaussian HMM (Viterbi Decoding)
        </h2>
        {result.ok && <span className="text-secondary">n = {result.n} steps</span>}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Observations (n ≥ 6)</span>
        <textarea
          data-testid="hmm-obs-input"
          rows={3}
          value={obsText}
          onChange={(e) => setObsText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      <div className="grid grid-cols-6 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>μ0</span>
          <input data-testid="hmm-mu0" value={mu0} onChange={(e) => setMu0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>σ0</span>
          <input data-testid="hmm-sd0" value={sd0} onChange={(e) => setSd0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>μ1</span>
          <input data-testid="hmm-mu1" value={mu1} onChange={(e) => setMu1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>σ1</span>
          <input data-testid="hmm-sd1" value={sd1} onChange={(e) => setSd1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>p00</span>
          <input data-testid="hmm-p00" value={p00} onChange={(e) => setP00(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>p11</span>
          <input data-testid="hmm-p11" value={p11} onChange={(e) => setP11(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="hmm-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">State 0 Count</div>
              <div data-testid="hmm-s0" className="text-regular-strong text-primary">
                {result.state0Count}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">State 1 Count</div>
              <div data-testid="hmm-s1" className="text-regular-strong text-primary">
                {result.state1Count}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Regime Switches</div>
              <div data-testid="hmm-sw" className="text-regular-strong text-primary">
                {result.switches}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Forward Log-Lik</div>
              <div data-testid="hmm-ll" className="text-regular-strong text-primary">
                {result.logLik.toFixed(2)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end">
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="hmm-insert-btn"
                onClick={() => onCreateTable(result.tableData)}
              >
                Insert Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
