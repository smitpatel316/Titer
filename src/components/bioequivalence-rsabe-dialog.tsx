// Bioequivalence RSABE / EMA ABEL Dialog (Roadmap D4-143).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCvwrSampleSize, computeEmaWidenedLimits, computeFdaRsabeBound, parseStrictFinite } from "../lib/bioequivalence-rsabe-calc";

export function BioequivalenceRsabeDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"fda-rsabe-bound" | "ema-widened-limits" | "cvwr-sample-size">("fda-rsabe-bound");
  const [sWr, setSWr] = useState("0.35");
  const [cvEma, setCvEma] = useState("40");
  const [cvN, setCvN] = useState("35");

  const fdaRes = useMemo(() => {
    const s = parseStrictFinite(sWr);
    return s === null ? { ok: false as const, error: "s_WR must be finite." } : computeFdaRsabeBound({ gmrPct: 98, ci90LoPct: 86, ci90HiPct: 112, sWr: s });
  }, [sWr]);
  const emaRes = useMemo(() => {
    const c = parseStrictFinite(cvEma);
    return c === null ? { ok: false as const, error: "CV_WR must be finite." } : computeEmaWidenedLimits({ cvWrPct: c });
  }, [cvEma]);
  const nRes = useMemo(() => {
    const c = parseStrictFinite(cvN);
    return c === null ? { ok: false as const, error: "CV_WR must be finite." } : computeCvwrSampleSize({ cvWrPct: c });
  }, [cvN]);
  const active = tab === "fda-rsabe-bound" ? fdaRes : tab === "ema-widened-limits" ? emaRes : nRes;

  return (
    <Dialog open={open} onClose={onClose} title="Bioequivalence RSABE & EMA ABEL" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="rsabe-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="RSABE calculators">
          {([["fda-rsabe-bound", "FDA RSABE"], ["ema-widened-limits", "EMA ABEL"], ["cvwr-sample-size", "Sample Size"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`rsabe-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "fda-rsabe-bound" && <label className="flex flex-col gap-1 text-secondary"><span>Within-subject s_WR</span><input data-testid="rsabe-swr" value={sWr} onChange={(e) => setSWr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "ema-widened-limits" && <label className="flex flex-col gap-1 text-secondary"><span>CV_WR (%)</span><input value={cvEma} onChange={(e) => setCvEma(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "cvwr-sample-size" && <label className="flex flex-col gap-1 text-secondary"><span>CV_WR (%)</span><input value={cvN} onChange={(e) => setCvN(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="rsabe-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rsabe-output">
            {tab === "fda-rsabe-bound" && fdaRes.ok && <span>{fdaRes.scaledEligible ? (fdaRes.pass ? "PROXY PASS (not FDA RSABE bound)" : "PROXY FAIL") : fdaRes.pass ? "PASS (ABE limits)" : "FAIL (ABE limits)"} (bound={fdaRes.linearizedBound.toFixed(3)})</span>}
            {tab === "ema-widened-limits" && emaRes.ok && <span>[{emaRes.lowerLimitPct.toFixed(1)}, {emaRes.upperLimitPct.toFixed(1)}]%</span>}
            {tab === "cvwr-sample-size" && nRes.ok && <span>N={nRes.totalN}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}