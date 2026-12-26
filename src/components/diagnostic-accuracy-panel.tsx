// Interactive Diagnostic 2×2 Test Accuracy & Bayes Post-Test Probability Panel (Roadmap S2-9).
import { useMemo, useState } from "react";
import { Input } from "../ui/controls";
import {
  computeDiagnosticAccuracy,
  type DiagnosticCounts,
} from "../stats/contingency/diagnostic-accuracy";

const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);

export function DiagnosticAccuracyPanel({
  initialCounts = { tp: 85, fn: 15, fp: 10, tn: 90 },
  initialPrevalence = 0.5,
}: {
  initialCounts?: DiagnosticCounts;
  initialPrevalence?: number;
}) {
  const [tp, setTp] = useState(String(initialCounts.tp));
  const [fn, setFn] = useState(String(initialCounts.fn));
  const [fp, setFp] = useState(String(initialCounts.fp));
  const [tn, setTn] = useState(String(initialCounts.tn));
  const [prevPct, setPrevPct] = useState(String(Math.round(initialPrevalence * 1000) / 10));

  const result = useMemo(
    () =>
      computeDiagnosticAccuracy(
        { tp: Number(tp), fp: Number(fp), fn: Number(fn), tn: Number(tn) },
        { prevalence: Number(prevPct) / 100 },
      ),
    [tp, fp, fn, tn, prevPct],
  );

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3">
      <h2 className="text-regular-strong text-primary">Diagnostic 2×2 Test Accuracy</h2>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-small">
        {[
          { id: "tp", label: "TP (True +)", val: tp, set: setTp },
          { id: "fn", label: "FN (False −)", val: fn, set: setFn },
          { id: "fp", label: "FP (False +)", val: fp, set: setFp },
          { id: "tn", label: "TN (True −)", val: tn, set: setTn },
        ].map((f) => (
          <label key={f.id} className="flex flex-col gap-1">
            <span className="text-secondary">{f.label}</span>
            <Input
              type="number"
              data-testid={`dx-${f.id}`}
              value={f.val}
              onChange={(e) => f.set(e.target.value)}
            />
          </label>
        ))}
      </div>

      <label className="flex flex-wrap items-center gap-3 text-small text-secondary">
        <span>Target prevalence (%)</span>
        <Input
          type="number"
          min="0.1"
          max="99"
          step="0.5"
          data-testid="dx-prevalence"
          className="w-24"
          value={prevPct}
          onChange={(e) => setPrevPct(e.target.value)}
        />
      </label>

      {"error" in result ? (
        <div
          role="alert"
          data-testid="dx-error"
          className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red"
        >
          {result.error}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 rounded-md border border-separator bg-control/50 p-2.5 text-small sm:grid-cols-4">
          <div>
            <div className="text-secondary">Sensitivity</div>
            <div data-testid="dx-sens" className="font-mono text-primary">
              {pct(result.sensitivity.value)}
            </div>
            <div className="font-mono text-[11px] text-secondary">
              [{pct(result.sensitivity.ciLow)}, {pct(result.sensitivity.ciHigh)}]
            </div>
          </div>
          <div>
            <div className="text-secondary">Specificity</div>
            <div data-testid="dx-spec" className="font-mono text-primary">
              {pct(result.specificity.value)}
            </div>
            <div className="font-mono text-[11px] text-secondary">
              [{pct(result.specificity.ciLow)}, {pct(result.specificity.ciHigh)}]
            </div>
          </div>
          <div>
            <div className="text-secondary">Youden&apos;s J</div>
            <div data-testid="dx-youden" className="font-mono text-primary">
              {result.youdenJ.toFixed(3)}
            </div>
          </div>
          <div>
            <div className="text-secondary">F1 score</div>
            <div className="font-mono text-primary">{result.f1Score.toFixed(3)}</div>
          </div>
          <div>
            <div className="text-secondary">Bayes PPV</div>
            <div data-testid="dx-ppv-adj" className="font-mono text-primary">
              {pct(result.adjustedPpv)}
            </div>
          </div>
          <div>
            <div className="text-secondary">Bayes NPV</div>
            <div data-testid="dx-npv-adj" className="font-mono text-primary">
              {pct(result.adjustedNpv)}
            </div>
          </div>
          <div>
            <div className="text-secondary">LR+</div>
            <div className="font-mono text-primary">
              {result.lrPositive.value !== null ? result.lrPositive.value.toFixed(2) : "—"}
            </div>
          </div>
          <div>
            <div className="text-secondary">LR−</div>
            <div className="font-mono text-primary">
              {result.lrNegative.value !== null ? result.lrNegative.value.toFixed(3) : "—"}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
