// Amikacin Extended-Interval PK/TDM Dialog (Roadmap D4-265).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAmikCmaxMic,
  computeAmikStartDose,
  computeAmikTwoPointKe,
  parseStrictFinite,
} from "../lib/amikacin-interval-pk-calc";

type Tab = "amik-start-dose" | "amik-two-point-ke" | "amik-cmax-mic";

export function AmikacinIntervalPkDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("amik-start-dose");
  const [weight, setWeight] = useState("70");
  const [c1, setC1] = useState("24");
  const [t1, setT1] = useState("2");
  const [c2, setC2] = useState("6");
  const [t2, setT2] = useState("8");
  const [cmax, setCmax] = useState("40");
  const [mic, setMic] = useState("4");

  const startRes = useMemo(() => {
    const w = parseStrictFinite(weight);
    return w === null
      ? { ok: false as const, error: "Weight must be finite." }
      : computeAmikStartDose({ weightKg: w });
  }, [weight]);

  const keRes = useMemo(() => {
    const a = parseStrictFinite(c1);
    const b = parseStrictFinite(t1);
    const c = parseStrictFinite(c2);
    const d = parseStrictFinite(t2);
    return a === null || b === null || c === null || d === null
      ? { ok: false as const, error: "Concentrations and times must be finite." }
      : computeAmikTwoPointKe({ c1: a, t1Hr: b, c2: c, t2Hr: d });
  }, [c1, t1, c2, t2]);

  const micRes = useMemo(() => {
    const m = parseStrictFinite(cmax);
    const i = parseStrictFinite(mic);
    return m === null || i === null
      ? { ok: false as const, error: "Cmax and MIC must be finite." }
      : computeAmikCmaxMic({ cMaxMgL: m, micMgL: i });
  }, [cmax, mic]);

  const active = tab === "amik-start-dose" ? startRes : tab === "amik-two-point-ke" ? keRes : micRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Amikacin Extended-Interval PK"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="amk-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Amikacin modes">
          {(
            [
              ["amik-start-dose", "Start Dose"],
              ["amik-two-point-ke", "2-Point ke/t½"],
              ["amik-cmax-mic", "Cmax / MIC"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`amk-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "amik-start-dose" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Weight (kg, 15 mg/kg)</span>
            <input data-testid="amk-wt" value={weight} onChange={(e) => setWeight(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "amik-two-point-ke" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>C1 (mg/L)</span>
              <input value={c1} onChange={(e) => setC1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>t1 (h)</span>
              <input value={t1} onChange={(e) => setT1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>C2 (mg/L)</span>
              <input value={c2} onChange={(e) => setC2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>t2 (h)</span>
              <input value={t2} onChange={(e) => setT2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "amik-cmax-mic" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Cmax (mg/L)</span>
              <input value={cmax} onChange={(e) => setCmax(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>MIC (mg/L)</span>
              <input value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="amk-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="amk-output">
            {tab === "amik-start-dose" && startRes.ok && <span>Dose={startRes.doseMg.toFixed(0)} mg</span>}
            {tab === "amik-two-point-ke" && keRes.ok && <span>t½={keRes.tHalfHr.toFixed(2)} h</span>}
            {tab === "amik-cmax-mic" && micRes.ok && <span>Ratio={micRes.ratio.toFixed(1)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
