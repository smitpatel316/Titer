// FRAP Diffusion, Mobile Fraction & Recovery Dialog (Roadmap D4-162).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFrapDiffusion, computeFrapMobileFraction, computeFrapRecovery, parseStrictFinite } from "../lib/frap-recovery-diffusion-calc";

export function FrapRecoveryDiffusionDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"diffusion" | "mobile-fraction" | "recovery-curve">("diffusion");
  const [v0, setV0] = useState("5");
  const [v1, setV1] = useState("80");
  const [v2, setV2] = useState("10");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Recovery half-time s (2 um bleach radius) must be a finite number." } : computeFrapDiffusion({ halfTimeS: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Plateau fluorescence (pre 100, post 20) must be a finite number." } : computeFrapMobileFraction({ fInfinity: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Time s (t_half 10 s, plateau 80) must be a finite number." } : computeFrapRecovery({ timeS: v });
  }, [v2]);
  const active = tab === "diffusion" ? r0 : tab === "mobile-fraction" ? r1 : tab === "recovery-curve" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="FRAP Diffusion, Mobile Fraction & Recovery" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="frap-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="FRAP Diffusion, Mobile Fraction & Recovery">
          {([["diffusion", "Diffusion"], ["mobile-fraction", "Mobile Fraction"], ["recovery-curve", "Recovery Curve"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`frap-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "diffusion" && <label className="flex flex-col gap-1 text-secondary"><span>Recovery half-time s (2 um bleach radius)</span><input data-testid="frap-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "mobile-fraction" && <label className="flex flex-col gap-1 text-secondary"><span>Plateau fluorescence (pre 100, post 20)</span><input data-testid="frap-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "recovery-curve" && <label className="flex flex-col gap-1 text-secondary"><span>Time s (t_half 10 s, plateau 80)</span><input data-testid="frap-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="frap-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="frap-output">
            {tab === "diffusion" && r0.ok && <span>D={r0.diffusionUm2S.toPrecision(4)} um2/s</span>}
            {tab === "mobile-fraction" && r1.ok && <span>Mobile={r1.mobilePct.toPrecision(4)}%</span>}
            {tab === "recovery-curve" && r2.ok && <span>F={r2.fluorescence.toPrecision(4)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
