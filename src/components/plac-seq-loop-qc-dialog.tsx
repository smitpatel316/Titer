import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePlacCisQc, computePlacDupQc, computePlacMix, parseStrictFinite } from "../lib/plac-seq-loop-qc-calc";

type Tab = "ps-ligation-mix" | "ps-cis-qc" | "ps-dup-qc";

export function PlacSeqLoopQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ps-ligation-mix");
  const [samples, setSamples] = useState("4");
  const [cellsM, setCellsM] = useState("2");
  const [mboiU, setMboiU] = useState("100");
  const [abUg, setAbUg] = useState("5");
  const [ovg, setOvg] = useState("10");

  const [valTot, setValTot] = useState("50000000");
  const [cisL, setCisL] = useState("24000000");
  const [transP, setTransP] = useState("6000000");
  const [frip, setFrip] = useState("25");

  const [dupPct, setDupPct] = useState("22");
  const [dangPct, setDangPct] = useState("12");
  const [usableM, setUsableM] = useState("60");
  const [minUsableM, setMinUsableM] = useState("40");

  const mixRes = useMemo(() => {
    const s = parseStrictFinite(samples); const c = parseStrictFinite(cellsM); const m = parseStrictFinite(mboiU); const a = parseStrictFinite(abUg); const o = parseStrictFinite(ovg);
    if (s === null || c === null || m === null || a === null || o === null) return { ok: false as const, error: "All mix fields must be finite numbers." };
    return computePlacMix({ sampleCount: s, cellsPerRxnMillions: c, mboiUnitsPerRxn: m, antibodyUgPerRxn: a, overagePct: o });
  }, [samples, cellsM, mboiU, abUg, ovg]);

  const cisRes = useMemo(() => {
    const vt = parseStrictFinite(valTot); const cl = parseStrictFinite(cisL); const tp = parseStrictFinite(transP); const fr = parseStrictFinite(frip);
    if (vt === null || cl === null || tp === null || fr === null) return { ok: false as const, error: "All cis QC fields must be finite numbers." };
    return computePlacCisQc({ validPairsTotal: vt, cisLongGt10kb: cl, transPairs: tp, anchorFripPct: fr });
  }, [valTot, cisL, transP, frip]);

  const dupRes = useMemo(() => {
    const dp = parseStrictFinite(dupPct); const dg = parseStrictFinite(dangPct); const um = parseStrictFinite(usableM); const mm = parseStrictFinite(minUsableM);
    if (dp === null || dg === null || um === null || mm === null) return { ok: false as const, error: "All depth/artifact fields must be finite numbers." };
    return computePlacDupQc({ pcrDupPct: dp, danglingEndPct: dg, usableReadsMillions: um, minUsableMillions: mm });
  }, [dupPct, dangPct, usableM, minUsableM]);

  const active = tab === "ps-ligation-mix" ? mixRes : tab === "ps-cis-qc" ? cisRes : dupRes;

  return (
    <Dialog open={open} onClose={onClose} title="PLAC-Seq Proximity Ligation ChIP QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["ps-ligation-mix", "Ligation / ChIP"], ["ps-cis-qc", "Cis-Long / FRiP"], ["ps-dup-qc", "Depth / Artifacts"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`ps-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "ps-ligation-mix" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Sample count</span><input aria-label="Sample count" value={samples} onChange={(e) => setSamples(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Cells / rxn (millions)</span><input aria-label="Cells per reaction (millions)" value={cellsM} onChange={(e) => setCellsM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>MboI / DpnII per rxn (U)</span><input aria-label="MboI or DpnII units per reaction" value={mboiU} onChange={(e) => setMboiU(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>ChIP antibody / rxn (ug)</span><input aria-label="ChIP antibody per reaction (ug)" value={abUg} onChange={(e) => setAbUg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Overage (%)</span><input aria-label="Overage (%)" value={ovg} onChange={(e) => setOvg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "ps-cis-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Total valid pairs</span><input aria-label="Total valid pairs" value={valTot} onChange={(e) => setValTot(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Cis-long (&gt;10 kb) pairs</span><input aria-label="Cis-long pairs" value={cisL} onChange={(e) => setCisL(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Trans pairs</span><input aria-label="Trans pairs" value={transP} onChange={(e) => setTransP(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>ChIP anchor FRiP (%)</span><input aria-label="ChIP anchor FRiP (%)" value={frip} onChange={(e) => setFrip(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "ps-dup-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>PCR duplication (%)</span><input aria-label="PCR duplication (%)" value={dupPct} onChange={(e) => setDupPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Dangling-end pairs (%)</span><input aria-label="Dangling-end pairs (%)" value={dangPct} onChange={(e) => setDangPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Usable unique pairs (M)</span><input aria-label="Usable unique pairs (M)" value={usableM} onChange={(e) => setUsableM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Min usable target (M)</span><input aria-label="Min usable target (M)" value={minUsableM} onChange={(e) => setMinUsableM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="ps-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ps-output">
              {tab === "ps-ligation-mix" && mixRes.ok && `Samples=${String(mixRes.sampleCount)} · MboI=${mixRes.totalMboiUnits.toFixed(0)}U · Ab=${mixRes.totalAntibodyUg.toFixed(1)}ug · ${mixRes.verdict}`}
              {tab === "ps-cis-qc" && cisRes.ok && `CisLong=${cisRes.cisLongPct.toFixed(1)}% · Ratio=${cisRes.cisLongToTransRatio.toFixed(2)}x · ${cisRes.verdict}`}
              {tab === "ps-dup-qc" && dupRes.ok && `Usable=${dupRes.usableReadsMillions.toFixed(1)}M · Dup=${dupRes.pcrDupPct.toFixed(1)}% · ${dupRes.verdict}`}
            </div>
            {onCreateTable && <Button data-testid="ps-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
