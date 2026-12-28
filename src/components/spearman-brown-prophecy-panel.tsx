// Spearman-Brown Prophecy Panel (Roadmap S2-208).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSpearmanBrownProphecy, parseStrictFinite } from "../stats/column/spearman-brown-prophecy";

export function SpearmanBrownProphecyPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [r1, setR1] = useState("0.7");
  const [k, setK] = useState("3");
  const [target, setTarget] = useState("0.9");
  const [rxy, setRxy] = useState("0.55");
  const result = useMemo(() => {
    const a = parseStrictFinite(r1); const b = parseStrictFinite(k);
    const t = parseStrictFinite(target); const r = parseStrictFinite(rxy);
    return a === null || b === null || t === null || r === null
      ? { ok: false as const, error: "All reliability inputs must be finite." }
      : computeSpearmanBrownProphecy({ r1: a, kFactor: b, targetR: t, rxyObs: r });
  }, [r1, k, target, rxy]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary"><span>Base r₁ / Factor k</span><div className="flex gap-1"><input data-testid="sb-r1" value={r1} onChange={(e) => setR1(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /><input value={k} onChange={(e) => setK(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /></div></label>
        <label className="flex flex-col gap-1 text-secondary"><span>Target r / Obs r_xy</span><div className="flex gap-1"><input value={target} onChange={(e) => setTarget(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /><input value={rxy} onChange={(e) => setRxy(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /></div></label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="sb-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sb-output">
            r_k={result.rPredicted.toFixed(3)} | k_req={result.requiredK.toFixed(2)} | r_true={Math.min(1, result.rTrueAtten).toFixed(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="sb-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}