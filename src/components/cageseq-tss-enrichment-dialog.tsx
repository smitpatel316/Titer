import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCageCapEfficiency, computeCagePromoterWidth, computeCageTssEnrichment, parseStrictFinite } from "../lib/cageseq-tss-enrichment-calc";

type Tab = "cage-tss-enrichment" | "cage-cap-efficiency" | "cage-promoter-width";

export function CageseqTssEnrichmentDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cage-tss-enrichment");
  const [prom, setProm] = useState("25");
  const [bg, setBg] = useState("4");
  const [cap, setCap] = useState("45");
  const [inp, setInp] = useState("100");
  const [q10, setQ10] = useState("102");
  const [q90, setQ90] = useState("108");

  const tRes = useMemo(() => { const a = parseStrictFinite(prom), b = parseStrictFinite(bg); return a === null || b === null ? { ok: false as const, error: "Densities must be finite." } : computeCageTssEnrichment({ promoterDensity: a, bgDensity: b }); }, [prom, bg]);
  const cRes = useMemo(() => { const a = parseStrictFinite(cap), b = parseStrictFinite(inp); return a === null || b === null ? { ok: false as const, error: "Masses must be finite." } : computeCageCapEfficiency({ cappedRnaNg: a, inputRnaNg: b }); }, [cap, inp]);
  const wRes = useMemo(() => { const a = parseStrictFinite(q10), b = parseStrictFinite(q90); return a === null || b === null ? { ok: false as const, error: "Positions must be finite." } : computeCagePromoterWidth({ q10Pos: a, q90Pos: b }); }, [q10, q90]);
  const active = tab === "cage-tss-enrichment" ? tRes : tab === "cage-cap-efficiency" ? cRes : wRes;

  return (
    <Dialog open={open} onClose={onClose} title="CAGE-seq TSS Enrichment QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["cage-tss-enrichment", "TSS"], ["cage-cap-efficiency", "Cap %"], ["cage-promoter-width", "IQW"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`cage-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "cage-tss-enrichment" && <div className="grid grid-cols-2 gap-2"><input data-testid="cage-prom" value={prom} onChange={(e) => setProm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={bg} onChange={(e) => setBg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
        {tab === "cage-cap-efficiency" && <div className="grid grid-cols-2 gap-2"><input value={cap} onChange={(e) => setCap(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={inp} onChange={(e) => setInp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
        {tab === "cage-promoter-width" && <div className="grid grid-cols-2 gap-2"><input value={q10} onChange={(e) => setQ10(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={q90} onChange={(e) => setQ90(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
        {!active.ok ? <div role="alert" data-testid="cage-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (
          <><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cage-output">{tab === "cage-tss-enrichment" && tRes.ok && `Fold=${tRes.enrichmentFold.toFixed(2)}x`}{tab === "cage-cap-efficiency" && cRes.ok && `Cap=${cRes.recoveryPct.toFixed(1)}%`}{tab === "cage-promoter-width" && wRes.ok && `IQW=${wRes.iqwBp.toFixed(0)} bp`}</div>{onCreateTable && <Button data-testid="cage-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>
        )}
      </div>
    </Dialog>
  );
}
