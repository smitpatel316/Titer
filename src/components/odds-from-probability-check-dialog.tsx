import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeOfpOdds, computeOfpProbability, parseStrictFinite } from "../lib/odds-from-probability-check-calc";
type Tab = "ofp-odds" | "ofp-probability";
// Batch 222 hub calculator: every input carries a visible label.
export function OddsFromProbabilityCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ofp-odds");
  const [probability, setProbability] = useState("0.75");
  const [odds, setOdds] = useState("3");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(probability); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeOfpOdds({ probability: v0 }); }, [probability]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(odds); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeOfpProbability({ odds: v0 }); }, [odds]);
  const active = tab === "ofp-odds" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Odds from Probability"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ofp-odds", "Odds"], ["ofp-probability", "Probability"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ofp-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ofp-odds" && <><label className="flex flex-col gap-1 text-xs text-secondary">Probability (0 to 1, exclusive)<input data-testid="ofp-probability" aria-label="Probability (0 to 1, exclusive)" value={probability} onChange={(e) => setProbability(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "ofp-probability" && <><label className="flex flex-col gap-1 text-xs text-secondary">Odds<input data-testid="ofp-odds" aria-label="Odds" value={odds} onChange={(e) => setOdds(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="ofp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ofp-output">{tab === "ofp-odds" && r0.ok && `Odds=${String(Number(r0.odds.toPrecision(6)))}`} {tab === "ofp-probability" && r1.ok && `Probability=${String(Number(r1.probability.toPrecision(15)))}`} </div>{onCreateTable && <Button data-testid="ofp-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
