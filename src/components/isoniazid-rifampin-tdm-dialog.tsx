// Isoniazid & Rifampin TB TDM Dialog (Roadmap D4-283).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeInhC2hrCheck,
  computeRifC2hrCheck,
  computeTbWeightBand,
  parseStrictFinite,
} from "../lib/isoniazid-rifampin-tdm-calc";

type Tab = "inh-c2hr-check" | "rif-c2hr-check" | "tb-weight-band";

export function IsoniazidRifampinTdmDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("inh-c2hr-check");
  const [inhC2, setInhC2] = useState("4.5");
  const [rifC2, setRifC2] = useState("12");
  const [rifC6, setRifC6] = useState("6");
  const [weight, setWeight] = useState("65");

  const inhRes = useMemo(() => {
    const v = parseStrictFinite(inhC2);
    return v === null ? { ok: false as const, error: "INH level must be finite." } : computeInhC2hrCheck({ c2hrMgL: v });
  }, [inhC2]);

  const rifRes = useMemo(() => {
    const c2 = parseStrictFinite(rifC2), c6 = parseStrictFinite(rifC6);
    return c2 === null || c6 === null
      ? { ok: false as const, error: "RIF levels must be finite." }
      : computeRifC2hrCheck({ c2hrMgL: c2, c6hrMgL: c6 });
  }, [rifC2, rifC6]);

  const tbRes = useMemo(() => {
    const w = parseStrictFinite(weight);
    return w === null ? { ok: false as const, error: "Weight must be finite." } : computeTbWeightBand({ weightKg: w });
  }, [weight]);

  const active = tab === "inh-c2hr-check" ? inhRes : tab === "rif-c2hr-check" ? rifRes : tbRes;

  return (
    <Dialog open={open} onClose={onClose} title="Isoniazid / Rifampin TB TDM">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([
            ["inh-c2hr-check", "INH C2h"],
            ["rif-c2hr-check", "RIF C2h/6h"],
            ["tb-weight-band", "Weight Band"],
          ] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`tb-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>
              {label}
            </button>
          ))}
        </div>
        {tab === "inh-c2hr-check" && (
          <label className="flex flex-col gap-1 text-secondary"><span>INH C2h (mg/L)</span><input data-testid="tb-inh" value={inhC2} onChange={(e) => setInhC2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        )}
        {tab === "rif-c2hr-check" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>RIF C2h (mg/L)</span><input value={rifC2} onChange={(e) => setRifC2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>RIF C6h (mg/L)</span><input value={rifC6} onChange={(e) => setRifC6(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "tb-weight-band" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input value={weight} onChange={(e) => setWeight(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="tb-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tb-output">
              {tab === "inh-c2hr-check" && inhRes.ok && inhRes.status}
              {tab === "rif-c2hr-check" && rifRes.ok && rifRes.status}
              {tab === "tb-weight-band" && tbRes.ok && `RIF=${tbRes.rifMg} mg`}
            </div>
            {onCreateTable && <Button data-testid="tb-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
