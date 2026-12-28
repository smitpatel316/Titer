// Exact Bayes Factor Panel (Binomial & Correlation BF_10) (Roadmap S2-174).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBinomialBf10, computeCorrelationBf10, parseStrictFinite } from "../stats/column/bayes-factor-proportion";

export function BayesFactorProportionPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"binomial-bf10" | "correlation-bf10">("binomial-bf10");
  const [kVal, setKVal] = useState("15");
  const [nVal, setNVal] = useState("20");
  const [p0Val, setP0Val] = useState("0.5");
  const [rVal, setRVal] = useState("0.45");
  const [nCorr, setNCorr] = useState("30");

  const binRes = useMemo(() => {
    const k = parseStrictFinite(kVal); const n = parseStrictFinite(nVal); const p0 = parseStrictFinite(p0Val);
    return k === null || n === null || p0 === null ? { ok: false as const, error: "k, n, and p0 must be finite." } : computeBinomialBf10({ k, n, p0 });
  }, [kVal, nVal, p0Val]);
  const corRes = useMemo(() => {
    const r = parseStrictFinite(rVal); const n = parseStrictFinite(nCorr);
    return r === null || n === null ? { ok: false as const, error: "r and n must be finite." } : computeCorrelationBf10({ r, n });
  }, [rVal, nCorr]);

  const active = tab === "binomial-bf10" ? binRes : corRes;

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="flex gap-1" role="tablist" aria-label="Bayes factor modes">
        {([["binomial-bf10", "Binomial BF₁₀"], ["correlation-bf10", "Correlation BF₁₀"]] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`bf-tab-${id}`} onClick={() => setTab(id)}
            className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
        ))}
      </div>
      {tab === "binomial-bf10" ? (
        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>Successes k</span><input data-testid="bf-k" value={kVal} onChange={(e) => setKVal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Trials n</span><input value={nVal} onChange={(e) => setNVal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Null p₀</span><input value={p0Val} onChange={(e) => setP0Val(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>Pearson r</span><input value={rVal} onChange={(e) => setRVal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Sample size n</span><input value={nCorr} onChange={(e) => setNCorr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        </div>
      )}
      {!active.ok ? (
        <div role="alert" data-testid="bf-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bf-output">
            BF₁₀: {active.bf10.toFixed(2)} | {active.evidence}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="bf-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
