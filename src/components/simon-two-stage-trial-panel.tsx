// Simon's Optimal & Minimax Phase II Two-Stage Trial Design Panel (Roadmap S2-153).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSimonTwoStage, parseStrictFinite } from "../stats/column/simon-two-stage-trial";

export function SimonTwoStageTrialPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [p0, setP0] = useState("0.2");
  const [p1, setP1] = useState("0.4");
  const [alpha, setAlpha] = useState("0.05");
  const [beta, setBeta] = useState("0.2");
  const [maxN, setMaxN] = useState("60");

  const result = useMemo(() => {
    const vals = [p0, p1, alpha, beta, maxN].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All trial design parameters must be finite numbers." };
    }
    const [vp0, vp1, va, vb, vm] = vals as number[];
    return computeSimonTwoStage({ p0: vp0, p1: vp1, alpha: va, beta: vb, maxN: vm });
  }, [p0, p1, alpha, beta, maxN]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-5 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>p₀ (null)</span>
          <input data-testid="simon-p0" value={p0} onChange={(e) => setP0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>p₁ (target)</span>
          <input data-testid="simon-p1" value={p1} onChange={(e) => setP1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>α (Type I)</span>
          <input value={alpha} onChange={(e) => setAlpha(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>β (Type II)</span>
          <input value={beta} onChange={(e) => setBeta(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Max N</span>
          <input value={maxN} onChange={(e) => setMaxN(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="simon-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2" data-testid="simon-output">
            {[result.optimal, result.minimax].map((d) => (
              <div key={d.label} className="rounded border border-separator bg-control p-2.5">
                <div className="text-tiny font-semibold text-secondary">{d.label} Design</div>
                <div className="font-mono text-primary">
                  Stage 1: {d.r1}/{d.n1} → Total: {d.r}/{d.n}
                </div>
                <div className="text-tiny text-secondary">
                  EN(p₀) = {d.en0.toFixed(2)} | PET₀ = {d.pet0.toFixed(3)} | α = {d.alphaActual.toFixed(3)} | Power = {d.powerActual.toFixed(3)}
                </div>
              </div>
            ))}
          </div>

          {onCreateTable && (
            <div className="flex justify-end">
              <Button variant="accent" data-testid="simon-insert-btn" onClick={() => onCreateTable(result.tableData)}>
                Insert Table
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
