// CURB-65 Pneumonia Score Dialog (Roadmap D4-187).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCurb65Mortality, computeCurb65Band, computeCurb65Urea, parseStrictFinite } from "../lib/curb65-pneumonia-score-calc";

export function Curb65Dialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"mortality" | "band" | "urea">("mortality");
  const [v0, setV0] = useState("2");
  const [v1, setV1] = useState("2");
  const [v2, setV2] = useState("8");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "CURB-65 score 0-5 must be a finite number." } : computeCurb65Mortality({ score: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "CURB-65 score 0-5 must be a finite number." } : computeCurb65Band({ score: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Urea mmol/L must be a finite number." } : computeCurb65Urea({ ureaMmolL: v });
  }, [v2]);
  const active = tab === "mortality" ? r0 : tab === "band" ? r1 : tab === "urea" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="CURB-65 Pneumonia Score" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="curb65-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="CURB-65 Pneumonia Score">
          {([["mortality", "Mortality"], ["band", "Band"], ["urea", "Urea"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`curb65-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "mortality" && <label className="flex flex-col gap-1 text-secondary"><span>CURB-65 score 0-5</span><input data-testid="curb65-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "band" && <label className="flex flex-col gap-1 text-secondary"><span>CURB-65 score 0-5</span><input data-testid="curb65-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "urea" && <label className="flex flex-col gap-1 text-secondary"><span>Urea mmol/L</span><input data-testid="curb65-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="curb65-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="curb65-output">
            {tab === "mortality" && r0.ok && <span>{r0.mortalityPct}% mortality</span>}
            {tab === "band" && r1.ok && <span>Band: {r1.band}</span>}
            {tab === "urea" && r2.ok && <span>{r2.points} points</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
