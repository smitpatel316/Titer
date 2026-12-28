// 1D Kalman Filter & RTS Smoother Panel (Roadmap S2-121).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  parseSeries,
  parseStrictFinite,
  runKalmanFilterSmoother,
} from "../stats/xy/kalman-filter-smoother";

const DEFAULT_SERIES =
  "10.8, 10.1, 11.4, 10.9, 12.2, 11.8, 12.9, 12.4, 13.5, 13.1, 14.0, 13.7, 14.8, 14.4, 15.2";

export function KalmanFilterPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_SERIES);
  const [qText, setQText] = useState("0.25");
  const [rText, setRText] = useState("1.0");

  const result = useMemo(() => {
    const q = parseStrictFinite(qText);
    const r = parseStrictFinite(rText);
    if (q === null || r === null) {
      return { ok: false as const, error: "Q and R must be finite numbers > 0." };
    }
    const parsed = parseSeries(text);
    if (!parsed.ok) return parsed;
    return runKalmanFilterSmoother(parsed.values, q, r);
  }, [text, qText, rText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          1D Kalman Filter &amp; RTS Smoother
        </h2>
        {result.ok && <span className="text-secondary">n = {result.n}</span>}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <label className="col-span-2 flex flex-col gap-1 text-secondary">
          <span>Observations (n ≥ 5)</span>
          <textarea
            data-testid="kf-data-input"
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-secondary">
            <span>Process var (Q)</span>
            <input
              data-testid="kf-q"
              value={qText}
              onChange={(e) => setQText(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
          <label className="flex flex-col gap-1 text-secondary">
            <span>Obs var (R)</span>
            <input
              data-testid="kf-r"
              value={rText}
              onChange={(e) => setRText(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
        </div>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="kf-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Steady Gain (K)</div>
              <div data-testid="kf-gain" className="text-regular-strong text-primary">
                {result.steadyStateGain.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Mean P_smooth</div>
              <div data-testid="kf-psmooth" className="text-regular-strong text-primary">
                {result.meanPSmooth.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Mean P_filt</div>
              <div data-testid="kf-pfilt" className="text-regular-strong text-primary">
                {result.meanPFilt.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Cond. Log-Lik (t ≥ 2)</div>
              <div data-testid="kf-ll" className="text-regular-strong text-primary">
                {result.logLik.toFixed(2)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              RMSE filt = {result.rmseFilt.toFixed(3)} · RMSE smooth = {result.rmseSmooth.toFixed(3)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="kf-insert-btn"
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
