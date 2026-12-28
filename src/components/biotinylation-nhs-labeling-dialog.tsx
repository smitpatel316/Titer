// NHS Biotinylation & Dye DOL Dialog (Roadmap D4-146).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDyeDolA280, computeHabaBiotinDol, computeNhsReagentExcess, parseStrictFinite } from "../lib/biotinylation-nhs-labeling-calc";

export function BiotinylationNhsLabelingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"nhs-reagent-excess" | "haba-biotin-dol" | "dye-dol-a280">("nhs-reagent-excess");
  const [mg, setMg] = useState("2");
  const [a500, setA500] = useState("0.22");
  const [aMax, setAMax] = useState("0.45");

  const nhsRes = useMemo(() => {
    const m = parseStrictFinite(mg);
    return m === null ? { ok: false as const, error: "Mass must be finite." } : computeNhsReagentExcess({ proteinMg: m, proteinMwKda: 150 });
  }, [mg]);
  const habaRes = useMemo(() => {
    const a = parseStrictFinite(a500);
    return a === null ? { ok: false as const, error: "A500 must be finite." } : computeHabaBiotinDol({ a500Before: 0.9, a500After: a, proteinConcMgMl: 1, proteinMwKda: 150 });
  }, [a500]);
  const dyeRes = useMemo(() => {
    const d = parseStrictFinite(aMax);
    return d === null ? { ok: false as const, error: "Amax must be finite." } : computeDyeDolA280({ a280: 1.0, aMax: d, epsProtein: 210000, epsDye: 150000, correctionFactor: 0.08 });
  }, [aMax]);
  const active = tab === "nhs-reagent-excess" ? nhsRes : tab === "haba-biotin-dol" ? habaRes : dyeRes;

  return (
    <Dialog open={open} onClose={onClose} title="NHS Biotinylation & Dye DOL" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="nhs-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="NHS labeling calculators">
          {([["nhs-reagent-excess", "NHS Excess"], ["haba-biotin-dol", "HABA DOL"], ["dye-dol-a280", "Dye DOL"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`nhs-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "nhs-reagent-excess" && <label className="flex flex-col gap-1 text-secondary"><span>Protein mass (mg)</span><input data-testid="nhs-mg" value={mg} onChange={(e) => setMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "haba-biotin-dol" && <label className="flex flex-col gap-1 text-secondary"><span>HABA A500 after sample</span><input value={a500} onChange={(e) => setA500(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "dye-dol-a280" && <label className="flex flex-col gap-1 text-secondary"><span>Dye Amax</span><input value={aMax} onChange={(e) => setAMax(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="nhs-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="nhs-output">
            {tab === "nhs-reagent-excess" && nhsRes.ok && <span>Vol={nhsRes.reagentUl.toFixed(1)} µL</span>}
            {tab === "haba-biotin-dol" && habaRes.ok && <span>DOL={habaRes.dol.toFixed(2)}</span>}
            {tab === "dye-dol-a280" && dyeRes.ok && <span>DyeDOL={dyeRes.dol.toFixed(2)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}