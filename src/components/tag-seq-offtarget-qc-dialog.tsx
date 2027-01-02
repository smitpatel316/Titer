import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTagNucleofection, computeTagSpecQc, computeTagStrandQc, parseStrictFinite } from "../lib/tag-seq-offtarget-qc-calc";

type Tab = "tag-nucleofection" | "tag-spec-qc" | "tag-strand-qc";

export function TagSeqOfftargetQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("tag-nucleofection");
  const [cas9Pmol, setCas9Pmol] = useState("20");
  const [sgrnaRatio, setSgrnaRatio] = useState("1.5");
  const [dsodnPmol, setDsodnPmol] = useState("10");
  const [replicates, setReplicates] = useState("3");
  const [overagePct, setOveragePct] = useState("10");

  const [onReads, setOnReads] = useState("42000");
  const [offReads, setOffReads] = useState("3000");
  const [offSites, setOffSites] = useState("6");
  const [minSpecPct, setMinSpecPct] = useState("90");

  const [plusR, setPlusR] = useState("22000");
  const [minusR, setMinusR] = useState("23000");
  const [fwdR, setFwdR] = useState("21500");
  const [revR, setRevR] = useState("23500");
  const [maxDev, setMaxDev] = useState("15");

  const nucRes = useMemo(() => {
    const c = parseStrictFinite(cas9Pmol); const sr = parseStrictFinite(sgrnaRatio); const d = parseStrictFinite(dsodnPmol);
    const r = parseStrictFinite(replicates); const o = parseStrictFinite(overagePct);
    if (c === null || sr === null || d === null || r === null || o === null) return { ok: false as const, error: "All nucleofection fields must be finite numbers." };
    return computeTagNucleofection({ cas9Pmol: c, sgrnaToCas9Ratio: sr, dsodnPmol: d, replicates: r, overagePct: o });
  }, [cas9Pmol, sgrnaRatio, dsodnPmol, replicates, overagePct]);

  const specRes = useMemo(() => {
    const on = parseStrictFinite(onReads); const off = parseStrictFinite(offReads); const os = parseStrictFinite(offSites); const ms = parseStrictFinite(minSpecPct);
    if (on === null || off === null || os === null || ms === null) return { ok: false as const, error: "All specificity fields must be finite numbers." };
    return computeTagSpecQc({ onTargetReads: on, offTargetReads: off, offTargetSites: os, minSpecPct: ms });
  }, [onReads, offReads, offSites, minSpecPct]);

  const strRes = useMemo(() => {
    const p = parseStrictFinite(plusR); const m = parseStrictFinite(minusR); const f = parseStrictFinite(fwdR); const rv = parseStrictFinite(revR); const md = parseStrictFinite(maxDev);
    if (p === null || m === null || f === null || rv === null || md === null) return { ok: false as const, error: "All strand/orientation fields must be finite numbers." };
    return computeTagStrandQc({ plusStrandReads: p, minusStrandReads: m, forwardTagReads: f, reverseTagReads: rv, maxDeviationPct: md });
  }, [plusR, minusR, fwdR, revR, maxDev]);

  const active = tab === "tag-nucleofection" ? nucRes : tab === "tag-spec-qc" ? specRes : strRes;

  return (
    <Dialog open={open} onClose={onClose} title="TAG-seq Off-Target Assay QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["tag-nucleofection", "RNP/Tag Mix"], ["tag-spec-qc", "Specificity QC"], ["tag-strand-qc", "Strand Balance"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`tag-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "tag-nucleofection" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Cas9 per reaction (pmol)</span><input aria-label="Cas9 per reaction (pmol)" value={cas9Pmol} onChange={(e) => setCas9Pmol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>sgRNA:Cas9 molar ratio</span><input aria-label="sgRNA:Cas9 molar ratio" value={sgrnaRatio} onChange={(e) => setSgrnaRatio(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>dsODN tag per reaction (pmol)</span><input aria-label="dsODN tag per reaction (pmol)" value={dsodnPmol} onChange={(e) => setDsodnPmol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Replicates</span><input aria-label="Replicates" value={replicates} onChange={(e) => setReplicates(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Overage (%)</span><input aria-label="Overage (%)" value={overagePct} onChange={(e) => setOveragePct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "tag-spec-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>On-target tagged reads</span><input aria-label="On-target tagged reads" value={onReads} onChange={(e) => setOnReads(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Off-target tagged reads</span><input aria-label="Off-target tagged reads" value={offReads} onChange={(e) => setOffReads(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Off-target sites count</span><input aria-label="Off-target sites count" value={offSites} onChange={(e) => setOffSites(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Minimum specificity (%)</span><input aria-label="Minimum specificity (%)" value={minSpecPct} onChange={(e) => setMinSpecPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "tag-strand-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Plus-strand reads</span><input aria-label="Plus-strand reads" value={plusR} onChange={(e) => setPlusR(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Minus-strand reads</span><input aria-label="Minus-strand reads" value={minusR} onChange={(e) => setMinusR(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Forward-tag reads</span><input aria-label="Forward-tag reads" value={fwdR} onChange={(e) => setFwdR(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Reverse-tag reads</span><input aria-label="Reverse-tag reads" value={revR} onChange={(e) => setRevR(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Max deviation from 50% (pp)</span><input aria-label="Max deviation from 50% (pp)" value={maxDev} onChange={(e) => setMaxDev(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="tag-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tag-output">
              {tab === "tag-nucleofection" && nucRes.ok && `sgRNA=${nucRes.sgrnaPerRxnPmol.toFixed(1)}pmol · Reps=${String(nucRes.replicates)} · TotalCas9=${nucRes.totalCas9Pmol.toFixed(1)}pmol · ${nucRes.verdict}`}
              {tab === "tag-spec-qc" && specRes.ok && `Spec=${specRes.specificityIndexPct.toFixed(2)}% · Sites=${String(specRes.offTargetSites)} · ${specRes.verdict}`}
              {tab === "tag-strand-qc" && strRes.ok && `Plus=${strRes.plusStrandPct.toFixed(1)}% · Fwd=${strRes.forwardTagPct.toFixed(1)}% · MaxDev=${strRes.maxDeviationFrom50Pct.toFixed(1)}pp · ${strRes.verdict}`}
            </div>
            {onCreateTable && <Button data-testid="tag-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
