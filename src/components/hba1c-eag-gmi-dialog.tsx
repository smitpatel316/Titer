// HbA1c eAG, GMI & IFCC Conversion Dialog (Roadmap D4-170).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeEstimatedAverageGlucose, computeGmi, computeIfcc, parseStrictFinite } from "../lib/hba1c-eag-gmi-calc";

export function Hba1cEagGmiDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"eag" | "gmi" | "ifcc">("eag");
  const [v0, setV0] = useState("7");
  const [v1, setV1] = useState("154");
  const [v2, setV2] = useState("7");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "HbA1c % (NGSP) must be a finite number." } : computeEstimatedAverageGlucose({ hba1cPct: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Mean CGM glucose mg/dL must be a finite number." } : computeGmi({ meanGlucoseMgDl: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "HbA1c % (NGSP) must be a finite number." } : computeIfcc({ hba1cPct: v });
  }, [v2]);
  const active = tab === "eag" ? r0 : tab === "gmi" ? r1 : tab === "ifcc" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="HbA1c eAG, GMI & IFCC Conversion" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="hba1c-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="HbA1c eAG, GMI & IFCC Conversion">
          {([["eag", "eAG"], ["gmi", "GMI"], ["ifcc", "IFCC"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`hba1c-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "eag" && <label className="flex flex-col gap-1 text-secondary"><span>HbA1c % (NGSP)</span><input data-testid="hba1c-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "gmi" && <label className="flex flex-col gap-1 text-secondary"><span>Mean CGM glucose mg/dL</span><input data-testid="hba1c-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "ifcc" && <label className="flex flex-col gap-1 text-secondary"><span>HbA1c % (NGSP)</span><input data-testid="hba1c-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="hba1c-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hba1c-output">
            {tab === "eag" && r0.ok && <span>eAG={r0.eagMgDl.toPrecision(4)} mg/dL</span>}
            {tab === "gmi" && r1.ok && <span>GMI={r1.gmiPct.toFixed(2)}%</span>}
            {tab === "ifcc" && r2.ok && <span>{r2.ifccMmolMol.toPrecision(4)} mmol/mol</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
