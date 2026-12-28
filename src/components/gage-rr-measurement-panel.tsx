// Crossed Gage R&R Measurement System Analysis Panel (Roadmap S2-169).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGageRrAnova, parseGageRrText, parseStrictFinite } from "../stats/column/gage-rr-measurement";

export function GageRrMeasurementPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState("part,operator,value\nP1,OpA,10.1\nP1,OpA,10.3\nP1,OpB,10.2\nP1,OpB,10.0\nP2,OpA,15.0\nP2,OpA,15.2\nP2,OpB,15.1\nP2,OpB,14.9\nP3,OpA,20.1\nP3,OpA,19.9\nP3,OpB,20.0\nP3,OpB,20.2");
  const [tolerance, setTolerance] = useState("15");

  const result = useMemo(() => {
    const p = parseGageRrText(text);
    if (!p.ok) return p;
    const tolTrim = tolerance.trim();
    const tol = tolTrim ? parseStrictFinite(tolTrim) : undefined;
    if (tolTrim && tol === null) return { ok: false as const, error: "Tolerance must be finite or blank." };
    return computeGageRrAnova({ obs: p.obs, tolerance: tol ?? undefined });
  }, [text, tolerance]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Tolerance (USL−LSL, optional)</span>
        <input data-testid="grr-tol" value={tolerance} onChange={(e) => setTolerance(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
      </label>
      <label className="flex flex-col gap-1 text-secondary"><span>Observations (part, operator, value)</span>
        <textarea data-testid="grr-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="grr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="grr-output">
            %StudyVar GRR: {result.pctStudyVarGrr.toFixed(2)}% | ndc: {result.ndc} | {result.verdict}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="grr-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
