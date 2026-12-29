// Autoclave F0 Lethality & Log Reduction Dialog (Roadmap D4-159).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAutoclaveF0, computeAutoclaveLogReduction, computeAutoclaveRequiredTime, parseStrictFinite } from "../lib/autoclave-f0-lethality-calc";

export function AutoclaveF0LethalityDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"f0" | "log-reduction" | "required-time">("f0");
  const [v0, setV0] = useState("121.1");
  const [v1, setV1] = useState("18");
  const [v2, setV2] = useState("12");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Temperature C (15 min hold) must be a finite number." } : computeAutoclaveF0({ tempC: v, minutes: 15 });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "F0 min (D121 = 1.5 min) must be a finite number." } : computeAutoclaveLogReduction({ f0Min: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Target log reduction (121.1 C) must be a finite number." } : computeAutoclaveRequiredTime({ targetLogReduction: v });
  }, [v2]);
  const active = tab === "f0" ? r0 : tab === "log-reduction" ? r1 : tab === "required-time" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Autoclave F0 Lethality & Log Reduction" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="autoclave-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Autoclave F0 Lethality & Log Reduction">
          {([["f0", "F0"], ["log-reduction", "Log Reduction"], ["required-time", "Required Time"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`autoclave-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "f0" && <label className="flex flex-col gap-1 text-secondary"><span>Temperature C (15 min hold)</span><input data-testid="autoclave-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "log-reduction" && <label className="flex flex-col gap-1 text-secondary"><span>F0 min (D121 = 1.5 min)</span><input data-testid="autoclave-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "required-time" && <label className="flex flex-col gap-1 text-secondary"><span>Target log reduction (121.1 C)</span><input data-testid="autoclave-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="autoclave-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="autoclave-output">
            {tab === "f0" && r0.ok && <span>F0={r0.f0Min.toFixed(1)} min</span>}
            {tab === "log-reduction" && r1.ok && <span>LR={r1.logReduction.toFixed(1)} log</span>}
            {tab === "required-time" && r2.ok && <span>Hold={r2.minutes.toFixed(1)} min</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
