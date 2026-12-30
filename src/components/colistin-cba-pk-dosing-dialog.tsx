// Colistin (CMS/CBA) PK Dosing Dialog (Roadmap D4-271).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeColistinLoadCba,
  computeColistinMaintCrcl,
  computeColistinMuConvert,
  parseStrictFinite,
} from "../lib/colistin-cba-pk-dosing-calc";

type Tab = "colistin-load-cba" | "colistin-maint-crcl" | "colistin-mu-convert";

export function ColistinCbaPkDosingDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("colistin-load-cba");
  const [weight, setWeight] = useState("70");
  const [crcl, setCrcl] = useState("60");
  const [mu, setMu] = useState("9");

  const loadRes = useMemo(() => {
    const w = parseStrictFinite(weight);
    return w === null
      ? { ok: false as const, error: "Weight must be finite." }
      : computeColistinLoadCba({ weightKg: w });
  }, [weight]);

  const maintRes = useMemo(() => {
    const c = parseStrictFinite(crcl);
    return c === null
      ? { ok: false as const, error: "CrCl must be finite." }
      : computeColistinMaintCrcl({ crclMlMin: c });
  }, [crcl]);

  const muRes = useMemo(() => {
    const m = parseStrictFinite(mu);
    return m === null
      ? { ok: false as const, error: "MU must be finite." }
      : computeColistinMuConvert({ millionUnits: m });
  }, [mu]);

  const active = tab === "colistin-load-cba" ? loadRes : tab === "colistin-maint-crcl" ? maintRes : muRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Colistin (CMS/CBA) PK Dosing"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="col-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Colistin modes">
          {(
            [
              ["colistin-load-cba", "Load CBA"],
              ["colistin-maint-crcl", "Maint CrCl"],
              ["colistin-mu-convert", "MU → CBA"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`col-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "colistin-load-cba" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Body Weight (kg)</span>
            <input data-testid="col-wt" value={weight} onChange={(e) => setWeight(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "colistin-maint-crcl" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>CrCl (mL/min)</span>
            <input value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "colistin-mu-convert" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>CMS Dose (MU)</span>
            <input value={mu} onChange={(e) => setMu(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="col-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="col-output">
            {tab === "colistin-load-cba" && loadRes.ok && <span>Load={loadRes.loadCbaMg.toFixed(0)} mg</span>}
            {tab === "colistin-maint-crcl" && maintRes.ok && <span>Daily={maintRes.dailyCbaMg.toFixed(0)} mg</span>}
            {tab === "colistin-mu-convert" && muRes.ok && <span>CBA={muRes.cbaMg.toFixed(0)} mg</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
