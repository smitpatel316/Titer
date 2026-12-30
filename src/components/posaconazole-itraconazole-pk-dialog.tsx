// Posaconazole & Itraconazole PK TDM Dialog (Roadmap D4-273).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeItraconazoleSum,
  computePosaconazoleDoseAdj,
  computePosaconazoleTrough,
  parseStrictFinite,
} from "../lib/posaconazole-itraconazole-pk-calc";

type Tab = "posaconazole-trough" | "posaconazole-dose-adj" | "itraconazole-sum";

export function PosaconazoleItraconazolePkDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("posaconazole-trough");
  const [cmin, setCmin] = useState("1.2");
  const [dose, setDose] = useState("300");
  const [target, setTarget] = useState("1.0");
  const [itra, setItra] = useState("0.8");
  const [hydroxy, setHydroxy] = useState("1.4");

  const trRes = useMemo(() => {
    const c = parseStrictFinite(cmin);
    return c === null
      ? { ok: false as const, error: "Trough must be finite." }
      : computePosaconazoleTrough({ cminMgL: c, indication: "treatment" });
  }, [cmin]);

  const adjRes = useMemo(() => {
    const d = parseStrictFinite(dose);
    const c = parseStrictFinite(cmin);
    const t = parseStrictFinite(target);
    return d === null || c === null || t === null
      ? { ok: false as const, error: "Dose and troughs must be finite." }
      : computePosaconazoleDoseAdj({ doseMg: d, cminMgL: c, targetMgL: t });
  }, [dose, cmin, target]);

  const sumRes = useMemo(() => {
    const i = parseStrictFinite(itra);
    const h = parseStrictFinite(hydroxy);
    return i === null || h === null
      ? { ok: false as const, error: "Parent and hydroxy levels must be finite." }
      : computeItraconazoleSum({ itraMgL: i, hydroxyMgL: h });
  }, [itra, hydroxy]);

  const active = tab === "posaconazole-trough" ? trRes : tab === "posaconazole-dose-adj" ? adjRes : sumRes;

  return (
    <Dialog open={open} onClose={onClose} title="Posaconazole / Itraconazole TDM">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([
            ["posaconazole-trough", "Posa Trough"],
            ["posaconazole-dose-adj", "Dose Adj"],
            ["itraconazole-sum", "Itra Sum"],
          ] as [Tab, string][]).map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-testid={`azole-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "posaconazole-trough" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Posaconazole Trough (mg/L)</span>
            <input data-testid="azole-cmin" value={cmin} onChange={(e) => setCmin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
          </label>
        )}
        {tab === "posaconazole-dose-adj" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Dose (mg/d)</span>
              <input value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Cmin (mg/L)</span>
              <input value={cmin} onChange={(e) => setCmin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target (mg/L)</span>
              <input value={target} onChange={(e) => setTarget(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
          </div>
        )}
        {tab === "itraconazole-sum" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Itraconazole (mg/L)</span>
              <input value={itra} onChange={(e) => setItra(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Hydroxy-Itra (mg/L)</span>
              <input value={hydroxy} onChange={(e) => setHydroxy(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
          </div>
        )}

        {!active.ok ? (
          <div role="alert" data-testid="azole-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="azole-output">
              {tab === "posaconazole-trough" && trRes.ok && `${trRes.status} · Margin=${trRes.marginMgL >= 0 ? "+" : ""}${trRes.marginMgL.toFixed(2)}`}
              {tab === "posaconazole-dose-adj" && adjRes.ok && `Dose=${adjRes.suggestedDoseMg.toFixed(0)} mg`}
              {tab === "itraconazole-sum" && sumRes.ok && `Sum=${sumRes.activeSumMgL.toFixed(2)} mg/L`}
            </div>
            {onCreateTable && (
              <Button data-testid="azole-insert-btn" onClick={() => onCreateTable(active.tableData)}>
                Insert Table
              </Button>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
