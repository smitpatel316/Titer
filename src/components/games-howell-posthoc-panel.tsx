// Games-Howell Unequal-Variance Post-Hoc Panel (Roadmap S2-186).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGamesHowellPosthoc, parseGamesHowellText } from "../stats/column/games-howell-posthoc";

const DEFAULT_GH = "Ctrl: 10, 12, 11, 9, 13\nLow: 11, 14, 15, 13, 12\nHigh: 22, 28, 25, 31, 24";

export function GamesHowellPosthocPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_GH);
  const result = useMemo(() => {
    const p = parseGamesHowellText(text);
    return p.ok ? computeGamesHowellPosthoc({ groups: p.groups }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Groups (one per line: Name: v1, v2, ...)</span>
        <textarea data-testid="gh-input" rows={4} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="gh-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gh-output">
            {result.pairs.length} pairs | Sig: {result.pairs.filter((p) => p.significant).length} | CLD: {Object.entries(result.letters).map(([k, v]) => `${k}=${v}`).join(", ")}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="gh-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
