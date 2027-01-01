import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMoeMargin, computeMoeStandardError, parseStrictFinite } from "../lib/margin-of-error-check-calc";
type Tab = "moe-margin" | "moe-standard-error";
// Batch 225 hub calculator: every input carries a visible label.
export function MarginOfErrorCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("moe-margin");
  const [zScore, setZScore] = useState("1.96");
  const [standardError, setStandardError] = useState("2.5");
  const [marginOfError, setMarginOfError] = useState("4.9");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(zScore); const v1 = parseStrictFinite(standardError); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeMoeMargin({ zScore: v0, standardError: v1 }); }, [zScore, standardError]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(marginOfError); const v1 = parseStrictFinite(zScore); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeMoeStandardError({ marginOfError: v0, zScore: v1 }); }, [marginOfError, zScore]);
  const active = tab === "moe-margin" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Margin of Error"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["moe-margin", "Margin of error"], ["moe-standard-error", "Standard error"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`moe-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "moe-margin" && <><label className="flex flex-col gap-1 text-xs text-secondary">Z multiplier<input data-testid="moe-zScore" aria-label="Z multiplier" value={zScore} onChange={(e) => setZScore(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Standard error<input data-testid="moe-standardError" aria-label="Standard error" value={standardError} onChange={(e) => setStandardError(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "moe-standard-error" && <><label className="flex flex-col gap-1 text-xs text-secondary">Margin of error<input data-testid="moe-marginOfError" aria-label="Margin of error" value={marginOfError} onChange={(e) => setMarginOfError(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Z multiplier<input data-testid="moe-zScore" aria-label="Z multiplier" value={zScore} onChange={(e) => setZScore(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="moe-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="moe-output">{tab === "moe-margin" && r0.ok && `Margin of error=${String(Number(r0.marginOfError.toPrecision(6)))}`} {tab === "moe-standard-error" && r1.ok && `Standard error=${String(Number(r1.standardError.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="moe-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
