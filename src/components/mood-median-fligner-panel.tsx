// Mood's Median & Fligner-Killeen Panel (Roadmap S2-192).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMoodMedianFligner, parseMoodGroupsText } from "../stats/column/mood-median-fligner";

const DEFAULT_MOOD = "A: 10, 12, 11, 9, 13\nB: 15, 22, 18, 25, 20\nC: 11, 14, 13, 12, 15";

export function MoodMedianFlignerPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_MOOD);
  const result = useMemo(() => {
    const p = parseMoodGroupsText(text);
    return p.ok ? computeMoodMedianFligner({ groups: p.groups }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Groups (Name: v1, v2, ...)</span>
        <textarea data-testid="mf-input" rows={4} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="mf-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mf-output">
            Mood χ²={result.moodChi2.toFixed(2)} (p={result.moodP.toFixed(4)}) | FK χ²={result.flignerChi2.toFixed(2)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="mf-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
