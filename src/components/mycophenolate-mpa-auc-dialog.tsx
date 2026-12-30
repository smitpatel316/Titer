// Mycophenolate (MPA) LSS AUC0-12 & Salt Conversion Dialog (Roadmap D4-263).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeMpaDoseAdjust,
  computeMpaLssAuc,
  computeMpaSaltConvert,
  parseStrictFinite,
} from "../lib/mycophenolate-mpa-auc-calc";

type Tab = "mpa-lss-auc" | "mpa-dose-adjust" | "mpa-salt-convert";

export function MycophenolateMpaAucDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("mpa-lss-auc");
  const [c0, setC0] = useState("2.0");
  const [c05, setC05] = useState("8.0");
  const [c2, setC2] = useState("6.0");
  const [curDose, setCurDose] = useState("1000");
  const [measAuc, setMeasAuc] = useState("24");

  const aucRes = useMemo(() => {
    const a = parseStrictFinite(c0);
    const b = parseStrictFinite(c05);
    const c = parseStrictFinite(c2);
    return a === null || b === null || c === null
      ? { ok: false as const, error: "Concentrations must be finite." }
      : computeMpaLssAuc({ c0MgL: a, c05MgL: b, c2MgL: c });
  }, [c0, c05, c2]);

  const adjRes = useMemo(() => {
    const d = parseStrictFinite(curDose);
    const m = parseStrictFinite(measAuc);
    return d === null || m === null
      ? { ok: false as const, error: "Dose and AUC must be finite." }
      : computeMpaDoseAdjust({ currentDoseMg: d, measuredAuc: m });
  }, [curDose, measAuc]);

  const saltRes = useMemo(() => {
    const d = parseStrictFinite(curDose);
    return d === null
      ? { ok: false as const, error: "MMF dose must be finite." }
      : computeMpaSaltConvert({ mmfDoseMg: d });
  }, [curDose]);

  const active = tab === "mpa-lss-auc" ? aucRes : tab === "mpa-dose-adjust" ? adjRes : saltRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Mycophenolate (MPA) AUC0-12 & Salt"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="mpa-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="MPA AUC modes">
          {(
            [
              ["mpa-lss-auc", "LSS AUC"],
              ["mpa-dose-adjust", "Dose Adjust"],
              ["mpa-salt-convert", "MMF → EC-MPS"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`mpa-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "mpa-lss-auc" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>C0 (mg/L)</span>
              <input data-testid="mpa-c0" value={c0} onChange={(e) => setC0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>C0.5 (mg/L)</span>
              <input value={c05} onChange={(e) => setC05(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>C2 (mg/L)</span>
              <input value={c2} onChange={(e) => setC2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "mpa-dose-adjust" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Current Dose (mg)</span>
              <input value={curDose} onChange={(e) => setCurDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Measured AUC</span>
              <input value={measAuc} onChange={(e) => setMeasAuc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "mpa-salt-convert" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>MMF Dose (mg)</span>
            <input value={curDose} onChange={(e) => setCurDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="mpa-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mpa-output">
            {tab === "mpa-lss-auc" && aucRes.ok && <span>AUC={aucRes.auc012MgHrL.toFixed(2)}</span>}
            {tab === "mpa-dose-adjust" && adjRes.ok && <span>New={adjRes.newDoseMg.toFixed(0)} mg</span>}
            {tab === "mpa-salt-convert" && saltRes.ok && <span>EC-MPS={saltRes.ecMpsEquivMg.toFixed(0)} mg</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
