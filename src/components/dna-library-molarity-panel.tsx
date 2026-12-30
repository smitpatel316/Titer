// DNA Library Molarity Panel Panel (Roadmap S2-256).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDnaLibraryMolarityPanel, parseLibraryText } from "../stats/column/dna-library-molarity";

const DEFAULT_INPUT = '10,500\n5,250';

export function DnaLibraryMolarityPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseLibraryText(text);
    return parsed.ok ? computeDnaLibraryMolarityPanel({ libraries: parsed.libraries }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Libraries (ng/uL, average size bp)</span><textarea data-testid="libmol-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="libmol-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="libmol-output">
            mean={result.meanNm.toPrecision(4)} nM | {result.dilutionFactor >= 1 ? `dilution=${result.dilutionFactor.toPrecision(4)}x` : "below target; cannot dilute up"}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="libmol-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
