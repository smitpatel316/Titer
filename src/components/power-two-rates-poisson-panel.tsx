// Two-Rate Poisson Person-Time Sample Size & Power Panel (Roadmap S2-280).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computePowerTwoRatesPoisson,
  parseStrictFinite,
} from "../stats/column/power-two-rates-poisson";

export function PowerTwoRatesPoissonPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [l1Str, setL1Str] = useState("0.5");
  const [l2Str, setL2Str] = useState("0.8");
  const [alphaStr, setAlphaStr] = useState("0.05");
  const [powerStr, setPowerStr] = useState("0.8");

  const result = useMemo(() => {
    const l1 = parseStrictFinite(l1Str);
    const l2 = parseStrictFinite(l2Str);
    const alpha = parseStrictFinite(alphaStr);
    const power = parseStrictFinite(powerStr);
    return l1 === null || l2 === null || alpha === null || power === null
      ? { ok: false as const, error: "Rates, α, and power must be finite numbers." }
      : computePowerTwoRatesPoisson({ lambda1: l1, lambda2: l2, alpha, power });
  }, [l1Str, l2Str, alphaStr, powerStr]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Rate λ₁</span>
          <input data-testid="pois-l1" value={l1Str} onChange={(e) => setL1Str(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Rate λ₂</span>
          <input data-testid="pois-l2" value={l2Str} onChange={(e) => setL2Str(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Two-sided α</span>
          <input value={alphaStr} onChange={(e) => setAlphaStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Target Power</span>
          <input value={powerStr} onChange={(e) => setPowerStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="pois-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pois-output">
            T₁={result.t1Required.toFixed(1)} · T₂={result.t2Required.toFixed(1)} · Total={result.totalPersonTime.toFixed(1)}
          </div>
          {onCreateTable && (
            <Button data-testid="pois-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
