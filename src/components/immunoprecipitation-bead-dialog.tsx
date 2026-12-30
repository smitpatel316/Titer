// Immunoprecipitation Bead & Laemmli Prep Dialog (Roadmap D4-212).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBeadSlurryCapacity, computeElutionLaemmliPrep, computeLysateInputScale, parseStrictFinite } from "../lib/immunoprecipitation-bead-calc";

export function ImmunoprecipitationBeadDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"bead-slurry-capacity" | "lysate-input-scale" | "elution-laemmli-prep">("bead-slurry-capacity");
  const [abUg, setAbUg] = useState("5");
  const [lysUg, setLysUg] = useState("500");
  const [elUl, setElUl] = useState("40");

  const bRes = useMemo(() => {
    const u = parseStrictFinite(abUg);
    return u === null ? { ok: false as const, error: "Antibody mass must be finite." } : computeBeadSlurryCapacity({ antibodyUg: u });
  }, [abUg]);
  const lRes = useMemo(() => {
    const p = parseStrictFinite(lysUg);
    return p === null ? { ok: false as const, error: "Protein mass must be finite." } : computeLysateInputScale({ targetProteinUg: p, lysateConcUgUl: 2.5 });
  }, [lysUg]);
  const eRes = useMemo(() => {
    const v = parseStrictFinite(elUl);
    return v === null ? { ok: false as const, error: "Volume must be finite." } : computeElutionLaemmliPrep({ finalVolUl: v });
  }, [elUl]);
  const active = tab === "bead-slurry-capacity" ? bRes : tab === "lysate-input-scale" ? lRes : eRes;

  return (
    <Dialog open={open} onClose={onClose} title="Immunoprecipitation (IP) Bead & Elution Planner" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="ip-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="IP bead calculators">
          {([["bead-slurry-capacity", "Bead Slurry"], ["lysate-input-scale", "Lysate Input"], ["elution-laemmli-prep", "Laemmli Elution"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`ip-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "bead-slurry-capacity" && <label className="flex flex-col gap-1 text-secondary"><span>Antibody mass (µg)</span><input data-testid="ip-ab" value={abUg} onChange={(e) => setAbUg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "lysate-input-scale" && <label className="flex flex-col gap-1 text-secondary"><span>Target protein (µg)</span><input value={lysUg} onChange={(e) => setLysUg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "elution-laemmli-prep" && <label className="flex flex-col gap-1 text-secondary"><span>Elution volume (µL)</span><input value={elUl} onChange={(e) => setElUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="ip-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ip-output">
            {tab === "bead-slurry-capacity" && bRes.ok && <span>Slurry={bRes.slurryVolUl.toFixed(1)} µL</span>}
            {tab === "lysate-input-scale" && lRes.ok && <span>Lysate={lRes.lysateVolUl.toFixed(1)} µL</span>}
            {tab === "elution-laemmli-prep" && eRes.ok && <span>Stock={eRes.stockVolUl.toFixed(1)} µL</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
