// PHQ-9 / GAD-7 Severity Bands Dialog (Roadmap D4-195).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePhq9, computeGad7, computePhq2, parseStrictFinite } from "../lib/phq9-gad7-severity-calc";

export function PhqGadDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"phq9" | "gad7" | "phq2">("phq9");
  const [v0, setV0] = useState("12");
  const [v1, setV1] = useState("8");
  const [v2, setV2] = useState("3");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "PHQ-9 score 0-27 must be a finite number." } : computePhq9({ score: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "GAD-7 score 0-21 must be a finite number." } : computeGad7({ score: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "PHQ-2 score 0-6 must be a finite number." } : computePhq2({ score: v });
  }, [v2]);
  const active = tab === "phq9" ? r0 : tab === "gad7" ? r1 : tab === "phq2" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="PHQ-9 / GAD-7 Severity Bands" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="phqgad-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="PHQ-9 / GAD-7 Severity Bands">
          {([["phq9", "PHQ-9"], ["gad7", "GAD-7"], ["phq2", "PHQ-2"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`phqgad-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "phq9" && <label className="flex flex-col gap-1 text-secondary"><span>PHQ-9 score 0-27</span><input data-testid="phqgad-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "gad7" && <label className="flex flex-col gap-1 text-secondary"><span>GAD-7 score 0-21</span><input data-testid="phqgad-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "phq2" && <label className="flex flex-col gap-1 text-secondary"><span>PHQ-2 score 0-6</span><input data-testid="phqgad-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="phqgad-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="phqgad-output">
            {tab === "phq9" && r0.ok && <span>Band: {r0.band}</span>}
            {tab === "gad7" && r1.ok && <span>Band: {r1.band}</span>}
            {tab === "phq2" && r2.ok && <span>Band: {r2.band}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
