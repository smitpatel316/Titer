// Epps-Singleton ECF Two-Sample Test Panel (Roadmap S2-299).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeEppsSingletonEdf,
  parseEsGroupsText,
} from "../stats/column/epps-singleton-edf";

const DEFAULT_ES = "1 2 3 4 5 6 7 8\n10 11 12 13 14 15 16 17";

export function EppsSingletonEdfPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_ES);
  const result = useMemo(() => {
    const parsed = parseEsGroupsText(raw);
    return parsed.ok ? computeEppsSingletonEdf(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Two Groups (line 1 = Group X, line 2 = Group Y; ≥ 5 each)</span>
        <textarea data-testid="es-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="es-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="es-output">
            W2={result.w2.toFixed(2)} · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="es-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
