// Discrete-Time Markov Chain Suite Panel (Roadmap S2-122).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  analyzeMarkovChain,
  parseStrictFinite,
  parseTransitionMatrix,
} from "../stats/multiple/markov-chain-suite";

const DEFAULT_MATRIX = ["0.7, 0.2, 0.1", "0.3, 0.4, 0.3", "0.2, 0.3, 0.5"].join("\n");

export function MarkovChainPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_MATRIX);
  const [stepsText, setStepsText] = useState("10");

  const result = useMemo(() => {
    const steps = parseStrictFinite(stepsText);
    if (steps === null) {
      return { ok: false as const, error: "Steps n must be a positive integer." };
    }
    const parsed = parseTransitionMatrix(text);
    if (!parsed.ok) return parsed;
    return analyzeMarkovChain(parsed.matrix, steps);
  }, [text, stepsText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Discrete-Time Markov Chain (Stationary &amp; MFPT)
        </h2>
        {result.ok && <span className="text-secondary">k = {result.k} states</span>}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <label className="col-span-2 flex flex-col gap-1 text-secondary">
          <span>Transition matrix P (rows sum to 1)</span>
          <textarea
            data-testid="mc-matrix-input"
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Steps (n)</span>
          <input
            data-testid="mc-steps"
            value={stepsText}
            onChange={(e) => setStepsText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="mc-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Stationary π</div>
              <div data-testid="mc-pi" className="text-regular-strong text-primary">
                [{result.stationary.map((v) => v.toFixed(3)).join(", ")}]
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Max Residual</div>
              <div data-testid="mc-res" className="text-regular-strong text-primary">
                {result.maxResidual.toExponential(1)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Return M_11</div>
              <div data-testid="mc-m11" className="text-regular-strong text-primary">
                {result.mfpt[0][0].toFixed(2)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              P^{result.steps}[1,1] = {result.pN[0][0].toFixed(4)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="mc-insert-btn"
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
