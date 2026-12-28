// Furchgott Receptor Reserve & Partial Agonist Kp Dialog (Roadmap D4-119).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFurchgottKa, computePartialAgonistKp, computeReceptorReservePct, parseStrictFinite } from "../lib/receptor-reserve-furchgott-calc";

export function ReceptorReserveFurchgottDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"furchgott-ka" | "receptor-reserve-pct" | "partial-agonist-kp">("furchgott-ka");
  const [slope, setSlope] = useState("2");
  const [intercept, setIntercept] = useState("1e7");
  const [kaM, setKaM] = useState("1e-7");
  const [ec50M, setEc50M] = useState("1e-8");

  const fRes = useMemo(() => {
    const s = parseStrictFinite(slope); const i = parseStrictFinite(intercept);
    return s === null || i === null ? { ok: false as const, error: "Slope and intercept must be finite." } : computeFurchgottKa({ slope: s, intercept: i });
  }, [slope, intercept]);
  const rRes = useMemo(() => {
    const k = parseStrictFinite(kaM); const e = parseStrictFinite(ec50M);
    return k === null || e === null ? { ok: false as const, error: "K_A and EC50 must be finite." } : computeReceptorReservePct({ kaM: k, ec50M: e });
  }, [kaM, ec50M]);
  const pRes = useMemo(() => {
    const s = parseStrictFinite(slope); const i = parseStrictFinite(intercept);
    return s === null || i === null ? { ok: false as const, error: "Slope and intercept must be finite." } : computePartialAgonistKp({ slope: s, intercept: i });
  }, [slope, intercept]);

  const active = tab === "furchgott-ka" ? fRes : tab === "receptor-reserve-pct" ? rRes : pRes;

  return (
    <Dialog open={open} onClose={onClose} title="Furchgott K_A, Receptor Reserve & Partial Agonist K_p" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="furch-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Receptor reserve calculators">
          {([["furchgott-ka", "Furchgott K_A"], ["receptor-reserve-pct", "Spare Reserve"], ["partial-agonist-kp", "Partial K_p"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`furch-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab !== "receptor-reserve-pct" ? (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Slope</span><input data-testid="furch-slope" value={slope} onChange={(e) => setSlope(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Intercept (M⁻¹)</span><input value={intercept} onChange={(e) => setIntercept(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>K_A (M)</span><input value={kaM} onChange={(e) => setKaM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>EC₅₀ (M)</span><input value={ec50M} onChange={(e) => setEc50M(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="furch-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="furch-output">
            {tab === "furchgott-ka" && fRes.ok && <span>pK_A: {fRes.pKa.toFixed(2)} | q={fRes.fractionRemainingQ.toFixed(2)}</span>}
            {tab === "receptor-reserve-pct" && rRes.ok && <span>Reserve: {rRes.receptorReservePct.toFixed(1)}%</span>}
            {tab === "partial-agonist-kp" && pRes.ok && <span>pK_p: {pRes.pKp.toFixed(2)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
