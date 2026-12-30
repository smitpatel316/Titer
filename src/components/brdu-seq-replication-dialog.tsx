import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRepliseqElRatio, computeRepliseqPulseLabel, computeRepliseqSphaseFractions, parseStrictFinite } from "../lib/brdu-seq-replication-calc";

type Tab = "repliseq-el-ratio" | "repliseq-pulse-label" | "repliseq-sphase-fractions";

export function BrduSeqReplicationDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("repliseq-el-ratio");
  const [early, setEarly] = useState("400"); const [late, setLate] = useState("100");
  const [ml, setMl] = useState("10"); const [um, setUm] = useState("100"); const [mm, setMm] = useState("10");
  const [cells, setCells] = useState("100000"); const [fracs, setFracs] = useState("4");
  const eRes = useMemo(() => { const a = parseStrictFinite(early), b = parseStrictFinite(late); return a === null || b === null ? { ok: false as const, error: "Counts must be finite." } : computeRepliseqElRatio({ earlyReads: a, lateReads: b }); }, [early, late]);
  const pRes = useMemo(() => { const a = parseStrictFinite(ml), b = parseStrictFinite(um), c = parseStrictFinite(mm); return a === null || b === null || c === null ? { ok: false as const, error: "Inputs must be finite." } : computeRepliseqPulseLabel({ cultureMl: a, targetUm: b, stockMm: c }); }, [ml, um, mm]);
  const sRes = useMemo(() => { const a = parseStrictFinite(cells), b = parseStrictFinite(fracs); return a === null || b === null ? { ok: false as const, error: "Inputs must be finite." } : computeRepliseqSphaseFractions({ cellsPerFraction: a, nFractions: b }); }, [cells, fracs]);
  const active = tab === "repliseq-el-ratio" ? eRes : tab === "repliseq-pulse-label" ? pRes : sRes;
  return (
    <Dialog open={open} onClose={onClose} title="BrdU Repli-seq Timing">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">{([["repliseq-el-ratio", "E/L"], ["repliseq-pulse-label", "BrdU"], ["repliseq-sphase-fractions", "FACS"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`brdu-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
        {tab === "repliseq-el-ratio" && <div className="grid grid-cols-2 gap-2"><input data-testid="brdu-early" value={early} onChange={(e) => setEarly(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={late} onChange={(e) => setLate(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
        {tab === "repliseq-pulse-label" && <div className="grid grid-cols-3 gap-2"><input value={ml} onChange={(e) => setMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={um} onChange={(e) => setUm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={mm} onChange={(e) => setMm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
        {tab === "repliseq-sphase-fractions" && <div className="grid grid-cols-2 gap-2"><input value={cells} onChange={(e) => setCells(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={fracs} onChange={(e) => setFracs(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
        {!active.ok ? <div role="alert" data-testid="brdu-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (
          <><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="brdu-output">{tab === "repliseq-el-ratio" && eRes.ok && `E/L=${eRes.log2El.toFixed(2)} · ${eRes.timingCall}`}{tab === "repliseq-pulse-label" && pRes.ok && `Vol=${pRes.brduVolumeUl.toFixed(0)} µL`}{tab === "repliseq-sphase-fractions" && sRes.ok && `Cells=${Math.ceil(sRes.totalInputCells)}`}</div>{onCreateTable && <Button data-testid="brdu-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>
        )}
      </div>
    </Dialog>
  );
}
