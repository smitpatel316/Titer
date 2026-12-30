// qSOFA / SIRS / SOFA Bands Dialog (Roadmap D4-199).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeQsofa, computeSirs, computeSofaTotal, parseStrictFinite } from "../lib/qsofa-sirs-sepsis-calc";

export function QsofaSirsDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"qsofa" | "sirs" | "sofa">("qsofa");
  const [v0, setV0] = useState("2");
  const [v1, setV1] = useState("2");
  const [v2, setV2] = useState("6");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "qSOFA score 0-3 must be a finite number." } : computeQsofa({ score: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "SIRS criteria 0-4 must be a finite number." } : computeSirs({ score: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "SOFA total 0-24 must be a finite number." } : computeSofaTotal({ score: v });
  }, [v2]);
  const active = tab === "qsofa" ? r0 : tab === "sirs" ? r1 : tab === "sofa" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="qSOFA / SIRS / SOFA Bands" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="sepsisbands-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="qSOFA / SIRS / SOFA Bands">
          {([["qsofa", "qSOFA"], ["sirs", "SIRS"], ["sofa", "SOFA"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`sepsisbands-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "qsofa" && <label className="flex flex-col gap-1 text-secondary"><span>qSOFA score 0-3</span><input data-testid="sepsisbands-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "sirs" && <label className="flex flex-col gap-1 text-secondary"><span>SIRS criteria 0-4</span><input data-testid="sepsisbands-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "sofa" && <label className="flex flex-col gap-1 text-secondary"><span>SOFA total 0-24</span><input data-testid="sepsisbands-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="sepsisbands-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sepsisbands-output">
            {tab === "qsofa" && r0.ok && <span>Band: {r0.band}</span>}
            {tab === "sirs" && r1.ok && <span>Band: {r1.band}</span>}
            {tab === "sofa" && r2.ok && <span>Band: {r2.band}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
