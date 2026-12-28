// IV Infusion, Bolus Loading & Post-Infusion Decay Dialog (Roadmap D4-109).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBolusPlusInfusion, computeInfusionProfile, computePostInfusionDecay, parseStrictFinite } from "../lib/iv-infusion-bolus-loading-calc";

export function IvInfusionBolusLoadingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"infusion-profile" | "bolus-plus-infusion" | "post-infusion-decay">("infusion-profile");
  const [rate, setRate] = useState("100");
  const [cl, setCl] = useState("5");
  const [vd, setVd] = useState("50");
  const [timeH, setTimeH] = useState("10");
  const [targetCss, setTargetCss] = useState("20");

  const profRes = useMemo(() => {
    const v = [rate, cl, vd, timeH].map(parseStrictFinite);
    if (v.some((x) => x === null)) return { ok: false as const, error: "All fields must be finite." };
    const [r, c, d, t] = v as number[];
    return computeInfusionProfile({ rateMgPerH: r, clLPerH: c, vdL: d, timeH: t });
  }, [rate, cl, vd, timeH]);
  const bolRes = useMemo(() => {
    const v = [targetCss, cl, vd].map(parseStrictFinite);
    if (v.some((x) => x === null)) return { ok: false as const, error: "All fields must be finite." };
    const [css, c, d] = v as number[];
    return computeBolusPlusInfusion({ targetCssMgL: css, clLPerH: c, vdL: d });
  }, [targetCss, cl, vd]);
  const postRes = useMemo(() => {
    const v = [rate, timeH, cl, vd].map(parseStrictFinite);
    if (v.some((x) => x === null)) return { ok: false as const, error: "All fields must be finite." };
    const [r, ti, c, d] = v as number[];
    return computePostInfusionDecay({ rateMgPerH: r, tInfH: ti, clLPerH: c, vdL: d, postStopH: 4 });
  }, [rate, timeH, cl, vd]);

  const active = tab === "infusion-profile" ? profRes : tab === "bolus-plus-infusion" ? bolRes : postRes;

  return (
    <Dialog open={open} onClose={onClose} title="IV Infusion, Loading Bolus & Post-Infusion Decay" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="iv-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="IV infusion calculators">
          {([["infusion-profile", "Infusion Profile"], ["bolus-plus-infusion", "Bolus + Infusion"], ["post-infusion-decay", "Post-Infusion"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`iv-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {tab !== "bolus-plus-infusion" ? (
            <label className="flex flex-col gap-1 text-secondary"><span>Rate (mg/h)</span><input data-testid="iv-rate" value={rate} onChange={(e) => setRate(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          ) : (
            <label className="flex flex-col gap-1 text-secondary"><span>Target C_ss (mg/L)</span><input value={targetCss} onChange={(e) => setTargetCss(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          )}
          <label className="flex flex-col gap-1 text-secondary"><span>CL (L/h)</span><input value={cl} onChange={(e) => setCl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Vd (L)</span><input value={vd} onChange={(e) => setVd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        </div>
        {tab !== "bolus-plus-infusion" && (
          <label className="flex flex-col gap-1 text-secondary"><span>{tab === "infusion-profile" ? "Time (h)" : "Infusion duration (h)"}</span>
            <input value={timeH} onChange={(e) => setTimeH(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="iv-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="iv-output">
            {tab === "infusion-profile" && profRes.ok && <span>C_ss: {profRes.cSsMgL.toFixed(1)} mg/L | C(t): {profRes.cAtTMgL.toFixed(2)} ({profRes.pctSteadyState.toFixed(1)}%)</span>}
            {tab === "bolus-plus-infusion" && bolRes.ok && <span>Bolus: {bolRes.loadingBolusMg.toFixed(0)} mg | Maint: {bolRes.maintRateMgPerH.toFixed(0)} mg/h</span>}
            {tab === "post-infusion-decay" && postRes.ok && <span>AUC_0→∞: {postRes.auc0InfMgHPerL.toFixed(1)} mg·h/L | C_post: {postRes.cPostMgL.toFixed(2)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
