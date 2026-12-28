// CI-Width Precision Sample Size & Type S / M Error Panel (Roadmap S2-164).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePrecisionMeanN, computePrecisionPropN, computeTypeSMError, parseStrictFinite } from "../stats/column/cohen-d-power-precision";

export function CohenDPowerPrecisionPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [mode, setMode] = useState<"ci-width-mean" | "ci-width-prop" | "type-s-m-error">("ci-width-mean");
  const [sd, setSd] = useState("10");
  const [hw, setHw] = useState("3");
  const [p, setP] = useState("0.5");
  const [pHw, setPHw] = useState("0.05");
  const [eff, setEff] = useState("0.3");
  const [se, setSe] = useState("0.2");

  const result = useMemo(() => {
    if (mode === "ci-width-mean") {
      const s = parseStrictFinite(sd); const w = parseStrictFinite(hw);
      return s === null || w === null ? { ok: false as const, error: "SD and half-width must be finite." } : computePrecisionMeanN({ sd: s, halfWidth: w });
    }
    if (mode === "ci-width-prop") {
      const vp = parseStrictFinite(p); const vw = parseStrictFinite(pHw);
      return vp === null || vw === null ? { ok: false as const, error: "p and half-width must be finite." } : computePrecisionPropN({ expectedP: vp, halfWidth: vw });
    }
    const ve = parseStrictFinite(eff); const vs = parseStrictFinite(se);
    return ve === null || vs === null ? { ok: false as const, error: "Effect and SE must be finite." } : computeTypeSMError({ trueEffect: ve, se: vs });
  }, [mode, sd, hw, p, pHw, eff, se]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="flex gap-2">
        {([["ci-width-mean", "Mean CI N"], ["ci-width-prop", "Prop Wilson N"], ["type-s-m-error", "Type S / M"]] as const).map(([id, label]) => (
          <button key={id} type="button" data-testid={`prec-mode-${id}`} aria-pressed={mode === id} onClick={() => setMode(id)}
            className={`rounded px-2.5 py-1 text-small-strong ${mode === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
        ))}
      </div>
      {mode === "ci-width-mean" && <div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>SD</span><input data-testid="prec-sd" value={sd} onChange={(e) => setSd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Half-width</span><input value={hw} onChange={(e) => setHw(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label></div>}
      {mode === "ci-width-prop" && <div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Expected p</span><input value={p} onChange={(e) => setP(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Half-width</span><input value={pHw} onChange={(e) => setPHw(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label></div>}
      {mode === "type-s-m-error" && <div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>True effect</span><input value={eff} onChange={(e) => setEff(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>SE</span><input value={se} onChange={(e) => setSe(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label></div>}
      {!result.ok ? (
        <div role="alert" data-testid="prec-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="prec-output">
            {"typeMExaggeration" in result ? <span>Type S: {(result.typeSError * 100).toFixed(1)}% | Type M: {result.typeMExaggeration.toFixed(2)}×</span> : <span>n = {"nPerArm" in result ? result.nPerArm : result.n}</span>}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="prec-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
