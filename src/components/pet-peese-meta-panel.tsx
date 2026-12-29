// PET-PEESE Publication-Bias Correction Panel (Roadmap S2-229).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePetPeese, parseEffectSeText } from "../stats/column/pet-peese-meta";

const DEFAULT_INPUT = '0.5,0.05\n0.45,0.1\n0.4,0.15\n0.35,0.2\n0.3,0.25';

export function PetPeeseMetaPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseEffectSeText(text);
    return parsed.ok ? computePetPeese({ studies: parsed.studies }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Studies (effect, standard error)</span><textarea data-testid="petpeese-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="petpeese-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="petpeese-output">
            PET={result.pet.intercept.toFixed(3)} | {result.chosen}={result.corrected.toFixed(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="petpeese-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
