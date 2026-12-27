// Exact Binomial & Poisson Confidence Intervals Panel (Roadmap S2-66).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computePoissonExactCi,
  computeProportionCis,
  parseStrictFinite,
} from "../stats/contingency/exact-ci-suite";

export function ExactCiPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"binom" | "pois">("binom");

  // Binomial tab
  const [successes, setSuccesses] = useState("0");
  const [trials, setTrials] = useState("100");
  const [bAlpha, setBAlpha] = useState("0.05");

  // Poisson tab
  const [events, setEvents] = useState("0");
  const [exposure, setExposure] = useState("100");
  const [multiplier, setMultiplier] = useState("1000");
  const [pAlpha, setPAlpha] = useState("0.05");

  const binomRes = useMemo(() => {
    const k = parseStrictFinite(successes);
    const n = parseStrictFinite(trials);
    const a = parseStrictFinite(bAlpha);
    if (k === null || n === null || a === null) {
      return { ok: false as const, error: "Successes, trials, and α must be valid numbers." };
    }
    return computeProportionCis({ successes: k, trials: n, alpha: a });
  }, [successes, trials, bAlpha]);

  const poisRes = useMemo(() => {
    const k = parseStrictFinite(events);
    const t = parseStrictFinite(exposure);
    const m = parseStrictFinite(multiplier);
    const a = parseStrictFinite(pAlpha);
    if (k === null || t === null || m === null || a === null) {
      return { ok: false as const, error: "Events, exposure, multiplier, and α must be valid numbers." };
    }
    return computePoissonExactCi({ events: k, exposure: t, multiplier: m, alpha: a });
  }, [events, exposure, multiplier, pAlpha]);

  const active = tab === "binom" ? binomRes : poisRes;

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <p className="text-secondary">Worked example prefilled — replace with your data before creating a table.</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Exact Binomial &amp; Poisson Confidence Intervals
        </h2>
        <div className="flex gap-1" role="tablist" aria-label="Exact CI mode">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "binom"}
            data-testid="eci-tab-binom"
            onClick={() => setTab("binom")}
            className={`rounded px-2.5 py-1 text-small-strong ${
              tab === "binom"
                ? "bg-accent text-on-accent"
                : "bg-control text-secondary hover:text-primary"
            }`}
          >
            Binomial (CP / Wilson)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "pois"}
            data-testid="eci-tab-pois"
            onClick={() => setTab("pois")}
            className={`rounded px-2.5 py-1 text-small-strong ${
              tab === "pois"
                ? "bg-accent text-on-accent"
                : "bg-control text-secondary hover:text-primary"
            }`}
          >
            Poisson (Garwood)
          </button>
        </div>
      </div>

      {tab === "binom" ? (
        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-0.5 text-secondary">
            <span>Successes (k)</span>
            <input
              data-testid="eci-successes"
              value={successes}
              onChange={(e) => setSuccesses(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-secondary">
            <span>Trials (n)</span>
            <input
              data-testid="eci-trials"
              value={trials}
              onChange={(e) => setTrials(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-secondary">
            <span>α</span>
            <input
              data-testid="eci-b-alpha"
              value={bAlpha}
              onChange={(e) => setBAlpha(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className="flex flex-col gap-0.5 text-secondary">
            <span>Events (k)</span>
            <input
              data-testid="eci-events"
              value={events}
              onChange={(e) => setEvents(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-secondary">
            <span>Exposure (T)</span>
            <input
              data-testid="eci-exposure"
              value={exposure}
              onChange={(e) => setExposure(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-secondary">
            <span>Multiplier</span>
            <input
              data-testid="eci-mult"
              value={multiplier}
              onChange={(e) => setMultiplier(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-secondary">
            <span>α</span>
            <input
              data-testid="eci-p-alpha"
              value={pAlpha}
              onChange={(e) => setPAlpha(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
        </div>
      )}

      {!active.ok ? (
        <div role="alert" data-testid="eci-error" className="rounded bg-control p-2 text-support-red">
          {active.error}
        </div>
      ) : (
        <>
          {tab === "binom" && binomRes.ok ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Proportion (p̂)</div>
                <div data-testid="eci-phat" className="text-regular-strong text-primary">
                  {binomRes.pHat.toFixed(4)}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">CP Exact Upper</div>
                <div data-testid="eci-cp-high" className="text-regular-strong text-primary">
                  {binomRes.clopperPearson.high.toFixed(4)}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Wilson Upper</div>
                <div data-testid="eci-wilson-high" className="text-regular-strong text-primary">
                  {binomRes.wilson.high.toFixed(4)}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Rule of Three</div>
                <div className="text-regular-strong text-primary">
                  {binomRes.ruleOfThreeUpper !== null ? binomRes.ruleOfThreeUpper.toFixed(4) : "—"}
                </div>
              </div>
            </div>
          ) : poisRes.ok ? (
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Rate (per {poisRes.multiplier})</div>
                <div data-testid="eci-pois-rate" className="text-regular-strong text-primary">
                  {poisRes.rate.toFixed(2)}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Garwood Rate Upper</div>
                <div data-testid="eci-garwood-high" className="text-regular-strong text-primary">
                  {poisRes.garwoodRate.high.toFixed(2)}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Garwood Count Upper</div>
                <div className="text-regular-strong text-primary">
                  {poisRes.garwoodCount.high.toFixed(3)}
                </div>
              </div>
            </div>
          ) : null}

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="eci-insert-btn"
              onClick={() => onCreateTable?.(active.tableData)}
            >
              Insert Table
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
