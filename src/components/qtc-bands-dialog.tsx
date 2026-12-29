// QTc Bands & RR Heart Rate Dialog (Roadmap D4-198).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeQtcBand, computeQtcDelta, computeHeartRateFromRr, parseStrictFinite } from "../lib/qtc-correction-bands-calc";

export function QtcBandsDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"band" | "delta" | "rr">("band");
  const [v0, setV0] = useState("480");
  const [v1, setV1] = useState("70");
  const [v2, setV2] = useState("1000");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "QTc (ms) must be a finite number." } : computeQtcBand({ qtcMs: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Change in QTc (ms) must be a finite number." } : computeQtcDelta({ deltaMs: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "RR interval (ms) must be a finite number." } : computeHeartRateFromRr({ rrMs: v });
  }, [v2]);
  const active = tab === "band" ? r0 : tab === "delta" ? r1 : tab === "rr" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="QTc Bands & RR Heart Rate" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="qtcbands-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="QTc Bands & RR Heart Rate">
          {([["band", "QTc band"], ["delta", "Delta"], ["rr", "RR to HR"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`qtcbands-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "band" && <label className="flex flex-col gap-1 text-secondary"><span>QTc (ms)</span><input data-testid="qtcbands-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "delta" && <label className="flex flex-col gap-1 text-secondary"><span>Change in QTc (ms)</span><input data-testid="qtcbands-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "rr" && <label className="flex flex-col gap-1 text-secondary"><span>RR interval (ms)</span><input data-testid="qtcbands-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="qtcbands-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="qtcbands-output">
            {tab === "band" && r0.ok && <span>Band: {r0.band}</span>}
            {tab === "delta" && r1.ok && <span>Band: {r1.band}</span>}
            {tab === "rr" && r2.ok && <span>Band: {r2.band}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
