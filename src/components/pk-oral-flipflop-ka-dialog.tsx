// Oral PK Bateman, Flip-Flop & Absorption-Lag Dialog (Roadmap D4-217).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAbsorptionLagProfile,
  computeBatemanTmaxCmax,
  computeOralAucClearance,
  parseStrictFinite,
} from "../lib/pk-oral-flipflop-ka-calc";

type Tab = "bateman-tmax-cmax" | "oral-auc-clearance" | "absorption-lag-profile";

export function PkOralFlipflopKaDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("bateman-tmax-cmax");
  const [ka, setKa] = useState("1.2");
  const [ke, setKe] = useState("0.2");
  const [clF, setClF] = useState("5");
  const [tEval, setTEval] = useState("2");

  const batRes = useMemo(() => {
    const a = parseStrictFinite(ka);
    const e = parseStrictFinite(ke);
    return a === null || e === null
      ? { ok: false as const, error: "ka and ke must be finite numbers." }
      : computeBatemanTmaxCmax({ doseMg: 100, vdL: 20, kaPerHr: a, kePerHr: e, fBio: 0.8 });
  }, [ka, ke]);

  const aucRes = useMemo(() => {
    const c = parseStrictFinite(clF);
    const a = parseStrictFinite(ka);
    const e = parseStrictFinite(ke);
    return c === null || a === null || e === null
      ? { ok: false as const, error: "CL/F, ka, and ke must be finite numbers." }
      : computeOralAucClearance({ doseMg: 100, clOverFLHr: c, kaPerHr: a, kePerHr: e });
  }, [clF, ka, ke]);

  const lagRes = useMemo(() => {
    const t = parseStrictFinite(tEval);
    const a = parseStrictFinite(ka);
    const e = parseStrictFinite(ke);
    return t === null || a === null || e === null
      ? { ok: false as const, error: "Time, ka, and ke must be finite numbers." }
      : computeAbsorptionLagProfile({ doseMg: 100, vdL: 20, kaPerHr: a, kePerHr: e, tLagHr: 0.5, tEvalHr: t });
  }, [tEval, ka, ke]);

  const active = tab === "bateman-tmax-cmax" ? batRes : tab === "oral-auc-clearance" ? aucRes : lagRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Oral PK Bateman & Flip-Flop Kinetics"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="oral-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Oral PK calculators">
          {(
            [
              ["bateman-tmax-cmax", "Bateman t/C_max"],
              ["oral-auc-clearance", "AUC & CL/F"],
              ["absorption-lag-profile", "Lag Profile"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`oral-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "bateman-tmax-cmax" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>ka (hr⁻¹)</span>
              <input data-testid="oral-ka" value={ka} onChange={(e) => setKa(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>ke (hr⁻¹)</span>
              <input value={ke} onChange={(e) => setKe(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "oral-auc-clearance" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>CL/F (L/hr)</span>
            <input value={clF} onChange={(e) => setClF(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "absorption-lag-profile" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Evaluation Time t (hr)</span>
            <input value={tEval} onChange={(e) => setTEval(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="oral-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="oral-output">
            {tab === "bateman-tmax-cmax" && batRes.ok && <span>t_max={batRes.tMax.toFixed(2)} hr · C_max={batRes.cMax.toFixed(2)}</span>}
            {tab === "oral-auc-clearance" && aucRes.ok && <span>AUC={aucRes.aucMgHrL.toFixed(1)}</span>}
            {tab === "absorption-lag-profile" && lagRes.ok && <span>C(t)={lagRes.concMgL.toFixed(3)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
