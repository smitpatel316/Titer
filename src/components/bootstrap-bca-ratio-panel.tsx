// Two-Sample BCa Bootstrap Ratio Panel (Roadmap S2-168).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBootstrapBcaRatio, parseStrictFinite, parseTwoGroupRatioText } from "../stats/column/bootstrap-bca-ratio";

export function BootstrapBcaRatioPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState("Control: 10, 12, 9, 11, 10, 13\nTreated: 20, 22, 19, 24, 21, 23");
  const [stat, setStat] = useState<"mean-ratio" | "gmr" | "median-ratio">("mean-ratio");
  const [seed, setSeed] = useState("42");

  const result = useMemo(() => {
    const p = parseTwoGroupRatioText(text);
    if (!p.ok) return p;
    const s = parseStrictFinite(seed);
    if (s === null) return { ok: false as const, error: "Seed must be a finite number." };
    return computeBootstrapBcaRatio({ control: p.control, treated: p.treated, stat, seed: s, nBoot: 2000 });
  }, [text, stat, seed]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary"><span>Ratio statistic</span>
          <select data-testid="bca-stat" value={stat} onChange={(e) => setStat(e.target.value as "mean-ratio" | "gmr" | "median-ratio")} className="rounded border border-separator bg-control px-2 py-1 text-primary">
            <option value="mean-ratio">Mean ratio (T/C)</option>
            <option value="gmr">Geometric mean ratio (GMR)</option>
            <option value="median-ratio">Median ratio (T/C)</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-secondary"><span>PRNG seed</span>
          <input data-testid="bca-seed" value={seed} onChange={(e) => setSeed(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-secondary"><span>Two lines: control then treated</span>
        <textarea data-testid="bca-input" rows={3} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="bca-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bca-output">
            Ratio: {result.thetaHat.toFixed(3)} | BCa 95% CI: [{result.bcaLo.toFixed(3)}, {result.bcaHi.toFixed(3)}] | a={result.acceleration.toFixed(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="bca-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
