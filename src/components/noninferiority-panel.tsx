// Additive Equivalence (TOST) & Non-Inferiority Panel (Roadmap S2-20).
import { useMemo, useState } from "react";
import {
  runNonInferiorityTost,
  type NonInferiorityDirection,
  type TostDesign,
  type TostMode,
} from "../stats/column/noninferiority-tost";

function parseList(raw: string): number[] {
  return raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number);
}

export function NonInferiorityPanel() {
  const [design, setDesign] = useState<TostDesign>("two-sample-welch");
  const [mode, setMode] = useState<TostMode>("equivalence");
  const [direction, setDirection] = useState<NonInferiorityDirection>("higher-is-better");
  const [testText, setTestText] = useState("10.1, 9.8, 10.2, 9.9, 10.0, 10.1");
  const [refText, setRefText] = useState("10.0, 10.2, 9.9, 10.1, 9.8, 10.0");
  const [nullValue, setNullValue] = useState("10");
  const [marginLow, setMarginLow] = useState("-1.0");
  const [marginHigh, setMarginHigh] = useState("1.0");
  const [alpha, setAlpha] = useState("0.05");

  const result = useMemo(
    () =>
      runNonInferiorityTost({
        design,
        mode,
        direction,
        testValues: parseList(testText),
        referenceValues: design === "one-sample" ? undefined : parseList(refText),
        nullValue: Number(nullValue),
        marginLow: Number(marginLow),
        marginHigh: Number(marginHigh),
        alpha: Number(alpha),
      }),
    [design, mode, direction, testText, refText, nullValue, marginLow, marginHigh, alpha],
  );

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Equivalence (TOST) &amp; Non-Inferiority
        </h2>
        {"error" in result ? (
          <span
            data-testid="ni-badge"
            className="rounded bg-support-red/15 px-2 py-0.5 text-small-strong text-support-red"
          >
            Invalid input
          </span>
        ) : (
          <span
            data-testid="ni-badge"
            className={`rounded px-2 py-0.5 text-small-strong ${
              result.passed
                ? "bg-accent/15 text-accent"
                : "bg-support-red/15 text-support-red"
            }`}
          >
            {result.passed
              ? mode === "equivalence"
                ? "Equivalent (Pass)"
                : "Non-Inferior (Pass)"
              : mode === "equivalence"
                ? "Not Equivalent (Fail)"
                : "Not Non-Inferior (Fail)"}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Test mode">
          {(["equivalence", "noninferiority"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              data-testid={`ni-mode-${m}`}
              onClick={() => setMode(m)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                mode === m
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {m === "equivalence" ? "Equivalence (TOST)" : "Non-Inferiority"}
            </button>
          ))}
        </div>

        <select
          data-testid="ni-design"
          aria-label="Study design"
          value={design}
          onChange={(e) => setDesign(e.target.value as TostDesign)}
          className="h-7 rounded-md border border-separator bg-control px-2 text-small text-primary"
        >
          <option value="two-sample-welch">Two-sample (Welch)</option>
          <option value="two-sample-student">Two-sample (Student)</option>
          <option value="paired">Paired</option>
          <option value="one-sample">One-sample</option>
        </select>

        {mode === "noninferiority" && (
          <select
            data-testid="ni-direction"
            aria-label="Direction"
            value={direction}
            onChange={(e) => setDirection(e.target.value as NonInferiorityDirection)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-small text-primary"
          >
            <option value="higher-is-better">Higher is better</option>
            <option value="lower-is-better">Lower is better</option>
          </select>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 text-small sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Test values</span>
          <input
            data-testid="ni-test-input"
            value={testText}
            onChange={(e) => setTestText(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
        {design === "one-sample" ? (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Null reference value</span>
            <input
              data-testid="ni-null-input"
              type="number"
              step="any"
              value={nullValue}
              onChange={(e) => setNullValue(e.target.value)}
              className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
            />
          </label>
        ) : (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Reference values</span>
            <input
              data-testid="ni-ref-input"
              value={refText}
              onChange={(e) => setRefText(e.target.value)}
              className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
            />
          </label>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 text-small">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Lower margin (ΔL)</span>
          <input
            data-testid="ni-margin-low"
            type="number"
            step="any"
            value={marginLow}
            onChange={(e) => setMarginLow(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Upper margin (ΔU)</span>
          <input
            data-testid="ni-margin-high"
            type="number"
            step="any"
            value={marginHigh}
            onChange={(e) => setMarginHigh(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Alpha (α)</span>
          <input
            data-testid="ni-alpha"
            type="number"
            step="0.01"
            value={alpha}
            onChange={(e) => setAlpha(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
      </div>

      {"error" in result ? (
        <p data-testid="ni-error" className="text-small text-support-red">
          {result.error}
        </p>
      ) : (
        <div className="flex flex-col gap-2 text-small">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Difference</div>
              <div data-testid="ni-diff" className="text-regular-strong text-primary">
                {result.diff.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">{Math.round(result.ciLevel * 100)}% CI</div>
              <div data-testid="ni-ci" className="text-regular-strong text-primary">
                [{result.ciLow.toFixed(3)}, {result.ciHigh.toFixed(3)}]
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p_TOST</div>
              <div data-testid="ni-pval" className="text-regular-strong text-primary">
                {result.pTost < 0.0001 ? "< 0.0001" : result.pTost.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">df / SE</div>
              <div className="text-regular-strong text-primary">
                {result.df.toFixed(1)} / {result.se.toFixed(3)}
              </div>
            </div>
          </div>
          <p data-testid="ni-summary" className="text-secondary">
            {result.summary}
          </p>
        </div>
      )}
    </section>
  );
}
