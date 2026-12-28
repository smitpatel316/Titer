// FDA / ICH M12 Static DDI Risk Flags Dialog (Roadmap D4-117).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeR1Reversible, computeR2TdiMbi, computeR3Induction, parseStrictFinite } from "../lib/drug-interaction-ddi-static-calc";

export function DrugInteractionDdiStaticDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"r1-reversible" | "r2-tdi-mbi" | "r3-induction">("r1-reversible");
  const [iMax, setIMax] = useState("0.2");
  const [ki, setKi] = useState("5");
  const [iGut, setIGut] = useState("100");
  const [kInact, setKInact] = useState("0.01");

  const r1Res = useMemo(() => {
    const i = parseStrictFinite(iMax); const k = parseStrictFinite(ki); const g = parseStrictFinite(iGut);
    return i === null || k === null || g === null ? { ok: false as const, error: "Fields must be finite." } : computeR1Reversible({ iMaxUM: i, kiUM: k, iGutUM: g });
  }, [iMax, ki, iGut]);
  const r2Res = useMemo(() => {
    const i = parseStrictFinite(iMax); const k = parseStrictFinite(ki); const kin = parseStrictFinite(kInact);
    return i === null || k === null || kin === null ? { ok: false as const, error: "Fields must be finite." } : computeR2TdiMbi({ kInactPerMin: kin, kI_uM: k, iMaxUM: i });
  }, [iMax, ki, kInact]);
  const r3Res = useMemo(() => {
    const i = parseStrictFinite(iMax); const ec = parseStrictFinite(ki);
    return i === null || ec === null ? { ok: false as const, error: "Fields must be finite." } : computeR3Induction({ eMaxFold: 10, ec50uM: ec, iMaxUM: i });
  }, [iMax, ki]);

  const active = tab === "r1-reversible" ? r1Res : tab === "r2-tdi-mbi" ? r2Res : r3Res;

  return (
    <Dialog open={open} onClose={onClose} title="ICH M12 Static DDI Risk Flags (R₁, R₂, R₃)" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="ddi-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Static DDI calculators">
          {([["r1-reversible", "R₁ Reversible"], ["r2-tdi-mbi", "R₂ TDI/MBI"], ["r3-induction", "R₃ Induction"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`ddi-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>I_max,u (µM)</span><input value={iMax} onChange={(e) => setIMax(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>K_i / K_I / EC₅₀ (µM)</span><input data-testid="ddi-ki" value={ki} onChange={(e) => setKi(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          {tab === "r1-reversible" && <label className="flex flex-col gap-1 text-secondary"><span>I_gut (µM)</span><input value={iGut} onChange={(e) => setIGut(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
          {tab === "r2-tdi-mbi" && <label className="flex flex-col gap-1 text-secondary"><span>k_inact (min⁻¹)</span><input value={kInact} onChange={(e) => setKInact(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        </div>
        {!active.ok ? (
          <div role="alert" data-testid="ddi-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ddi-output">
            {tab === "r1-reversible" && r1Res.ok && <span>R₁: {r1Res.r1.toFixed(3)} | R₁,gut: {r1Res.r1Gut?.toFixed(1)}</span>}
            {tab === "r2-tdi-mbi" && r2Res.ok && <span>R₂: {r2Res.r2.toFixed(2)} ({r2Res.flagged ? "Flag" : "Clear"})</span>}
            {tab === "r3-induction" && r3Res.ok && <span>R₃: {r3Res.r3.toFixed(3)} ({r3Res.flagged ? "Flag" : "Clear"})</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
