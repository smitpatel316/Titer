// Method-Comparison Agreement Panel: Lin's CCC, Bland-Altman LoA & Proportional Bias (Roadmap S2-13).
import { useMemo, useState } from "react";
import { computeMethodAgreement, type CccGrade } from "../stats/column/method-agreement";

const GRADE_META: Record<CccGrade, { label: string; cls: string }> = {
  "almost-perfect": { label: "Almost perfect (CCC >= 0.99)", cls: "bg-accent/15 text-accent" },
  substantial: { label: "Substantial (CCC >= 0.95)", cls: "bg-accent/10 text-accent" },
  moderate: { label: "Moderate (CCC >= 0.90)", cls: "bg-control text-primary" },
  poor: { label: "Poor (CCC < 0.90)", cls: "bg-support-red/15 text-support-red" },
};

function parseList(raw: string): number[] {
  return raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number);
}

export function MethodAgreementPanel({
  initialReference = [10, 20, 30, 40, 50],
  initialCandidate = [10, 20, 30, 40, 50],
}: {
  initialReference?: readonly number[];
  initialCandidate?: readonly number[];
}) {
  const [refText, setRefText] = useState(initialReference.join(", "));
  const [candText, setCandText] = useState(initialCandidate.join(", "));

  const result = useMemo(
    () => computeMethodAgreement(parseList(refText), parseList(candText)),
    [refText, candText],
  );

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Method Agreement (CCC & Bland-Altman)</h2>
        {!("error" in result) && (
          <span
            data-testid="ma-grade"
            className={`rounded px-2 py-0.5 text-small-strong ${GRADE_META[result.grade].cls}`}
          >
            {GRADE_META[result.grade].label}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-small">
          <span className="text-secondary">Reference method</span>
          <textarea
            data-testid="ma-ref"
            rows={2}
            value={refText}
            onChange={(e) => setRefText(e.target.value)}
            className="rounded-md border border-separator bg-control p-2 font-mono text-small text-primary outline-none focus:ring-2 focus:ring-accent"
          />
        </label>
        <label className="flex flex-col gap-1 text-small">
          <span className="text-secondary">New / candidate method</span>
          <textarea
            data-testid="ma-cand"
            rows={2}
            value={candText}
            onChange={(e) => setCandText(e.target.value)}
            className="rounded-md border border-separator bg-control p-2 font-mono text-small text-primary outline-none focus:ring-2 focus:ring-accent"
          />
        </label>
      </div>

      {"error" in result ? (
        <div
          role="alert"
          data-testid="ma-error"
          className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red"
        >
          {result.error}
        </div>
      ) : (
        <>
          {result.proportionalBiasDetected && (
            <div
              role="alert"
              data-testid="ma-prop-warning"
              className="rounded-md border border-support-red/40 bg-support-red/10 p-2 text-small text-support-red"
            >
              Proportional bias detected (slope {result.propBiasSlope.toFixed(3)}, P ={" "}
              {result.propBiasPValue < 0.0001 ? "< 0.0001" : result.propBiasPValue.toFixed(4)}).
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 rounded-md border border-separator bg-control/50 p-2.5 text-small sm:grid-cols-4">
            <div>
              <div className="text-secondary">Lin&apos;s CCC</div>
              <div data-testid="ma-ccc" className="font-mono text-primary">
                {result.linsCcc.toFixed(4)}
              </div>
            </div>
            <div>
              <div className="text-secondary">Pearson r / Cb</div>
              <div className="font-mono text-primary">
                {result.pearsonR.toFixed(4)} / {result.biasCorrectionCb.toFixed(4)}
              </div>
            </div>
            <div>
              <div className="text-secondary">Bland-Altman Bias</div>
              <div data-testid="ma-bias" className="font-mono text-primary">
                {result.bias.toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-secondary">95% LoA</div>
              <div className="font-mono text-primary">
                [{result.loaLow.toFixed(2)}, {result.loaHigh.toFixed(2)}]
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
