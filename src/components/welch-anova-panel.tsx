// One-Way Ordinary & Welch ANOVA with Pairwise Welch-t Post-Hoc Panel (Roadmap S2-36).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  runWelchAnovaSuite,
  type AnovaAdjustment,
  type WelchAnovaSuiteResult,
} from "../stats/column/welch-anova-suite";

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

export function WelchAnovaPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: WelchAnovaSuiteResult) => void;
}) {
  const [adjustment, setAdjustment] = useState<AnovaAdjustment>("holm");
  const [g1, setG1] = useState("10.1, 9.8, 10.2, 10.0, 9.9");
  const [g2, setG2] = useState("12.5, 13.8, 11.2, 14.0, 12.1");
  const [g3, setG3] = useState("18.0, 21.5, 16.2, 23.1, 19.4");

  const result = useMemo(() => {
    const v1 = parseStrictList(g1);
    if ("error" in v1) return v1;
    const v2 = parseStrictList(g2);
    if ("error" in v2) return v2;
    const v3 = parseStrictList(g3);
    if ("error" in v3) return v3;
    return runWelchAnovaSuite(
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
          One-Way Ordinary &amp; Welch ANOVA
        </h2>
        <select
          data-testid="wa-adj"
          aria-label="Multiple comparison adjustment"
          value={adjustment}
          onChange={(e) => setAdjustment(e.target.value as AnovaAdjustment)}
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
          <input data-testid="wa-g1" value={g1} onChange={(e) => setG1(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Low</span>
          <input data-testid="wa-g2" value={g2} onChange={(e) => setG2(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>High</span>
          <input data-testid="wa-g3" value={g3} onChange={(e) => setG3(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
        </label>
      </div>

      {"error" in result ? (
        <p data-testid="wa-error" className="text-support-red">{result.error}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Welch F / p</div>
              <div data-testid="wa-welch" className="text-regular-strong text-primary">
                {result.welch ? `${result.welch.fStat.toFixed(2)} / ${result.welch.pValue < 0.0001 ? "< 0.0001" : result.welch.pValue.toFixed(4)}` : "—"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Ordinary F / p</div>
              <div data-testid="wa-ord" className="text-regular-strong text-primary">
                {Number.isFinite(result.ordinary.fStat) ? result.ordinary.fStat.toFixed(2) : "∞"} / {result.ordinary.pValue < 0.0001 ? "< 0.0001" : result.ordinary.pValue.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">η² / ω²</div>
              <div data-testid="wa-eta" className="text-regular-strong text-primary">
                {result.ordinary.etaSquared.toFixed(3)} / {result.ordinary.omegaSquared.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Cohen&apos;s f</div>
              <div className="text-regular-strong text-primary">
                {result.ordinary.cohensF !== null ? result.ordinary.cohensF.toFixed(2) : "—"}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-secondary">
            <span data-testid="wa-summary">{result.summary}</span>
            {onCreateTable && (
              <Button size="small" variant="accent" data-testid="wa-create-table" onClick={() => onCreateTable(result.table, result)}>
                Create Post-Hoc Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
