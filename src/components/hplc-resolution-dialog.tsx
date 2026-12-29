// HPLC Resolution & Plates Dialog (Roadmap D4-182).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHplcResolution, computeHplcPlates, computeUspTailing, parseStrictFinite } from "../lib/hplc-resolution-plates-calc";

export function HplcResolutionDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"resolution" | "plates" | "tailing">("resolution");
  const [v0, setV0] = useState("0.6");
  const [v1, setV1] = useState("5");
  const [v2, setV2] = useState("0.12");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Retention difference min (widths 0.20/0.24) must be a finite number." } : computeHplcResolution({ retentionDiffMin: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Retention min (width 0.20, column 150 mm) must be a finite number." } : computeHplcPlates({ retentionMin: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Back half-width (front 0.10) must be a finite number." } : computeUspTailing({ backWidth: v });
  }, [v2]);
  const active = tab === "resolution" ? r0 : tab === "plates" ? r1 : tab === "tailing" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="HPLC Resolution & Plates" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="hplcres-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="HPLC Resolution & Plates">
          {([["resolution", "Resolution"], ["plates", "Plates"], ["tailing", "Tailing"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`hplcres-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "resolution" && <label className="flex flex-col gap-1 text-secondary"><span>Retention difference min (widths 0.20/0.24)</span><input data-testid="hplcres-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "plates" && <label className="flex flex-col gap-1 text-secondary"><span>Retention min (width 0.20, column 150 mm)</span><input data-testid="hplcres-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "tailing" && <label className="flex flex-col gap-1 text-secondary"><span>Back half-width (front 0.10)</span><input data-testid="hplcres-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="hplcres-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hplcres-output">
            {tab === "resolution" && r0.ok && <span>Rs={r0.resolution.toPrecision(4)}</span>}
            {tab === "plates" && r1.ok && <span>N={r1.plates.toPrecision(5)}</span>}
            {tab === "tailing" && r2.ok && <span>T={r2.tailing.toPrecision(4)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
