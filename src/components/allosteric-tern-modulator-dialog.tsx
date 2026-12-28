// Allosteric Ternary Complex Model Dialog (Roadmap D4-145).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAllostericEfficacyAb, computeAtcmAffinityShift, computeSchildCeilingAlpha, parseStrictFinite } from "../lib/allosteric-tern-modulator-calc";

export function AllostericTernModulatorDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"atcm-affinity-shift" | "schild-ceiling-alpha" | "allosteric-efficacy-ab">("atcm-affinity-shift");
  const [alpha, setAlpha] = useState("10");
  const [namAlpha, setNamAlpha] = useState("0.2");
  const [beta, setBeta] = useState("2");

  const affRes = useMemo(() => {
    const a = parseStrictFinite(alpha);
    return a === null ? { ok: false as const, error: "α must be finite." } : computeAtcmAffinityShift({ kdANm: 50, kbNm: 100, modulatorConcNm: 500, alpha: a });
  }, [alpha]);
  const schRes = useMemo(() => {
    const a = parseStrictFinite(namAlpha);
    return a === null ? { ok: false as const, error: "α must be finite." } : computeSchildCeilingAlpha({ kbNm: 100, alpha: a });
  }, [namAlpha]);
  const effRes = useMemo(() => {
    const b = parseStrictFinite(beta);
    return b === null ? { ok: false as const, error: "β must be finite." } : computeAllostericEfficacyAb({ alpha: 5, beta: b, modulatorConcNm: 200, kbNm: 100 });
  }, [beta]);
  const active = tab === "atcm-affinity-shift" ? affRes : tab === "schild-ceiling-alpha" ? schRes : effRes;

  return (
    <Dialog open={open} onClose={onClose} title="Allosteric Ternary Complex Model (ATCM)" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="atcm-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="ATCM calculators">
          {([["atcm-affinity-shift", "Affinity Shift"], ["schild-ceiling-alpha", "Ceiling Schild"], ["allosteric-efficacy-ab", "Efficacy αβ"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`atcm-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "atcm-affinity-shift" && <label className="flex flex-col gap-1 text-secondary"><span>Cooperativity α</span><input data-testid="atcm-alpha" value={alpha} onChange={(e) => setAlpha(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "schild-ceiling-alpha" && <label className="flex flex-col gap-1 text-secondary"><span>NAM α (0 &lt; α &lt; 1)</span><input value={namAlpha} onChange={(e) => setNamAlpha(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "allosteric-efficacy-ab" && <label className="flex flex-col gap-1 text-secondary"><span>Efficacy β</span><input value={beta} onChange={(e) => setBeta(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="atcm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="atcm-output">
            {tab === "atcm-affinity-shift" && affRes.ok && <span>Kd&apos;={affRes.appKdNm.toFixed(1)} nM</span>}
            {tab === "schild-ceiling-alpha" && schRes.ok && <span>DRmax={schRes.maxDoseRatio.toFixed(1)}×</span>}
            {tab === "allosteric-efficacy-ab" && effRes.ok && <span>αβ={effRes.alphaBeta.toFixed(1)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}