// Benzodiazepine Equivalents Dialog (Roadmap D4-204).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAlprazolamDiazepamEquiv, computeClonazepamDiazepamEquiv, computeLorazepamDiazepamEquiv, parseStrictFinite } from "../lib/benzodiazepine-equivalents-calc";

export function BenzoEquivDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"alprazolam" | "clonazepam" | "lorazepam">("alprazolam");
  const [v0, setV0] = useState("1");
  const [v1, setV1] = useState("0.5");
  const [v2, setV2] = useState("2");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Alprazolam mg/day must be a finite number." } : computeAlprazolamDiazepamEquiv({ mgPerDay: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Clonazepam mg/day must be a finite number." } : computeClonazepamDiazepamEquiv({ mgPerDay: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Lorazepam mg/day must be a finite number." } : computeLorazepamDiazepamEquiv({ mgPerDay: v });
  }, [v2]);
  const active = tab === "alprazolam" ? r0 : tab === "clonazepam" ? r1 : tab === "lorazepam" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Benzodiazepine Equivalents" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="benzoequiv-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Benzodiazepine Equivalents">
          {([["alprazolam", "Alprazolam"], ["clonazepam", "Clonazepam"], ["lorazepam", "Lorazepam"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`benzoequiv-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "alprazolam" && <label className="flex flex-col gap-1 text-secondary"><span>Alprazolam mg/day</span><input data-testid="benzoequiv-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "clonazepam" && <label className="flex flex-col gap-1 text-secondary"><span>Clonazepam mg/day</span><input data-testid="benzoequiv-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "lorazepam" && <label className="flex flex-col gap-1 text-secondary"><span>Lorazepam mg/day</span><input data-testid="benzoequiv-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="benzoequiv-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="benzoequiv-output">
            {tab === "alprazolam" && r0.ok && <span>Band: {r0.band}</span>}
            {tab === "clonazepam" && r1.ok && <span>Band: {r1.band}</span>}
            {tab === "lorazepam" && r2.ok && <span>Band: {r2.band}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
