// Process Capability (Cp/Cpk/Cpm/Ppk) Panel (Roadmap S2-188).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeProcessCapabilityCpk, parseCapabilityValuesText, parseStrictFinite } from "../stats/column/process-capability-cpk";

export function ProcessCapabilityCpkPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState("99.8, 100.2, 100.1, 99.9, 100.3, 99.7, 100.0, 100.2, 99.8, 100.1");
  const [lsl, setLsl] = useState("98.5");
  const [usl, setUsl] = useState("101.5");

  const result = useMemo(() => {
    const p = parseCapabilityValuesText(text);
    const lo = parseStrictFinite(lsl);
    const hi = parseStrictFinite(usl);
    if (!p.ok) return p;
    if (lo === null || hi === null) return { ok: false as const, error: "LSL and USL must be finite." };
    return computeProcessCapabilityCpk({ values: p.values, lsl: lo, usl: hi });
  }, [text, lsl, usl]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary"><span>LSL</span><input data-testid="cpk-lsl" value={lsl} onChange={(e) => setLsl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>USL</span><input data-testid="cpk-usl" value={usl} onChange={(e) => setUsl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
      </div>
      <label className="flex flex-col gap-1 text-secondary"><span>Measurements</span>
        <textarea data-testid="cpk-input" rows={3} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="cpk-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cpk-output">
            Cp={result.cp.toFixed(2)} | Cpk={result.cpk.toFixed(2)} | Ppk={result.ppk.toFixed(2)} | {result.ppmTotal.toFixed(1)} PPM
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="cpk-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
