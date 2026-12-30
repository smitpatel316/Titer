// Brier Score & Brier Skill Score Panel (Roadmap S2-331).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBrierSkillScore,
  parseBrierPairsText,
} from "../stats/column/brier-skill-score";

const DEFAULT_BRIER = "0.9 1\n0.8 1\n0.7 1\n0.2 0\n0.1 0\n0.3 0";

export function BrierSkillScorePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_BRIER);
  const result = useMemo(() => {
    const parsed = parseBrierPairsText(raw);
    return parsed.ok ? computeBrierSkillScore(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Paired rows: prob(0..1) outcome(0|1) (≥5 rows)</span>
        <textarea data-testid="bss-input" rows={4} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="bss-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bss-output">
            BS={result.brierScore.toFixed(4)} · BSS={result.brierSkillScore.toFixed(3)}
          </div>
          {onCreateTable && (
            <Button data-testid="bss-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
