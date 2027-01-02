import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeThreeCBacNorm, computeThreeCDigestQc, computeThreeCLoopFold, parseStrictFinite } from "../lib/three-c-qpcr-loop-qc-calc";

type Tab = "3c-digest-qc" | "3c-bac-norm" | "3c-loop-fold";

export function ThreeCQpcrLoopQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("3c-digest-qc");
  const [ctCutD, setCtCutD] = useState("27.5");
  const [ctCutU, setCtCutU] = useState("24.0");
  const [ctCtrlD, setCtCtrlD] = useState("23.2");
  const [ctCtrlU, setCtCtrlU] = useState("23.0");

  const [bSlope, setBSlope] = useState("-3.32");
  const [bInt, setBInt] = useState("24.0");
  const [sCt, setSCt] = useState("27.32");
  const [cSlope, setCSlope] = useState("-3.35");
  const [cInt, setCInt] = useState("22.0");
  const [cCt, setCCt] = useState("25.35");

  const [peakF, setPeakF] = useState("0.85");
  const [flankF, setFlankF] = useState("0.22");
  const [unligF, setUnligF] = useState("0.02");

  const digRes = useMemo(() => {
    const a = parseStrictFinite(ctCutD); const b = parseStrictFinite(ctCutU); const c = parseStrictFinite(ctCtrlD); const d = parseStrictFinite(ctCtrlU);
    if (a === null || b === null || c === null || d === null) return { ok: false as const, error: "All Ct fields must be finite numbers." };
    return computeThreeCDigestQc({ ctCutSiteDigested: a, ctCutSiteUndigested: b, ctControlDigested: c, ctControlUndigested: d });
  }, [ctCutD, ctCutU, ctCtrlD, ctCtrlU]);

  const bacRes = useMemo(() => {
    const bs = parseStrictFinite(bSlope); const bi = parseStrictFinite(bInt); const sc = parseStrictFinite(sCt);
    const cs = parseStrictFinite(cSlope); const ci = parseStrictFinite(cInt); const cc = parseStrictFinite(cCt);
    if (bs === null || bi === null || sc === null || cs === null || ci === null || cc === null) return { ok: false as const, error: "All BAC curve fields must be finite numbers." };
    return computeThreeCBacNorm({ bacSlope: bs, bacIntercept: bi, sampleCt: sc, controlSlope: cs, controlIntercept: ci, controlSampleCt: cc });
  }, [bSlope, bInt, sCt, cSlope, cInt, cCt]);

  const loopRes = useMemo(() => {
    const pf = parseStrictFinite(peakF); const ff = parseStrictFinite(flankF); const uf = parseStrictFinite(unligF);
    if (pf === null || ff === null || uf === null) return { ok: false as const, error: "All loop frequency fields must be finite numbers." };
    return computeThreeCLoopFold({ peakCrosslinkFreq: pf, flankingBaselineFreq: ff, unligatedControlFreq: uf });
  }, [peakF, flankF, unligF]);

  const active = tab === "3c-digest-qc" ? digRes : tab === "3c-bac-norm" ? bacRes : loopRes;

  return (
    <Dialog open={open} onClose={onClose} title="3C-qPCR Digestion &amp; BAC Loop QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["3c-digest-qc", "Digestion %"], ["3c-bac-norm", "BAC Standard"], ["3c-loop-fold", "Loop Enrichment"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`c3-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "3c-digest-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Cut-site Ct (digested)</span><input aria-label="Cut-site Ct (digested)" value={ctCutD} onChange={(e) => setCtCutD(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Cut-site Ct (undigested)</span><input aria-label="Cut-site Ct (undigested)" value={ctCutU} onChange={(e) => setCtCutU(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Control Ct (digested)</span><input aria-label="Control Ct (digested)" value={ctCtrlD} onChange={(e) => setCtCtrlD(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Control Ct (undigested)</span><input aria-label="Control Ct (undigested)" value={ctCtrlU} onChange={(e) => setCtCtrlU(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "3c-bac-norm" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Target BAC slope</span><input aria-label="Target BAC slope" value={bSlope} onChange={(e) => setBSlope(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Target BAC intercept</span><input aria-label="Target BAC intercept" value={bInt} onChange={(e) => setBInt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Target sample Ct</span><input aria-label="Target sample Ct" value={sCt} onChange={(e) => setSCt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Control BAC slope</span><input aria-label="Control BAC slope" value={cSlope} onChange={(e) => setCSlope(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Control BAC intercept</span><input aria-label="Control BAC intercept" value={cInt} onChange={(e) => setCInt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Control sample Ct</span><input aria-label="Control sample Ct" value={cCt} onChange={(e) => setCCt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "3c-loop-fold" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Peak crosslinking freq</span><input aria-label="Peak crosslinking freq" value={peakF} onChange={(e) => setPeakF(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Flanking baseline freq</span><input aria-label="Flanking baseline freq" value={flankF} onChange={(e) => setFlankF(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Unligated control freq</span><input aria-label="Unligated control freq" value={unligF} onChange={(e) => setUnligF(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="c3-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="c3-output">
              {tab === "3c-digest-qc" && digRes.ok && `Digestion=${digRes.digestionEfficiencyPct.toFixed(1)}% · ${digRes.verdict}`}
              {tab === "3c-bac-norm" && bacRes.ok && `Eff=${bacRes.targetPcrEffPct.toFixed(1)}% · NormFreq=${bacRes.normalizedCrosslinkFreq.toFixed(3)} · ${bacRes.verdict}`}
              {tab === "3c-loop-fold" && loopRes.ok && `Fold=${loopRes.foldOverFlank.toFixed(2)}x · S/N=${loopRes.signalToUnligatedRatio.toFixed(1)}x · ${loopRes.verdict}`}
            </div>
            {onCreateTable && <Button data-testid="c3-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
