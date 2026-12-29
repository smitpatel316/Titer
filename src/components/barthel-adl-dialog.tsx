// Barthel / Katz / Lawton ADL Bands Dialog (Roadmap D4-205).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBarthel, computeKatzAdl, computeLawtonIadl, parseStrictFinite } from "../lib/barthel-adl-bands-calc";

export function BarthelAdlDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"barthel" | "katz" | "lawton">("barthel");
  const [v0, setV0] = useState("60");
  const [v1, setV1] = useState("6");
  const [v2, setV2] = useState("4");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Barthel score 0-100 must be a finite number." } : computeBarthel({ score: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Katz ADL score 0-6 must be a finite number." } : computeKatzAdl({ score: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Lawton IADL score 0-8 must be a finite number." } : computeLawtonIadl({ score: v });
  }, [v2]);
  const active = tab === "barthel" ? r0 : tab === "katz" ? r1 : tab === "lawton" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Barthel / Katz / Lawton ADL Bands" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="adlbands-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Barthel / Katz / Lawton ADL Bands">
          {([["barthel", "Barthel"], ["katz", "Katz ADL"], ["lawton", "Lawton IADL"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`adlbands-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "barthel" && <label className="flex flex-col gap-1 text-secondary"><span>Barthel score 0-100</span><input data-testid="adlbands-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "katz" && <label className="flex flex-col gap-1 text-secondary"><span>Katz ADL score 0-6</span><input data-testid="adlbands-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "lawton" && <label className="flex flex-col gap-1 text-secondary"><span>Lawton IADL score 0-8</span><input data-testid="adlbands-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="adlbands-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="adlbands-output">
            {tab === "barthel" && r0.ok && <span>Band: {r0.band}</span>}
            {tab === "katz" && r1.ok && <span>Band: {r1.band}</span>}
            {tab === "lawton" && r2.ok && <span>Band: {r2.band}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
