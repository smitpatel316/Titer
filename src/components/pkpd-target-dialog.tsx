// PK/PD Target Attainment Dialog (Roadmap D4-192).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFtMic, computeAucMic, computeCmaxMic, parseStrictFinite } from "../lib/pkpd-target-attainment-calc";

export function PkpdTargetDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"ft-mic" | "auc-mic" | "cmax-mic">("ft-mic");
  const [v0, setV0] = useState("60");
  const [v1, setV1] = useState("150");
  const [v2, setV2] = useState("10");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "% free time above MIC must be a finite number." } : computeFtMic({ pctFreeTimeAboveMic: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "AUC24/MIC ratio must be a finite number." } : computeAucMic({ auc24Mic: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Cmax/MIC ratio must be a finite number." } : computeCmaxMic({ cmaxMicRatio: v });
  }, [v2]);
  const active = tab === "ft-mic" ? r0 : tab === "auc-mic" ? r1 : tab === "cmax-mic" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="PK/PD Target Attainment" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="pkpd-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="PK/PD Target Attainment">
          {([["ft-mic", "%fT>MIC"], ["auc-mic", "AUC/MIC"], ["cmax-mic", "Cmax/MIC"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`pkpd-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "ft-mic" && <label className="flex flex-col gap-1 text-secondary"><span>% free time above MIC</span><input data-testid="pkpd-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "auc-mic" && <label className="flex flex-col gap-1 text-secondary"><span>AUC24/MIC ratio</span><input data-testid="pkpd-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "cmax-mic" && <label className="flex flex-col gap-1 text-secondary"><span>Cmax/MIC ratio</span><input data-testid="pkpd-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="pkpd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pkpd-output">
            {tab === "ft-mic" && r0.ok && <span>Band: {r0.band}</span>}
            {tab === "auc-mic" && r1.ok && <span>Band: {r1.band}</span>}
            {tab === "cmax-mic" && r2.ok && <span>Band: {r2.band}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
