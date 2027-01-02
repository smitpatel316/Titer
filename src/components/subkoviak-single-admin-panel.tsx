import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSubkoviakSingleAdmin, parseSubkoviakScoresText } from "../stats/column/subkoviak-single-admin";

export function SubkoviakSingleAdminPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [scoresText, setScoresText] = useState("14 18 22 25 27 19 16 24 21 26");
  const [itemCount, setItemCount] = useState("30");
  const [cutScore, setCutScore] = useState("21");
  const [reliability, setReliability] = useState("0.82");

  const result = useMemo(() => {
    const p = parseSubkoviakScoresText(scoresText);
    if (!p.ok) return p;
    const tn = itemCount.trim(); const tc = cutScore.trim(); const tr = reliability.trim();
    const n = Number(tn); const c = Number(tc); const r = Number(tr);
    if (!tn || !tc || !tr || !Number.isFinite(n) || !Number.isFinite(c) || !Number.isFinite(r)) {
      return { ok: false as const, error: "Item count, cut score, and reliability must be finite numbers." };
    }
    return computeSubkoviakSingleAdmin({ scores: p.scores, itemCount: n, cutScore: c, reliability: r });
  }, [scoresText, itemCount, cutScore, reliability]);

  return (
    <div data-testid="subkoviak-single-admin-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Examinee raw scores (space/comma separated)</span>
        <input aria-label="Examinee raw scores" data-testid="ssa-scores" value={scoresText} onChange={(e) => setScoresText(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      <div className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Item count (n)</span>
          <input aria-label="Item count" data-testid="ssa-n" value={itemCount} onChange={(e) => setItemCount(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Mastery cut score (c)</span>
          <input aria-label="Mastery cut score" data-testid="ssa-c" value={cutScore} onChange={(e) => setCutScore(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Reliability (r_xx)</span>
          <input aria-label="Reliability" data-testid="ssa-r" value={reliability} onChange={(e) => setReliability(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="ssa-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ssa-output">
            N={String(result.examineeCount)} · p_0={result.p0.toFixed(4)} · p_c={result.pc.toFixed(4)} · kappa_S={result.kappaS.toFixed(4)}
          </div>
          {onCreateTable && <Button data-testid="ssa-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
