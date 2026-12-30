// CLSI EP22 / FMEA Risk Mitigation Panel (Roadmap S2-334).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp22RiskMitigation,
  parseStrictFinite,
} from "../stats/column/clsi-ep22-risk-mitigation";

export function ClsiEp22RiskMitigationPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [sev, setSev] = useState("4");
  const [occ, setOcc] = useState("4");
  const [det, setDet] = useState("3");
  const [occM, setOccM] = useState("2");
  const [detM, setDetM] = useState("2");

  const result = useMemo(() => {
    const s = parseStrictFinite(sev);
    const o = parseStrictFinite(occ);
    const d = parseStrictFinite(det);
    const om = parseStrictFinite(occM);
    const dm = parseStrictFinite(detM);
    if (s === null || o === null || d === null || om === null || dm === null) {
      return { ok: false as const, error: "All FMEA scores must be finite integers 1–5." };
    }
    return computeClsiEp22RiskMitigation({
      severity: s,
      occurrence: o,
      detection: d,
      occMitigated: om,
      detMitigated: dm,
    });
  }, [sev, occ, det, occM, detM]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Severity (1–5)</span>
          <input data-testid="ep22-sev" value={sev} onChange={(e) => setSev(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Occ (init)</span>
          <input value={occ} onChange={(e) => setOcc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Det (init)</span>
          <input value={det} onChange={(e) => setDet(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Occ (mitigated)</span>
          <input value={occM} onChange={(e) => setOccM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Det (mitigated)</span>
          <input value={detM} onChange={(e) => setDetM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="ep22-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep22-output">
            RPN={result.initialRpn}→{result.residualRpn} · {result.tier}
          </div>
          {onCreateTable && (
            <Button data-testid="ep22-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
