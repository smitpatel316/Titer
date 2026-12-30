// Buderer Diagnostic Sensitivity/Specificity Sample Size Panel (Roadmap S2-291).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computePowerDiagnosticSensSpec,
  parseStrictFinite,
} from "../stats/column/power-diagnostic-sens-spec";

export function PowerDiagnosticSensSpecPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [sensStr, setSensStr] = useState("0.9");
  const [specStr, setSpecStr] = useState("0.85");
  const [prevStr, setPrevStr] = useState("0.2");
  const [hwStr, setHwStr] = useState("0.05");

  const result = useMemo(() => {
    const sens = parseStrictFinite(sensStr);
    const spec = parseStrictFinite(specStr);
    const prev = parseStrictFinite(prevStr);
    const hw = parseStrictFinite(hwStr);
    return sens === null || spec === null || prev === null || hw === null
      ? { ok: false as const, error: "Sensitivity, specificity, prevalence, and half-width must be finite." }
      : computePowerDiagnosticSensSpec({ sens, spec, prevalence: prev, halfWidth: hw });
  }, [sensStr, specStr, prevStr, hwStr]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Expected Sensitivity</span>
          <input data-testid="diagp-sens" value={sensStr} onChange={(e) => setSensStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Expected Specificity</span>
          <input value={specStr} onChange={(e) => setSpecStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Disease Prevalence</span>
          <input value={prevStr} onChange={(e) => setPrevStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>CI Half-Width</span>
          <input value={hwStr} onChange={(e) => setHwStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="diagp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="diagp-output">
            N={result.nRequired} (Sens:{result.nTotalSens}, Spec:{result.nTotalSpec})
          </div>
          {onCreateTable && (
            <Button data-testid="diagp-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
