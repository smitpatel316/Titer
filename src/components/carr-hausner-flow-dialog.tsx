// Carr Index, Hausner Ratio & Angle of Repose Dialog (Roadmap D4-176).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCarrHausner, computeAngleOfRepose, computeTappedFromCarr, parseStrictFinite } from "../lib/carr-hausner-flow-calc";

export function CarrHausnerFlowDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"carr-hausner" | "angle-of-repose" | "tapped-from-carr">("carr-hausner");
  const [v0, setV0] = useState("0.625");
  const [v1, setV1] = useState("5");
  const [v2, setV2] = useState("20");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Tapped density g/mL (bulk 0.5 g/mL) must be a finite number." } : computeCarrHausner({ tappedDensity: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Pile height cm (radius 5 cm) must be a finite number." } : computeAngleOfRepose({ pileHeightCm: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Carr index % (bulk 0.5 g/mL) must be a finite number." } : computeTappedFromCarr({ carrIndexPct: v });
  }, [v2]);
  const active = tab === "carr-hausner" ? r0 : tab === "angle-of-repose" ? r1 : tab === "tapped-from-carr" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Carr Index, Hausner Ratio & Angle of Repose" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="carr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Carr Index, Hausner Ratio & Angle of Repose">
          {([["carr-hausner", "Carr / Hausner"], ["angle-of-repose", "Angle of Repose"], ["tapped-from-carr", "Tapped from Carr"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`carr-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "carr-hausner" && <label className="flex flex-col gap-1 text-secondary"><span>Tapped density g/mL (bulk 0.5 g/mL)</span><input data-testid="carr-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "angle-of-repose" && <label className="flex flex-col gap-1 text-secondary"><span>Pile height cm (radius 5 cm)</span><input data-testid="carr-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "tapped-from-carr" && <label className="flex flex-col gap-1 text-secondary"><span>Carr index % (bulk 0.5 g/mL)</span><input data-testid="carr-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="carr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="carr-output">
            {tab === "carr-hausner" && r0.ok && <span>Carr={r0.carrIndex.toPrecision(4)}% Hausner={r0.hausnerRatio.toPrecision(4)}</span>}
            {tab === "angle-of-repose" && r1.ok && <span>Angle={r1.angleDeg.toPrecision(4)} deg</span>}
            {tab === "tapped-from-carr" && r2.ok && <span>Tapped={r2.tappedDensity.toPrecision(4)} g/mL</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
