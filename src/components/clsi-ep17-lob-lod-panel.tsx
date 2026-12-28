// CLSI EP17-A2 Limit of Blank (LoB) & Limit of Detection (LoD) Panel (Roadmap S2-149).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp17LobLod,
  parseBlankSeries,
  parseLowSamplesText,
} from "../stats/column/clsi-ep17-lob-lod";

const DEFAULT_BLANKS = "0.10, 0.12, 0.08, 0.11, 0.09, 0.13, 0.10, 0.11, 0.09, 0.12, 0.10, 0.14";
const DEFAULT_LOWS = [
  "Low1, 0.32", "Low1, 0.35", "Low1, 0.31", "Low1, 0.34",
  "Low2, 0.45", "Low2, 0.48", "Low2, 0.44", "Low2, 0.47",
].join("\n");

export function ClsiEp17LobLodPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [blankText, setBlankText] = useState(DEFAULT_BLANKS);
  const [lowText, setLowText] = useState(DEFAULT_LOWS);

  const result = useMemo(() => {
    const b = parseBlankSeries(blankText);
    if (!b.ok) return b;
    const l = parseLowSamplesText(lowText);
    if (!l.ok) return l;
    return computeClsiEp17LobLod({ blankValues: b.values, lowSamples: l.rows });
  }, [blankText, lowText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          CLSI EP17-A2 Detection Limits (LoB & LoD)
        </h2>
        {result.ok && (
          <span className="text-secondary">
            {result.nBlank} blanks · {result.nLowSamples} low samples (df = {result.dfLow})
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Blank measurements (≥ 10, comma/space)</span>
          <textarea data-testid="ep17-blanks" rows={4} value={blankText} onChange={(e) => setBlankText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Low samples (label, value; ≥ 3 reps/sample)</span>
          <textarea data-testid="ep17-lows" rows={4} value={lowText} onChange={(e) => setLowText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="ep17-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">LoB (Param.)</div>
              <div data-testid="ep17-lob-p" className="text-regular-strong text-primary">
                {result.lobParametric.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">LoD (Param.)</div>
              <div data-testid="ep17-lod-p" className="text-regular-strong text-primary">
                {result.lodParametric.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">LoB (Nonparam.)</div>
              <div className="text-regular-strong text-primary">
                {result.lobNonparametric.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">LoD (Nonparam.)</div>
              <div data-testid="ep17-lod-np" className="text-regular-strong text-primary">
                {result.lodNonparametric.toFixed(3)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end">
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="ep17-insert-btn"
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
