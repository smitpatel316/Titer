// Benford's Law First-Digit & Terminal-Digit Audit Panel (Roadmap S2-89).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  analyzeBenfordAudit,
  parseAuditValues,
} from "../stats/column/benford-digit-audit";

const DEFAULT_VALUES = Array.from({ length: 100 }, (_, i) =>
  (100 * Math.pow(10, i / 100)).toFixed(2),
).join(", ");

export function BenfordDigitPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_VALUES);

  const result = useMemo(() => {
    const parsed = parseAuditValues(dataText);
    if (!parsed.ok) return parsed;
    return analyzeBenfordAudit({ values: parsed.values });
  }, [dataText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <h2 className="text-regular-strong text-primary">
        Benford&apos;s Law First-Digit &amp; Terminal-Digit Audit
      </h2>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Numeric measurements (≥ 20 non-zero values)</span>
        <textarea
          data-testid="ben-data-input"
          rows={5}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="ben-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">MAD</div>
              <div data-testid="ben-mad" className="text-regular-strong text-primary">
                {result.mad.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Benford p</div>
              <div data-testid="ben-p" className="text-regular-strong text-primary">
                {result.pBenford < 1e-4 && result.pBenford > 0
                  ? result.pBenford.toExponential(2)
                  : result.pBenford.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Conformity</div>
              <div data-testid="ben-conformity" className="text-regular-strong text-primary">
                {result.conformity}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Terminal p</div>
              <div data-testid="ben-term-p" className="text-regular-strong text-primary">
                {result.pTerminal.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="ben-insert-btn"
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
