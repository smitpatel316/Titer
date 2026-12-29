// Charlson Comorbidity Index Dialog (Roadmap D4-201).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCharlsonBand, computeCharlsonAgePoints, computeCharlsonSurvival, parseStrictFinite } from "../lib/charlson-comorbidity-calc";

export function CharlsonDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"band" | "age" | "survival">("band");
  const [v0, setV0] = useState("3");
  const [v1, setV1] = useState("72");
  const [v2, setV2] = useState("3");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Charlson score 0-40 must be a finite number." } : computeCharlsonBand({ score: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Age (years) must be a finite number." } : computeCharlsonAgePoints({ ageYears: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Charlson score 0-40 must be a finite number." } : computeCharlsonSurvival({ score: v });
  }, [v2]);
  const active = tab === "band" ? r0 : tab === "age" ? r1 : tab === "survival" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Charlson Comorbidity Index" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="charlson-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Charlson Comorbidity Index">
          {([["band", "Score band"], ["age", "Age points"], ["survival", "Survival"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`charlson-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "band" && <label className="flex flex-col gap-1 text-secondary"><span>Charlson score 0-40</span><input data-testid="charlson-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "age" && <label className="flex flex-col gap-1 text-secondary"><span>Age (years)</span><input data-testid="charlson-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "survival" && <label className="flex flex-col gap-1 text-secondary"><span>Charlson score 0-40</span><input data-testid="charlson-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="charlson-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="charlson-output">
            {tab === "band" && r0.ok && <span>Band: {r0.band}</span>}
            {tab === "age" && r1.ok && <span>Band: {r1.band}</span>}
            {tab === "survival" && r2.ok && <span>Band: {r2.band}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
