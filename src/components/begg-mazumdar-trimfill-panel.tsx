// Begg-Mazumdar & Trim-and-Fill Meta-Analysis Panel (Roadmap S2-214).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBeggMazumdarTrimFill, parseTrimFillText } from "../stats/column/begg-mazumdar-trimfill";

const DEFAULT_INPUT = 'effect,se\n0.82,0.30\n0.64,0.26\n0.55,0.22\n0.48,0.20\n0.41,0.18\n0.35,0.16\n0.30,0.15\n0.22,0.14';

export function BeggMazumdarTrimFillPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseTrimFillText(text);
    return parsed.ok ? computeBeggMazumdarTrimFill({ effects: parsed.effects, ses: parsed.ses }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Studies (effect, SE per row)</span><textarea data-testid="trimfill-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="trimfill-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="trimfill-output">
            k0={result.k0} | adjusted={result.adjustedMu.toFixed(3)} | tau={result.beggTau?.toFixed(3) ?? 'undefined'}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="trimfill-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
