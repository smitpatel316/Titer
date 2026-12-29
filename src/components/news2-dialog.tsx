// NEWS2 Early Warning Score Dialog (Roadmap D4-191).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeNews2Total, computeNews2RedFlag, computeNews2Monitoring, parseStrictFinite } from "../lib/news2-early-warning-calc";

export function News2Dialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"total" | "red-flag" | "monitoring">("total");
  const [v0, setV0] = useState("7");
  const [v1, setV1] = useState("3");
  const [v2, setV2] = useState("5");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "NEWS2 aggregate score 0-20 must be a finite number." } : computeNews2Total({ score: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Single-parameter score 0-3 must be a finite number." } : computeNews2RedFlag({ parameterScore: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "NEWS2 aggregate score 0-20 must be a finite number." } : computeNews2Monitoring({ score: v });
  }, [v2]);
  const active = tab === "total" ? r0 : tab === "red-flag" ? r1 : tab === "monitoring" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="NEWS2 Early Warning Score" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="news2-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="NEWS2 Early Warning Score">
          {([["total", "Total"], ["red-flag", "Red Flag"], ["monitoring", "Monitoring"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`news2-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "total" && <label className="flex flex-col gap-1 text-secondary"><span>NEWS2 aggregate score 0-20</span><input data-testid="news2-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "red-flag" && <label className="flex flex-col gap-1 text-secondary"><span>Single-parameter score 0-3</span><input data-testid="news2-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "monitoring" && <label className="flex flex-col gap-1 text-secondary"><span>NEWS2 aggregate score 0-20</span><input data-testid="news2-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="news2-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="news2-output">
            {tab === "total" && r0.ok && <span>Band: {r0.band}</span>}
            {tab === "red-flag" && r1.ok && <span>Band: {r1.band}</span>}
            {tab === "monitoring" && r2.ok && <span>Band: {r2.band}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
