// USP <905> Content Uniformity Dialog (Roadmap D4-174).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeContentUniformityAv, computeMaxSdForAv, computeUnitDeviation, parseStrictFinite } from "../lib/usp905-content-uniformity-calc";

export function Usp905ContentUniformityDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"acceptance-value" | "max-sd" | "unit-deviation">("acceptance-value");
  const [v0, setV0] = useState("100");
  const [v1, setV1] = useState("100");
  const [v2, setV2] = useState("130");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Mean % label claim (SD 2%, n = 10) must be a finite number." } : computeContentUniformityAv({ meanPct: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Mean % label claim (n = 10, L1 = 15) must be a finite number." } : computeMaxSdForAv({ meanPct: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Unit % label claim (M = 100%) must be a finite number." } : computeUnitDeviation({ unitPct: v });
  }, [v2]);
  const active = tab === "acceptance-value" ? r0 : tab === "max-sd" ? r1 : tab === "unit-deviation" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="USP <905> Content Uniformity" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="usp905-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="USP <905> Content Uniformity">
          {([["acceptance-value", "Acceptance Value"], ["max-sd", "Max SD"], ["unit-deviation", "Unit Deviation"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`usp905-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "acceptance-value" && <label className="flex flex-col gap-1 text-secondary"><span>Mean % label claim (SD 2%, n = 10)</span><input data-testid="usp905-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "max-sd" && <label className="flex flex-col gap-1 text-secondary"><span>Mean % label claim (n = 10, L1 = 15)</span><input data-testid="usp905-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "unit-deviation" && <label className="flex flex-col gap-1 text-secondary"><span>Unit % label claim (M = 100%)</span><input data-testid="usp905-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="usp905-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="usp905-output">
            {tab === "acceptance-value" && r0.ok && <span>AV={r0.acceptanceValue.toPrecision(4)}</span>}
            {tab === "max-sd" && r1.ok && <span>{r1.maxSdPct >= 0 ? `Max SD=${r1.maxSdPct.toPrecision(4)}%` : "Max SD=none (mean alone exceeds L1)"}</span>}
            {tab === "unit-deviation" && r2.ok && <span>Deviation={r2.deviationPct.toPrecision(4)}%</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
