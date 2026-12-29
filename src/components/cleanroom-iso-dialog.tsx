// Cleanroom ISO Class & GMP Grade Dialog (Roadmap D4-190).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeIsoClass05, computeIsoClass5, computeGmpGradeCfu, parseStrictFinite } from "../lib/cleanroom-iso-class-calc";

export function CleanroomIsoDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"iso05" | "iso5" | "gmp">("iso05");
  const [v0, setV0] = useState("3520");
  const [v1, setV1] = useState("2930");
  const [v2, setV2] = useState("10");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Particles at least 0.5 um per m3 must be a finite number." } : computeIsoClass05({ particlesPerM3: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Particles at least 5 um per m3 must be a finite number." } : computeIsoClass5({ particlesPerM3: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Viable count (CFU/m3) must be a finite number." } : computeGmpGradeCfu({ cfuPerM3: v });
  }, [v2]);
  const active = tab === "iso05" ? r0 : tab === "iso5" ? r1 : tab === "gmp" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Cleanroom ISO Class & GMP Grade" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="cleanroom-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Cleanroom ISO Class & GMP Grade">
          {([["iso05", "ISO 0.5um"], ["iso5", "ISO 5um"], ["gmp", "GMP Grade"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`cleanroom-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "iso05" && <label className="flex flex-col gap-1 text-secondary"><span>Particles at least 0.5 um per m3</span><input data-testid="cleanroom-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "iso5" && <label className="flex flex-col gap-1 text-secondary"><span>Particles at least 5 um per m3</span><input data-testid="cleanroom-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "gmp" && <label className="flex flex-col gap-1 text-secondary"><span>Viable count (CFU/m3)</span><input data-testid="cleanroom-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="cleanroom-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cleanroom-output">
            {tab === "iso05" && r0.ok && <span>Band: {r0.band}</span>}
            {tab === "iso5" && r1.ok && <span>Band: {r1.band}</span>}
            {tab === "gmp" && r2.ok && <span>Grade: {r2.grade}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
