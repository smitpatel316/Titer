// Fleiss' Multi-Rater Kappa Panel (Roadmap S2-158).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFleissKappa, parseFleissMatrixText } from "../stats/column/fleiss-kappa-rater";

const DEFAULT_MATRIX = `Cat1,Cat2,Cat3
0,0,5
1,4,0
0,5,0
4,1,0
0,0,5
5,0,0`;

export function FleissKappaRaterPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_MATRIX);

  const result = useMemo(() => {
    const parsed = parseFleissMatrixText(text);
    if (!parsed.ok) return parsed;
    return computeFleissKappa({ counts: parsed.counts, categoryNames: parsed.categoryNames });
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Subject × Category rater counts (optional header row)</span>
        <textarea
          data-testid="fleiss-input"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control p-2 font-mono text-small text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="fleiss-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2 rounded border border-separator bg-control p-2.5" data-testid="fleiss-output">
            <div>
              <div className="text-tiny text-secondary">Fleiss&apos; κ</div>
              <div className="font-mono text-primary">{result.kappa.toFixed(4)}</div>
            </div>
            <div>
              <div className="text-tiny text-secondary">Band</div>
              <div className="font-mono text-primary">{result.band}</div>
            </div>
            <div>
              <div className="text-tiny text-secondary">z-stat</div>
              <div className="font-mono text-primary">{result.zStat.toFixed(2)}</div>
            </div>
            <div>
              <div className="text-tiny text-secondary">p-value</div>
              <div className="font-mono text-primary">
                {result.pValue < 0.0001 ? "<0.0001" : result.pValue.toFixed(4)}
              </div>
            </div>
          </div>
          {onCreateTable && (
            <div className="flex justify-end">
              <Button variant="accent" data-testid="fleiss-insert-btn" onClick={() => onCreateTable(result.tableData)}>
                Insert Table
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
