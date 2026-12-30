// DNase I Footprinting Specific Activity, Dilution & Protection Dialog (Roadmap D4-254).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDnaseTitrationDilution,
  computeFootprintingSpecificActivity,
  computeFootprintProtection,
  parseStrictFinite,
} from "../lib/dna-footprinting-dnase-calc";

type Tab = "probe-specific-activity" | "dnase-titration-dilution" | "footprint-protection";

export function DnaFootprintingDnaseDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("probe-specific-activity");
  const [cpm, setCpm] = useState("200000");
  const [fmol, setFmol] = useState("100");
  const [stock, setStock] = useState("2");
  const [targetU, setTargetU] = useState("0.04");
  const [unbound, setUnbound] = useState("1000");
  const [bound, setBound] = useState("250");

  const actRes = useMemo(() => {
    const c = parseStrictFinite(cpm);
    const f = parseStrictFinite(fmol);
    return c === null || f === null
      ? { ok: false as const, error: "Counts and fmol must be finite." }
      : computeFootprintingSpecificActivity({ countsCpm: c, probeFmol: f });
  }, [cpm, fmol]);

  const dilRes = useMemo(() => {
    const s = parseStrictFinite(stock);
    const t = parseStrictFinite(targetU);
    return s === null || t === null
      ? { ok: false as const, error: "Stock and target units must be finite." }
      : computeDnaseTitrationDilution({ stockUnitsPerUl: s, targetUnitsPerRxn: t });
  }, [stock, targetU]);

  const protRes = useMemo(() => {
    const u = parseStrictFinite(unbound);
    const b = parseStrictFinite(bound);
    return u === null || b === null
      ? { ok: false as const, error: "Band intensities must be finite." }
      : computeFootprintProtection({ unboundBand: u, boundBand: b });
  }, [unbound, bound]);

  const active = tab === "probe-specific-activity" ? actRes : tab === "dnase-titration-dilution" ? dilRes : protRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="DNase I Footprinting Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="dfp-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="DNase footprinting modes">
          {(
            [
              ["probe-specific-activity", "Probe Activity"],
              ["dnase-titration-dilution", "DNase Dilution"],
              ["footprint-protection", "Protection %"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`dfp-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "probe-specific-activity" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Counts (CPM)</span>
              <input value={cpm} onChange={(e) => setCpm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Probe Amount (fmol)</span>
              <input data-testid="dfp-fmol" value={fmol} onChange={(e) => setFmol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "dnase-titration-dilution" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Stock (U/µL)</span>
              <input value={stock} onChange={(e) => setStock(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target (U/rxn, 2 µL add)</span>
              <input value={targetU} onChange={(e) => setTargetU(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "footprint-protection" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Unbound Band</span>
              <input value={unbound} onChange={(e) => setUnbound(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Bound Band</span>
              <input value={bound} onChange={(e) => setBound(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="dfp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dfp-output">
            {tab === "probe-specific-activity" && actRes.ok && <span>Act={actRes.cpmPerFmol.toFixed(0)} CPM/fmol</span>}
            {tab === "dnase-titration-dilution" && dilRes.ok && <span>Dil={dilRes.dilutionFactor.toFixed(0)}×</span>}
            {tab === "footprint-protection" && protRes.ok && <span>Prot={protRes.protectionPct.toFixed(1)}%</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
