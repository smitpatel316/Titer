// Dissolution Similarity (f1/f2), Peppas/Higuchi Kinetics & BCS Dialog (Roadmap D4-127).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBcsDoseNumber,
  computeFdaF1F2Similarity,
  computePeppasReleaseKinetics,
  parseDissolutionPairsText,
  parseStrictFinite,
} from "../lib/dissolution-f2-weibull-calc";

const DEFAULT_DISS = "ref,test\n15,18\n35,38\n58,56\n76,74\n89,88";

export function DissolutionF2WeibullDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"fda-f1-f2-similarity" | "peppas-release-kinetics" | "bcs-dose-number">("fda-f1-f2-similarity");
  const [dissText, setDissText] = useState(DEFAULT_DISS);
  const [dose, setDose] = useState("100");
  const [sol, setSol] = useState("0.2");

  const f2Res = useMemo(() => {
    const p = parseDissolutionPairsText(dissText);
    return p.ok ? computeFdaF1F2Similarity({ refPct: p.refPct, testPct: p.testPct }) : p;
  }, [dissText]);

  const pepRes = useMemo(() => computePeppasReleaseKinetics({ times: [1, 2, 4, 8, 12], pctReleased: [18, 26, 38, 56, 70] }), []);

  const bcsRes = useMemo(() => {
    const d = parseStrictFinite(dose);
    const s = parseStrictFinite(sol);
    return d === null || s === null
      ? { ok: false as const, error: "Dose and solubility must be finite." }
      : computeBcsDoseNumber({ doseMg: d, solubilityMgMl: s, peff1e4CmS: 3.5 });
  }, [dose, sol]);

  const active = tab === "fda-f1-f2-similarity" ? f2Res : tab === "peppas-release-kinetics" ? pepRes : bcsRes;

  return (
    <Dialog open={open} onClose={onClose} title="Dissolution Similarity (f1/f2), Peppas & BCS" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="diss-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Dissolution calculators">
          {([["fda-f1-f2-similarity", "FDA f1/f2"], ["peppas-release-kinetics", "Peppas/Higuchi"], ["bcs-dose-number", "BCS Class"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`diss-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "fda-f1-f2-similarity" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Paired % dissolved (ref, test)</span><textarea data-testid="diss-input" rows={4} value={dissText} onChange={(e) => setDissText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
        )}
        {tab === "bcs-dose-number" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Dose (mg)</span><input value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Solubility (mg/mL)</span><input data-testid="diss-sol" value={sol} onChange={(e) => setSol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="diss-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="diss-output">
            {tab === "fda-f1-f2-similarity" && f2Res.ok && <span>f1={f2Res.f1Difference.toFixed(1)} | f2={f2Res.f2Similarity.toFixed(1)} ({f2Res.similar ? "SIMILAR" : "DISSIMILAR"})</span>}
            {tab === "peppas-release-kinetics" && pepRes.ok && <span>n={pepRes.exponentN.toFixed(3)} ({pepRes.mechanism})</span>}
            {tab === "bcs-dose-number" && bcsRes.ok && <span>D_o={bcsRes.doseNumber.toFixed(2)} | {bcsRes.bcsClass}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
