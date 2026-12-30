// Henze–Zirkler Multivariate Normality Panel (Roadmap S2-339).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeHenzeZirklerNormality,
  parseHenzeZirklerText,
} from "../stats/column/henze-zirkler-normality";

const DEFAULT_HZ = "1.2 2.1\n1.5 2.4\n1.8 2.9\n2.1 3.0\n2.4 3.5\n1.9 2.7\n2.6 3.8\n1.4 2.0";

export function HenzeZirklerNormalityPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_HZ);
  const result = useMemo(() => {
    const p = parseHenzeZirklerText(raw);
    return p.ok ? computeHenzeZirklerNormality(p) : p;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Multivariate Rows (2–4 cols, ≥6 rows)</span>
        <textarea data-testid="hz-input" rows={4} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="hz-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hz-output">
            HZ={result.hzStat.toFixed(3)} · p={result.pValue.toFixed(3)}
          </div>
          {onCreateTable && <Button data-testid="hz-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
