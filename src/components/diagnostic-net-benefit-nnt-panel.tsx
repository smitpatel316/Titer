// Screening NNS & Threshold Clinical Utility Panel (Roadmap S2-176).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeScreeningNns, computeThresholdUtility, parseStrictFinite } from "../stats/column/diagnostic-net-benefit-nnt";

export function DiagnosticNetBenefitNntPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"screening-nns" | "threshold-utility">("screening-nns");
  const [prev, setPrev] = useState("0.05");
  const [sens, setSens] = useState("0.9");
  const [spec, setSpec] = useState("0.85");
  const [pt, setPt] = useState("0.1");

  const nnsRes = useMemo(() => {
    const v = [prev, sens, spec].map(parseStrictFinite);
    if (v.some((x) => x === null)) return { ok: false as const, error: "All fields must be finite." };
    const [p, se, sp] = v as number[];
    return computeScreeningNns({ prevalence: p, sensitivity: se, specificity: sp });
  }, [prev, sens, spec]);
  const utilRes = useMemo(() => {
    const v = [prev, sens, spec, pt].map(parseStrictFinite);
    if (v.some((x) => x === null)) return { ok: false as const, error: "All fields must be finite." };
    const [p, se, sp, t] = v as number[];
    return computeThresholdUtility({ prevalence: p, sensitivity: se, specificity: sp, thresholdProb: t });
  }, [prev, sens, spec, pt]);

  const active = tab === "screening-nns" ? nnsRes : utilRes;

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="flex gap-1" role="tablist" aria-label="Screening utility modes">
        {([["screening-nns", "Screening NNS"], ["threshold-utility", "Threshold Utility"]] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`nns-tab-${id}`} onClick={() => setTab(id)}
            className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
        ))}
      </div>
      <div className="grid grid-cols-4 gap-2">
        <label className="flex flex-col gap-1 text-secondary"><span>Prevalence</span><input data-testid="nns-prev" value={prev} onChange={(e) => setPrev(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>Sensitivity</span><input value={sens} onChange={(e) => setSens(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>Specificity</span><input value={spec} onChange={(e) => setSpec(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        {tab === "threshold-utility" && <label className="flex flex-col gap-1 text-secondary"><span>Threshold p_t</span><input value={pt} onChange={(e) => setPt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
      </div>
      {!active.ok ? (
        <div role="alert" data-testid="nns-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="nns-output">
            {tab === "screening-nns" && nnsRes.ok && <span>NNS: {nnsRes.nnsDetectOne.toFixed(1)} | PPV: {(nnsRes.ppv * 100).toFixed(1)}%</span>}
            {tab === "threshold-utility" && utilRes.ok && <span>NB: {utilRes.netBenefitModel.toFixed(4)} | Avoided/100: {utilRes.interventionsAvoidedPer100.toFixed(1)}</span>}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="nns-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
