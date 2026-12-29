// Glasgow Coma Scale Dialog (Roadmap D4-183).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGcsTotal, computeGcsSeverity, computeGcsAirway, parseStrictFinite } from "../lib/glasgow-coma-scale-calc";

export function GlasgowComaDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"total" | "severity" | "airway">("total");
  const [v0, setV0] = useState("4");
  const [v1, setV1] = useState("8");
  const [v2, setV2] = useState("8");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Eye response 1-4 (verbal 5, motor 6) must be a finite number." } : computeGcsTotal({ eye: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "GCS total 3-15 must be a finite number." } : computeGcsSeverity({ total: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "GCS total 3-15 must be a finite number." } : computeGcsAirway({ total: v });
  }, [v2]);
  const active = tab === "total" ? r0 : tab === "severity" ? r1 : tab === "airway" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Glasgow Coma Scale" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="gcs-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Glasgow Coma Scale">
          {([["total", "Total"], ["severity", "Severity"], ["airway", "Airway"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`gcs-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "total" && <label className="flex flex-col gap-1 text-secondary"><span>Eye response 1-4 (verbal 5, motor 6)</span><input data-testid="gcs-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "severity" && <label className="flex flex-col gap-1 text-secondary"><span>GCS total 3-15</span><input data-testid="gcs-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "airway" && <label className="flex flex-col gap-1 text-secondary"><span>GCS total 3-15</span><input data-testid="gcs-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="gcs-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gcs-output">
            {tab === "total" && r0.ok && <span>GCS {r0.total} ({r0.band})</span>}
            {tab === "severity" && r1.ok && <span>Band: {r1.band}</span>}
            {tab === "airway" && r2.ok && <span>At/below 8: {r2.atOrBelow8 ? "yes" : "no"}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
