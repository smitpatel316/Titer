import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGamLdQc, computeGamNpPlan, computeGamWindowQc, parseStrictFinite } from "../lib/gam-3d-cryosection-qc-calc";

type Tab = "gam-np-plan" | "gam-window-qc" | "gam-ld-qc";

export function Gam3dCryosectionQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("gam-np-plan");
  const [npCount, setNpCount] = useState("480");
  const [thickNm, setThickNm] = useState("220");
  const [diamUm, setDiamUm] = useState("9.0");
  const [readsK, setReadsK] = useState("500");

  const [totNp, setTotNp] = useState("480");
  const [passNp, setPassNp] = useState("410");
  const [winPct, setWinPct] = useState("9.5");
  const [orphPct, setOrphPct] = useState("24");

  const [fAB, setFAB] = useState("0.045");
  const [fA, setFA] = useState("0.09");
  const [fB, setFB] = useState("0.08");

  const planRes = useMemo(() => {
    const n = parseStrictFinite(npCount); const t = parseStrictFinite(thickNm); const d = parseStrictFinite(diamUm); const r = parseStrictFinite(readsK);
    if (n === null || t === null || d === null || r === null) return { ok: false as const, error: "All NP plan fields must be finite numbers." };
    return computeGamNpPlan({ npCount: n, sliceThicknessNm: t, nuclearDiameterUm: d, readsPerNpThousands: r });
  }, [npCount, thickNm, diamUm, readsK]);

  const winRes = useMemo(() => {
    const t = parseStrictFinite(totNp); const p = parseStrictFinite(passNp); const w = parseStrictFinite(winPct); const o = parseStrictFinite(orphPct);
    if (t === null || p === null || w === null || o === null) return { ok: false as const, error: "All window QC fields must be finite numbers." };
    return computeGamWindowQc({ totalNps: t, passingNps: p, meanWindowDetectionPct: w, orphanWindowPct: o });
  }, [totNp, passNp, winPct, orphPct]);

  const ldRes = useMemo(() => {
    const ab = parseStrictFinite(fAB); const a = parseStrictFinite(fA); const b = parseStrictFinite(fB);
    if (ab === null || a === null || b === null) return { ok: false as const, error: "All co-segregation frequencies must be finite numbers." };
    return computeGamLdQc({ coSegFreq: ab, locusAFreq: a, locusBFreq: b });
  }, [fAB, fA, fB]);

  const active = tab === "gam-np-plan" ? planRes : tab === "gam-window-qc" ? winRes : ldRes;

  return (
    <Dialog open={open} onClose={onClose} title="GAM 3D Cryosection &amp; Co-Segregation QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["gam-np-plan", "NP Plan"], ["gam-window-qc", "Window QC"], ["gam-ld-qc", "Co-Seg D'"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`gam-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "gam-np-plan" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Nuclear profiles (NPs)</span><input aria-label="Nuclear profiles (NPs)" value={npCount} onChange={(e) => setNpCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Cryosection thickness (nm)</span><input aria-label="Cryosection thickness (nm)" value={thickNm} onChange={(e) => setThickNm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Nuclear diameter (um)</span><input aria-label="Nuclear diameter (um)" value={diamUm} onChange={(e) => setDiamUm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Reads per NP (thousands)</span><input aria-label="Reads per NP (thousands)" value={readsK} onChange={(e) => setReadsK(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "gam-window-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Total NPs collected</span><input aria-label="Total NPs collected" value={totNp} onChange={(e) => setTotNp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>QC-passing NPs</span><input aria-label="QC-passing NPs" value={passNp} onChange={(e) => setPassNp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Mean windows detected (%)</span><input aria-label="Mean windows detected (%)" value={winPct} onChange={(e) => setWinPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Orphan window rate (%)</span><input aria-label="Orphan window rate (%)" value={orphPct} onChange={(e) => setOrphPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "gam-ld-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Co-segregation freq (f_AB)</span><input aria-label="Co-segregation freq (f_AB)" value={fAB} onChange={(e) => setFAB(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Locus A detection freq (f_A)</span><input aria-label="Locus A detection freq (f_A)" value={fA} onChange={(e) => setFA(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Locus B detection freq (f_B)</span><input aria-label="Locus B detection freq (f_B)" value={fB} onChange={(e) => setFB(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="gam-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gam-output">
              {tab === "gam-np-plan" && planRes.ok && `NPs=${String(planRes.npCount)} · Reads=${planRes.totalReadsMillions.toFixed(1)}M · ${planRes.verdict}`}
              {tab === "gam-window-qc" && winRes.ok && `Pass=${winRes.npPassRatePct.toFixed(1)}% · Win=${winRes.meanWindowDetectionPct.toFixed(1)}% · ${winRes.verdict}`}
              {tab === "gam-ld-qc" && ldRes.ok && `D'=${ldRes.dPrime.toFixed(4)} · ${ldRes.verdict}`}
            </div>
            {onCreateTable && <Button data-testid="gam-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
