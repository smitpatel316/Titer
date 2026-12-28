// Sample Size Planning for TOST Equivalence Panel (Roadmap S2-160).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeTostBioequivN,
  computeTostParallelN,
  computeTostProportionN,
  parseStrictFinite,
} from "../stats/column/power-equivalence-tost-n";

export function PowerEquivalenceTostNPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [mode, setMode] = useState<"parallel-mean" | "crossover-be" | "two-proportion">("parallel-mean");
  const [sd, setSd] = useState("10");
  const [margin, setMargin] = useState("5");
  const [cv, setCv] = useState("25");
  const [gmr, setGmr] = useState("0.95");
  const [p1, setP1] = useState("0.7");
  const [p2, setP2] = useState("0.7");
  const [pMargin, setPMargin] = useState("0.15");

  const result = useMemo(() => {
    if (mode === "parallel-mean") {
      const s = parseStrictFinite(sd);
      const m = parseStrictFinite(margin);
      if (s === null || m === null) return { ok: false as const, error: "SD and margin must be finite." };
      return computeTostParallelN({ sd: s, margin: m });
    }
    if (mode === "crossover-be") {
      const c = parseStrictFinite(cv);
      const g = parseStrictFinite(gmr);
      if (c === null || g === null) return { ok: false as const, error: "CV% and GMR must be finite." };
      return computeTostBioequivN({ intraCvPct: c, gmr: g });
    }
    const vp1 = parseStrictFinite(p1);
    const vp2 = parseStrictFinite(p2);
    const vm = parseStrictFinite(pMargin);
    if (vp1 === null || vp2 === null || vm === null) return { ok: false as const, error: "p1, p2, and margin must be finite." };
    return computeTostProportionN({ p1: vp1, p2: vp2, margin: vm });
  }, [mode, sd, margin, cv, gmr, p1, p2, pMargin]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="flex gap-2">
        {(
          [
            ["parallel-mean", "Parallel Means"],
            ["crossover-be", "2×2 Crossover BE"],
            ["two-proportion", "Two Proportions"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            data-testid={`tostn-mode-${id}`}
            aria-pressed={mode === id}
            onClick={() => setMode(id)}
            className={`rounded px-2.5 py-1 text-small-strong ${mode === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === "parallel-mean" && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>SD</span><input data-testid="tostn-sd" value={sd} onChange={(e) => setSd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Equiv. Margin (±)</span><input value={margin} onChange={(e) => setMargin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        </div>
      )}
      {mode === "crossover-be" && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>Intra-subject CV (%)</span><input value={cv} onChange={(e) => setCv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Expected GMR</span><input value={gmr} onChange={(e) => setGmr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        </div>
      )}
      {mode === "two-proportion" && (
        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>p₁</span><input value={p1} onChange={(e) => setP1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>p₂</span><input value={p2} onChange={(e) => setP2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Margin (±)</span><input value={pMargin} onChange={(e) => setPMargin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        </div>
      )}

      {!result.ok ? (
        <div role="alert" data-testid="tostn-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tostn-output">
            Total N = {result.totalN} | Power = {(result.achievedPower * 100).toFixed(1)}%
          </div>
          {onCreateTable && (
            <div className="flex justify-end">
              <Button variant="accent" data-testid="tostn-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
