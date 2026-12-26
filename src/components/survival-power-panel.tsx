// Survival Log-Rank Sample Size & Power Planner Panel (Roadmap S2-12).
import { useMemo, useState } from "react";
import { Input } from "../ui/controls";
import {
  computeSurvivalSampleSize,
  type SurvivalPowerMethod,
  type SurvivalSampleSizeInput,
} from "../stats/survival/survival-power";

export function SurvivalPowerPanel({
  initialInput,
}: {
  initialInput?: Partial<SurvivalSampleSizeInput>;
}) {
  const [method, setMethod] = useState<SurvivalPowerMethod>(
    initialInput?.method ?? "schoenfeld",
  );
  const [hr, setHr] = useState(String(initialInput?.hazardRatio ?? 0.5));
  const [alpha, setAlpha] = useState(String(initialInput?.alpha ?? 0.05));
  const [power, setPower] = useState(String(initialInput?.power ?? 0.8));
  const [ratio, setRatio] = useState(String(initialInput?.allocationRatio ?? 1));
  const [eventProb, setEventProb] = useState(String(initialInput?.eventProbability ?? 1));

  const result = useMemo(
    () =>
      computeSurvivalSampleSize({
        method,
        hazardRatio: Number(hr),
        alpha: Number(alpha),
        power: Number(power),
        allocationRatio: Number(ratio),
        eventProbability: Number(eventProb),
      }),
    [method, hr, alpha, power, ratio, eventProb],
  );

  const sensitivity = useMemo(() => {
    return [0.8, 0.85, 0.9].map((p) => ({
      power: p,
      res: computeSurvivalSampleSize({
        method,
        hazardRatio: Number(hr),
        alpha: Number(alpha),
        power: p,
        allocationRatio: Number(ratio),
        eventProbability: Number(eventProb),
      }),
    }));
  }, [method, hr, alpha, ratio, eventProb]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Survival Log-Rank Sample Size</h2>
        <div className="flex gap-1" role="tablist" aria-label="Formula">
          {(["schoenfeld", "freedman"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={method === m}
              data-testid={`sp-method-${m}`}
              onClick={() => setMethod(m)}
              className={`rounded px-2.5 py-1 text-small-strong capitalize ${
                method === m
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-small sm:grid-cols-5">
        <label className="flex flex-col gap-1">
          <span className="text-secondary">Hazard ratio (HR)</span>
          <Input type="number" step="0.05" data-testid="sp-hr" value={hr} onChange={(e) => setHr(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-secondary">Two-sided α</span>
          <Input type="number" step="0.01" data-testid="sp-alpha" value={alpha} onChange={(e) => setAlpha(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-secondary">Power</span>
          <Input type="number" step="0.05" data-testid="sp-power" value={power} onChange={(e) => setPower(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-secondary">Allocation (r)</span>
          <Input type="number" step="0.5" data-testid="sp-ratio" value={ratio} onChange={(e) => setRatio(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-secondary">Event prob.</span>
          <Input type="number" step="0.1" data-testid="sp-event-prob" value={eventProb} onChange={(e) => setEventProb(e.target.value)} />
        </label>
      </div>

      {"error" in result ? (
        <div
          role="alert"
          data-testid="sp-error"
          className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red"
        >
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 rounded-md border border-separator bg-control/50 p-2.5 text-small sm:grid-cols-4">
            <div>
              <div className="text-secondary">Required events (D)</div>
              <div data-testid="sp-events" className="font-mono text-primary">{result.requiredEvents}</div>
            </div>
            <div>
              <div className="text-secondary">Control (n)</div>
              <div className="font-mono text-primary">{result.nControl}</div>
            </div>
            <div>
              <div className="text-secondary">Treatment (n)</div>
              <div className="font-mono text-primary">{result.nTreatment}</div>
            </div>
            <div>
              <div className="text-secondary">Total N</div>
              <div data-testid="sp-total" className="font-mono text-primary">{result.nTotal}</div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-small">
            {sensitivity.map((s) =>
              "error" in s.res ? null : (
                <span key={s.power} className="rounded bg-control px-2 py-0.5 font-mono text-secondary">
                  {Math.round(s.power * 100)}% power → D={s.res.requiredEvents}, N={s.res.nTotal}
                </span>
              ),
            )}
          </div>
        </>
      )}
    </section>
  );
}
