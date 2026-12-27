// Cosinor Circadian Rhythmometry Panel (Roadmap S2-77).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { fitCosinor, parseCosinorPoints } from "../stats/xy/cosinor-rhythm";

// MESOR=10, A=5, Peak at t=6h with tiny balanced noise
const DEFAULT_POINTS = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22]
  .map((t, i) => `${t}, ${(10 + 5 * Math.cos((2 * Math.PI * (t - 6)) / 24) + (i % 2 === 0 ? 0.2 : -0.2)).toFixed(2)}`)
  .join("\n");

export function CosinorRhythmPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_POINTS);
  const [periodText, setPeriodText] = useState("24");
  const [alphaText, setAlphaText] = useState("0.05");

  const result = useMemo(() => {
    if (periodText.trim() === "") {
      return { ok: false as const, error: "Period is required." };
    }
    const parsed = parseCosinorPoints(dataText);
    if (!parsed.ok) return parsed;
    return fitCosinor({
      points: parsed.points,
      period: Number(periodText),
      alpha: Number(alphaText),
    });
  }, [dataText, periodText, alphaText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Cosinor Circadian Rhythmometry (MESOR, Amplitude, Acrophase)
        </h2>
        <div className="flex gap-2">
          <label className="flex items-center gap-1 text-secondary">
            <span>Period</span>
            <input
              data-testid="cos-period-input"
              value={periodText}
              onChange={(e) => setPeriodText(e.target.value)}
              className="w-16 rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
          <label className="flex items-center gap-1 text-secondary">
            <span>α</span>
            <select
              data-testid="cos-alpha-select"
              value={alphaText}
              onChange={(e) => setAlphaText(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            >
              <option value="0.05">0.05</option>
              <option value="0.01">0.01</option>
            </select>
          </label>
        </div>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Time, Value pairs (one per line)</span>
        <textarea
          data-testid="cos-data-input"
          rows={5}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="cos-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">MESOR</div>
              <div data-testid="cos-mesor" className="text-regular-strong text-primary">
                {result.mesor.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Amplitude</div>
              <div data-testid="cos-amp" className="text-regular-strong text-primary">
                {result.amplitude.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Peak Time</div>
              <div data-testid="cos-peak" className="text-regular-strong text-primary">
                {result.peakTime.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Zero-Amp p</div>
              <div data-testid="cos-p" className="text-regular-strong text-primary">
                {result.pRhythm < 1e-4 && result.pRhythm > 0
                  ? result.pRhythm.toExponential(2)
                  : result.pRhythm.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="cos-insert-btn"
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
