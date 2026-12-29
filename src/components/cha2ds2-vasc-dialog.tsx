// CHA2DS2-VASc Stroke Risk Dialog (Roadmap D4-185).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCha2ds2Risk, computeCha2ds2Band, computeCha2ds2AgePoints, parseStrictFinite } from "../lib/cha2ds2-vasc-risk-calc";

export function Cha2ds2VascDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"risk" | "band" | "age-points">("risk");
  const [v0, setV0] = useState("2");
  const [v1, setV1] = useState("2");
  const [v2, setV2] = useState("75");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "CHA2DS2-VASc score 0-9 must be a finite number." } : computeCha2ds2Risk({ score: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "CHA2DS2-VASc score 0-9 must be a finite number." } : computeCha2ds2Band({ score: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Age (years) must be a finite number." } : computeCha2ds2AgePoints({ age: v });
  }, [v2]);
  const active = tab === "risk" ? r0 : tab === "band" ? r1 : tab === "age-points" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="CHA2DS2-VASc Stroke Risk" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="cha2ds2-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="CHA2DS2-VASc Stroke Risk">
          {([["risk", "Risk"], ["band", "Band"], ["age-points", "Age Points"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`cha2ds2-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "risk" && <label className="flex flex-col gap-1 text-secondary"><span>CHA2DS2-VASc score 0-9</span><input data-testid="cha2ds2-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "band" && <label className="flex flex-col gap-1 text-secondary"><span>CHA2DS2-VASc score 0-9</span><input data-testid="cha2ds2-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "age-points" && <label className="flex flex-col gap-1 text-secondary"><span>Age (years)</span><input data-testid="cha2ds2-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="cha2ds2-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cha2ds2-output">
            {tab === "risk" && r0.ok && <span>{r0.annualStrokePct}%/year</span>}
            {tab === "band" && r1.ok && <span>Band: {r1.band}</span>}
            {tab === "age-points" && r2.ok && <span>{r2.points} points</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
