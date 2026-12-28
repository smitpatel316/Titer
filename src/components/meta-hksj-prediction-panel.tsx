// Random-Effects HKSJ Meta-Analysis & Prediction Interval Panel (Roadmap S2-170).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMetaHksjPrediction, parseMetaStudiesText } from "../stats/column/meta-hksj-prediction";

export function MetaHksjPredictionPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState("study,effect,se\nS1,0.2,0.1\nS2,0.5,0.12\nS3,0.35,0.11\nS4,0.6,0.15\nS5,0.1,0.13");
  const [estimator, setEstimator] = useState<"paule-mandel" | "dl">("paule-mandel");

  const result = useMemo(() => {
    const p = parseMetaStudiesText(text);
    return p.ok ? computeMetaHksjPrediction({ studies: p.studies, estimator }) : p;
  }, [text, estimator]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>τ² estimator</span>
        <select data-testid="hksj-est" value={estimator} onChange={(e) => setEstimator(e.target.value as "paule-mandel" | "dl")} className="rounded border border-separator bg-control px-2 py-1 text-primary">
          <option value="paule-mandel">Paule–Mandel (exact)</option>
          <option value="dl">DerSimonian–Laird</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-secondary"><span>Studies (study, effect, se)</span>
        <textarea data-testid="hksj-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="hksj-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hksj-output">
            Est: {result.estimate.toFixed(3)} | HKSJ CI: [{result.hksjLo.toFixed(3)}, {result.hksjHi.toFixed(3)}] | I²={result.i2.toFixed(1)}%
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="hksj-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
