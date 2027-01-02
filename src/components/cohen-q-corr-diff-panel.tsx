import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCohenQCorrDiff, parseCohenQText } from "../stats/column/cohen-q-corr-diff";

export function CohenQCorrDiffPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("0.65 80 0.35 75");
  const [conf, setConf] = useState<"0.90" | "0.95" | "0.99">("0.95");

  const result = useMemo(() => {
    const p = parseCohenQText(raw);
    return p.ok ? computeCohenQCorrDiff({ ...p, confidenceLevel: conf }) : p;
  }, [raw, conf]);

  return (
    <div data-testid="cohen-q-corr-diff-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Independent correlations &amp; sizes: r1 n1 r2 n2</span>
        <input aria-label="Independent correlations and sample sizes" data-testid="cq-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Confidence level</span>
        <select aria-label="Confidence level" data-testid="cq-conf" value={conf} onChange={(e) => setConf(e.target.value as "0.90" | "0.95" | "0.99")} className="rounded border border-separator bg-control px-2 py-1 text-primary">
          <option value="0.90">90%</option>
          <option value="0.95">95%</option>
          <option value="0.99">99%</option>
        </select>
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="cq-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cq-output">
            q={result.cohenQ.toFixed(4)} · Z={result.zStat.toFixed(3)} · p={result.pValueTwoSided.toFixed(4)} · {result.magnitudeBand}
          </div>
          {onCreateTable && <Button data-testid="cq-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
