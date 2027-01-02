import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHerfindahlHhi, parseHhiValuesText } from "../stats/column/herfindahl-hhi-conc";

export function HerfindahlHhiConcPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("420 280 150 90 60");

  const result = useMemo(() => {
    const p = parseHhiValuesText(raw);
    return p.ok ? computeHerfindahlHhi(p) : p;
  }, [raw]);

  return (
    <div data-testid="herfindahl-hhi-conc-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Non-negative shares or counts (K &gt;= 2)</span>
        <input aria-label="Entity shares or counts" data-testid="hhi-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="hhi-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hhi-output">
            K={String(result.entityCount)} · HHI={result.hhi10000.toFixed(1)} · H*={result.normalizedHStar.toFixed(4)} · Neff={result.effectiveEntities.toFixed(2)}
          </div>
          {onCreateTable && <Button data-testid="hhi-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
