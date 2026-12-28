// Survival Trial Sample Size with Uniform Accrual & Dropout Panel (Roadmap S2-159).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeLachinFoulkesAccrual, parseStrictFinite } from "../stats/survival/kaplan-meier-sample-accrual";

export function KaplanMeierSampleAccrualPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [median, setMedian] = useState("12");
  const [hr, setHr] = useState("0.7");
  const [accrual, setAccrual] = useState("24");
  const [followUp, setFollowUp] = useState("12");
  const [dropout, setDropout] = useState("0.01");

  const result = useMemo(() => {
    const vals = [median, hr, accrual, followUp, dropout].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "All accrual parameters must be finite." };
    const [m, h, a, f, d] = vals as number[];
    return computeLachinFoulkesAccrual({
      medianControl: m,
      hazardRatio: h,
      accrualMonths: a,
      followUpMonths: f,
      dropoutRatePerMonth: d,
    });
  }, [median, hr, accrual, followUp, dropout]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-5 gap-2">
        <label className="flex flex-col gap-1 text-secondary"><span>Median (mo)</span><input value={median} onChange={(e) => setMedian(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>HR</span><input data-testid="accrual-hr" value={hr} onChange={(e) => setHr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>Accrual (mo)</span><input value={accrual} onChange={(e) => setAccrual(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>Follow-up (mo)</span><input value={followUp} onChange={(e) => setFollowUp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>Dropout (/mo)</span><input value={dropout} onChange={(e) => setDropout(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="accrual-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 rounded border border-separator bg-control p-2.5" data-testid="accrual-output">
            <div><div className="text-tiny text-secondary">Events (D)</div><div className="font-mono text-primary">{result.requiredEvents}</div></div>
            <div><div className="text-tiny text-secondary">P(Event)</div><div className="font-mono text-primary">{(result.pEventOverall * 100).toFixed(1)}%</div></div>
            <div><div className="text-tiny text-secondary">Total N</div><div className="font-mono text-primary">{result.totalN}</div></div>
          </div>
          {onCreateTable && (
            <div className="flex justify-end">
              <Button variant="accent" data-testid="accrual-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
