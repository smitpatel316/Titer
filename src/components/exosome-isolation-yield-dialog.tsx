// Exosome Concentration, Recovery & Purity Dialog (Roadmap D4-165).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeExosomeConcentration, computeExosomeRecovery, computeExosomePurity, parseStrictFinite } from "../lib/exosome-isolation-yield-calc";

export function ExosomeIsolationYieldDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"concentration" | "recovery" | "purity">("concentration");
  const [v0, setV0] = useState("1000000000");
  const [v1, setV1] = useState("50000000000");
  const [v2, setV2] = useState("50");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "NTA measured particles/mL (100x dilution) must be a finite number." } : computeExosomeConcentration({ measuredPerMl: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Recovered particles (input 1e11) must be a finite number." } : computeExosomeRecovery({ recoveredParticles: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Protein ug/mL (1e11 particles/mL) must be a finite number." } : computeExosomePurity({ proteinUgMl: v });
  }, [v2]);
  const active = tab === "concentration" ? r0 : tab === "recovery" ? r1 : tab === "purity" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Exosome Concentration, Recovery & Purity" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="exosome-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Exosome Concentration, Recovery & Purity">
          {([["concentration", "Concentration"], ["recovery", "Recovery"], ["purity", "Purity"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`exosome-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "concentration" && <label className="flex flex-col gap-1 text-secondary"><span>NTA measured particles/mL (100x dilution)</span><input data-testid="exosome-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "recovery" && <label className="flex flex-col gap-1 text-secondary"><span>Recovered particles (input 1e11)</span><input data-testid="exosome-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "purity" && <label className="flex flex-col gap-1 text-secondary"><span>Protein ug/mL (1e11 particles/mL)</span><input data-testid="exosome-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="exosome-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="exosome-output">
            {tab === "concentration" && r0.ok && <span>{r0.particlesPerMl.toExponential(1)} particles/mL</span>}
            {tab === "recovery" && r1.ok && <span>Recovery={r1.recoveryPct.toPrecision(4)}%</span>}
            {tab === "purity" && r2.ok && <span>{r2.particlesPerUg.toExponential(1)} particles/ug</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
