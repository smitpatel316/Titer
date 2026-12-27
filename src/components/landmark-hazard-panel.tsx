// Landmark Conditional Survival & Nelson-Aalen Hazard Panel (Roadmap S2-87).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  analyzeLandmarkHazard,
  parseStrictFinite,
  parseSurvivalEvents,
} from "../stats/survival/landmark-hazard-suite";

const DEFAULT_CSV = [
  "time, event",
  "2, 1", "4, 0", "6, 1", "8, 1", "10, 0",
  "12, 1", "15, 0", "18, 1", "22, 0", "25, 0",
].join("\n");

export function LandmarkHazardPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_CSV);
  const [t1Text, setT1Text] = useState("6");
  const [t2Text, setT2Text] = useState("18");

  const result = useMemo(() => {
    const t1 = parseStrictFinite(t1Text);
    const t2 = parseStrictFinite(t2Text);
    if (t1 === null || t2 === null) {
      return { ok: false as const, error: "Landmark t₁ and target t₂ must be valid numbers." };
    }
    const parsed = parseSurvivalEvents(dataText);
    if (!parsed.ok) return parsed;
    return analyzeLandmarkHazard({ obs: parsed.obs, landmarkT1: t1, targetT2: t2 });
  }, [dataText, t1Text, t2Text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Landmark Survival &amp; Nelson–Aalen Cumulative Hazard
        </h2>
        <div className="flex gap-2">
          <label className="flex items-center gap-1 text-secondary">
            <span>t₁</span>
            <input data-testid="lh-t1-input" value={t1Text} onChange={(e) => setT1Text(e.target.value)} className="w-16 rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
          <label className="flex items-center gap-1 text-secondary">
            <span>t₂</span>
            <input data-testid="lh-t2-input" value={t2Text} onChange={(e) => setT2Text(e.target.value)} className="w-16 rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        </div>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Time, Event (1=event, 0=censored)</span>
        <textarea
          data-testid="lh-data-input"
          rows={5}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="lh-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">S(t₂ | T &gt; t₁)</div>
              <div data-testid="lh-cond" className="text-regular-strong text-primary">
                {(result.conditionalSurvival * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Nelson–Aalen H(t₂)</div>
              <div data-testid="lh-na" className="text-regular-strong text-primary">
                {result.nelsonAalenT2.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Exp. Rate λ̂</div>
              <div data-testid="lh-rate" className="text-regular-strong text-primary">
                {result.expRate.toFixed(5)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Exp. Median</div>
              <div data-testid="lh-median" className="text-regular-strong text-primary">
                {result.expMedian.toFixed(2)}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="lh-insert-btn"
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
