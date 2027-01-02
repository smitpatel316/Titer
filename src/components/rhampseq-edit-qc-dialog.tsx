import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRhampEditQc, computeRhampPcrMix, computeRhampUniformityQc, parseStrictFinite } from "../lib/rhampseq-edit-qc-calc";

type Tab = "rhamp-pcr-mix" | "rhamp-edit-qc" | "rhamp-uniformity-qc";

export function RhampseqEditQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("rhamp-pcr-mix");
  const [samples, setSamples] = useState("24");
  const [pcr1Vol, setPcr1Vol] = useState("20");
  const [gdnaNg, setGdnaNg] = useState("20");
  const [overagePct, setOveragePct] = useState("10");

  const [trEdit, setTrEdit] = useState("420");
  const [trTot, setTrTot] = useState("20000");
  const [ctEdit, setCtEdit] = useState("10");
  const [ctTot, setCtTot] = useState("20000");
  const [minNet, setMinNet] = useState("0.5");

  const [panelN, setPanelN] = useState("100");
  const [above02, setAbove02] = useState("94");
  const [medDepth, setMedDepth] = useState("15000");
  const [minUnif, setMinUnif] = useState("90");

  const mixRes = useMemo(() => {
    const s = parseStrictFinite(samples); const v = parseStrictFinite(pcr1Vol); const g = parseStrictFinite(gdnaNg); const o = parseStrictFinite(overagePct);
    if (s === null || v === null || g === null || o === null) return { ok: false as const, error: "All PCR mix fields must be finite numbers." };
    return computeRhampPcrMix({ sampleCount: s, pcr1VolUl: v, gdnaNgPerSample: g, overagePct: o });
  }, [samples, pcr1Vol, gdnaNg, overagePct]);

  const edRes = useMemo(() => {
    const te = parseStrictFinite(trEdit); const tt = parseStrictFinite(trTot); const ce = parseStrictFinite(ctEdit); const ct = parseStrictFinite(ctTot); const mn = parseStrictFinite(minNet);
    if (te === null || tt === null || ce === null || ct === null || mn === null) return { ok: false as const, error: "All editing QC fields must be finite numbers." };
    return computeRhampEditQc({ treatedEditedReads: te, treatedTotalReads: tt, controlEditedReads: ce, controlTotalReads: ct, minNetEditPct: mn });
  }, [trEdit, trTot, ctEdit, ctTot, minNet]);

  const unRes = useMemo(() => {
    const pn = parseStrictFinite(panelN); const ab = parseStrictFinite(above02); const md = parseStrictFinite(medDepth); const mu = parseStrictFinite(minUnif);
    if (pn === null || ab === null || md === null || mu === null) return { ok: false as const, error: "All uniformity QC fields must be finite numbers." };
    return computeRhampUniformityQc({ panelTargetCount: pn, targetsAbove02xMedian: ab, medianDepth: md, minUniformityPct: mu });
  }, [panelN, above02, medDepth, minUnif]);

  const active = tab === "rhamp-pcr-mix" ? mixRes : tab === "rhamp-edit-qc" ? edRes : unRes;

  return (
    <Dialog open={open} onClose={onClose} title="rhAmpSeq Multiplex Editing QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["rhamp-pcr-mix", "PCR1 Mix"], ["rhamp-edit-qc", "Net Editing QC"], ["rhamp-uniformity-qc", "Panel Uniformity"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`rhamp-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "rhamp-pcr-mix" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Sample count</span><input aria-label="Sample count" value={samples} onChange={(e) => setSamples(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>PCR1 volume / rxn (uL)</span><input aria-label="PCR1 volume per reaction (uL)" value={pcr1Vol} onChange={(e) => setPcr1Vol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>gDNA / sample (ng)</span><input aria-label="gDNA per sample (ng)" value={gdnaNg} onChange={(e) => setGdnaNg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Overage (%)</span><input aria-label="Overage (%)" value={overagePct} onChange={(e) => setOveragePct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "rhamp-edit-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Treated edited reads</span><input aria-label="Treated edited reads" value={trEdit} onChange={(e) => setTrEdit(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Treated total reads</span><input aria-label="Treated total reads" value={trTot} onChange={(e) => setTrTot(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Control edited reads</span><input aria-label="Control edited reads" value={ctEdit} onChange={(e) => setCtEdit(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Control total reads</span><input aria-label="Control total reads" value={ctTot} onChange={(e) => setCtTot(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Minimum net editing (%)</span><input aria-label="Minimum net editing (%)" value={minNet} onChange={(e) => setMinNet(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "rhamp-uniformity-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Panel amplicon targets</span><input aria-label="Panel amplicon targets" value={panelN} onChange={(e) => setPanelN(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Targets &gt;= 0.2x median</span><input aria-label="Targets at least 0.2x median" value={above02} onChange={(e) => setAbove02(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Median target depth</span><input aria-label="Median target depth" value={medDepth} onChange={(e) => setMedDepth(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Min uniformity (%)</span><input aria-label="Minimum uniformity (%)" value={minUnif} onChange={(e) => setMinUnif(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="rhamp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rhamp-output">
              {tab === "rhamp-pcr-mix" && mixRes.ok && `Samples=${String(mixRes.sampleCount)} · Mix=${mixRes.totalMasterMixUl.toFixed(1)}uL · ${mixRes.verdict}`}
              {tab === "rhamp-edit-qc" && edRes.ok && `Net=${edRes.netEditPct.toFixed(2)}% · SNR=${edRes.signalToBgRatio === null ? "undefined (zero background)" : `${edRes.signalToBgRatio.toFixed(1)}x`} · ${edRes.verdict}`}
              {tab === "rhamp-uniformity-qc" && unRes.ok && `Unif=${unRes.uniformityPct.toFixed(1)}% · Dropouts=${String(unRes.dropoutTargets)} · ${unRes.verdict}`}
            </div>
            {onCreateTable && <Button data-testid="rhamp-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
