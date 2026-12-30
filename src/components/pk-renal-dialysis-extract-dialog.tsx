// Hemodialysis PK Extraction & Supplement Dialog (Roadmap D4-211).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDialysisExtractionCl, computeFractionRemovedHd, computePostHdSupplement, parseStrictFinite } from "../lib/pk-renal-dialysis-extract-calc";

export function PkRenalDialysisExtractDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"dialysis-extraction-cl" | "fraction-removed-hd" | "post-hd-supplement">("dialysis-extraction-cl");
  const [flow, setFlow] = useState("300");
  const [clhd, setClhd] = useState("6");
  const [dose, setDose] = useState("1000");

  const exRes = useMemo(() => {
    const q = parseStrictFinite(flow);
    return q === null ? { ok: false as const, error: "Flow must be finite." } : computeDialysisExtractionCl({ bloodFlowMlMin: q, cArterial: 100, cVenous: 65 });
  }, [flow]);
  const frRes = useMemo(() => {
    const c = parseStrictFinite(clhd);
    return c === null ? { ok: false as const, error: "CL_HD must be finite." } : computeFractionRemovedHd({ clHdLh: c, clNonDialysisLh: 1.5, durationH: 4, vdL: 35 });
  }, [clhd]);
  const supRes = useMemo(() => {
    const d = parseStrictFinite(dose);
    return d === null ? { ok: false as const, error: "Dose must be finite." } : computePostHdSupplement({ maintDoseMg: d, fractionRemovedPct: 45 });
  }, [dose]);
  const active = tab === "dialysis-extraction-cl" ? exRes : tab === "fraction-removed-hd" ? frRes : supRes;

  return (
    <Dialog open={open} onClose={onClose} title="Hemodialysis PK Extraction & Supplement" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="hd-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Hemodialysis PK calculators">
          {([["dialysis-extraction-cl", "CL_HD"], ["fraction-removed-hd", "% Removed"], ["post-hd-supplement", "Supplement"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`hd-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "dialysis-extraction-cl" && <label className="flex flex-col gap-1 text-secondary"><span>Blood flow Q_B (mL/min)</span><input data-testid="hd-flow" value={flow} onChange={(e) => setFlow(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "fraction-removed-hd" && <label className="flex flex-col gap-1 text-secondary"><span>CL_HD (L/h)</span><input value={clhd} onChange={(e) => setClhd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "post-hd-supplement" && <label className="flex flex-col gap-1 text-secondary"><span>Maintenance dose (mg)</span><input value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="hd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hd-output">
            {tab === "dialysis-extraction-cl" && exRes.ok && <span>CL_HD={exRes.clHdMlMin.toFixed(0)} mL/min</span>}
            {tab === "fraction-removed-hd" && frRes.ok && <span>Removed={frRes.fractionRemovedPct.toFixed(1)}%</span>}
            {tab === "post-hd-supplement" && supRes.ok && <span>Supp={supRes.supplementDoseMg.toFixed(0)} mg</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
