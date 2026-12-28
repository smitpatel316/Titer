// Strict IUPAC Peptide Net Charge/pI, Pace 280 nm Extinction & Hydropathy Dialog (Roadmap D4-89).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computePeptideChargePi,
  computePeptideExtinction,
  computePeptideHydropathy,
  parseStrictFinite,
} from "../lib/isoelectric-charge-peptide-calc";

export function IsoelectricChargePeptideDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"charge" | "extinction" | "hydropathy">("charge");
  const [sequence, setSequence] = useState("ACDEFGHIKLMNPQRSTVWY");
  const [ph, setPh] = useState("7.4");
  const [cystines, setCystines] = useState("0");
  const [concMgMl, setConcMgMl] = useState("1.0");

  const chargeRes = useMemo(() => {
    const vph = parseStrictFinite(ph);
    if (vph === null) return { ok: false as const, error: "pH must be a finite number in [0, 14]." };
    return computePeptideChargePi({ sequence, ph: vph });
  }, [sequence, ph]);

  const extRes = useMemo(() => {
    const vc = parseStrictFinite(cystines);
    const vconc = concMgMl.trim() === "" ? undefined : parseStrictFinite(concMgMl);
    if (vc === null) return { ok: false as const, error: "Disulfide bond count must be a finite integer." };
    if (vconc === null) return { ok: false as const, error: "Concentration must be a finite number or blank." };
    return computePeptideExtinction({ sequence, cystines: vc, concMgMl: vconc });
  }, [sequence, cystines, concMgMl]);

  const hydroRes = useMemo(() => computePeptideHydropathy({ sequence }), [sequence]);

  const activeResult = tab === "charge" ? chargeRes : tab === "extinction" ? extRes : hydroRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Peptide Net Charge, pI, ε₂₈₀ & Hydropathy"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="peptide-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Peptide calculators">
          {(
            [
              ["charge", "Charge & pI"],
              ["extinction", "Pace ε₂₈₀"],
              ["hydropathy", "GRAVY & Aliphatic"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`peptide-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="flex flex-col gap-1 text-secondary">
          <span>Peptide Sequence (20 standard IUPAC AA)</span>
          <input
            data-testid="peptide-seq"
            value={sequence}
            onChange={(e) => setSequence(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
          />
        </label>

        {tab === "charge" && (
          <label className="flex max-w-[160px] flex-col gap-1 text-secondary">
            <span>Target pH</span>
            <input value={ph} onChange={(e) => setPh(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}

        {tab === "extinction" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Disulfide bonds (cystines)</span>
              <input value={cystines} onChange={(e) => setCystines(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Concentration (mg/mL, optional)</span>
              <input value={concMgMl} onChange={(e) => setConcMgMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="peptide-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {activeResult.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5" data-testid="peptide-output">
            {tab === "charge" && chargeRes.ok && (
              <div className="flex flex-wrap gap-4 font-mono text-primary">
                <span>MW: {chargeRes.mwDa.toFixed(1)} Da</span>
                <span>pI: {chargeRes.pi.toFixed(2)}</span>
                <span>Charge: {chargeRes.netCharge.toFixed(2)}</span>
              </div>
            )}
            {tab === "extinction" && extRes.ok && (
              <div className="flex flex-wrap gap-4 font-mono text-primary">
                <span>ε₂₈₀: {extRes.epsilon280M} M⁻¹cm⁻¹</span>
                <span>0.1% A₂₈₀: {extRes.a280At1MgMl.toFixed(3)}</span>
              </div>
            )}
            {tab === "hydropathy" && hydroRes.ok && (
              <div className="flex flex-wrap gap-4 font-mono text-primary">
                <span>GRAVY: {hydroRes.gravy.toFixed(3)}</span>
                <span>Aliphatic: {hydroRes.aliphaticIndex.toFixed(1)}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
