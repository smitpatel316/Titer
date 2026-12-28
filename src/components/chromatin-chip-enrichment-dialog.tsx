// ChIP-qPCR % Input, Fold Enrichment & Spike-In Scaling Dialog (Roadmap D4-112).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeChipFoldEnrichment, computeChipPercentInput, computeChipSpikeinScale, parseStrictFinite } from "../lib/chromatin-chip-enrichment-calc";

export function ChromatinChipEnrichmentDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"percent-input" | "fold-enrichment" | "spikein-scale">("percent-input");
  const [ctIp, setCtIp] = useState("24");
  const [ctInput, setCtInput] = useState("22");
  const [frac, setFrac] = useState("1");
  const [ctIgg, setCtIgg] = useState("29");
  const [spkS, setSpkS] = useState("500000");
  const [spkR, setSpkR] = useState("1000000");

  const pctRes = useMemo(() => {
    const v = [ctIp, ctInput, frac].map(parseStrictFinite);
    if (v.some((x) => x === null)) return { ok: false as const, error: "All fields must be finite." };
    const [ip, inp, f] = v as number[];
    return computeChipPercentInput({ ctIp: ip, ctInput: inp, inputFractionPct: f });
  }, [ctIp, ctInput, frac]);
  const feRes = useMemo(() => {
    const ip = parseStrictFinite(ctIp); const igg = parseStrictFinite(ctIgg);
    return ip === null || igg === null ? { ok: false as const, error: "Ct values must be finite." } : computeChipFoldEnrichment({ ctIp: ip, ctIgg: igg });
  }, [ctIp, ctIgg]);
  const spRes = useMemo(() => {
    const s = parseStrictFinite(spkS); const r = parseStrictFinite(spkR);
    return s === null || r === null ? { ok: false as const, error: "Read counts must be finite." } : computeChipSpikeinScale({ spikeReadsSample: s, spikeReadsRef: r, targetSignal: 100 });
  }, [spkS, spkR]);

  const active = tab === "percent-input" ? pctRes : tab === "fold-enrichment" ? feRes : spRes;

  return (
    <Dialog open={open} onClose={onClose} title="ChIP-qPCR % Input, Fold Enrichment & Spike-In" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="chip-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="ChIP calculators">
          {([["percent-input", "% Input"], ["fold-enrichment", "Fold Enrichment"], ["spikein-scale", "ChIP-Rx Spike-In"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`chip-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "percent-input" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Ct (IP)</span><input data-testid="chip-ip" value={ctIp} onChange={(e) => setCtIp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Ct (Input)</span><input value={ctInput} onChange={(e) => setCtInput(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Input %</span><input value={frac} onChange={(e) => setFrac(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "fold-enrichment" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Ct (IP)</span><input value={ctIp} onChange={(e) => setCtIp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Ct (IgG)</span><input value={ctIgg} onChange={(e) => setCtIgg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "spikein-scale" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Sample spike reads</span><input value={spkS} onChange={(e) => setSpkS(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Ref spike reads</span><input value={spkR} onChange={(e) => setSpkR(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="chip-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="chip-output">
            {tab === "percent-input" && pctRes.ok && <span>% Input: {pctRes.percentInput.toFixed(3)}%</span>}
            {tab === "fold-enrichment" && feRes.ok && <span>Fold Enrichment: {feRes.foldEnrichment.toFixed(1)}×</span>}
            {tab === "spikein-scale" && spRes.ok && <span>Scale factor: {spRes.rrpmFactor.toFixed(2)}×</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
