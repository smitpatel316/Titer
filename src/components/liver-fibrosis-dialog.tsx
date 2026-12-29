// Liver Fibrosis Score Bands Dialog (Roadmap D4-193).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFib4, computeApri, computeNfs, parseStrictFinite } from "../lib/liver-fibrosis-scores-calc";

export function LiverFibrosisDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"fib4" | "apri" | "nfs">("fib4");
  const [v0, setV0] = useState("1.2");
  const [v1, setV1] = useState("0.4");
  const [v2, setV2] = useState("-2");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "FIB-4 value must be a finite number." } : computeFib4({ fib4: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "APRI value must be a finite number." } : computeApri({ apri: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "NAFLD fibrosis score must be a finite number." } : computeNfs({ nfs: v });
  }, [v2]);
  const active = tab === "fib4" ? r0 : tab === "apri" ? r1 : tab === "nfs" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Liver Fibrosis Score Bands" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="fibrosis-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Liver Fibrosis Score Bands">
          {([["fib4", "FIB-4"], ["apri", "APRI"], ["nfs", "NFS"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`fibrosis-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "fib4" && <label className="flex flex-col gap-1 text-secondary"><span>FIB-4 value</span><input data-testid="fibrosis-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "apri" && <label className="flex flex-col gap-1 text-secondary"><span>APRI value</span><input data-testid="fibrosis-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "nfs" && <label className="flex flex-col gap-1 text-secondary"><span>NAFLD fibrosis score</span><input data-testid="fibrosis-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="fibrosis-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fibrosis-output">
            {tab === "fib4" && r0.ok && <span>Band: {r0.band}</span>}
            {tab === "apri" && r1.ok && <span>Band: {r1.band}</span>}
            {tab === "nfs" && r2.ok && <span>Band: {r2.band}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
