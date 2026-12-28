// Diagnostic Test Accuracy (DTA) Meta-Analysis Panel (Roadmap S2-156).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDtaMetaAnalysis,
  parseDtaStudiesText,
} from "../stats/column/diagnostic-odds-bivariate";

const DEFAULT_STUDIES = `Study,TP,FP,FN,TN
Alpha,42,8,6,94
Beta,35,10,5,80
Gamma,50,12,8,110
Delta,28,4,4,64`;

export function DiagnosticOddsBivariatePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_STUDIES);

  const result = useMemo(() => {
    const parsed = parseDtaStudiesText(text);
    if (!parsed.ok) return parsed;
    return computeDtaMetaAnalysis({ studies: parsed.studies });
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Studies ([name,] TP, FP, FN, TN — one per line)</span>
        <textarea
          data-testid="dta-input"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control p-2 font-mono text-small text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="dta-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2 rounded border border-separator bg-control p-2.5" data-testid="dta-output">
            <div>
              <div className="text-tiny text-secondary">Pooled Se</div>
              <div className="font-mono text-primary">{(result.pooledSe * 100).toFixed(1)}%</div>
            </div>
            <div>
              <div className="text-tiny text-secondary">Pooled Sp</div>
              <div className="font-mono text-primary">{(result.pooledSp * 100).toFixed(1)}%</div>
            </div>
            <div>
              <div className="text-tiny text-secondary">Pooled DOR</div>
              <div className="font-mono text-primary">{result.pooledDor.toFixed(1)}</div>
            </div>
            <div>
              <div className="text-tiny text-secondary">SROC Q*</div>
              <div className="font-mono text-primary">{result.qStar.toFixed(3)}</div>
            </div>
          </div>

          {onCreateTable && (
            <div className="flex justify-end">
              <Button variant="accent" data-testid="dta-insert-btn" onClick={() => onCreateTable(result.tableData)}>
                Insert Table
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
