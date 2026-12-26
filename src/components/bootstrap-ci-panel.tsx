// Seeded Bootstrap CI & Two-Group Permutation Test Panel (Roadmap S2-18).
import { useMemo, useState } from "react";
import { Input } from "../ui/controls";
import {
  computeBootstrapCi,
  runTwoGroupPermutationTest,
  type BootstrapStatistic,
} from "../stats/column/bootstrap-ci";

function parseNums(raw: string): number[] {
  return raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number)
    .filter(Number.isFinite);
}

const STATS: { id: BootstrapStatistic; label: string }[] = [
  { id: "mean", label: "Mean" },
  { id: "median", label: "Median" },
  { id: "trimmed-mean", label: "Trimmed Mean" },
  { id: "geometric-mean", label: "Geometric Mean" },
];

export function BootstrapCiPanel({
  initialGroupA = [10, 12, 11, 13, 12, 14],
  initialGroupB = [2, 3, 4, 2, 3, 5],
}: {
  initialGroupA?: readonly number[];
  initialGroupB?: readonly number[];
}) {
  const [stat, setStat] = useState<BootstrapStatistic>("mean");
  const [seed, setSeed] = useState("42");
  const [resamples, setResamples] = useState("1000");
  const [textA, setTextA] = useState(initialGroupA.join(", "));
  const [textB, setTextB] = useState(initialGroupB.join(", "));

  const groupA = useMemo(() => parseNums(textA), [textA]);
  const groupB = useMemo(() => parseNums(textB), [textB]);

  const bootRes = useMemo(
    () =>
      computeBootstrapCi(groupA, {
        statistic: stat,
        resamples: Number(resamples),
        seed: Number(seed),
      }),
    [groupA, stat, resamples, seed],
  );

  const permRes = useMemo(
    () =>
      runTwoGroupPermutationTest(groupA, groupB, {
        statistic: stat === "median" ? "median-diff" : "mean-diff",
        permutations: Number(resamples),
        seed: Number(seed),
      }),
    [groupA, groupB, stat, resamples, seed],
  );

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Bootstrap CI & Permutation Test</h2>
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Statistic">
          {STATS.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={stat === s.id}
              data-testid={`bc-stat-${s.id}`}
              onClick={() => setStat(s.id)}
              className={`rounded px-2 py-1 text-small-strong ${
                stat === s.id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 text-small sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="text-secondary">Group A (bootstrapped)</span>
          <Input data-testid="bc-a" value={textA} onChange={(e) => setTextA(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-secondary">Group B (permutation compare)</span>
          <Input data-testid="bc-b" value={textB} onChange={(e) => setTextB(e.target.value)} />
        </label>
      </div>

      <div className="flex flex-wrap gap-3 text-small text-secondary">
        <label className="flex items-center gap-1.5">
          <span>Resamples</span>
          <Input type="number" className="w-24" value={resamples} onChange={(e) => setResamples(e.target.value)} />
        </label>
        <label className="flex items-center gap-1.5">
          <span>Seed</span>
          <Input type="number" className="w-20" value={seed} onChange={(e) => setSeed(e.target.value)} />
        </label>
      </div>

      {"error" in bootRes ? (
        <div role="alert" data-testid="bc-error" className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red">
          {bootRes.error}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 rounded-md border border-separator bg-control/50 p-2.5 text-small sm:grid-cols-4">
          <div>
            <div className="text-secondary">Observed ({stat})</div>
            <div data-testid="bc-obs" className="font-mono text-primary">{bootRes.observed.toFixed(3)}</div>
          </div>
          <div>
            <div className="text-secondary">95% Bootstrap CI</div>
            <div className="font-mono text-primary">
              [{bootRes.ciLow.toFixed(2)}, {bootRes.ciHigh.toFixed(2)}]
            </div>
          </div>
          <div>
            <div className="text-secondary">Bootstrap SE</div>
            <div className="font-mono text-primary">{bootRes.bootSe.toFixed(3)}</div>
          </div>
          <div>
            <div className="text-secondary">Permutation P</div>
            <div data-testid="bc-perm-p" className="font-mono text-primary">
              {"error" in permRes ? "—" : permRes.pValue.toFixed(4)}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
