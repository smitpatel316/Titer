import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeChgCircleMix, computeChgCleavageQc, computeChgJunctionQc, parseStrictFinite } from "../lib/change-seq-offtarget-qc-calc";

type Tab = "chg-circle-mix" | "chg-cleavage-qc" | "chg-junction-qc";

export function ChangeSeqOfftargetQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("chg-circle-mix");
  const [gdnaNg, setGdnaNg] = useState("1000");
  const [tn5Ul, setTn5Ul] = useState("5");
  const [ligUl, setLigUl] = useState("50");
  const [replicates, setReplicates] = useState("4");
  const [overagePct, setOveragePct] = useState("10");

  const [onReads, setOnReads] = useState("85000");
  const [offReads, setOffReads] = useState("15000");
  const [offSites, setOffSites] = useState("30");
  const [minSpecPct, setMinSpecPct] = useState("70");

  const [totReads, setTotReads] = useState("200000");
  const [alnReads, setAlnReads] = useState("150000");
  const [uniqReads, setUniqReads] = useState("75000");
  const [minAlnPct, setMinAlnPct] = useState("60");

  const mixRes = useMemo(() => {
    const g = parseStrictFinite(gdnaNg); const t = parseStrictFinite(tn5Ul); const l = parseStrictFinite(ligUl);
    const r = parseStrictFinite(replicates); const o = parseStrictFinite(overagePct);
    if (g === null || t === null || l === null || r === null || o === null) return { ok: false as const, error: "All circularization fields must be finite numbers." };
    return computeChgCircleMix({ gdnaNgPerRxn: g, tn5UlPerRxn: t, ligaseMixUlPerRxn: l, replicates: r, overagePct: o });
  }, [gdnaNg, tn5Ul, ligUl, replicates, overagePct]);

  const clvRes = useMemo(() => {
    const on = parseStrictFinite(onReads); const off = parseStrictFinite(offReads); const os = parseStrictFinite(offSites); const ms = parseStrictFinite(minSpecPct);
    if (on === null || off === null || os === null || ms === null) return { ok: false as const, error: "All cleavage QC fields must be finite numbers." };
    return computeChgCleavageQc({ onTargetReads: on, offTargetReads: off, detectedOffTargetSites: os, minSpecPct: ms });
  }, [onReads, offReads, offSites, minSpecPct]);

  const jncRes = useMemo(() => {
    const tot = parseStrictFinite(totReads); const aln = parseStrictFinite(alnReads); const unq = parseStrictFinite(uniqReads); const ma = parseStrictFinite(minAlnPct);
    if (tot === null || aln === null || unq === null || ma === null) return { ok: false as const, error: "All junction QC fields must be finite numbers." };
    return computeChgJunctionQc({ totalReads: tot, alignedCleavageReads: aln, uniqueCleavageReads: unq, minAlignedPct: ma });
  }, [totReads, alnReads, uniqReads, minAlnPct]);

  const active = tab === "chg-circle-mix" ? mixRes : tab === "chg-cleavage-qc" ? clvRes : jncRes;

  return (
    <Dialog open={open} onClose={onClose} title="CHANGE-seq Off-Target Assay QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["chg-circle-mix", "Circle Mix"], ["chg-cleavage-qc", "Cleavage QC"], ["chg-junction-qc", "Junction QC"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`chg-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "chg-circle-mix" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>gDNA per reaction (ng)</span><input aria-label="gDNA per reaction (ng)" value={gdnaNg} onChange={(e) => setGdnaNg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Tn5 per reaction (uL)</span><input aria-label="Tn5 per reaction (uL)" value={tn5Ul} onChange={(e) => setTn5Ul(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Ligase/exo mix per rxn (uL)</span><input aria-label="Ligase/exo mix per rxn (uL)" value={ligUl} onChange={(e) => setLigUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Replicates</span><input aria-label="Replicates" value={replicates} onChange={(e) => setReplicates(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Overage (%)</span><input aria-label="Overage (%)" value={overagePct} onChange={(e) => setOveragePct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "chg-cleavage-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>On-target cleavage reads</span><input aria-label="On-target cleavage reads" value={onReads} onChange={(e) => setOnReads(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Off-target cleavage reads</span><input aria-label="Off-target cleavage reads" value={offReads} onChange={(e) => setOffReads(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Detected off-target sites</span><input aria-label="Detected off-target sites" value={offSites} onChange={(e) => setOffSites(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Minimum specificity (%)</span><input aria-label="Minimum specificity (%)" value={minSpecPct} onChange={(e) => setMinSpecPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "chg-junction-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Total sequencing reads</span><input aria-label="Total sequencing reads" value={totReads} onChange={(e) => setTotReads(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Aligned cleavage reads</span><input aria-label="Aligned cleavage reads" value={alnReads} onChange={(e) => setAlnReads(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Unique cleavage reads</span><input aria-label="Unique cleavage reads" value={uniqReads} onChange={(e) => setUniqReads(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Minimum aligned (%)</span><input aria-label="Minimum aligned (%)" value={minAlnPct} onChange={(e) => setMinAlnPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="chg-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="chg-output">
              {tab === "chg-circle-mix" && mixRes.ok && `gDNA=${mixRes.totalGdnaNg.toFixed(0)}ng · Tn5=${mixRes.totalTn5Ul.toFixed(1)}uL · Reps=${String(mixRes.replicates)} · ${mixRes.verdict}`}
              {tab === "chg-cleavage-qc" && clvRes.ok && `Spec=${clvRes.specificityPct.toFixed(2)}% · Sites=${String(clvRes.detectedOffTargetSites)} · ${clvRes.verdict}`}
              {tab === "chg-junction-qc" && jncRes.ok && `Aligned=${jncRes.alignedPct.toFixed(1)}% · Unique=${jncRes.uniqueRetentionPct.toFixed(1)}% · Dup=${jncRes.duplicationFold.toFixed(2)}x · ${jncRes.verdict}`}
            </div>
            {onCreateTable && <Button data-testid="chg-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
