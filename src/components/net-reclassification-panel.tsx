// Net Reclassification Improvement (NRI) & IDI Panel (Roadmap S2-93).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  analyzeNetReclassification,
  parseReclassRows,
  parseStrictFinite,
} from "../stats/contingency/net-reclassification-idi";

const DEFAULT_CSV = [
  "y, pOld, pNew",
  "0, 0.25, 0.10", "0, 0.30, 0.12", "0, 0.28, 0.15", "0, 0.22, 0.08", "0, 0.35, 0.18",
  "0, 0.40, 0.19", "1, 0.18, 0.45", "1, 0.15, 0.52", "1, 0.19, 0.48", "1, 0.12, 0.38",
  "1, 0.25, 0.60", "1, 0.30, 0.68",
].join("\n");

export function NetReclassificationPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_CSV);
  const [cutoffText, setCutoffText] = useState("0.20");

  const result = useMemo(() => {
    const cutoff = parseStrictFinite(cutoffText);
    if (cutoff === null) {
      return { ok: false as const, error: "Risk cutoff is required (strictly between 0 and 1)." };
    }
    const parsed = parseReclassRows(dataText);
    if (!parsed.ok) return parsed;
    return analyzeNetReclassification({ rows: parsed.rows, cutoff });
  }, [dataText, cutoffText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Net Reclassification (NRI) &amp; Integrated Discrimination (IDI)
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>Cutoff</span>
          <input
            data-testid="nri-cutoff-input"
            value={cutoffText}
            onChange={(e) => setCutoffText(e.target.value)}
            className="w-16 rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Outcome y (0/1), Old Prob, New Prob</span>
        <textarea
          data-testid="nri-data-input"
          rows={5}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="nri-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Cont. NRI</div>
              <div data-testid="nri-cont" className="text-regular-strong text-primary">
                {result.nriCont.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Cat. NRI</div>
              <div data-testid="nri-cat" className="text-regular-strong text-primary">
                {result.nriCat.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">IDI</div>
              <div data-testid="nri-idi" className="text-regular-strong text-primary">
                {result.idi.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">IDI p-value</div>
              <div data-testid="nri-idi-p" className="text-regular-strong text-primary">
                {result.pIdi < 1e-4 && result.pIdi > 0
                  ? result.pIdi.toExponential(2)
                  : result.pIdi.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="nri-insert-btn"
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
