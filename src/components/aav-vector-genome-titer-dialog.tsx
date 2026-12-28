// AAV Genome Titer, Dose & Empty/Full Dialog (Roadmap D4-154).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAavGenomeTiter, computeAavCapsidDose, computeAavEmptyFull, parseStrictFinite } from "../lib/aav-vector-genome-titer-calc";

export function AavVectorGenomeTiterDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"genome-titer" | "capsid-dose" | "empty-full">("genome-titer");
  const [v0, setV0] = useState("850");
  const [v1, setV1] = useState("100000000000000");
  const [v2, setV2] = useState("8000000000000");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "ddPCR copies/uL (10000x dilution) must be a finite number." } : computeAavGenomeTiter({ copiesPerUl: v, dilutionFactor: 10000 });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Dose vg/kg (70 kg, 1e13 vg/mL) must be a finite number." } : computeAavCapsidDose({ doseVgPerKg: v, weightKg: 70, titerVgPerMl: 1e13 });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Full capsids % input vg/mL (1e13 cp/mL) must be a finite number." } : computeAavEmptyFull({ vgPerMl: v, capsidsPerMl: 1e13 });
  }, [v2]);
  const active = tab === "genome-titer" ? r0 : tab === "capsid-dose" ? r1 : tab === "empty-full" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="AAV Genome Titer, Dose & Empty/Full" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="aav-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="AAV Genome Titer, Dose & Empty/Full">
          {([["genome-titer", "Genome Titer"], ["capsid-dose", "Dose Volume"], ["empty-full", "Empty/Full"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`aav-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "genome-titer" && <label className="flex flex-col gap-1 text-secondary"><span>ddPCR copies/uL (10000x dilution)</span><input data-testid="aav-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "capsid-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Dose vg/kg (70 kg, 1e13 vg/mL)</span><input data-testid="aav-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "empty-full" && <label className="flex flex-col gap-1 text-secondary"><span>Full capsids % input vg/mL (1e13 cp/mL)</span><input data-testid="aav-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="aav-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="aav-output">
            {tab === "genome-titer" && r0.ok && <span>Titer={r0.vgPerMl.toExponential(2)} vg/mL</span>}
            {tab === "capsid-dose" && r1.ok && <span>Volume={r1.volumeMl.toFixed(1)} mL</span>}
            {tab === "empty-full" && r2.ok && <span>Full={r2.fullPct.toFixed(0)}%</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
