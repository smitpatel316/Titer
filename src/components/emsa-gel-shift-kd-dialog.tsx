// EMSA Gel-Shift Fraction Bound, Apparent Kd & Poly(dI-dC) Dialog (Roadmap D4-244).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeEmsaApparentKdHill,
  computeEmsaBoundFraction,
  computeEmsaPolyDidcMix,
  parseStrictFinite,
} from "../lib/emsa-gel-shift-kd-calc";

type Tab = "emsa-bound-fraction" | "emsa-apparent-kd-hill" | "emsa-poly-didc-mix";

export function EmsaGelShiftKdDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("emsa-bound-fraction");
  const [shifted, setShifted] = useState("600");
  const [free, setFree] = useState("400");
  const [prot, setProt] = useState("30");
  const [lanes, setLanes] = useState("10");

  const bRes = useMemo(() => {
    const s = parseStrictFinite(shifted);
    const f = parseStrictFinite(free);
    return s === null || f === null
      ? { ok: false as const, error: "Intensities must be finite." }
      : computeEmsaBoundFraction({ shiftedIntensity: s, freeIntensity: f });
  }, [shifted, free]);

  const kdRes = useMemo(() => {
    const p = parseStrictFinite(prot);
    if (!bRes.ok) return bRes;
    return p === null
      ? { ok: false as const, error: "Protein concentration must be finite." }
      : computeEmsaApparentKdHill({ proteinNm: p, fractionBound: bRes.fractionBound });
  }, [prot, bRes]);

  const polyRes = useMemo(() => {
    const n = parseStrictFinite(lanes);
    return n === null
      ? { ok: false as const, error: "Lane count must be finite." }
      : computeEmsaPolyDidcMix({ nLanes: n });
  }, [lanes]);

  const active = tab === "emsa-bound-fraction" ? bRes : tab === "emsa-apparent-kd-hill" ? kdRes : polyRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="EMSA Gel-Shift & Apparent Kd"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="emsa-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="EMSA modes">
          {(
            [
              ["emsa-bound-fraction", "Fraction Bound"],
              ["emsa-apparent-kd-hill", "Apparent Kd"],
              ["emsa-poly-didc-mix", "Poly(dI-dC) Mix"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`emsa-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "emsa-bound-fraction" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Shifted Band Signal</span>
              <input data-testid="emsa-shifted" value={shifted} onChange={(e) => setShifted(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Free Probe Signal</span>
              <input value={free} onChange={(e) => setFree(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "emsa-apparent-kd-hill" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Protein Conc. (nM; uses Fraction Bound, Hill n=1)</span>
            <input value={prot} onChange={(e) => setProt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "emsa-poly-didc-mix" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Number of Lanes (1 µg poly(dI-dC)/lane, 1 mg/mL stock, 20 µL rxn)</span>
            <input value={lanes} onChange={(e) => setLanes(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="emsa-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="emsa-output">
            {tab === "emsa-bound-fraction" && bRes.ok && <span>Bound={bRes.pctBound.toFixed(1)}%</span>}
            {tab === "emsa-apparent-kd-hill" && kdRes.ok && <span>Kd={kdRes.apparentKdNm.toFixed(1)} nM</span>}
            {tab === "emsa-poly-didc-mix" && polyRes.ok && <span>Poly={polyRes.polyDidcUl.toFixed(1)} µL</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
