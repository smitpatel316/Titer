// Multi-Group Nonparametric Suite Panel: Kruskal-Wallis & Dunn's Post-Hoc (Roadmap S2-33).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  runKruskalDunn,
  type DunnAdjustment,
  type KruskalDunnResult,
} from "../stats/column/kruskal-dunn-suite";

function parseStrictList(raw: string): number[] | { error: string } {
  const tokens = raw.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
  const out: number[] = [];
  for (const tok of tokens) {
    const n = Number(tok);
    if (!Number.isFinite(n)) return { error: `Invalid numeric token "${tok}".` };
    out.push(n);
  }
  return out;
}

export function KruskalDunnPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: KruskalDunnResult) => void;
}) {
  const [adjustment, setAdjustment] = useState<DunnAdjustment>("holm");
  const [g1, setG1] = useState("1, 2, 3, 2, 4");
  const [g2, setG2] = useState("6, 7, 8, 9, 7");
  const [g3, setG3] = useState("15, 16, 18, 17, 19");

  const result = useMemo(() => {
    const v1 = parseStrictList(g1);
    if ("error" in v1) return v1;
    const v2 = parseStrictList(g2);
    if ("error" in v2) return v2;
    const v3 = parseStrictList(g3);
    if ("error" in v3) return v3;
    return runKruskalDunn(
      [
        { name: "Control", values: v1 },
        { name: "Low", values: v2 },
        { name: "High", values: v3 },
      ],
      { adjustment },
    );
  }, [g1, g2, g3, adjustment]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Kruskal-Wallis &amp; Dunn&apos;s Post-Hoc
        </h2>
        <select
          data-testid="kd-adj"
          aria-label="Multiple testing adjustment"
          value={adjustment}
          onChange={(e) => setAdjustment(e.target.value as DunnAdjustment)}
          className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
        >
          <option value="holm">Holm</option>
          <option value="bonferroni">Bonferroni</option>
          <option value="bh">Benjamini-Hochberg (FDR)</option>
        </select>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Control</span>
          <input data-testid="kd-g1" value={g1} onChange={(e) => setG1(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Low</span>
          <input data-testid="kd-g2" value={g2} onChange={(e) => setG2(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>High</span>
          <input data-testid="kd-g3" value={g3} onChange={(e) => setG3(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
        </label>
      </div>

      {"error" in result ? (
        <p data-testid="kd-error" className="text-support-red">
          {result.error}
        </p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Kruskal-Wallis H</div>
              <div data-testid="kd-h" className="text-regular-strong text-primary">
                {result.hStat.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p-value</div>
              <div data-testid="kd-p" className="text-regular-strong text-primary">
                {result.pValue < 0.0001 ? "< 0.0001" : result.pValue.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Epsilon² (ε²)</div>
              <div data-testid="kd-eps" className="text-regular-strong text-primary">
                {result.epsilonSquared.toFixed(3)}
              </div>
            </div>
          </div>

          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-separator text-secondary">
                <th className="py-1">Pair</th>
                <th className="py-1">Δ Rank</th>
                <th className="py-1">z</th>
                <th className="py-1">Adj p</th>
              </tr>
            </thead>
            <tbody>
              {result.pairwise.map((p) => (
                <tr key={`${p.groupA}-${p.groupB}`} className="border-b border-separator/50">
                  <td className="py-1 text-primary">{p.groupA} vs {p.groupB}</td>
                  <td className="py-1">{p.meanRankDiff.toFixed(2)}</td>
                  <td className="py-1">{p.z.toFixed(2)}</td>
                  <td className={p.significant ? "py-1 font-medium text-accent" : "py-1"}>
                    {p.adjustedP.toFixed(4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex items-center justify-between gap-2 text-secondary">
            <span data-testid="kd-summary">{result.summary}</span>
            {onCreateTable && (
              <Button size="small" variant="accent" data-testid="kd-create-table" onClick={() => onCreateTable(result.table, result)}>
                Create Post-Hoc Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
