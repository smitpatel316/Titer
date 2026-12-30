// Donner/Cantor Binary Cohen's Kappa Sample Size Panel (Roadmap S2-303).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computePowerKappaDonner,
  parseStrictFinite,
} from "../stats/contingency/power-kappa-donner";

export function PowerKappaDonnerPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [k0Str, setK0Str] = useState("0.4");
  const [k1Str, setK1Str] = useState("0.7");
  const [piStr, setPiStr] = useState("0.5");

  const result = useMemo(() => {
    const k0 = parseStrictFinite(k0Str);
    const k1 = parseStrictFinite(k1Str);
    const pi = parseStrictFinite(piStr);
    if (k0 === null || k1 === null || pi === null) {
      return { ok: false as const, error: "κ₀, κ₁, and prevalence π must be finite." };
    }
    return computePowerKappaDonner({ kappa0: k0, kappa1: k1, prevalence: pi });
  }, [k0Str, k1Str, piStr]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Null κ₀</span>
          <input data-testid="kd-k0" value={k0Str} onChange={(e) => setK0Str(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Alt κ₁</span>
          <input data-testid="kd-k1" value={k1Str} onChange={(e) => setK1Str(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Prevalence π</span>
          <input data-testid="kd-pi" value={piStr} onChange={(e) => setPiStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="kd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="kd-output">
            N={result.nRequired} · Q0={result.qNull.toFixed(3)} · Q1={result.qAlt.toFixed(3)}
          </div>
          {onCreateTable && (
            <Button data-testid="kd-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
