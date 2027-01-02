import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMicroCContactQc, computeMicroCDinucQc, computeMicroCMix, parseStrictFinite } from "../lib/micro-c-chromatin-qc-calc";

type Tab = "mc-crosslink-mix" | "mc-contact-qc" | "mc-dinuc-qc";

export function MicroCChromatinQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("mc-crosslink-mix");
  const [samples, setSamples] = useState("4");
  const [cellsM, setCellsM] = useState("5");
  const [dsgMm, setDsgMm] = useState("3");
  const [rxnMl, setRxnMl] = useState("1");
  const [ovg, setOvg] = useState("10");

  const [cisL, setCisL] = useState("45000000");
  const [cisS, setCisS] = useState("35000000");
  const [transR, setTransR] = useState("10000000");
  const [minCisL, setMinCisL] = useState("40");

  const [dinucPct, setDinucPct] = useState("35");
  const [dupPct, setDupPct] = useState("15");
  const [maxDup, setMaxDup] = useState("30");

  const mixRes = useMemo(() => {
    const s = parseStrictFinite(samples); const c = parseStrictFinite(cellsM); const d = parseStrictFinite(dsgMm); const v = parseStrictFinite(rxnMl); const o = parseStrictFinite(ovg);
    if (s === null || c === null || d === null || v === null || o === null) return { ok: false as const, error: "All crosslinking fields must be finite numbers." };
    return computeMicroCMix({ sampleCount: s, cellsPerSampleMillions: c, dsgFinalMm: d, rxnVolMl: v, overagePct: o });
  }, [samples, cellsM, dsgMm, rxnMl, ovg]);

  const conRes = useMemo(() => {
    const l = parseStrictFinite(cisL); const s = parseStrictFinite(cisS); const t = parseStrictFinite(transR); const m = parseStrictFinite(minCisL);
    if (l === null || s === null || t === null || m === null) return { ok: false as const, error: "All contact QC fields must be finite numbers." };
    return computeMicroCContactQc({ cisLongReads: l, cisShortReads: s, transReads: t, minCisLongPct: m });
  }, [cisL, cisS, transR, minCisL]);

  const dinRes = useMemo(() => {
    const dn = parseStrictFinite(dinucPct); const dp = parseStrictFinite(dupPct); const md = parseStrictFinite(maxDup);
    if (dn === null || dp === null || md === null) return { ok: false as const, error: "All dinucleosome QC fields must be finite numbers." };
    return computeMicroCDinucQc({ dinucleosomeBandPct: dn, pcrDuplicatePct: dp, maxDupPct: md });
  }, [dinucPct, dupPct, maxDup]);

  const active = tab === "mc-crosslink-mix" ? mixRes : tab === "mc-contact-qc" ? conRes : dinRes;

  return (
    <Dialog open={open} onClose={onClose} title="Micro-C 3D Chromatin Profiling QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["mc-crosslink-mix", "DSG Crosslink"], ["mc-contact-qc", "Cis/Trans QC"], ["mc-dinuc-qc", "Dinuc / Dup QC"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`mc-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "mc-crosslink-mix" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Sample count</span><input aria-label="Sample count" value={samples} onChange={(e) => setSamples(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Cells / sample (millions)</span><input aria-label="Cells per sample (millions)" value={cellsM} onChange={(e) => setCellsM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Final DSG conc (mM)</span><input aria-label="Final DSG concentration (mM)" value={dsgMm} onChange={(e) => setDsgMm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Crosslink volume / sample (mL)</span><input aria-label="Crosslink volume per sample (mL)" value={rxnMl} onChange={(e) => setRxnMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Overage (%)</span><input aria-label="Overage (%)" value={ovg} onChange={(e) => setOvg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "mc-contact-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Cis-long reads (&gt;20 kb)</span><input aria-label="Cis-long reads" value={cisL} onChange={(e) => setCisL(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Cis-short reads (&lt;=20 kb)</span><input aria-label="Cis-short reads" value={cisS} onChange={(e) => setCisS(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Trans reads</span><input aria-label="Trans reads" value={transR} onChange={(e) => setTransR(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Minimum cis-long (%)</span><input aria-label="Minimum cis-long (%)" value={minCisL} onChange={(e) => setMinCisL(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "mc-dinuc-qc" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Dinucleosome band (%)</span><input aria-label="Dinucleosome band (%)" value={dinucPct} onChange={(e) => setDinucPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>PCR duplicates (%)</span><input aria-label="PCR duplicates (%)" value={dupPct} onChange={(e) => setDupPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Max duplicates (%)</span><input aria-label="Max duplicates (%)" value={maxDup} onChange={(e) => setMaxDup(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="mc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mc-output">
              {tab === "mc-crosslink-mix" && mixRes.ok && `Samples=${String(mixRes.sampleCount)} · DSG300mM=${mixRes.dsgStock300MmUlTotal.toFixed(1)}uL · ${mixRes.verdict}`}
              {tab === "mc-contact-qc" && conRes.ok && `CisLong=${conRes.cisLongPct.toFixed(1)}% · Cis:Trans=${conRes.cisToTransRatio.toFixed(1)}x · ${conRes.verdict}`}
              {tab === "mc-dinuc-qc" && dinRes.ok && `Dinuc=${dinRes.dinucleosomeBandPct.toFixed(1)}% · Dup=${dinRes.pcrDuplicatePct.toFixed(1)}% · ${dinRes.verdict}`}
            </div>
            {onCreateTable && <Button data-testid="mc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
