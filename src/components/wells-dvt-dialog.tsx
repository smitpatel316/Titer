// Wells DVT Score Dialog (Roadmap D4-189).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeWellsTwoTier, computeWellsThreeTier, computeWellsCalf, parseStrictFinite } from "../lib/wells-dvt-score-calc";

export function WellsDvtDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"two-tier" | "three-tier" | "calf">("two-tier");
  const [v0, setV0] = useState("2");
  const [v1, setV1] = useState("0");
  const [v2, setV2] = useState("3.5");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Wells score -2 to 9 must be a finite number." } : computeWellsTwoTier({ score: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Wells score -2 to 9 must be a finite number." } : computeWellsThreeTier({ score: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Calf difference (cm) must be a finite number." } : computeWellsCalf({ calfDifferenceCm: v });
  }, [v2]);
  const active = tab === "two-tier" ? r0 : tab === "three-tier" ? r1 : tab === "calf" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Wells DVT Score" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="wellsdvt-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Wells DVT Score">
          {([["two-tier", "Two-Tier"], ["three-tier", "Three-Tier"], ["calf", "Calf"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`wellsdvt-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "two-tier" && <label className="flex flex-col gap-1 text-secondary"><span>Wells score -2 to 9</span><input data-testid="wellsdvt-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "three-tier" && <label className="flex flex-col gap-1 text-secondary"><span>Wells score -2 to 9</span><input data-testid="wellsdvt-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "calf" && <label className="flex flex-col gap-1 text-secondary"><span>Calf difference (cm)</span><input data-testid="wellsdvt-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="wellsdvt-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="wellsdvt-output">
            {tab === "two-tier" && r0.ok && <span>Band: {r0.band}</span>}
            {tab === "three-tier" && r1.ok && <span>Band: {r1.band}</span>}
            {tab === "calf" && r2.ok && <span>{r2.points} points</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
