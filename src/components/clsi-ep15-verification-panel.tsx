// CLSI EP15-A3 Precision Verification Panel (Roadmap S2-275).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeClsiEp15Verification, parseStrictFinite } from "../stats/column/clsi-ep15-verification";

export function ClsiEp15VerificationPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [srObs, setSrObs] = useState("1.8");
  const [srCl, setSrCl] = useState("1.6");
  const [swlObs, setSwlObs] = useState("2.4");
  const [swlCl, setSwlCl] = useState("2.2");
  const result = useMemo(() => {
    const a = parseStrictFinite(srObs); const b = parseStrictFinite(srCl);
    const c = parseStrictFinite(swlObs); const d = parseStrictFinite(swlCl);
    return a === null || b === null || c === null || d === null
      ? { ok: false as const, error: "All SD/CV inputs must be finite." }
      : computeClsiEp15Verification({ sRObs: a, sRClaim: b, sWlObs: c, sWlClaim: d });
  }, [srObs, srCl, swlObs, swlCl]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary"><span>Repeatability (Obs / Claim)</span><div className="flex gap-1"><input data-testid="ep15-sr" value={srObs} onChange={(e) => setSrObs(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /><input value={srCl} onChange={(e) => setSrCl(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /></div></label>
        <label className="flex flex-col gap-1 text-secondary"><span>Within-Lab (Obs / Claim)</span><div className="flex gap-1"><input value={swlObs} onChange={(e) => setSwlObs(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /><input value={swlCl} onChange={(e) => setSwlCl(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /></div></label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="ep15-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep15-output">
            UVL_R={result.uvlR.toFixed(2)} | UVL_WL={result.uvlWl.toFixed(2)} ({result.overallPass ? "VERIFIED" : "FAIL"})
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="ep15-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
