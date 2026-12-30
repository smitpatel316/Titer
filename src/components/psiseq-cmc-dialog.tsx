import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePsiAlkRev, computePsiCmcMix, computePsiRtStop, parseStrictFinite } from "../lib/psiseq-cmc-calc";
type Tab = "psi-cmc-mix" | "psi-alk-rev" | "psi-rt-stop";
export function PsiseqCmcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("psi-cmc-mix");
  const [nSamp, setNSamp] = useState("4"); const [nAlk, setNAlk] = useState("4"); const [cmc, setCmc] = useState("0.24");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computePsiCmcMix({ nSamples: v }); }, [nSamp]);
  const aRes = useMemo(() => { const v = parseStrictFinite(nAlk); return v === null ? { ok: false as const, error: "Samples must be finite." } : computePsiAlkRev({ nSamples: v }); }, [nAlk]);
  const rRes = useMemo(() => { const v = parseStrictFinite(cmc); return v === null ? { ok: false as const, error: "Stop rate must be finite." } : computePsiRtStop({ cmcStopRate: v }); }, [cmc]);
  const active = tab === "psi-cmc-mix" ? mRes : tab === "psi-alk-rev" ? aRes : rRes;
  return (<Dialog open={open} onClose={onClose} title="Pseudo-seq CMC Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["psi-cmc-mix", "CMC Mix"], ["psi-alk-rev", "Alkaline"], ["psi-rt-stop", "RT-Stop"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`psi-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "psi-cmc-mix" && <input data-testid="psi-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "psi-alk-rev" && <input data-testid="psi-nalk" value={nAlk} onChange={(e) => setNAlk(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "psi-rt-stop" && <input data-testid="psi-cmc" value={cmc} onChange={(e) => setCmc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="psi-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="psi-output">{tab === "psi-cmc-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "psi-alk-rev" && aRes.ok && `Total=${aRes.totalUl.toFixed(1)}uL`}{tab === "psi-rt-stop" && rRes.ok && `Ratio=${rRes.ratio.toFixed(2)}x`}</div>{onCreateTable && <Button data-testid="psi-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
