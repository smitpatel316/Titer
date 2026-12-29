// Anion Gap & Osmolal Gap Dialog (Roadmap D4-177).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAnionGap, computeCalculatedOsmolality, computeOsmolalGap, parseStrictFinite } from "../lib/anion-osmolal-gap-calc";

export function AnionOsmolalGapDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"anion-gap" | "calculated-osmolality" | "osmolal-gap">("anion-gap");
  const [v0, setV0] = useState("140");
  const [v1, setV1] = useState("140");
  const [v2, setV2] = useState("310");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Sodium mmol/L (Cl 100, HCO3 24, albumin 4) must be a finite number." } : computeAnionGap({ sodium: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Sodium mmol/L (glucose 90, BUN 14) must be a finite number." } : computeCalculatedOsmolality({ sodium: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Measured osmolality (calculated 285) must be a finite number." } : computeOsmolalGap({ measuredOsm: v });
  }, [v2]);
  const active = tab === "anion-gap" ? r0 : tab === "calculated-osmolality" ? r1 : tab === "osmolal-gap" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Anion Gap & Osmolal Gap" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="aniongap-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Anion Gap & Osmolal Gap">
          {([["anion-gap", "Anion Gap"], ["calculated-osmolality", "Calc Osmolality"], ["osmolal-gap", "Osmolal Gap"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`aniongap-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "anion-gap" && <label className="flex flex-col gap-1 text-secondary"><span>Sodium mmol/L (Cl 100, HCO3 24, albumin 4)</span><input data-testid="aniongap-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "calculated-osmolality" && <label className="flex flex-col gap-1 text-secondary"><span>Sodium mmol/L (glucose 90, BUN 14)</span><input data-testid="aniongap-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "osmolal-gap" && <label className="flex flex-col gap-1 text-secondary"><span>Measured osmolality (calculated 285)</span><input data-testid="aniongap-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="aniongap-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="aniongap-output">
            {tab === "anion-gap" && r0.ok && <span>AG={r0.anionGap.toPrecision(4)} mEq/L</span>}
            {tab === "calculated-osmolality" && r1.ok && <span>Calc osm={r1.calculatedOsm.toPrecision(4)}</span>}
            {tab === "osmolal-gap" && r2.ok && <span>Gap={r2.osmolalGap.toPrecision(4)} mOsm/kg</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
