// Exact & Monte Carlo Permutation Test Panel (Roadmap S2-78).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  analyzePermutationTest,
  parseStrictNumberList,
  type PermutationMode,
  type PermutationStat,
} from "../stats/column/permutation-test-suite";

export function PermutationTestPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [mode, setMode] = useState<PermutationMode>("two-sample");
  const [statistic, setStatistic] = useState<PermutationStat>("mean");
  const [groupAText, setGroupAText] = useState("12, 14, 15, 13");
  const [groupBText, setGroupBText] = useState("4, 6, 5, 7");
  const [nPermText, setNPermText] = useState("5000");
  const [alphaText, setAlphaText] = useState("0.05");

  const result = useMemo(() => {
    if (nPermText.trim() === "") {
      return { ok: false as const, error: "Permutations count is required." };
    }
    const nPerm = Number(nPermText);
    if (!Number.isInteger(nPerm) || nPerm < 100 || nPerm > 50_000) {
      return { ok: false as const, error: "Permutations must be an integer between 100 and 50,000." };
    }
    const parsedA = parseStrictNumberList(groupAText);
    if (!parsedA.ok) return { ok: false as const, error: `Group A: ${parsedA.error}` };
    const parsedB = parseStrictNumberList(groupBText);
    if (!parsedB.ok) return { ok: false as const, error: `Group B: ${parsedB.error}` };

    return analyzePermutationTest({
      mode,
      statistic,
      groupA: parsedA.values,
      groupB: parsedB.values,
      nPerm,
      alpha: Number(alphaText),
    });
  }, [mode, statistic, groupAText, groupBText, nPermText, alphaText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Exact &amp; Monte Carlo Permutation Test
        </h2>
        <div className="flex flex-wrap gap-2">
          <label className="flex items-center gap-1 text-secondary">
            <span>Mode</span>
            <select
              data-testid="perm-mode-select"
              value={mode}
              onChange={(e) => setMode(e.target.value as PermutationMode)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            >
              <option value="two-sample">Two-sample</option>
              <option value="paired">Paired</option>
            </select>
          </label>
          <label className="flex items-center gap-1 text-secondary">
            <span>Statistic</span>
            <select
              data-testid="perm-stat-select"
              value={statistic}
              onChange={(e) => setStatistic(e.target.value as PermutationStat)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            >
              <option value="mean">Mean</option>
              <option value="median">Median</option>
            </select>
          </label>
          <label className="flex items-center gap-1 text-secondary">
            <span>B</span>
            <input
              data-testid="perm-nperm-input"
              value={nPermText}
              onChange={(e) => setNPermText(e.target.value)}
              className="w-20 rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
          <label className="flex items-center gap-1 text-secondary">
            <span>α</span>
            <select
              data-testid="perm-alpha-select"
              value={alphaText}
              onChange={(e) => setAlphaText(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            >
              <option value="0.05">0.05</option>
              <option value="0.01">0.01</option>
            </select>
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Group A values</span>
          <textarea
            data-testid="perm-a-input"
            rows={3}
            value={groupAText}
            onChange={(e) => setGroupAText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Group B values</span>
          <textarea
            data-testid="perm-b-input"
            rows={3}
            value={groupBText}
            onChange={(e) => setGroupBText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="perm-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Observed Diff</div>
              <div data-testid="perm-diff" className="text-regular-strong text-primary">
                {result.observedDiff.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Method</div>
              <div data-testid="perm-method" className="text-regular-strong text-primary">
                {result.method === "exact" ? "Exact" : "Monte Carlo"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Two-sided p</div>
              <div data-testid="perm-p" className="text-regular-strong text-primary">
                {result.pValue < 1e-4 && result.pValue > 0
                  ? result.pValue.toExponential(2)
                  : result.pValue.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Iterations</div>
              <div data-testid="perm-iters" className="text-regular-strong text-primary">
                {String(result.iterations)}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="perm-insert-btn"
              onClick={() => onCreateTable?.(result.tableData)}
            >
              Insert Table
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
