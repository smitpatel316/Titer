// Hartung-Knapp Random-Effects Meta-Analysis Panel (Roadmap S2-243).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHartungKnapp, parseStudyEffectText } from "../stats/column/hartung-knapp-meta";

const DEFAULT_INPUT = '0.5,0.1\n0.3,0.15\n0.7,0.2\n0.45,0.12\n0.6,0.18';

export function HartungKnappPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseStudyEffectText(text);
    return parsed.ok ? computeHartungKnapp({ studies: parsed.studies }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Studies (effect, standard error)</span><textarea data-testid="hkmeta-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="hkmeta-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hkmeta-output">
            pooled={result.pooled.toFixed(3)} (HK SE {result.hkSe.toFixed(3)})
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="hkmeta-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
