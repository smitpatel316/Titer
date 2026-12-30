// Opioid MME Bands Dialog (Roadmap D4-200).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMmeBand, computeOxycodoneMme, computeHydrocodoneMme, parseStrictFinite } from "../lib/opioid-mme-bands-calc";

export function OpioidMmeDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"band" | "oxycodone" | "hydrocodone">("band");
  const [v0, setV0] = useState("60");
  const [v1, setV1] = useState("40");
  const [v2, setV2] = useState("30");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "MME per day must be a finite number." } : computeMmeBand({ mmePerDay: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Oxycodone mg/day must be a finite number." } : computeOxycodoneMme({ mgPerDay: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Hydrocodone mg/day must be a finite number." } : computeHydrocodoneMme({ mgPerDay: v });
  }, [v2]);
  const active = tab === "band" ? r0 : tab === "oxycodone" ? r1 : tab === "hydrocodone" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Opioid MME Bands" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="opioidmme-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Opioid MME Bands">
          {([["band", "MME band"], ["oxycodone", "Oxycodone"], ["hydrocodone", "Hydrocodone"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`opioidmme-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "band" && <label className="flex flex-col gap-1 text-secondary"><span>MME per day</span><input data-testid="opioidmme-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "oxycodone" && <label className="flex flex-col gap-1 text-secondary"><span>Oxycodone mg/day</span><input data-testid="opioidmme-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "hydrocodone" && <label className="flex flex-col gap-1 text-secondary"><span>Hydrocodone mg/day</span><input data-testid="opioidmme-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="opioidmme-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="opioidmme-output">
            {tab === "band" && r0.ok && <span>Band: {r0.band}</span>}
            {tab === "oxycodone" && r1.ok && <span>Band: {r1.band}</span>}
            {tab === "hydrocodone" && r2.ok && <span>Band: {r2.band}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
