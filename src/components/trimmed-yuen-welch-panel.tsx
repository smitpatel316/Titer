// Yuen Trimmed-Mean t-Test Panel (Roadmap S2-199).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTrimmedYuenWelch, parseStrictFinite, parseTwoSampleTrimmedText } from "../stats/column/trimmed-yuen-welch";

const DEFAULT_Y = "Ctrl: 10, 11, 12, 11, 10, 13, 11, 50\nTrt: 18, 19, 20, 21, 19, 20, 22, 18";

export function TrimmedYuenWelchPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_Y);
  const [trim, setTrim] = useState("0.20");
  const result = useMemo(() => {
    const p = parseTwoSampleTrimmedText(text);
    const t = parseStrictFinite(trim);
    if (!p.ok) return p;
    return t === null ? { ok: false as const, error: "Trim fraction must be finite." } : computeTrimmedYuenWelch({ x: p.x, y: p.y, trim: t });
  }, [text, trim]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Trim fraction (0.05 – 0.25)</span><input data-testid="yuen-trim" value={trim} onChange={(e) => setTrim(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
      <label className="flex flex-col gap-1 text-secondary"><span>Two samples (2 lines)</span><textarea data-testid="yuen-input" rows={3} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="yuen-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="yuen-output">
            Diff={result.diff.toFixed(2)} | t={result.tStat.toFixed(2)} p={result.pValue.toFixed(4)} | δ_R={result.robustDeltaR.toFixed(2)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="yuen-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
