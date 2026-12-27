// Harrell's C-Index Panel (Roadmap S2-106).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHarrellCIndex, parseConcordanceRows } from "../stats/survival/harrell-c-index";

const DEFAULT_DATA = [
  "time, event, risk",
  "4, 1, 2.8",
  "7, 1, 2.2",
  "9, 1, 1.5",
  "12, 0, 1.9",
  "15, 1, 1.1",
  "18, 1, 0.7",
  "22, 0, 0.9",
  "25, 1, -0.2",
  "30, 1, -0.6",
  "34, 0, -1.1",
].join("\n");

export function HarrellCIndexPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);

  const result = useMemo(() => {
    const parsed = parseConcordanceRows(text);
    if (!parsed.ok) return parsed;
    return computeHarrellCIndex(parsed.rows);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Harrell&apos;s C-Index &amp; Somers&apos; Dxy (Censored Survival)
        </h2>
        {result.ok && (
          <span className="text-secondary">
            {result.comparablePairs} comparable pairs ({result.events} events)
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Rows: time, event (1=event, 0=censored), risk score</span>
        <textarea
          data-testid="hci-data-input"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="hci-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">C-Index</div>
              <div data-testid="hci-c" className="text-regular-strong text-primary">
                {result.cIndex.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Somers&apos; Dxy</div>
              <div data-testid="hci-dxy" className="text-regular-strong text-primary">
                {result.somersDxy.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">95% CI (JK)</div>
              <div data-testid="hci-ci" className="text-regular-strong text-primary">
                [{result.ciLow.toFixed(2)}, {result.ciHigh.toFixed(2)}]
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p-value vs 0.5</div>
              <div data-testid="hci-p" className="text-regular-strong text-primary">
                {result.pValue < 1e-4 && result.pValue > 0
                  ? result.pValue.toExponential(1)
                  : result.pValue.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              Concordant: {result.concordantPairs} · Discordant: {result.discordantPairs} · Tied:{" "}
              {result.tiedPairs}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="hci-insert-btn"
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
