import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMedipAbMix, computeMedipAdapterMolar, computeMedipSpikeEnrichment, parseStrictFinite } from "../lib/medip-seq-ip-calc";
type Tab = "medip-ab-mix" | "medip-spike-enrichment" | "medip-adapter-molar";
export function MedipSeqIpDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("medip-ab-mix");
  const [dna, setDna] = useState("1"); const [m, setM] = useState("40"); const [u, setU] = useState("0.5"); const [ng, setNg] = useState("100");
  const aRes = useMemo(() => { const v = parseStrictFinite(dna); return v === null ? { ok: false as const, error: "DNA mass must be finite." } : computeMedipAbMix({ dnaUg: v }); }, [dna]);
  const sRes = useMemo(() => { const a = parseStrictFinite(m), b = parseStrictFinite(u); return a === null || b === null ? { ok: false as const, error: "Inputs must be finite." } : computeMedipSpikeEnrichment({ methRecoveryPct: a, unmethRecoveryPct: b }); }, [m, u]);
  const mRes = useMemo(() => { const v = parseStrictFinite(ng); return v === null ? { ok: false as const, error: "DNA ng must be finite." } : computeMedipAdapterMolar({ dnaNg: v }); }, [ng]);
  const active = tab === "medip-ab-mix" ? aRes : tab === "medip-spike-enrichment" ? sRes : mRes;
  return (<Dialog open={open} onClose={onClose} title="MeDIP-seq 5mC IP"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["medip-ab-mix", "Ab Mix"], ["medip-spike-enrichment", "Spike QC"], ["medip-adapter-molar", "Adapter"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`medip-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "medip-ab-mix" && <input data-testid="medip-dna" value={dna} onChange={(e) => setDna(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "medip-spike-enrichment" && <div className="grid grid-cols-2 gap-2"><input value={m} onChange={(e) => setM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={u} onChange={(e) => setU(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
    {tab === "medip-adapter-molar" && <input value={ng} onChange={(e) => setNg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="medip-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="medip-output">{tab === "medip-ab-mix" && aRes.ok && `Ab=${aRes.abUl.toFixed(1)} µL`}{tab === "medip-spike-enrichment" && sRes.ok && `Fold=${sRes.foldSpecificity.toFixed(1)}x`}{tab === "medip-adapter-molar" && mRes.ok && `Adp=${mRes.pmolAdapter.toFixed(2)} pmol`}</div>{onCreateTable && <Button data-testid="medip-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
