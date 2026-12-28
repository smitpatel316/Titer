// Omnibus Normality Battery Panel: Anderson-Darling, Jarque-Bera & D'Agostino-Pearson (Roadmap S2-162).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeNormalityBattery, parseNormalitySampleText } from "../stats/column/anderson-darling-normality";

const DEFAULT_SAMPLE = "2.1, 1.9, 2.4, 2.0, 1.8, 2.2, 2.3, 2.0, 1.9, 2.1, 2.5, 1.7";

export function AndersonDarlingNormalityPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_SAMPLE);

  const result = useMemo(() => {
    const parsed = parseNormalitySampleText(text);
    if (!parsed.ok) return parsed;
    return computeNormalityBattery({ values: parsed.values, alpha: 0.05 });
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Sample observations (≥ 8 values)</span>
        <textarea data-testid="norm-input" rows={3} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="norm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2 rounded border border-separator bg-control p-2.5" data-testid="norm-output">
            <div><div className="text-tiny text-secondary">A*² p</div><div className="font-mono text-primary">{result.adPValue.toFixed(3)}</div></div>
            <div><div className="text-tiny text-secondary">JB p</div><div className="font-mono text-primary">{result.jbPValue.toFixed(3)}</div></div>
            <div><div className="text-tiny text-secondary">K² p</div><div className="font-mono text-primary">{result.k2PValue.toFixed(3)}</div></div>
            <div><div className="text-tiny text-secondary">Omnibus</div><div className="font-mono text-primary">{result.omnibusPass ? "PASS" : "FAIL"}</div></div>
          </div>
          {onCreateTable && (
            <div className="flex justify-end">
              <Button variant="accent" data-testid="norm-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
