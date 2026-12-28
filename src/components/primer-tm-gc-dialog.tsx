// Primer Tm / GC Dialog (Roadmap D4-66).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePrimerTm, parseStrictFinite } from "../lib/primer-tm-gc-calc";

function Field({ label, testId, value, onChange }: {
  label: string; testId: string; value: string; onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-secondary">
      <span>{label}</span>
      <input data-testid={testId} value={value} onChange={(e) => onChange(e.target.value)}
        className="rounded border border-separator bg-control px-2 py-1 text-primary" />
    </label>
  );
}

export function PrimerTmGcDialog({ open, onClose, onCreateTable }: {
  open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void;
}) {
  const [seq, setSeq] = useState("ATGGCTAGCTAGCTACGATCG");
  const [na, setNa] = useState("50");
  const [mg, setMg] = useState("1.5");
  const [primer, setPrimer] = useState("250");
  const result = useMemo(() => {
    const [a, b, c] = [na, mg, primer].map(parseStrictFinite);
    if ([a, b, c].some((v) => v === null)) return { ok: false as const, error: "Salt and primer concentrations are required." };
    return computePrimerTm({ sequence: seq, naMm: a!, mgMm: b!, primerNm: c! });
  }, [seq, na, mg, primer]);
  return (
    <Dialog open={open} onClose={onClose} title="PCR Primer Tm, GC & Salt Correction" size="wide" dismissLabel="Close"
      footer={onCreateTable && result.ok ? (
        <Button variant="accent" data-testid="primer-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>
      ) : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="grid grid-cols-3 gap-2">
          <label className="col-span-3 flex flex-col gap-1 text-secondary">
            <span>Primer sequence (5′→3′)</span>
            <input data-testid="primer-seq" value={seq} onChange={(e) => setSeq(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
          </label>
          <Field label="Na+ (mM)" testId="primer-na" value={na} onChange={setNa} />
          <Field label="Mg2+ (mM)" testId="primer-mg" value={mg} onChange={setMg} />
          <Field label="Primer (nM)" testId="primer-conc" value={primer} onChange={setPrimer} />
        </div>
        {!result.ok ? (
          <div role="alert" data-testid="primer-error" className="rounded bg-control p-2 text-support-red">{result.error}</div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
              <div className="rounded bg-control p-2"><div className="text-secondary">Tm (nearest-neighbour)</div>
                <div data-testid="primer-tm" className="text-regular-strong text-primary">{`${result.nnTm.toFixed(1)} °C`}</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">GC content</div>
                <div data-testid="primer-gc" className="text-regular-strong text-primary">{`${result.gcPct.toFixed(1)}%`}</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">Length</div>
                <div data-testid="primer-len" className="text-regular-strong text-primary">{`${result.length} nt`}</div></div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
