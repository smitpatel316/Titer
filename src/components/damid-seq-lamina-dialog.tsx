import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDamidDpniDigest, computeDamidEnrichment, computeDamidGatcDensity, parseStrictFinite } from "../lib/damid-seq-lamina-calc";

type Tab = "damid-enrichment" | "damid-gatc-density" | "damid-dpni-digest";

export function DamidSeqLaminaDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("damid-enrichment");
  const [poi, setPoi] = useState("40"); const [only, setOnly] = useState("10");
  const [sites, setSites] = useState("12000000"); const [mb, setMb] = useState("3000");
  const [nRxn, setNRxn] = useState("4");
  const eRes = useMemo(() => { const a = parseStrictFinite(poi), b = parseStrictFinite(only); return a === null || b === null ? { ok: false as const, error: "Signals must be finite." } : computeDamidEnrichment({ damPoi: a, damOnly: b }); }, [poi, only]);
  const gRes = useMemo(() => { const a = parseStrictFinite(sites), b = parseStrictFinite(mb); return a === null || b === null ? { ok: false as const, error: "Inputs must be finite." } : computeDamidGatcDensity({ gatcSites: a, genomeMb: b }); }, [sites, mb]);
  const dRes = useMemo(() => { const n = parseStrictFinite(nRxn); return n === null ? { ok: false as const, error: "Reactions must be finite." } : computeDamidDpniDigest({ nReactions: n }); }, [nRxn]);
  const active = tab === "damid-enrichment" ? eRes : tab === "damid-gatc-density" ? gRes : dRes;
  return (
    <Dialog open={open} onClose={onClose} title="DamID-seq Lamina Calculator">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">{([["damid-enrichment", "Enrich"], ["damid-gatc-density", "GATC"], ["damid-dpni-digest", "DpnI"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dam-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
        {tab === "damid-enrichment" && <div className="grid grid-cols-2 gap-2"><input data-testid="dam-poi" value={poi} onChange={(e) => setPoi(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={only} onChange={(e) => setOnly(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
        {tab === "damid-gatc-density" && <div className="grid grid-cols-2 gap-2"><input value={sites} onChange={(e) => setSites(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={mb} onChange={(e) => setMb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
        {tab === "damid-dpni-digest" && <input value={nRxn} onChange={(e) => setNRxn(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
        {!active.ok ? <div role="alert" data-testid="dam-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (
          <><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dam-output">{tab === "damid-enrichment" && eRes.ok && `log2=${eRes.log2Ratio.toFixed(2)}`}{tab === "damid-gatc-density" && gRes.ok && `Spacing=${gRes.meanSpacingBp.toFixed(0)} bp`}{tab === "damid-dpni-digest" && dRes.ok && `DpnI=${dRes.dpniUl.toFixed(1)} µL`}</div>{onCreateTable && <Button data-testid="dam-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>
        )}
      </div>
    </Dialog>
  );
}
