import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMengDepCorr, parseMengDepCorrText } from "../stats/column/meng-dep-corr";

export function MengDepCorrPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("0.68 0.48 0.55 100");
  const [conf, setConf] = useState<"0.90" | "0.95" | "0.99">("0.95");

  const result = useMemo(() => {
    const p = parseMengDepCorrText(raw);
    return p.ok ? computeMengDepCorr({ ...p, confidenceLevel: conf }) : p;
  }, [raw, conf]);

  return (
    <div data-testid="meng-dep-corr-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Overlapping correlations &amp; sample size: r_yx1 r_yx2 r_x1x2 n</span>
        <input aria-label="Overlapping correlations and sample size" data-testid="mdc-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Confidence level</span>
        <select aria-label="Confidence level" data-testid="mdc-conf" value={conf} onChange={(e) => setConf(e.target.value as "0.90" | "0.95" | "0.99")} className="rounded border border-separator bg-control px-2 py-1 text-primary">
          <option value="0.90">90%</option>
          <option value="0.95">95%</option>
          <option value="0.99">99%</option>
        </select>
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="mdc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mdc-output">
            n={String(result.n)} · dZ={result.deltaZ.toFixed(4)} · Z={result.zStat.toFixed(3)} · p={result.pValueTwoSided.toFixed(4)}
          </div>
          {onCreateTable && <Button data-testid="mdc-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
