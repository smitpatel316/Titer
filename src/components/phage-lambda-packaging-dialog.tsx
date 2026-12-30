// Bacteriophage Lambda PFU Titer, Packaging & MOI Dialog (Roadmap D4-252).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeLambdaMoiLysatePrep,
  computeLambdaPackagingEfficiency,
  computeLambdaPfuTiter,
  parseStrictFinite,
} from "../lib/phage-lambda-packaging-calc";

type Tab = "lambda-pfu-titer" | "lambda-packaging-efficiency" | "lambda-moi-lysate-prep";

export function PhageLambdaPackagingDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("lambda-pfu-titer");
  const [plaques, setPlaques] = useState("120");
  const [dil, setDil] = useState("1e6");
  const [dnaUg, setDnaUg] = useState("0.5");
  const [cells, setCells] = useState("1e9");
  const [stock, setStock] = useState("1e9");

  const pfuRes = useMemo(() => {
    const p = parseStrictFinite(plaques);
    const d = parseStrictFinite(dil);
    return p === null || d === null
      ? { ok: false as const, error: "Plaques and dilution must be finite." }
      : computeLambdaPfuTiter({ plaques: p, dilutionFactor: d });
  }, [plaques, dil]);

  const pkgRes = useMemo(() => {
    const u = parseStrictFinite(dnaUg);
    if (!pfuRes.ok) return pfuRes;
    return u === null
      ? { ok: false as const, error: "DNA mass must be finite." }
      : computeLambdaPackagingEfficiency({ totalPfu: pfuRes.pfuPerMl, dnaMassUg: u });
  }, [dnaUg, pfuRes]);

  const moiRes = useMemo(() => {
    const c = parseStrictFinite(cells);
    const s = parseStrictFinite(stock);
    return c === null || s === null
      ? { ok: false as const, error: "Host cells and stock titer must be finite." }
      : computeLambdaMoiLysatePrep({ hostCells: c, stockPfuPerMl: s });
  }, [cells, stock]);

  const active = tab === "lambda-pfu-titer" ? pfuRes : tab === "lambda-packaging-efficiency" ? pkgRes : moiRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Phage Lambda Titer & Packaging"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="lam-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Lambda phage modes">
          {(
            [
              ["lambda-pfu-titer", "PFU Titer"],
              ["lambda-packaging-efficiency", "Packaging Eff."],
              ["lambda-moi-lysate-prep", "MOI Lysate"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`lam-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "lambda-pfu-titer" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Plaques Counted</span>
              <input data-testid="lam-plaques" value={plaques} onChange={(e) => setPlaques(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Dilution Factor (e.g. 1e6)</span>
              <input value={dil} onChange={(e) => setDil(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "lambda-packaging-efficiency" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Packaged DNA Mass (µg)</span>
            <input value={dnaUg} onChange={(e) => setDnaUg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "lambda-moi-lysate-prep" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Host Cells</span>
              <input value={cells} onChange={(e) => setCells(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Stock (PFU/mL)</span>
              <input value={stock} onChange={(e) => setStock(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="lam-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="lam-output">
            {tab === "lambda-pfu-titer" && pfuRes.ok && <span>Titer={pfuRes.pfuPerMl.toExponential(1)}</span>}
            {tab === "lambda-packaging-efficiency" && pkgRes.ok && <span>Eff={pkgRes.pfuPerUg.toExponential(1)}</span>}
            {tab === "lambda-moi-lysate-prep" && moiRes.ok && <span>Vol={moiRes.phageVolUl.toFixed(1)} µL</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
