import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHiChipArtifactQc, computeHiChipEnrichQc, computeHiChipMix, parseStrictFinite } from "../lib/hi-chip-loop-qc-calc";

type Tab = "hc-ligation-mix" | "hc-enrich-qc" | "hc-artifact-qc";

export function HiChipLoopQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("hc-ligation-mix");
  const [samples, setSamples] = useState("4");
  const [cellsM, setCellsM] = useState("5");
  const [mboiU, setMboiU] = useState("375");
  const [abUg, setAbUg] = useState("7.5");
  const [ovg, setOvg] = useState("10");

  const [valTot, setValTot] = useState("40000000");
  const [cisL, setCisL] = useState("18000000");
  const [frip, setFrip] = useState("28");
  const [minCisL, setMinCisL] = useState("30");

  const [vPairs, setVPairs] = useState("40000000");
  const [dang, setDang] = useState("6000000");
  const [selfC, setSelfC] = useState("2000000");
  const [dupPct, setDupPct] = useState("18");

  const mixRes = useMemo(() => {
    const s = parseStrictFinite(samples); const c = parseStrictFinite(cellsM); const m = parseStrictFinite(mboiU); const a = parseStrictFinite(abUg); const o = parseStrictFinite(ovg);
    if (s === null || c === null || m === null || a === null || o === null) return { ok: false as const, error: "All mix fields must be finite numbers." };
    return computeHiChipMix({ sampleCount: s, cellsPerRxnMillions: c, mboiUnitsPerRxn: m, antibodyUgPerRxn: a, overagePct: o });
  }, [samples, cellsM, mboiU, abUg, ovg]);

  const enrRes = useMemo(() => {
    const vt = parseStrictFinite(valTot); const cl = parseStrictFinite(cisL); const fr = parseStrictFinite(frip); const mc = parseStrictFinite(minCisL);
    if (vt === null || cl === null || fr === null || mc === null) return { ok: false as const, error: "All enrichment fields must be finite numbers." };
    return computeHiChipEnrichQc({ validPairsTotal: vt, cisLongPairsGt20kb: cl, anchorFripPct: fr, minCisLongPct: mc });
  }, [valTot, cisL, frip, minCisL]);

  const artRes = useMemo(() => {
    const vp = parseStrictFinite(vPairs); const dn = parseStrictFinite(dang); const sc = parseStrictFinite(selfC); const dp = parseStrictFinite(dupPct);
    if (vp === null || dn === null || sc === null || dp === null) return { ok: false as const, error: "All artifact QC fields must be finite numbers." };
    return computeHiChipArtifactQc({ validPairs: vp, danglingEndPairs: dn, selfCirclePairs: sc, pcrDupPct: dp });
  }, [vPairs, dang, selfC, dupPct]);

  const active = tab === "hc-ligation-mix" ? mixRes : tab === "hc-enrich-qc" ? enrRes : artRes;

  return (
    <Dialog open={open} onClose={onClose} title="HiChIP Chromatin Loop Assay QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["hc-ligation-mix", "MboI / ChIP Mix"], ["hc-enrich-qc", "Cis-Long / FRiP"], ["hc-artifact-qc", "Artifact QC"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`hc-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "hc-ligation-mix" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Sample count</span><input aria-label="Sample count" value={samples} onChange={(e) => setSamples(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Cells / rxn (millions)</span><input aria-label="Cells per reaction (millions)" value={cellsM} onChange={(e) => setCellsM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>MboI / DpnII per rxn (U)</span><input aria-label="MboI or DpnII units per reaction" value={mboiU} onChange={(e) => setMboiU(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>ChIP antibody / rxn (ug)</span><input aria-label="ChIP antibody per reaction (ug)" value={abUg} onChange={(e) => setAbUg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Overage (%)</span><input aria-label="Overage (%)" value={ovg} onChange={(e) => setOvg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "hc-enrich-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Total valid pairs</span><input aria-label="Total valid pairs" value={valTot} onChange={(e) => setValTot(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Long-range cis (&gt;20 kb)</span><input aria-label="Long-range cis pairs" value={cisL} onChange={(e) => setCisL(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>ChIP anchor FRiP (%)</span><input aria-label="ChIP anchor FRiP (%)" value={frip} onChange={(e) => setFrip(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Min cis-long (%)</span><input aria-label="Minimum cis-long (%)" value={minCisL} onChange={(e) => setMinCisL(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "hc-artifact-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Valid pairs</span><input aria-label="Valid pairs" value={vPairs} onChange={(e) => setVPairs(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Dangling-end pairs</span><input aria-label="Dangling-end pairs" value={dang} onChange={(e) => setDang(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Self-circle pairs</span><input aria-label="Self-circle pairs" value={selfC} onChange={(e) => setSelfC(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>PCR duplication (%)</span><input aria-label="PCR duplication (%)" value={dupPct} onChange={(e) => setDupPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="hc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hc-output">
              {tab === "hc-ligation-mix" && mixRes.ok && `Samples=${String(mixRes.sampleCount)} · MboI=${mixRes.totalMboiUnits.toFixed(0)}U · Ab=${mixRes.totalAntibodyUg.toFixed(1)}ug · ${mixRes.verdict}`}
              {tab === "hc-enrich-qc" && enrRes.ok && `CisLong=${enrRes.cisLongPct.toFixed(1)}% · FRiP=${enrRes.anchorFripPct.toFixed(1)}% · ${enrRes.verdict}`}
              {tab === "hc-artifact-qc" && artRes.ok && `Valid=${artRes.validPairPct.toFixed(1)}% · Dang=${artRes.danglingEndPct.toFixed(1)}% · ${artRes.verdict}`}
            </div>
            {onCreateTable && <Button data-testid="hc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
