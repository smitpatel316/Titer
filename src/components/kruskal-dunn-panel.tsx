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
  const [groups, setGroups] = useState([
    { name: "Control", text: "1, 2, 3, 2, 4" },
    { name: "Low", text: "6, 7, 8, 9, 7" },
    { name: "High", text: "15, 16, 18, 17, 19" },
  ]);
  const [initialGroups] = useState(() => JSON.stringify(groups));
  const edited = JSON.stringify(groups) !== initialGroups;

  const result = useMemo(() => {
    const parsed = [];
    for (const g of groups) {
      const v = parseStrictList(g.text);
      if ("error" in v) return v;
      parsed.push({ name: g.name.trim() || "Group", values: v });
    }
    return runKruskalDunn(parsed, { adjustment });
  }, [groups, adjustment]);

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

      {!edited && <p data-testid="kd-sample-note" className="text-secondary">{"Worked example data — edit the inputs to use your own data. Export is disabled until edited."}</p>}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {groups.map((g, i) => (
          <label key={i} className="flex flex-col gap-1 text-secondary">
            <span>{g.name}</span>
            <input data-testid={`kd-g${i + 1}`} aria-label={`${g.name} values`} value={g.text} onChange={(e) => setGroups(groups.map((h, j) => (j === i ? { ...h, text: e.target.value } : h)))} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
          </label>
        ))}
      </div>
      <div className="flex gap-2">
        <Button size="small" data-testid="kd-add-group" onClick={() => setGroups([...groups, { name: `Group ${groups.length + 1}`, text: "" }])}>Add group</Button>
        <Button size="small" data-testid="kd-remove-group" disabled={groups.length <= 3} onClick={() => setGroups(groups.slice(0, -1))}>Remove last group</Button>
      </div>

      {"error" in result ? (
        <p role="alert" data-testid="kd-error" className="text-support-red">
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
                <th scope="col" className="py-1">Pair</th>
                <th scope="col" className="py-1">Δ Rank</th>
                <th scope="col" className="py-1">z</th>
                <th scope="col" className="py-1">Adj p</th>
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
              <Button size="small" variant="accent" data-testid="kd-create-table" disabled={!edited} onClick={() => onCreateTable(result.table, result)}>
                Create Post-Hoc Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
