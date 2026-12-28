// Plasma Protein Binding & Blood:Plasma Dialog (Roadmap D4-125).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBloodPlasmaRb,
  computeRedFuDilution,
  computeUnboundTargetMargin,
  parseStrictFinite,
} from "../lib/plasma-protein-binding-calc";

export function PlasmaProteinBindingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"red-fu-dilution" | "blood-plasma-rb" | "unbound-target-margin">("red-fu-dilution");
  const [cBuf, setCBuf] = useState("10");
  const [cBlood, setCBlood] = useState("80");
  const [ic50, setIc50] = useState("2");

  const fuRes = useMemo(() => {
    const b = parseStrictFinite(cBuf);
    return b === null ? { ok: false as const, error: "Buffer conc must be finite." } : computeRedFuDilution({ cBuffer: b, cPlasma: 90, cInitial: 100, dilutionFactor: 2 });
  }, [cBuf]);

  const rbRes = useMemo(() => {
    const b = parseStrictFinite(cBlood);
    return b === null ? { ok: false as const, error: "Blood conc must be finite." } : computeBloodPlasmaRb({ cBlood: b, cPlasma: 100, hematocrit: 0.45 });
  }, [cBlood]);

  const umRes = useMemo(() => {
    const i = parseStrictFinite(ic50);
    return i === null ? { ok: false as const, error: "IC50 must be finite." } : computeUnboundTargetMargin({ cTotal: 100, fu: 0.1, ic50: i });
  }, [ic50]);

  const active = tab === "red-fu-dilution" ? fuRes : tab === "blood-plasma-rb" ? rbRes : umRes;

  return (
    <Dialog open={open} onClose={onClose} title="Plasma Protein Binding & Blood:Plasma Rb" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="ppb-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="PPB calculators">
          {([["red-fu-dilution", "RED f_u"], ["blood-plasma-rb", "Blood:Plasma"], ["unbound-target-margin", "Unbound Margin"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`ppb-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "red-fu-dilution" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Buffer concentration (cBuffer)</span><input data-testid="ppb-cbuf" value={cBuf} onChange={(e) => setCBuf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "blood-plasma-rb" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Whole blood conc (cBlood)</span><input value={cBlood} onChange={(e) => setCBlood(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "unbound-target-margin" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Target IC50</span><input value={ic50} onChange={(e) => setIc50(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="ppb-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ppb-output">
            {tab === "red-fu-dilution" && fuRes.ok && <span>f_u={fuRes.fuCorrected.toFixed(4)} | Rec={fuRes.recoveryPct.toFixed(0)}% ({fuRes.recoveryPass ? "PASS" : "WARN"})</span>}
            {tab === "blood-plasma-rb" && rbRes.ok && <span>Rb={rbRes.rbRatio.toFixed(2)} | Kp,rbc={rbRes.kpRbc.toFixed(2)}</span>}
            {tab === "unbound-target-margin" && umRes.ok && <span>Cu/IC50={umRes.foldOverIc50.toFixed(1)}× | Occ={umRes.occupancyPct.toFixed(0)}%</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
