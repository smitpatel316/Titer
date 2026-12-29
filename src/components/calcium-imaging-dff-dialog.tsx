// Calcium Imaging deltaF/F0, SNR & Bleach Correction Dialog (Roadmap D4-164).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDeltaFF0, computeCalciumSnr, computeBleachCorrection, parseStrictFinite } from "../lib/calcium-imaging-dff-calc";

export function CalciumImagingDffDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"dff" | "snr" | "bleach-correction">("dff");
  const [v0, setV0] = useState("150");
  const [v1, setV1] = useState("0.5");
  const [v2, setV2] = useState("120");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Fluorescence (baseline F0 = 100) must be a finite number." } : computeDeltaFF0({ fluorescence: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Peak deltaF/F0 (baseline SD 0.05) must be a finite number." } : computeCalciumSnr({ peakDff: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Bleach tau s (observed 120 at 60 s) must be a finite number." } : computeBleachCorrection({ tauS: v });
  }, [v2]);
  const active = tab === "dff" ? r0 : tab === "snr" ? r1 : tab === "bleach-correction" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Calcium Imaging deltaF/F0, SNR & Bleach Correction" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="calcium-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Calcium Imaging deltaF/F0, SNR & Bleach Correction">
          {([["dff", "deltaF/F0"], ["snr", "SNR"], ["bleach-correction", "Bleach Correction"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`calcium-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "dff" && <label className="flex flex-col gap-1 text-secondary"><span>Fluorescence (baseline F0 = 100)</span><input data-testid="calcium-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "snr" && <label className="flex flex-col gap-1 text-secondary"><span>Peak deltaF/F0 (baseline SD 0.05)</span><input data-testid="calcium-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "bleach-correction" && <label className="flex flex-col gap-1 text-secondary"><span>Bleach tau s (observed 120 at 60 s)</span><input data-testid="calcium-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="calcium-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="calcium-output">
            {tab === "dff" && r0.ok && <span>dF/F0={r0.dff.toPrecision(4)}</span>}
            {tab === "snr" && r1.ok && <span>SNR={r1.snr.toPrecision(4)}</span>}
            {tab === "bleach-correction" && r2.ok && <span>Corrected={r2.corrected.toPrecision(4)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
