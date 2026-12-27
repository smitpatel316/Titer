// Bivariate Granger Causality Panel (Roadmap S2-112).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  parseGrangerRows,
  parseStrictFinite,
  runGrangerCausality,
} from "../stats/xy/granger-causality-suite";

function buildDefaultSeries(): string {
  let s = 123 >>> 0;
  const rng = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  };
  const rows = ["x, y"];
  let x = 0;
  let y = 0;
  for (let t = 0; t < 24; t++) {
    const xNext = 0.4 * x + rng() * 1.2;
    const yNext = 0.75 * x + 0.2 * y + rng() * 0.4;
    x = xNext;
    y = yNext;
    rows.push(`${x.toFixed(3)}, ${y.toFixed(3)}`);
  }
  return rows.join("\n");
}

const DEFAULT_DATA = buildDefaultSeries();

export function GrangerCausalityPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);
  const [lagText, setLagText] = useState("1");

  const result = useMemo(() => {
    const lag = parseStrictFinite(lagText);
    if (lag === null) {
      return { ok: false as const, error: "Lag order must be an integer between 1 and 4." };
    }
    const parsed = parseGrangerRows(text);
    if (!parsed.ok) return parsed;
    return runGrangerCausality(parsed.x, parsed.y, lag);
  }, [text, lagText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Granger Causality F-Test (Bivariate VAR)
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>Lag (1–4)</span>
          <input
            data-testid="gc-lag-input"
            value={lagText}
            onChange={(e) => setLagText(e.target.value)}
            className="w-14 rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Time-ordered rows: x, y</span>
        <textarea
          data-testid="gc-data-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="gc-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">F (X → Y)</div>
              <div data-testid="gc-f-xy" className="text-regular-strong text-primary">
                {Number.isFinite(result.xToY.fStat) ? result.xToY.fStat.toFixed(2) : "Inf"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p (X → Y)</div>
              <div data-testid="gc-p-xy" className="text-regular-strong text-primary">
                {result.xToY.pValue < 1e-4 && result.xToY.pValue > 0
                  ? result.xToY.pValue.toExponential(1)
                  : result.xToY.pValue.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p (Y → X)</div>
              <div data-testid="gc-p-yx" className="text-regular-strong text-primary">
                {result.yToX.pValue.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Verdict</div>
              <div data-testid="gc-verdict" className="text-regular-strong text-primary">
                {result.verdict}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              n = {result.n} · lag = {result.lag} · df = ({result.xToY.df1}, {result.xToY.df2})
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="gc-insert-btn"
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
