// HPLC Van Deemter, Purnell Resolution & Backpressure Dialog (Roadmap D4-94).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeColumnBackpressure,
  computePurnellResolution,
  computeVanDeemter,
  parseStrictFinite,
} from "../lib/hplc-van-deemter-calc";

export function HplcVanDeemterDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"van-deemter" | "purnell-rs" | "backpressure">("van-deemter");

  const [aUm, setAUm] = useState("2.5");
  const [bVal, setBVal] = useState("4.0");
  const [cVal, setCVal] = useState("0.5");
  const [vel, setVel] = useState("2.0");
  const [lenMm, setLenMm] = useState("150");

  const [plates, setPlates] = useState("15000");
  const [alpha, setAlpha] = useState("1.1");
  const [k2, setK2] = useState("3.0");

  const [visc, setVisc] = useState("1.0");
  const [dp, setDp] = useState("3.0");

  const vdRes = useMemo(() => {
    const vals = [aUm, bVal, cVal, vel, lenMm].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "All Van Deemter inputs must be finite." };
    const [a, b, c, u, L] = vals as number[];
    return computeVanDeemter({ aUm: a, bUmMmS: b, cS: c, linearVelMmS: u, columnLengthMm: L });
  }, [aUm, bVal, cVal, vel, lenMm]);

  const purRes = useMemo(() => {
    const vals = [plates, alpha, k2].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "All Purnell inputs must be finite." };
    const [N, a, k] = vals as number[];
    return computePurnellResolution({ platesN: N, selectivityAlpha: a, retentionK2: k });
  }, [plates, alpha, k2]);

  const bpRes = useMemo(() => {
    const vals = [visc, lenMm, vel, dp].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "All backpressure inputs must be finite." };
    const [v, L, u, d] = vals as number[];
    return computeColumnBackpressure({ viscosityCp: v, columnLengthMm: L, linearVelMmS: u, particleSizeUm: d });
  }, [visc, lenMm, vel, dp]);

  const activeResult = tab === "van-deemter" ? vdRes : tab === "purnell-rs" ? purRes : bpRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="HPLC Van Deemter, Purnell Rs & Backpressure"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button variant="accent" data-testid="vd-insert-btn" onClick={() => onCreateTable(activeTable)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="HPLC calculators">
          {(
            [
              ["van-deemter", "Van Deemter"],
              ["purnell-rs", "Purnell Rs"],
              ["backpressure", "Backpressure"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`vd-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "van-deemter" && (
          <div className="grid grid-cols-5 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>A (µm)</span><input value={aUm} onChange={(e) => setAUm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>B</span><input value={bVal} onChange={(e) => setBVal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>C</span><input value={cVal} onChange={(e) => setCVal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>u (mm/s)</span><input data-testid="vd-vel" value={vel} onChange={(e) => setVel(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>L (mm)</span><input value={lenMm} onChange={(e) => setLenMm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}

        {tab === "purnell-rs" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Plates (N)</span><input value={plates} onChange={(e) => setPlates(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Selectivity (α)</span><input value={alpha} onChange={(e) => setAlpha(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Retention (k₂)</span><input value={k2} onChange={(e) => setK2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}

        {tab === "backpressure" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>η (cP)</span><input value={visc} onChange={(e) => setVisc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>L (mm)</span><input value={lenMm} onChange={(e) => setLenMm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>u (mm/s)</span><input value={vel} onChange={(e) => setVel(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>d_p (µm)</span><input value={dp} onChange={(e) => setDp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="vd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{activeResult.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="vd-output">
            {tab === "van-deemter" && vdRes.ok && <span>H: {vdRes.hUm.toFixed(2)} µm | N: {Math.round(vdRes.platesN)} | u_opt: {vdRes.uOptMmS.toFixed(2)} mm/s</span>}
            {tab === "purnell-rs" && purRes.ok && <span>Rs: {purRes.resolutionRs.toFixed(2)}</span>}
            {tab === "backpressure" && bpRes.ok && <span>ΔP: {bpRes.pressureBar.toFixed(1)} bar ({bpRes.pressurePsi.toFixed(0)} psi)</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
