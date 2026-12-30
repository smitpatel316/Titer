// Yeast Two-Hybrid Mating Efficiency, Coverage & 3-AT Titration Dialog (Roadmap D4-232).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeLibraryScreenCoverage,
  computeThreeAtTitration,
  computeY2hMatingEfficiency,
  parseStrictFinite,
} from "../lib/yeast-two-hybrid-mating-calc";

type Tab = "y2h-mating-efficiency" | "library-screen-coverage" | "three-at-titration";

export function YeastTwoHybridMatingDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("y2h-mating-efficiency");
  const [diploids, setDiploids] = useState("5e6");
  const [screened, setScreened] = useState("3e6");
  const [threeAt, setThreeAt] = useState("10");

  const matRes = useMemo(() => {
    const d = parseStrictFinite(diploids);
    return d === null
      ? { ok: false as const, error: "Diploid titer must be finite." }
      : computeY2hMatingEfficiency({ diploidsPerMl: d, baitPerMl: 1e8, preyPerMl: 5e7 });
  }, [diploids]);

  const covRes = useMemo(() => {
    const s = parseStrictFinite(screened);
    return s === null
      ? { ok: false as const, error: "Diploids screened must be finite." }
      : computeLibraryScreenCoverage({ totalDiploidsScreened: s, libraryComplexity: 1e6 });
  }, [screened]);

  const tatRes = useMemo(() => {
    const t = parseStrictFinite(threeAt);
    return t === null
      ? { ok: false as const, error: "3-AT concentration must be finite." }
      : computeThreeAtTitration({ targetMm: t });
  }, [threeAt]);

  const active = tab === "y2h-mating-efficiency" ? matRes : tab === "library-screen-coverage" ? covRes : tatRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Yeast Two-Hybrid Mating & 3-AT Prep"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="y2h-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Y2H calculators">
          {(
            [
              ["y2h-mating-efficiency", "Mating %"],
              ["library-screen-coverage", "Coverage"],
              ["three-at-titration", "3-AT Plates"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`y2h-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "y2h-mating-efficiency" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Diploid Titer (CFU/mL)</span>
            <input data-testid="y2h-dip" value={diploids} onChange={(e) => setDiploids(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "library-screen-coverage" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Total Diploids Screened (library = 10⁶)</span>
            <input value={screened} onChange={(e) => setScreened(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "three-at-titration" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Target 3-AT (mM, 1 M stock, 25 mL plate)</span>
            <input value={threeAt} onChange={(e) => setThreeAt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="y2h-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="y2h-output">
            {tab === "y2h-mating-efficiency" && matRes.ok && <span>Efficiency={matRes.matingEfficiencyPct.toFixed(1)}%</span>}
            {tab === "library-screen-coverage" && covRes.ok && <span>Coverage={covRes.foldCoverage.toFixed(1)}×</span>}
            {tab === "three-at-titration" && tatRes.ok && <span>3-AT={tatRes.stockVolUl.toFixed(0)} µL</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
