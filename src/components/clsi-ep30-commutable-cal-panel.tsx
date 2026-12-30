// CLSI EP30-A Commutable Calibrator Bias Panel (Roadmap S2-318).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp30CommutableCal,
  parseStrictFinite,
} from "../stats/column/clsi-ep30-commutable-cal";

export function ClsiEp30CommutableCalPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [target, setTarget] = useState("100");
  const [measured, setMeasured] = useState("101.2");
  const [pred, setPred] = useState("100.5");
  const [uCal, setUCal] = useState("0.4");
  const [allow, setAllow] = useState("2.0");

  const result = useMemo(() => {
    const t = parseStrictFinite(target);
    const m = parseStrictFinite(measured);
    const p = parseStrictFinite(pred);
    const u = parseStrictFinite(uCal);
    const a = parseStrictFinite(allow);
    if (t === null || m === null || p === null || u === null || a === null) {
      return { ok: false as const, error: "All calibrator inputs must be finite numbers." };
    }
    return computeClsiEp30CommutableCal({
      calTarget: t,
      calMeasured: m,
      predFromPatients: p,
      uCal: u,
      allowableBias: a,
    });
  }, [target, measured, pred, uCal, allow]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Calibrator Target</span>
          <input value={target} onChange={(e) => setTarget(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Calibrator Measured</span>
          <input value={measured} onChange={(e) => setMeasured(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Patient-Regressed Pred</span>
          <input value={pred} onChange={(e) => setPred(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>uCal (std uncert.)</span>
          <input value={uCal} onChange={(e) => setUCal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Allowable Matrix Bias</span>
        <input data-testid="ep30-allow" value={allow} onChange={(e) => setAllow(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ep30-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep30-output">
            Bias={result.matrixBias.toFixed(2)} · {result.verdict}
          </div>
          {onCreateTable && (
            <Button data-testid="ep30-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
