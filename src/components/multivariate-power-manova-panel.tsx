// MANOVA Wilks' Lambda / Pillai's Trace & Multivariate Power Panel (Roadmap S2-178).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeManovaPower, computeManovaWilksPillai, parseEigenvaluesText, parseStrictFinite } from "../stats/column/multivariate-power-manova";

export function MultivariatePowerManovaPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"wilks-pillai-f" | "manova-power">("wilks-pillai-f");
  const [eigText, setEigText] = useState("0.45, 0.12");
  const [pOut, setPOut] = useState("3");
  const [gGrp, setGGrp] = useState("3");
  const [totalN, setTotalN] = useState("60");
  const [pillaiV, setPillaiV] = useState("0.35");

  const statsRes = useMemo(() => {
    const e = parseEigenvaluesText(eigText);
    if (!e.ok) return e;
    const v = [pOut, gGrp, totalN].map(parseStrictFinite);
    if (v.some((x) => x === null)) return { ok: false as const, error: "p, g, and N must be finite." };
    const [p, g, n] = v as number[];
    return computeManovaWilksPillai({ eigenvalues: e.eigenvalues, pOutcomes: p, gGroups: g, totalN: n });
  }, [eigText, pOut, gGrp, totalN]);
  const pwrRes = useMemo(() => {
    const v = [pOut, gGrp, pillaiV, totalN].map(parseStrictFinite);
    if (v.some((x) => x === null)) return { ok: false as const, error: "All fields must be finite." };
    const [p, g, pv, n] = v as number[];
    return computeManovaPower({ pOutcomes: p, gGroups: g, pillaiV: pv, nPerGroup: Math.round(n / Math.max(1, g)) });
  }, [pOut, gGrp, pillaiV, totalN]);

  const active = tab === "wilks-pillai-f" ? statsRes : pwrRes;

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="flex gap-1" role="tablist" aria-label="MANOVA modes">
        {([["wilks-pillai-f", "Wilks / Pillai F"], ["manova-power", "MANOVA Power"]] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`manova-tab-${id}`} onClick={() => setTab(id)}
            className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1 text-secondary"><span>Outcomes p</span><input value={pOut} onChange={(e) => setPOut(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>Groups g</span><input value={gGrp} onChange={(e) => setGGrp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>Total N</span><input value={totalN} onChange={(e) => setTotalN(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
      </div>
      {tab === "wilks-pillai-f" ? (
        <label className="flex flex-col gap-1 text-secondary"><span>Eigenvalues of E⁻¹H</span>
          <input data-testid="manova-eig" value={eigText} onChange={(e) => setEigText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
      ) : (
        <label className="flex flex-col gap-1 text-secondary"><span>Target Pillai V</span>
          <input value={pillaiV} onChange={(e) => setPillaiV(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      )}
      {!active.ok ? (
        <div role="alert" data-testid="manova-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="manova-output">
            {tab === "wilks-pillai-f" && statsRes.ok && <span>Λ: {statsRes.wilksLambda.toFixed(3)} | F: {statsRes.raoF.toFixed(2)} (p={statsRes.pValue.toFixed(4)})</span>}
            {tab === "manova-power" && pwrRes.ok && <span>Power: {(pwrRes.power * 100).toFixed(1)}% | n/grp (80%): {pwrRes.nPerGroup80 ?? ">500"}</span>}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="manova-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
