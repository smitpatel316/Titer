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
  const [groups, setGroups] = useState([
    { name: "Control", text: "10.1, 9.8, 10.2, 10.0, 9.9" },
    { name: "Low", text: "12.5, 13.8, 11.2, 14.0, 12.1" },
    { name: "High", text: "18.0, 21.5, 16.2, 23.1, 19.4" },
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
    return runWelchAnovaSuite(parsed, { adjustment });
  }, [groups, adjustment]);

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

      {!edited && <p data-testid="wa-sample-note" className="text-secondary">{"Worked example data — edit the inputs to use your own data. Export is disabled until edited."}</p>}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {groups.map((g, i) => (
          <label key={i} className="flex flex-col gap-1 text-secondary">
            <span>{g.name}</span>
            <input data-testid={`wa-g${i + 1}`} aria-label={`${g.name} values`} value={g.text} onChange={(e) => setGroups(groups.map((h, j) => (j === i ? { ...h, text: e.target.value } : h)))} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
          </label>
        ))}
      </div>
      <div className="flex gap-2">
        <Button size="small" data-testid="wa-add-group" onClick={() => setGroups([...groups, { name: `Group ${groups.length + 1}`, text: "" }])}>Add group</Button>
        <Button size="small" data-testid="wa-remove-group" disabled={groups.length <= 3} onClick={() => setGroups(groups.slice(0, -1))}>Remove last group</Button>
      </div>

      {"error" in result ? (
        <p role="alert" data-testid="wa-error" className="text-support-red">{result.error}</p>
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
            <span data-testid="wa-summary">{result.summary} Pairwise CIs in the table are unadjusted 95% CIs; significance uses the adjusted p-value.</span>
            {onCreateTable && (
              <Button size="small" variant="accent" data-testid="wa-create-table" disabled={!edited} onClick={() => onCreateTable(result.table, result)}>
                Create Post-Hoc Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
