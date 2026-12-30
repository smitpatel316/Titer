// CLSI EP35 Sample Matrix Equivalence Panel (Roadmap S2-296).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp35SampleMatrixEq,
  parseEp35PairsText,
} from "../stats/xy/clsi-ep35-sample-matrix-eq";

const DEFAULT_EP35 = "101 100\n99 100\n100.5 100\n99.5 100\n100 100";

export function ClsiEp35SampleMatrixEqPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_EP35);
  const [allowStr, setAllowStr] = useState("5");

  const result = useMemo(() => {
    const parsed = parseEp35PairsText(raw);
    if (!parsed.ok) return parsed;
    const allow = allowStr.trim() ? Number(allowStr.trim()) : NaN;
    if (!Number.isFinite(allow)) {
      return { ok: false as const, error: "Allowable matrix bias % must be finite." };
    }
    return computeClsiEp35SampleMatrixEq({ pairs: parsed.pairs, allowablePct: allow });
  }, [raw, allowStr]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Allowable Matrix Bias (±%)</span>
        <input data-testid="ep35-allow" value={allowStr} onChange={(e) => setAllowStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
      </label>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Paired Data (≥ 5 rows: alternate, reference)</span>
        <textarea data-testid="ep35-input" rows={5} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ep35-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep35-output">
            Bias={result.meanBiasPct.toFixed(2)}% · {result.ciPass ? "EQUIVALENT" : "EXCEEDS"}
          </div>
          {onCreateTable && (
            <Button data-testid="ep35-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
