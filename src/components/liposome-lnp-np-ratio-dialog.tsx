// LNP/mRNA N/P Charge Ratio, Lipid Mix & Microfluidic FRR Dialog (Roadmap D4-228).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeLipidEthanolMix,
  computeLnpNpRatio,
  computeMicrofluidicFrrMix,
  parseStrictFinite,
} from "../lib/liposome-lnp-np-ratio-calc";

type Tab = "lnp-np-ratio" | "lipid-ethanol-mix" | "microfluidic-frr-mix";

export function LiposomeLnpNpRatioDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("lnp-np-ratio");
  const [lipidMass, setLipidMass] = useState("1200");
  const [totalNmol, setTotalNmol] = useState("1000");
  const [totalVol, setTotalVol] = useState("4000");

  const npRes = useMemo(() => {
    const l = parseStrictFinite(lipidMass);
    return l === null
      ? { ok: false as const, error: "Lipid mass must be finite." }
      : computeLnpNpRatio({ mrnaMassUg: 100, ionizableLipidMassUg: l, ionizableLipidMw: 660 });
  }, [lipidMass]);

  const ethRes = useMemo(() => {
    const t = parseStrictFinite(totalNmol);
    return t === null
      ? { ok: false as const, error: "Total lipid nmol must be finite." }
      : computeLipidEthanolMix({ totalLipidNmol: t });
  }, [totalNmol]);

  const frrRes = useMemo(() => {
    const v = parseStrictFinite(totalVol);
    return v === null
      ? { ok: false as const, error: "Total volume must be finite." }
      : computeMicrofluidicFrrMix({ totalVolUl: v });
  }, [totalVol]);

  const active = tab === "lnp-np-ratio" ? npRes : tab === "lipid-ethanol-mix" ? ethRes : frrRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="LNP / mRNA N/P Ratio & Microfluidic Mix"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="lnp-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="LNP formulation calculators">
          {(
            [
              ["lnp-np-ratio", "N/P Ratio"],
              ["lipid-ethanol-mix", "Ethanol Mix"],
              ["microfluidic-frr-mix", "FRR Flow"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`lnp-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "lnp-np-ratio" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Ionizable Lipid Mass (µg; 100 µg mRNA, MW 660)</span>
            <input data-testid="lnp-mass" value={lipidMass} onChange={(e) => setLipidMass(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "lipid-ethanol-mix" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Total Lipid (nmol, 10 mM stocks)</span>
            <input value={totalNmol} onChange={(e) => setTotalNmol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "microfluidic-frr-mix" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Total Mix Volume (µL, FRR 3:1)</span>
            <input value={totalVol} onChange={(e) => setTotalVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="lnp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="lnp-output">
            {tab === "lnp-np-ratio" && npRes.ok && <span>N/P={npRes.npRatio.toFixed(2)}</span>}
            {tab === "lipid-ethanol-mix" && ethRes.ok && <span>Ionizable={ethRes.ionizableVolUl.toFixed(1)} µL</span>}
            {tab === "microfluidic-frr-mix" && frrRes.ok && <span>Aq={frrRes.aqueousVolUl.toFixed(0)} µL</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
