// PABAK Prevalence & Bias Adjusted Kappa Panel (Roadmap S2-269).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeKappasPrevalencePabak, parseStrictFinite } from "../stats/contingency/kappas-prevalence-pabak";

export function KappasPrevalencePabakPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [a, setA] = useState("85");
  const [b, setB] = useState("5");
  const [c, setC] = useState("4");
  const [d, setD] = useState("6");
  const result = useMemo(() => {
    const na = parseStrictFinite(a); const nb = parseStrictFinite(b);
    const nc = parseStrictFinite(c); const nd = parseStrictFinite(d);
    return na === null || nb === null || nc === null || nd === null
      ? { ok: false as const, error: "All 2x2 counts must be finite integers." }
      : computeKappasPrevalencePabak({ a: na, b: nb, c: nc, d: nd });
  }, [a, b, c, d]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary"><span>a / b</span><div className="flex gap-1"><input data-testid="pabak-a" value={a} onChange={(e) => setA(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /><input value={b} onChange={(e) => setB(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /></div></label>
        <label className="flex flex-col gap-1 text-secondary"><span>c / d</span><div className="flex gap-1"><input value={c} onChange={(e) => setC(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /><input value={d} onChange={(e) => setD(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /></div></label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="pabak-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pabak-output">
            PABAK={result.pabak.toFixed(3)} | κ={result.kappa.toFixed(3)} | PI={result.prevalenceIndex.toFixed(2)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="pabak-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
