// R×C Chi-Square Contingency, G-Test, Cramér's V & Goodness-of-Fit Panel (Roadmap S2-40).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  analyzeContingencyTable,
  runGoodnessOfFit,
  type ContingencyResult,
} from "../stats/contingency/chisq-table-suite";

function parseIntMatrix(raw: string): number[][] | { error: string } {
  const lines = raw.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { error: "Enter rows of non-negative integer counts." };
  const mat: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i]!.split(/[\s,;]+/).filter(Boolean);
    const row: number[] = [];
    for (const tok of tokens) {
      if (!/^\d+$/.test(tok)) return { error: `Row ${i + 1} has invalid count "${tok}".` };
      row.push(Number(tok));
    }
    mat.push(row);
  }
  return mat;
}

function parseList(raw: string): number[] | { error: string } {
  const tokens = raw.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
  const out: number[] = [];
  for (const tok of tokens) {
    const n = Number(tok);
    if (!Number.isFinite(n)) return { error: `Invalid numeric token "${tok}".` };
    out.push(n);
  }
  return out;
}

export function ChisqTablePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: ContingencyResult) => void;
}) {
  const [tab, setTab] = useState<"rc" | "gof">("rc");
  const [rcText, setRcText] = useState("30, 10, 5\n10, 20, 25\n5, 15, 30");
  const [obsText, setObsText] = useState("92, 28, 30, 10");
  const [wtText, setWtText] = useState("9, 3, 3, 1");
  const edited = rcText !== "30, 10, 5\n10, 20, 25\n5, 15, 30" || obsText !== "92, 28, 30, 10" || wtText !== "9, 3, 3, 1";

  const rc = useMemo(() => {
    const m = parseIntMatrix(rcText);
    if ("error" in m) return m;
    return analyzeContingencyTable(m);
  }, [rcText]);

  const gof = useMemo(() => {
    const o = parseList(obsText);
    if ("error" in o) return o;
    const w = parseList(wtText);
    if ("error" in w) return w;
    return runGoodnessOfFit(o, w);
  }, [obsText, wtText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Chi-Square, G-Test &amp; Goodness-of-Fit
        </h2>
        <div className="flex gap-1" role="group" aria-label="Chi-square mode">
          {(
            [
              ["rc", "R×C Contingency"],
              ["gof", "Goodness-of-Fit"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              data-testid={`cs-tab-${id}`}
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

      {!edited && <p data-testid="cs-sample-note" className="text-secondary">{"Worked example data — edit the inputs to use your own data. Export is disabled until edited."}</p>}
      {tab === "rc" ? (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-secondary">
            <span>Observed counts matrix</span>
            <textarea data-testid="cs-rc-input" rows={4} value={rcText} onChange={(e) => setRcText(e.target.value)} className="rounded-md border border-separator bg-control p-2 font-mono text-primary" />
          </label>
          {"error" in rc ? (
            <p role="alert" data-testid="cs-error" className="text-support-red">{rc.error}</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Pearson χ²</div>
                  <div data-testid="cs-chi2" className="text-regular-strong text-primary">{rc.chi2.toFixed(2)}</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">G-test stat</div>
                  <div className="text-regular-strong text-primary">{rc.gStat.toFixed(2)}</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Cramér&apos;s V</div>
                  <div data-testid="cs-v" className="text-regular-strong text-primary">{rc.cramersV.toFixed(3)}</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">p-value</div>
                  <div data-testid="cs-p" className="text-regular-strong text-primary">
                    {rc.pValue < 0.0001 ? "< 0.0001" : rc.pValue.toFixed(4)}
                  </div>
                </div>
              </div>
              {rc.warnings.length > 0 && (
                <ul role="alert" data-testid="cs-warnings" className="list-disc pl-5 text-support-red">
                  {rc.warnings.map((w) => <li key={w}>{w}</li>)}
                </ul>
              )}
              <div className="flex items-center justify-between gap-2 text-secondary">
                <span data-testid="cs-summary">{rc.summary}</span>
                {onCreateTable && (
                  <Button size="small" variant="accent" data-testid="cs-create-table" disabled={!edited} onClick={() => onCreateTable(rc.table, rc)}>
                    Create Residuals Table
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Observed counts</span>
              <input data-testid="gof-obs" value={obsText} onChange={(e) => setObsText(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Expected ratios / weights</span>
              <input data-testid="gof-wt" value={wtText} onChange={(e) => setWtText(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
            </label>
          </div>
          {"error" in gof ? (
            <p role="alert" data-testid="cs-error" className="text-support-red">{gof.error}</p>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">χ²</div>
                <div data-testid="gof-chi2" className="text-regular-strong text-primary">{gof.chi2.toFixed(3)}</div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">df</div>
                <div className="text-regular-strong text-primary">{gof.df}</div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">p-value</div>
                <div data-testid="gof-p" className="text-regular-strong text-primary">{gof.pValue.toFixed(4)}</div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
