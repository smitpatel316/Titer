// Bateman Oral PK, Flip-Flop Check & Wagner-Nelson Absorption Dialog (Roadmap D4-111).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBatemanTmax, computeFlipFlopCheck, computeWagnerNelson, parseStrictFinite, parseTimeConcText } from "../lib/bioavailability-flip-flop-calc";

export function BioavailabilityFlipFlopDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"bateman-tmax" | "flip-flop-check" | "wagner-nelson">("bateman-tmax");
  const [ka, setKa] = useState("1.2");
  const [ke, setKe] = useState("0.2");
  const [lamZ, setLamZ] = useState("0.08");
  const [wnText, setWnText] = useState("time,conc\n0,0\n0.5,4.2\n1,7.0\n2,9.5\n4,8.0\n8,4.0\n12,1.9");

  const batRes = useMemo(() => {
    const a = parseStrictFinite(ka); const e = parseStrictFinite(ke);
    return a === null || e === null ? { ok: false as const, error: "ka and ke must be finite." } : computeBatemanTmax({ doseMg: 100, fBio: 0.8, vdL: 20, kaPerH: a, kePerH: e });
  }, [ka, ke]);
  const ffRes = useMemo(() => {
    const l = parseStrictFinite(lamZ); const e = parseStrictFinite(ke);
    return l === null || e === null ? { ok: false as const, error: "λz and ke must be finite." } : computeFlipFlopCheck({ lambdaZOralPerH: l, keIvPerH: e });
  }, [lamZ, ke]);
  const wnRes = useMemo(() => {
    const e = parseStrictFinite(ke);
    if (e === null) return { ok: false as const, error: "ke must be finite." };
    const p = parseTimeConcText(wnText);
    return p.ok ? computeWagnerNelson({ kePerH: e, points: p.points }) : p;
  }, [ke, wnText]);

  const active = tab === "bateman-tmax" ? batRes : tab === "flip-flop-check" ? ffRes : wnRes;

  return (
    <Dialog open={open} onClose={onClose} title="Bateman Oral PK, Flip-Flop & Wagner–Nelson" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="ff-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Oral absorption calculators">
          {([["bateman-tmax", "Bateman t_max"], ["flip-flop-check", "Flip-Flop Check"], ["wagner-nelson", "Wagner–Nelson"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`ff-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "bateman-tmax" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>k_a (h⁻¹)</span><input data-testid="ff-ka" value={ka} onChange={(e) => setKa(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>k_e (h⁻¹)</span><input value={ke} onChange={(e) => setKe(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "flip-flop-check" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Oral λ_z (h⁻¹)</span><input value={lamZ} onChange={(e) => setLamZ(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>IV k_e (h⁻¹)</span><input value={ke} onChange={(e) => setKe(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "wagner-nelson" && (
          <textarea rows={4} value={wnText} onChange={(e) => setWnText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
        )}
        {!active.ok ? (
          <div role="alert" data-testid="ff-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ff-output">
            {tab === "bateman-tmax" && batRes.ok && <span>t_max: {batRes.tMaxH.toFixed(2)} h | C_max: {batRes.cMaxMgL.toFixed(2)} mg/L</span>}
            {tab === "flip-flop-check" && ffRes.ok && <span>{ffRes.verdict}</span>}
            {tab === "wagner-nelson" && wnRes.ok && <span>AUC_0→∞: {wnRes.auc0Inf.toFixed(1)} | F_abs(last): {wnRes.fAbsLastPct.toFixed(1)}%</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
