// Sequential Bayesian Fagan Nomogram Chain Panel (Roadmap S2-161).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBayesianFagan, parseFaganTestsText, parseStrictFinite } from "../stats/column/bayesian-diagnostic-fagan";

const DEFAULT_TESTS = `Name,Se,Sp,Result
Screen,0.90,0.85,positive
Confirm,0.88,0.96,positive`;

export function BayesianDiagnosticFaganPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [preProb, setPreProb] = useState("0.10");
  const [text, setText] = useState(DEFAULT_TESTS);

  const result = useMemo(() => {
    const p = parseStrictFinite(preProb);
    if (p === null) return { ok: false as const, error: "Pre-test probability must be finite." };
    const parsed = parseFaganTestsText(text);
    if (!parsed.ok) return parsed;
    return computeBayesianFagan({ preTestProb: p, tests: parsed.tests });
  }, [preProb, text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex max-w-[200px] flex-col gap-1 text-secondary">
        <span>Pre-test probability (0–1)</span>
        <input data-testid="fagan-pre" value={preProb} onChange={(e) => setPreProb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
      </label>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Tests (name, Se, Sp, positive|negative)</span>
        <textarea data-testid="fagan-input" rows={4} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="fagan-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fagan-output">
            Combined LR: {result.combinedLr.toFixed(2)} | Post-test Prob: {(result.postTestProb * 100).toFixed(1)}%
          </div>
          {onCreateTable && (
            <div className="flex justify-end">
              <Button variant="accent" data-testid="fagan-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
