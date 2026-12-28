// Mixture Cure Survival Model Panel (Roadmap S2-171).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMixtureCureModel, parseCureSurvivalText, parseStrictFinite } from "../stats/survival/survival-cure-mixture";

export function SurvivalCureMixturePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState("time,event\n2,1\n4,1\n6,1\n8,1\n12,0\n18,0\n24,0\n30,0");
  const [dist, setDist] = useState<"weibull" | "exponential">("weibull");
  const [landmark, setLandmark] = useState("20");

  const result = useMemo(() => {
    const p = parseCureSurvivalText(text);
    if (!p.ok) return p;
    const lm = parseStrictFinite(landmark);
    return lm === null ? { ok: false as const, error: "Landmark time must be finite." } : computeMixtureCureModel({ obs: p.obs, distribution: dist, landmarkTime: lm });
  }, [text, dist, landmark]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary"><span>Uncured distribution</span>
          <select data-testid="cure-dist" value={dist} onChange={(e) => setDist(e.target.value as "weibull" | "exponential")} className="rounded border border-separator bg-control px-2 py-1 text-primary">
            <option value="weibull">Weibull</option>
            <option value="exponential">Exponential</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-secondary"><span>Landmark time</span>
          <input data-testid="cure-lm" value={landmark} onChange={(e) => setLandmark(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-secondary"><span>Survival rows (time, event 0/1)</span>
        <textarea data-testid="cure-input" rows={4} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="cure-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cure-output">
            Cure π: {(result.cureFraction * 100).toFixed(1)}% | S_pop: {(result.popSurvivalAtLandmark * 100).toFixed(1)}% | AIC: {result.aic.toFixed(1)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="cure-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
