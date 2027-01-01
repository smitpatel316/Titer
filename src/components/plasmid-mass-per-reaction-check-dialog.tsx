import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePmaPerReaction, computePmaTotal, parseStrictFinite } from "../lib/plasmid-mass-per-reaction-check-calc";
type Tab = "pma-per-reaction" | "pma-total";
// Batch 225 hub calculator: every input carries a visible label.
export function PlasmidMassPerReactionCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("pma-per-reaction");
  const [totalPlasmidNg, setTotalPlasmidNg] = useState("500");
  const [reactionCount, setReactionCount] = useState("10");
  const [plasmidNgPerReaction, setPlasmidNgPerReaction] = useState("50");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(totalPlasmidNg); const v1 = parseStrictFinite(reactionCount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePmaPerReaction({ totalPlasmidNg: v0, reactionCount: v1 }); }, [totalPlasmidNg, reactionCount]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(plasmidNgPerReaction); const v1 = parseStrictFinite(reactionCount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePmaTotal({ plasmidNgPerReaction: v0, reactionCount: v1 }); }, [plasmidNgPerReaction, reactionCount]);
  const active = tab === "pma-per-reaction" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Plasmid Mass per Reaction"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["pma-per-reaction", "Plasmid mass per reaction (ng)"], ["pma-total", "Total plasmid mass (ng)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`pma-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "pma-per-reaction" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total plasmid mass (ng)<input data-testid="pma-totalPlasmidNg" aria-label="Total plasmid mass (ng)" value={totalPlasmidNg} onChange={(e) => setTotalPlasmidNg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Reaction count<input data-testid="pma-reactionCount" aria-label="Reaction count" value={reactionCount} onChange={(e) => setReactionCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "pma-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Plasmid mass per reaction (ng)<input data-testid="pma-plasmidNgPerReaction" aria-label="Plasmid mass per reaction (ng)" value={plasmidNgPerReaction} onChange={(e) => setPlasmidNgPerReaction(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Reaction count<input data-testid="pma-reactionCount" aria-label="Reaction count" value={reactionCount} onChange={(e) => setReactionCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="pma-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pma-output">{tab === "pma-per-reaction" && r0.ok && `Plasmid mass per reaction (ng)=${String(Number(r0.plasmidNgPerReaction.toPrecision(6)))}`} {tab === "pma-total" && r1.ok && `Total plasmid mass (ng)=${String(Number(r1.totalPlasmidNg.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="pma-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
