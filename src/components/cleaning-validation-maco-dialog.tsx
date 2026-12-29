// Cleaning Validation MACO, Swab & Rinse Limits Dialog (Roadmap D4-167).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMaco, computeSwabLimit, computeRinseLimit, parseStrictFinite } from "../lib/cleaning-validation-maco-calc";

export function CleaningValidationMacoDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"maco" | "swab" | "rinse">("maco");
  const [v0, setV0] = useState("100");
  const [v1, setV1] = useState("10000");
  const [v2, setV2] = useState("10");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Next batch kg (prev TDD 10 mg, next TDD 500 mg, SF 1000) must be a finite number." } : computeMaco({ nextBatchKg: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Total contact area cm2 (MACO 2000 mg, 25 cm2 swab, 80% recovery) must be a finite number." } : computeSwabLimit({ totalSurfaceCm2: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Final rinse volume L (MACO 2000 mg) must be a finite number." } : computeRinseLimit({ rinseVolumeL: v });
  }, [v2]);
  const active = tab === "maco" ? r0 : tab === "swab" ? r1 : tab === "rinse" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Cleaning Validation MACO, Swab & Rinse Limits" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="maco-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Cleaning Validation MACO, Swab & Rinse Limits">
          {([["maco", "MACO"], ["swab", "Swab"], ["rinse", "Rinse"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`maco-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "maco" && <label className="flex flex-col gap-1 text-secondary"><span>Next batch kg (prev TDD 10 mg, next TDD 500 mg, SF 1000)</span><input data-testid="maco-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "swab" && <label className="flex flex-col gap-1 text-secondary"><span>Total contact area cm2 (MACO 2000 mg, 25 cm2 swab, 80% recovery)</span><input data-testid="maco-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "rinse" && <label className="flex flex-col gap-1 text-secondary"><span>Final rinse volume L (MACO 2000 mg)</span><input data-testid="maco-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="maco-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="maco-output">
            {tab === "maco" && r0.ok && <span>MACO={r0.macoMg.toPrecision(4)} mg</span>}
            {tab === "swab" && r1.ok && <span>{r1.ugPerSwab.toPrecision(4)} ug/swab</span>}
            {tab === "rinse" && r2.ok && <span>Limit={r2.mgPerL.toPrecision(4)} mg/L</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
