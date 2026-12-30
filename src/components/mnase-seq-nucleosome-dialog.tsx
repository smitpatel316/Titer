// MNase-seq Nucleosome Digestion Dialog (Roadmap D4-276).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeMnaseEnzymeTitration,
  computeMnaseMonoFraction,
  computeMnaseNrlSpacing,
  parseStrictFinite,
} from "../lib/mnase-seq-nucleosome-calc";

type Tab = "mnase-mono-fraction" | "mnase-nrl-spacing" | "mnase-enzyme-titration";

export function MnaseSeqNucleosomeDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("mnase-mono-fraction");
  const [mono, setMono] = useState("7500");
  const [total, setTotal] = useState("10000");
  const [peaks, setPeaks] = useState("150, 340, 530");
  const [chromUg, setChromUg] = useState("20");
  const [unitsPerUg, setUnitsPerUg] = useState("0.5");
  const [stockU, setStockU] = useState("2");

  const monoRes = useMemo(() => {
    const m = parseStrictFinite(mono), t = parseStrictFinite(total);
    return m === null || t === null
      ? { ok: false as const, error: "Counts must be finite." }
      : computeMnaseMonoFraction({ monoReads: m, totalReads: t });
  }, [mono, total]);

  const nrlRes = useMemo(() => {
    const arr = peaks.split(/[\s,;]+/).filter(Boolean).map(Number);
    return computeMnaseNrlSpacing({ peakSizesBp: arr });
  }, [peaks]);

  const enzRes = useMemo(() => {
    const c = parseStrictFinite(chromUg), u = parseStrictFinite(unitsPerUg), s = parseStrictFinite(stockU);
    return c === null || u === null || s === null
      ? { ok: false as const, error: "Titration inputs must be finite." }
      : computeMnaseEnzymeTitration({ chromatinUg: c, unitsPerUg: u, stockUnitsPerUl: s });
  }, [chromUg, unitsPerUg, stockU]);

  const active = tab === "mnase-mono-fraction" ? monoRes : tab === "mnase-nrl-spacing" ? nrlRes : enzRes;

  return (
    <Dialog open={open} onClose={onClose} title="MNase-seq Nucleosome QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([
            ["mnase-mono-fraction", "Mono %"],
            ["mnase-nrl-spacing", "NRL"],
            ["mnase-enzyme-titration", "Titration"],
          ] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`mn-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>
              {label}
            </button>
          ))}
        </div>

        {tab === "mnase-mono-fraction" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Mono Reads</span><input data-testid="mn-mono" value={mono} onChange={(e) => setMono(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Total Reads</span><input value={total} onChange={(e) => setTotal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "mnase-nrl-spacing" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Peak Centers (bp)</span><input value={peaks} onChange={(e) => setPeaks(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        )}
        {tab === "mnase-enzyme-titration" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Chromatin (µg)</span><input value={chromUg} onChange={(e) => setChromUg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>U / µg</span><input value={unitsPerUg} onChange={(e) => setUnitsPerUg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Stock U/µL</span><input value={stockU} onChange={(e) => setStockU(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}

        {!active.ok ? (
          <div role="alert" data-testid="mn-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mn-output">
              {tab === "mnase-mono-fraction" && monoRes.ok && `Mono=${monoRes.monoFractionPct.toFixed(1)}%`}
              {tab === "mnase-nrl-spacing" && nrlRes.ok && `NRL=${nrlRes.nrlBp.toFixed(1)} bp`}
              {tab === "mnase-enzyme-titration" && enzRes.ok && `Vol=${enzRes.enzymeVolumeUl.toFixed(2)} µL`}
            </div>
            {onCreateTable && <Button data-testid="mn-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
