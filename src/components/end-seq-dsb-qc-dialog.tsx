import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeEndPlugMix, computeEndResectionQc, computeEndStrandQc, parseStrictFinite } from "../lib/end-seq-dsb-qc-calc";

type Tab = "end-plug-mix" | "end-resection-qc" | "end-strand-qc";

export function EndSeqDsbQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("end-plug-mix");
  const [plugs, setPlugs] = useState("6");
  const [cellsM, setCellsM] = useState("10");
  const [plugVol, setPlugVol] = useState("100");
  const [bluntVol, setBluntVol] = useState("150");
  const [ovg, setOvg] = useState("10");

  const [peakR, setPeakR] = useState("45000");
  const [bgR, setBgR] = useState("1500");
  const [resBp, setResBp] = useState("1200");
  const [minFold, setMinFold] = useState("10");

  const [leftR, setLeftR] = useState("22000");
  const [rightR, setRightR] = useState("23000");
  const [maxAsym, setMaxAsym] = useState("15");

  const mixRes = useMemo(() => {
    const p = parseStrictFinite(plugs); const c = parseStrictFinite(cellsM); const pv = parseStrictFinite(plugVol); const bv = parseStrictFinite(bluntVol); const o = parseStrictFinite(ovg);
    if (p === null || c === null || pv === null || bv === null || o === null) return { ok: false as const, error: "All plug mix fields must be finite numbers." };
    return computeEndPlugMix({ plugCount: p, cellsPerPlugMillions: c, plugVolUl: pv, bluntingRxnUl: bv, overagePct: o });
  }, [plugs, cellsM, plugVol, bluntVol, ovg]);

  const resRes = useMemo(() => {
    const pk = parseStrictFinite(peakR); const bg = parseStrictFinite(bgR); const bp = parseStrictFinite(resBp); const mf = parseStrictFinite(minFold);
    if (pk === null || bg === null || bp === null || mf === null) return { ok: false as const, error: "All resection QC fields must be finite numbers." };
    return computeEndResectionQc({ dsbPeakReads: pk, backgroundReads: bg, medianResectionBp: bp, minFoldEnrichment: mf });
  }, [peakR, bgR, resBp, minFold]);

  const strRes = useMemo(() => {
    const l = parseStrictFinite(leftR); const r = parseStrictFinite(rightR); const ma = parseStrictFinite(maxAsym);
    if (l === null || r === null || ma === null) return { ok: false as const, error: "All strand symmetry fields must be finite numbers." };
    return computeEndStrandQc({ leftEndMinusReads: l, rightEndPlusReads: r, maxAsymmetryPct: ma });
  }, [leftR, rightR, maxAsym]);

  const active = tab === "end-plug-mix" ? mixRes : tab === "end-resection-qc" ? resRes : strRes;

  return (
    <Dialog open={open} onClose={onClose} title="END-seq Agarose-Plug DSB Resection QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["end-plug-mix", "Plug & Blunting"], ["end-resection-qc", "Resection QC"], ["end-strand-qc", "Strand Symmetry"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`end-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "end-plug-mix" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Agarose plug count</span><input aria-label="Agarose plug count" value={plugs} onChange={(e) => setPlugs(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Cells per plug (millions)</span><input aria-label="Cells per plug (millions)" value={cellsM} onChange={(e) => setCellsM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Plug volume (uL)</span><input aria-label="Plug volume (uL)" value={plugVol} onChange={(e) => setPlugVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Blunting mix / plug (uL)</span><input aria-label="Blunting mix per plug (uL)" value={bluntVol} onChange={(e) => setBluntVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Overage (%)</span><input aria-label="Overage (%)" value={ovg} onChange={(e) => setOvg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "end-resection-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>DSB peak reads</span><input aria-label="DSB peak reads" value={peakR} onChange={(e) => setPeakR(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Background reads</span><input aria-label="Background reads" value={bgR} onChange={(e) => setBgR(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Median resection length (bp)</span><input aria-label="Median resection length (bp)" value={resBp} onChange={(e) => setResBp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Min fold enrichment</span><input aria-label="Minimum fold enrichment" value={minFold} onChange={(e) => setMinFold(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "end-strand-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Left-end (-) reads</span><input aria-label="Left-end minus-strand reads" value={leftR} onChange={(e) => setLeftR(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Right-end (+) reads</span><input aria-label="Right-end plus-strand reads" value={rightR} onChange={(e) => setRightR(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Max asymmetry (pp)</span><input aria-label="Max asymmetry (pp)" value={maxAsym} onChange={(e) => setMaxAsym(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="end-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="end-output">
              {tab === "end-plug-mix" && mixRes.ok && `Plugs=${String(mixRes.plugCount)} · Cells=${mixRes.totalCellsMillions.toFixed(1)}M · Blunt=${mixRes.totalBluntingMixUl.toFixed(0)}uL · ${mixRes.verdict}`}
              {tab === "end-resection-qc" && resRes.ok && `Fold=${resRes.foldEnrichment.toFixed(1)}x · Resect=${resRes.medianResectionBp.toFixed(0)}bp · ${resRes.verdict}`}
              {tab === "end-strand-qc" && strRes.ok && `Left=${strRes.leftEndPct.toFixed(1)}% · Right=${strRes.rightEndPct.toFixed(1)}% · ${strRes.verdict}`}
            </div>
            {onCreateTable && <Button data-testid="end-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
