// Cell Viability IC50 Dialog (Roadmap D4-69).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeViabilityIc50, parseDoseResponseText } from "../lib/viability-ic50-calc";


export function ViabilityIc50Dialog({ open, onClose, onCreateTable }: {
  open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void;
}) {

  const [text, setText] = useState("0.1, 99\n0.1, 97\n1, 92\n1, 90\n10, 68\n10, 71\n100, 35\n100, 38\n1000, 12\n1000, 10\n10000, 4\n10000, 5");
  const result = useMemo(() => {
    const parsed = parseDoseResponseText(text);
    if (!parsed.ok) return { ok: false as const, error: parsed.error };
    return computeViabilityIc50({ points: parsed.points });
  }, [text]);
  return (
    <Dialog open={open} onClose={onClose} title="Cell Viability IC50 (Replicate-Weighted)" size="wide" dismissLabel="Close"
      footer={onCreateTable && result.ok ? (
        <Button variant="accent" data-testid="viab-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>
      ) : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <label className="flex flex-col gap-1 text-secondary"><span>Dose, viability % (one replicate per row)</span>
          <textarea data-testid="viab-points" rows={6} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" /></label>
        {!result.ok ? (
          <div role="alert" data-testid="viab-error" className="rounded bg-control p-2 text-support-red">{result.error}</div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2"><div className="text-secondary">IC50</div>
              <div data-testid="viab-ic50" className="text-regular-strong text-primary">{result.ic50.toPrecision(4)}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">Hill slope</div>
              <div data-testid="viab-hill" className="text-regular-strong text-primary">{result.hill.toFixed(3)}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">Weighted R²</div>
              <div data-testid="viab-r2" className="text-regular-strong text-primary">{result.weightedRSquared.toFixed(4)}</div></div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
