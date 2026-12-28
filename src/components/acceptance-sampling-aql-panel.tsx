// Acceptance Sampling AQL / LTPD / AOQL Panel (Roadmap S2-206).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAcceptanceSamplingAql, parseStrictFinite } from "../stats/contingency/acceptance-sampling-aql";

export function AcceptanceSamplingAqlPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [nVal, setNVal] = useState("80");
  const [cVal, setCVal] = useState("2");
  const [aql, setAql] = useState("1.0");
  const [ltpd, setLtpd] = useState("6.5");
  const result = useMemo(() => {
    const n = parseStrictFinite(nVal); const c = parseStrictFinite(cVal);
    const a = parseStrictFinite(aql); const l = parseStrictFinite(ltpd);
    return n === null || c === null || a === null || l === null
      ? { ok: false as const, error: "All sampling parameters must be finite." }
      : computeAcceptanceSamplingAql({ n, c, aqlPct: a, ltpdPct: l });
  }, [nVal, cVal, aql, ltpd]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary"><span>Sample n / Accept c</span><div className="flex gap-1"><input data-testid="aql-n" value={nVal} onChange={(e) => setNVal(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /><input value={cVal} onChange={(e) => setCVal(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /></div></label>
        <label className="flex flex-col gap-1 text-secondary"><span>AQL % / LTPD %</span><div className="flex gap-1"><input value={aql} onChange={(e) => setAql(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /><input value={ltpd} onChange={(e) => setLtpd(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /></div></label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="aql-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="aql-output">
            α={(result.producerAlpha * 100).toFixed(1)}% | β={(result.consumerBeta * 100).toFixed(1)}% | AOQL={result.aoqlPct.toFixed(2)}%
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="aql-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}