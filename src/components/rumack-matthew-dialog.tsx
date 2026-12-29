// Acetaminophen Rumack-Matthew Dialog (Roadmap D4-196).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRumack4h, computeRumack8h, computeRumack12h, parseStrictFinite } from "../lib/acetaminophen-rumack-matthew-calc";

export function RumackMatthewDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"4h" | "8h" | "12h">("4h");
  const [v0, setV0] = useState("200");
  const [v1, setV1] = useState("50");
  const [v2, setV2] = useState("20");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Level at 4 h (mcg/mL) must be a finite number." } : computeRumack4h({ levelMcgMl: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Level at 8 h (mcg/mL) must be a finite number." } : computeRumack8h({ levelMcgMl: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Level at 12 h (mcg/mL) must be a finite number." } : computeRumack12h({ levelMcgMl: v });
  }, [v2]);
  const active = tab === "4h" ? r0 : tab === "8h" ? r1 : tab === "12h" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Acetaminophen Rumack-Matthew" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="rumack-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Acetaminophen Rumack-Matthew">
          {([["4h", "4 h"], ["8h", "8 h"], ["12h", "12 h"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`rumack-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "4h" && <label className="flex flex-col gap-1 text-secondary"><span>Level at 4 h (mcg/mL)</span><input data-testid="rumack-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "8h" && <label className="flex flex-col gap-1 text-secondary"><span>Level at 8 h (mcg/mL)</span><input data-testid="rumack-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "12h" && <label className="flex flex-col gap-1 text-secondary"><span>Level at 12 h (mcg/mL)</span><input data-testid="rumack-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="rumack-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rumack-output">
            {tab === "4h" && r0.ok && <span>Band: {r0.band}</span>}
            {tab === "8h" && r1.ok && <span>Band: {r1.band}</span>}
            {tab === "12h" && r2.ok && <span>Band: {r2.band}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
