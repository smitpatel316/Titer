// Rosner ESD & Dixon Q Outlier Panel (Roadmap S2-182).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDixonQ, computeRosnerEsd, parseValuesListText } from "../stats/column/grubb-dixon-rosner";

export function GrubbDixonRosnerPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"rosner-esd" | "dixon-q">("rosner-esd");
  const [text, setText] = useState("10, 11, 10.5, 10.2, 10.8, 10.4, 9.9, 10.1, 25.0");
  const result = useMemo(() => {
    const p = parseValuesListText(text);
    if (!p.ok) return p;
    return tab === "rosner-esd" ? computeRosnerEsd({ values: p.values, maxOutliers: 2 }) : computeDixonQ({ values: p.values });
  }, [text, tab]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="flex gap-1" role="tablist" aria-label="Outlier tests">
        {([["rosner-esd", "Rosner ESD"], ["dixon-q", "Dixon Q"]] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`out-tab-${id}`} onClick={() => setTab(id)}
            className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
        ))}
      </div>
      <label className="flex flex-col gap-1 text-secondary"><span>Numeric values</span>
        <textarea data-testid="out-input" rows={3} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="out-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="out-output">
            {"nOutliers" in result ? `Outliers found: ${result.nOutliers}` : `Q: ${result.qStat.toFixed(3)} (${result.isOutlier ? "Outlier" : "OK"})`}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="out-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
