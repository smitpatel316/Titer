// Paired Proportions & Repeated Categorical Tests Panel: McNemar & Cochran's Q (Roadmap S2-27).
import { useId, useMemo, useState } from "react";
import { runCochransQ, runMcNemarTest } from "../stats/contingency/paired-proportions";

function parseNonNegInt(raw: string): number {
  const t = raw.trim();
  if (!/^\d+$/.test(t)) return Number.NaN;
  return Number(t);
}

function parseBinaryMatrix(raw: string): (0 | 1)[][] | { error: string } {
  const lines = raw
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { error: "Enter at least 2 subject rows of 0/1 values." };
  const matrix: (0 | 1)[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i]!.split(/[\s,;]+/).filter(Boolean);
    const row: (0 | 1)[] = [];
    for (const tok of tokens) {
      if (tok !== "0" && tok !== "1") {
        return { error: `Row ${i + 1} has invalid entry "${tok}". Use only 0 or 1.` };
      }
      row.push(tok === "1" ? 1 : 0);
    }
    matrix.push(row);
  }
  return matrix;
}

const DEFAULT_COCHRAN = [
  "1, 1, 0",
  "1, 0, 0",
  "1, 1, 0",
  "1, 0, 0",
  "0, 1, 0",
  "1, 1, 1",
  "1, 0, 0",
  "1, 1, 0",
].join("\n");

export function PairedProportionsPanel() {
  const uid = useId().replace(/:/g, "");
  const [tab, setTab] = useState<"mcnemar" | "cochran">("mcnemar");
  const [bothPos, setBothPos] = useState("20");
  const [posToNeg, setPosToNeg] = useState("15");
  const [negToPos, setNegToPos] = useState("3");
  const [bothNeg, setBothNeg] = useState("42");
  const [matrixText, setMatrixText] = useState(DEFAULT_COCHRAN);

  const mcnemar = useMemo(
    () =>
      runMcNemarTest({
        bothPos: parseNonNegInt(bothPos),
        posToNeg: parseNonNegInt(posToNeg),
        negToPos: parseNonNegInt(negToPos),
        bothNeg: parseNonNegInt(bothNeg),
      }),
    [bothPos, posToNeg, negToPos, bothNeg],
  );

  const cochran = useMemo(() => {
    const parsed = parseBinaryMatrix(matrixText);
    if ("error" in parsed) return parsed;
    return runCochransQ(parsed);
  }, [matrixText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Paired Proportions (McNemar &amp; Cochran&apos;s Q)
        </h2>
        <div className="flex gap-1" role="tablist" aria-label="Paired categorical test">
          {(
            [
              ["mcnemar", "McNemar 2×2"],
              ["cochran", "Cochran's Q"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`${uid}-tab-${id}`}
              aria-controls={`${uid}-panel-${id}`}
              aria-selected={tab === id}
              data-testid={`pp-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === "mcnemar" ? (
        <div role="tabpanel" id={`${uid}-panel-mcnemar`} aria-labelledby={`${uid}-tab-mcnemar`} className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Both + (a)</span>
              <input
                data-testid="mc-a"
                value={bothPos}
                onChange={(e) => setBothPos(e.target.value)}
                className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>+ → − (b)</span>
              <input
                data-testid="mc-b"
                value={posToNeg}
                onChange={(e) => setPosToNeg(e.target.value)}
                className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>− → + (c)</span>
              <input
                data-testid="mc-c"
                value={negToPos}
                onChange={(e) => setNegToPos(e.target.value)}
                className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Both − (d)</span>
              <input
                data-testid="mc-d"
                value={bothNeg}
                onChange={(e) => setBothNeg(e.target.value)}
                className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
              />
            </label>
          </div>

          {"error" in mcnemar ? (
            <p data-testid="mc-error" role="alert" className="text-support-red">
              {mcnemar.error}
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Exact p</div>
                  <div data-testid="mc-p-exact" className="text-regular-strong text-primary">
                    {mcnemar.pExact < 0.0001 ? "< 0.0001" : mcnemar.pExact.toFixed(4)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Mid-p</div>
                  <div data-testid="mc-p-mid" className="text-regular-strong text-primary">
                    {mcnemar.pMid < 0.0001 ? "< 0.0001" : mcnemar.pMid.toFixed(4)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Paired OR (b/c)</div>
                  <div data-testid="mc-or" className="text-regular-strong text-primary">
                    {mcnemar.pairedOddsRatio === null
                      ? "—"
                      : mcnemar.pairedOddsRatio === Infinity
                        ? "∞"
                        : mcnemar.pairedOddsRatio.toFixed(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Risk diff (95% CI)</div>
                  <div data-testid="mc-rd" className="text-regular-strong text-primary">
                    {(mcnemar.riskDiff * 100).toFixed(1)}% (95% CI{" "}
                    {(mcnemar.riskDiffCiLow * 100).toFixed(1)}% to{" "}
                    {(mcnemar.riskDiffCiHigh * 100).toFixed(1)}%)
                  </div>
                </div>
              </div>
              <p data-testid="mc-summary" className="text-secondary">
                {mcnemar.summary}
              </p>
            </div>
          )}
        </div>
      ) : (
        <div role="tabpanel" id={`${uid}-panel-cochran`} aria-labelledby={`${uid}-tab-cochran`} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-secondary">
            <span>Binary matrix (subjects × ≥3 conditions, 0/1 values per row)</span>
            <textarea
              data-testid="cq-matrix"
              rows={5}
              value={matrixText}
              onChange={(e) => setMatrixText(e.target.value)}
              className="rounded-md border border-separator bg-control p-2 font-mono text-primary"
            />
          </label>
          {"error" in cochran ? (
            <p data-testid="cq-error" role="alert" className="text-support-red">
              {cochran.error}
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Cochran&apos;s Q</div>
                  <div data-testid="cq-stat" className="text-regular-strong text-primary">
                    {cochran.qStatistic.toFixed(3)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">df</div>
                  <div className="text-regular-strong text-primary">{cochran.df}</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">p-value</div>
                  <div data-testid="cq-pval" className="text-regular-strong text-primary">
                    {cochran.pValue < 0.0001 ? "< 0.0001" : cochran.pValue.toFixed(4)}
                  </div>
                </div>
              </div>
              <p data-testid="cq-summary" className="text-secondary">
                {cochran.summary}
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
