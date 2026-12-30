// Chromatin Sonication & Shearing QC Dialog (Roadmap D4-224).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeChromatinInputScale,
  computeShearingYieldCheck,
  computeSonicationCycles,
  parseStrictFinite,
} from "../lib/chromatin-sonication-shearing-calc";

type Tab = "sonication-cycles" | "chromatin-input-scale" | "shearing-yield-check";

export function ChromatinSonicationShearingDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("sonication-cycles");
  const [cycles, setCycles] = useState("10");
  const [targetDna, setTargetDna] = useState("30");
  const [conc, setConc] = useState("200");

  const scRes = useMemo(() => {
    const c = parseStrictFinite(cycles);
    return c === null
      ? { ok: false as const, error: "Cycles must be a finite integer." }
      : computeSonicationCycles({ cycles: c });
  }, [cycles]);

  const ciRes = useMemo(() => {
    const d = parseStrictFinite(targetDna);
    return d === null
      ? { ok: false as const, error: "Target DNA must be finite." }
      : computeChromatinInputScale({ targetDnaUg: d });
  }, [targetDna]);

  const syRes = useMemo(() => {
    const c = parseStrictFinite(conc);
    return c === null
      ? { ok: false as const, error: "Eluted concentration must be finite." }
      : computeShearingYieldCheck({ elutedConcNgUl: c, elutedVolUl: 50, inputDnaUg: 20 });
  }, [conc]);

  const active = tab === "sonication-cycles" ? scRes : tab === "chromatin-input-scale" ? ciRes : syRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Chromatin Sonication & Shearing QC"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="son-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Sonication calculators">
          {(
            [
              ["sonication-cycles", "Cycles / Energy"],
              ["chromatin-input-scale", "Input Scale"],
              ["shearing-yield-check", "Yield QC"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`son-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "sonication-cycles" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Sonication Cycles (30s ON / 30s OFF @ 15W)</span>
            <input data-testid="son-cycles" value={cycles} onChange={(e) => setCycles(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "chromatin-input-scale" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Target Chromatin DNA (µg)</span>
            <input value={targetDna} onChange={(e) => setTargetDna(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "shearing-yield-check" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Eluted Concentration (ng/µL)</span>
            <input value={conc} onChange={(e) => setConc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="son-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="son-output">
            {tab === "sonication-cycles" && scRes.ok && <span>Energy={scRes.totalEnergyJ.toFixed(0)} J</span>}
            {tab === "chromatin-input-scale" && ciRes.ok && <span>Lysis={ciRes.lysisVolUl.toFixed(0)} µL</span>}
            {tab === "shearing-yield-check" && syRes.ok && <span>Recovery={syRes.recoveryPct.toFixed(1)}%</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
