// Single-Cell Multiplet Poisson, Loading & Read Budget Dialog (Roadmap D4-248).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeScMultipletRate,
  computeScSequencingReadsBudget,
  computeScTargetLoadCells,
  parseStrictFinite,
} from "../lib/single-cell-multiplet-poisson-calc";

type Tab = "sc-multiplet-rate" | "sc-target-load-cells" | "sc-sequencing-reads-budget";

export function SingleCellMultipletPoissonDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("sc-multiplet-rate");
  const [loaded, setLoaded] = useState("10000");
  const [target, setTarget] = useState("6000");
  const [conc, setConc] = useState("1000");

  const multRes = useMemo(() => {
    const l = parseStrictFinite(loaded);
    return l === null
      ? { ok: false as const, error: "Loaded cells must be finite." }
      : computeScMultipletRate({ cellsLoaded: l });
  }, [loaded]);

  const loadRes = useMemo(() => {
    const t = parseStrictFinite(target);
    const c = parseStrictFinite(conc);
    return t === null || c === null
      ? { ok: false as const, error: "Target cells and stock conc must be finite." }
      : computeScTargetLoadCells({ targetRecovered: t, stockConcPerUl: c });
  }, [target, conc]);

  const budRes = useMemo(() => {
    const t = parseStrictFinite(target);
    return t === null
      ? { ok: false as const, error: "Cell count must be finite." }
      : computeScSequencingReadsBudget({ nCells: t });
  }, [target]);

  const active = tab === "sc-multiplet-rate" ? multRes : tab === "sc-target-load-cells" ? loadRes : budRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="scRNA Droplet Multiplet & Read Budget"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="sc-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="scRNA modes">
          {(
            [
              ["sc-multiplet-rate", "Multiplet %"],
              ["sc-target-load-cells", "Target Load"],
              ["sc-sequencing-reads-budget", "Read Budget"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`sc-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "sc-multiplet-rate" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Cells Loaded (100,000 droplets)</span>
            <input data-testid="sc-loaded" value={loaded} onChange={(e) => setLoaded(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "sc-target-load-cells" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target Recovered Cells</span>
              <input value={target} onChange={(e) => setTarget(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Stock (cells/µL)</span>
              <input value={conc} onChange={(e) => setConc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "sc-sequencing-reads-budget" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Recovered Cells (30k reads/cell)</span>
            <input value={target} onChange={(e) => setTarget(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="sc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sc-output">
            {tab === "sc-multiplet-rate" && multRes.ok && <span>Multiplet={multRes.multipletRatePct.toFixed(1)}%</span>}
            {tab === "sc-target-load-cells" && loadRes.ok && <span>Vol={loadRes.stockVolUl.toFixed(1)} µL</span>}
            {tab === "sc-sequencing-reads-budget" && budRes.ok && <span>Reads={budRes.totalReadsM.toFixed(0)} M</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
