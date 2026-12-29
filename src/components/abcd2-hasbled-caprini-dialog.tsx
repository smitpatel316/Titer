// ABCD2 / HAS-BLED / Caprini Bands Dialog (Roadmap D4-197).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAbcd2, computeHasBled, computeCaprini, parseStrictFinite } from "../lib/abcd2-hasbled-caprini-calc";

export function Abcd2HasBledCapriniDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"abcd2" | "has-bled" | "caprini">("abcd2");
  const [v0, setV0] = useState("5");
  const [v1, setV1] = useState("3");
  const [v2, setV2] = useState("6");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "ABCD2 score 0-7 must be a finite number." } : computeAbcd2({ score: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "HAS-BLED score 0-9 must be a finite number." } : computeHasBled({ score: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Caprini score must be a finite number." } : computeCaprini({ score: v });
  }, [v2]);
  const active = tab === "abcd2" ? r0 : tab === "has-bled" ? r1 : tab === "caprini" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="ABCD2 / HAS-BLED / Caprini Bands" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="riskbands-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="ABCD2 / HAS-BLED / Caprini Bands">
          {([["abcd2", "ABCD2"], ["has-bled", "HAS-BLED"], ["caprini", "Caprini"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`riskbands-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "abcd2" && <label className="flex flex-col gap-1 text-secondary"><span>ABCD2 score 0-7</span><input data-testid="riskbands-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "has-bled" && <label className="flex flex-col gap-1 text-secondary"><span>HAS-BLED score 0-9</span><input data-testid="riskbands-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "caprini" && <label className="flex flex-col gap-1 text-secondary"><span>Caprini score</span><input data-testid="riskbands-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="riskbands-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="riskbands-output">
            {tab === "abcd2" && r0.ok && <span>Band: {r0.band}</span>}
            {tab === "has-bled" && r1.ok && <span>Band: {r1.band}</span>}
            {tab === "caprini" && r2.ok && <span>Band: {r2.band}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
