// Child-Pugh & MELD Scores Dialog (Roadmap D4-175).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMeld, computeMeldNa, computeChildPughClass, parseStrictFinite } from "../lib/child-pugh-meld-calc";

export function ChildPughMeldDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"meld" | "meld-na" | "child-pugh">("meld");
  const [v0, setV0] = useState("2");
  const [v1, setV1] = useState("130");
  const [v2, setV2] = useState("8");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Bilirubin mg/dL (INR 1.5, creatinine 1.2) must be a finite number." } : computeMeld({ bilirubinMgDl: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Sodium mmol/L (MELD 20) must be a finite number." } : computeMeldNa({ sodiumMmolL: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Total points (5-15) must be a finite number." } : computeChildPughClass({ points: v });
  }, [v2]);
  const active = tab === "meld" ? r0 : tab === "meld-na" ? r1 : tab === "child-pugh" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Child-Pugh & MELD Scores" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="meld-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Child-Pugh & MELD Scores">
          {([["meld", "MELD"], ["meld-na", "MELD-Na"], ["child-pugh", "Child-Pugh"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`meld-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "meld" && <label className="flex flex-col gap-1 text-secondary"><span>Bilirubin mg/dL (INR 1.5, creatinine 1.2)</span><input data-testid="meld-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "meld-na" && <label className="flex flex-col gap-1 text-secondary"><span>Sodium mmol/L (MELD 20)</span><input data-testid="meld-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "child-pugh" && <label className="flex flex-col gap-1 text-secondary"><span>Total points (5-15)</span><input data-testid="meld-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="meld-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="meld-output">
            {tab === "meld" && r0.ok && <span>MELD={r0.meld}</span>}
            {tab === "meld-na" && r1.ok && <span>MELD-Na={r1.meldNa}</span>}
            {tab === "child-pugh" && r2.ok && <span>Class {r2.klass}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
