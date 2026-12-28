// Poisson SMR, Attributable Fraction (Levin/Miettinen) & Fay-Feuer Direct Standardization Panel (Roadmap S2-167).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDirectStdRate,
  computePafLevin,
  computeSmrByar,
  parseDirectStrataText,
  parseStrictFinite,
} from "../stats/column/poisson-smr-attributable";

export function PoissonSmrAttributablePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"smr-byar" | "paf-levin" | "direct-std-rate">("smr-byar");
  const [observed, setObserved] = useState("15");
  const [expected, setExpected] = useState("10");
  const [prevExp, setPrevExp] = useState("0.2");
  const [rr, setRr] = useState("3");
  const [strataText, setStrataText] = useState("stratum,events,personTime,stdWeight\n0-39,5,10000,0.4\n40-64,20,8000,0.35\n65+,45,4000,0.25");

  const smrRes = useMemo(() => {
    const o = parseStrictFinite(observed);
    const e = parseStrictFinite(expected);
    return o === null || e === null ? { ok: false as const, error: "Observed and expected must be finite numbers." } : computeSmrByar({ observed: o, expected: e });
  }, [observed, expected]);

  const pafRes = useMemo(() => {
    const p = parseStrictFinite(prevExp);
    const r = parseStrictFinite(rr);
    return p === null || r === null ? { ok: false as const, error: "Prevalence and RR must be finite numbers." } : computePafLevin({ prevalenceExposed: p, rr: r });
  }, [prevExp, rr]);

  const dsrRes = useMemo(() => {
    const parsed = parseDirectStrataText(strataText);
    return parsed.ok ? computeDirectStdRate({ strata: parsed.strata }) : parsed;
  }, [strataText]);

  const active = tab === "smr-byar" ? smrRes : tab === "paf-levin" ? pafRes : dsrRes;

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="flex gap-1" role="tablist" aria-label="Poisson epidemiology modes">
        {([["smr-byar", "SMR (Exact/Byar)"], ["paf-levin", "PAF (Levin)"], ["direct-std-rate", "Direct Std Rate"]] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`smr-tab-${id}`} onClick={() => setTab(id)}
            className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
        ))}
      </div>
      {tab === "smr-byar" && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>Observed events</span><input data-testid="smr-observed" value={observed} onChange={(e) => setObserved(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Expected events</span><input data-testid="smr-expected" value={expected} onChange={(e) => setExpected(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        </div>
      )}
      {tab === "paf-levin" && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>Exposure prevalence (0–1]</span><input data-testid="smr-prev" value={prevExp} onChange={(e) => setPrevExp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Risk / Rate Ratio (RR)</span><input data-testid="smr-rr" value={rr} onChange={(e) => setRr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        </div>
      )}
      {tab === "direct-std-rate" && (
        <label className="flex flex-col gap-1 text-secondary"><span>Strata (stratum, events, personTime, stdWeight)</span>
          <textarea data-testid="smr-strata" rows={4} value={strataText} onChange={(e) => setStrataText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
        </label>
      )}
      {!active.ok ? (
        <div role="alert" data-testid="smr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="smr-output">
            {tab === "smr-byar" && smrRes.ok && <span>SMR: {smrRes.smr.toFixed(3)} | Exact 95% CI: [{smrRes.exactLo.toFixed(3)}, {smrRes.exactHi.toFixed(3)}] | p={smrRes.pValue.toFixed(4)}</span>}
            {tab === "paf-levin" && pafRes.ok && <span>PAF: {(pafRes.paf * 100).toFixed(2)}% | AFe: {(pafRes.afe * 100).toFixed(2)}%</span>}
            {tab === "direct-std-rate" && dsrRes.ok && <span>DSR: {dsrRes.dsr.toFixed(1)} | Fay-Feuer CI: [{dsrRes.ciLo.toFixed(1)}, {dsrRes.ciHi.toFixed(1)}] per {dsrRes.multiplier}</span>}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="smr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
