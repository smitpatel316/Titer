// Statin Intensity Bands Dialog (Roadmap D4-202).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAtorvastatinIntensity, computeRosuvastatinIntensity, computeSimvastatinIntensity, parseStrictFinite } from "../lib/statin-intensity-bands-calc";

export function StatinIntensityDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"atorvastatin" | "rosuvastatin" | "simvastatin">("atorvastatin");
  const [v0, setV0] = useState("40");
  const [v1, setV1] = useState("10");
  const [v2, setV2] = useState("20");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Atorvastatin mg/day must be a finite number." } : computeAtorvastatinIntensity({ mgPerDay: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Rosuvastatin mg/day must be a finite number." } : computeRosuvastatinIntensity({ mgPerDay: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Simvastatin mg/day must be a finite number." } : computeSimvastatinIntensity({ mgPerDay: v });
  }, [v2]);
  const active = tab === "atorvastatin" ? r0 : tab === "rosuvastatin" ? r1 : tab === "simvastatin" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Statin Intensity Bands" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="statinintensity-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Statin Intensity Bands">
          {([["atorvastatin", "Atorvastatin"], ["rosuvastatin", "Rosuvastatin"], ["simvastatin", "Simvastatin"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`statinintensity-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "atorvastatin" && <label className="flex flex-col gap-1 text-secondary"><span>Atorvastatin mg/day</span><input data-testid="statinintensity-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "rosuvastatin" && <label className="flex flex-col gap-1 text-secondary"><span>Rosuvastatin mg/day</span><input data-testid="statinintensity-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "simvastatin" && <label className="flex flex-col gap-1 text-secondary"><span>Simvastatin mg/day</span><input data-testid="statinintensity-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="statinintensity-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="statinintensity-output">
            {tab === "atorvastatin" && r0.ok && <span>Band: {r0.band}</span>}
            {tab === "rosuvastatin" && r1.ok && <span>Band: {r1.band}</span>}
            {tab === "simvastatin" && r2.ok && <span>Band: {r2.band}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
