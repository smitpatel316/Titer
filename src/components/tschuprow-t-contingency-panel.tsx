import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTschuprowT, parseContingencyMatrixText } from "../stats/column/tschuprow-t-contingency";

const DEFAULT_TABLE = [
  "30 12 8",
  "10 28 22",
].join("\n");

export function TschuprowTContingencyPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState(DEFAULT_TABLE);

  const result = useMemo(() => {
    const p = parseContingencyMatrixText(raw);
    return p.ok ? computeTschuprowT(p) : p;
  }, [raw]);

  return (
    <div data-testid="tschuprow-t-contingency-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>R x C contingency counts (one row per line)</span>
        <textarea rows={4} aria-label="Contingency table counts" data-testid="ttc-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ttc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ttc-output">
            {String(result.rows)}x{String(result.cols)} · T={result.tschuprowT.toFixed(4)} · V={result.cramerV.toFixed(4)} · C*={result.sakodaCStar.toFixed(4)}
          </div>
          {onCreateTable && <Button data-testid="ttc-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
