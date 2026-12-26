// Optimal ROC Cutoff & Paired DeLong AUC Comparison Panel (Roadmap S2-22).
import { useMemo, useState } from "react";
import {
  analyzeRocCutoffs,
  comparePairedRocCurves,
  type CutoffCriterion,
} from "../stats/column/roc-cutoff";

function parseList(raw: string): number[] {
  return raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number);
}

function fmt(v: number | null, digits = 3): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return v.toFixed(digits);
}

export function RocCutoffPanel() {
  const [labelsText, setLabelsText] = useState("1, 1, 1, 1, 1, 0, 0, 0, 0, 0");
  const [scoresAText, setScoresAText] = useState("9.2, 8.1, 7.5, 6.8, 5.9, 4.2, 3.8, 3.1, 2.5, 1.9");
  const [scoresBText, setScoresBText] = useState("7.0, 6.2, 4.5, 5.8, 4.0, 5.1, 4.8, 3.9, 4.2, 3.0");
  const [criterion, setCriterion] = useState<CutoffCriterion>("youden");
  const [target, setTarget] = useState("0.9");
  const [prevalence, setPrevalence] = useState("0.5");

  const labels = useMemo(
    () => labelsText.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean),
    [labelsText],
  );
  const scoresA = useMemo(() => parseList(scoresAText), [scoresAText]);
  const scoresB = useMemo(() => parseList(scoresBText), [scoresBText]);

  const cutoff = useMemo(() => {
    if (labels.length !== scoresA.length) {
      return { error: `Labels (${labels.length}) and Model A scores (${scoresA.length}) must match.` };
    }
    const pairs = labels.map((label, i) => ({ label, score: scoresA[i]! }));
    return analyzeRocCutoffs(pairs, "1", {
      criterion,
      targetValue: Number(target),
      prevalence: Number(prevalence),
    });
  }, [labels, scoresA, criterion, target, prevalence]);

  const delong = useMemo(
    () => comparePairedRocCurves(labels, scoresA, scoresB, "1"),
    [labels, scoresA, scoresB],
  );

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          ROC Optimal Cutoff &amp; Paired DeLong Comparison
        </h2>
        {"error" in cutoff ? (
          <span
            data-testid="roc-cutoff-badge"
            className="rounded bg-support-red/15 px-2 py-0.5 text-small-strong text-support-red"
          >
            Invalid input
          </span>
        ) : (
          <span
            data-testid="roc-cutoff-badge"
            className="rounded bg-accent/15 px-2 py-0.5 text-small-strong text-accent"
          >
            AUC {cutoff.auc.toFixed(3)}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 text-small sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Truth labels (1 / 0)</span>
          <input
            data-testid="roc-labels"
            value={labelsText}
            onChange={(e) => setLabelsText(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Model A scores</span>
          <input
            data-testid="roc-scores-a"
            value={scoresAText}
            onChange={(e) => setScoresAText(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Model B scores</span>
          <input
            data-testid="roc-scores-b"
            value={scoresBText}
            onChange={(e) => setScoresBText(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-small">
        <select
          data-testid="roc-criterion"
          aria-label="Cutoff criterion"
          value={criterion}
          onChange={(e) => setCriterion(e.target.value as CutoffCriterion)}
          className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
        >
          <option value="youden">Youden&apos;s J</option>
          <option value="closest-top-left">Closest to (0, 1)</option>
          <option value="target-sensitivity">Target sensitivity</option>
          <option value="target-specificity">Target specificity</option>
        </select>
        {(criterion === "target-sensitivity" || criterion === "target-specificity") && (
          <label className="flex items-center gap-1 text-secondary">
            <span>Target</span>
            <input
              data-testid="roc-target"
              type="number"
              step="0.05"
              min="0"
              max="1"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="h-7 w-16 rounded-md border border-separator bg-control px-2 text-primary"
            />
          </label>
        )}
        <label className="flex items-center gap-1 text-secondary">
          <span>Prevalence</span>
          <input
            data-testid="roc-prevalence"
            type="number"
            step="0.05"
            min="0.01"
            max="0.99"
            value={prevalence}
            onChange={(e) => setPrevalence(e.target.value)}
            className="h-7 w-16 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
      </div>

      {"error" in cutoff ? (
        <p data-testid="roc-error" className="text-small text-support-red">
          {cutoff.error}
        </p>
      ) : (
        <>
        <div className="grid grid-cols-2 gap-2 text-small sm:grid-cols-4">
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Cutoff</div>
            <div data-testid="roc-selected-cutoff" className="text-regular-strong text-primary">
              ≥ {cutoff.selected.threshold.toFixed(2)}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Sens / Spec</div>
            <div data-testid="roc-sens-spec" className="text-regular-strong text-primary">
              {fmt(cutoff.selected.sensitivity)} / {fmt(cutoff.selected.specificity)}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">PPV / NPV</div>
            <div data-testid="roc-ppv-npv" className="text-regular-strong text-primary">
              {fmt(cutoff.selected.ppv)} / {fmt(cutoff.selected.npv)}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Youden J / Acc</div>
            <div className="text-regular-strong text-primary">
              {fmt(cutoff.selected.youden)} / {fmt(cutoff.selected.accuracy)}
            </div>
          </div>
        </div>
        {cutoff.targetMet === false && (
          <p data-testid="roc-target-unmet" className="text-small text-support-red">
            Target not met by any cutoff — showing the closest achievable.
          </p>
        )}
        </>
      )}

      {!("error" in delong) && (
        <div
          data-testid="roc-delong"
          className="rounded border border-separator/70 bg-control/60 px-2.5 py-1.5 text-small text-secondary"
        >
          Paired DeLong: ΔAUC = <strong className="text-primary">{delong.deltaAuc.toFixed(3)}</strong>{" "}
          (A {delong.aucA.toFixed(3)} vs B {delong.aucB.toFixed(3)}), 95% CI [
          {delong.ciLow.toFixed(3)}, {delong.ciHigh.toFixed(3)}], z ={" "}
          {Number.isFinite(delong.z) ? delong.z.toFixed(2) : delong.z > 0 ? "∞" : "-∞"}, p ={" "}
          {delong.pValue < 0.0001 ? "< 0.0001" : delong.pValue.toFixed(4)}
        </div>
      )}
    </section>
  );
}
