// eGFR CKD-EPI 2021 / Cystatin C / Absolute GFR Dialog (Roadmap D4-171).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeEgfrCreatinine, computeEgfrCystatin, computeAbsoluteGfr, parseStrictFinite } from "../lib/egfr-ckdepi-calc";

export function EgfrCkdepiDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"creatinine" | "cystatin" | "absolute">("creatinine");
  const [v0, setV0] = useState("1");
  const [v1, setV1] = useState("1");
  const [v2, setV2] = useState("90");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Serum creatinine mg/dL (age 50, female) must be a finite number." } : computeEgfrCreatinine({ scrMgDl: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Cystatin C mg/L (age 50, female) must be a finite number." } : computeEgfrCystatin({ cystatinMgL: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "eGFR mL/min/1.73m2 (BSA 1.9 m2) must be a finite number." } : computeAbsoluteGfr({ egfr: v });
  }, [v2]);
  const active = tab === "creatinine" ? r0 : tab === "cystatin" ? r1 : tab === "absolute" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="eGFR CKD-EPI 2021 / Cystatin C / Absolute GFR" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="egfr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="eGFR CKD-EPI 2021 / Cystatin C / Absolute GFR">
          {([["creatinine", "Creatinine 2021"], ["cystatin", "Cystatin C"], ["absolute", "Absolute GFR"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`egfr-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "creatinine" && <label className="flex flex-col gap-1 text-secondary"><span>Serum creatinine mg/dL (age 50, female)</span><input data-testid="egfr-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "cystatin" && <label className="flex flex-col gap-1 text-secondary"><span>Cystatin C mg/L (age 50, female)</span><input data-testid="egfr-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "absolute" && <label className="flex flex-col gap-1 text-secondary"><span>eGFR mL/min/1.73m2 (BSA 1.9 m2)</span><input data-testid="egfr-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="egfr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="egfr-output">
            {tab === "creatinine" && r0.ok && <span>eGFR={r0.egfr.toPrecision(4)} mL/min/1.73m2</span>}
            {tab === "cystatin" && r1.ok && <span>eGFRcys={r1.egfr.toPrecision(4)} mL/min/1.73m2</span>}
            {tab === "absolute" && r2.ok && <span>Absolute GFR={r2.absoluteGfr.toPrecision(4)} mL/min</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
