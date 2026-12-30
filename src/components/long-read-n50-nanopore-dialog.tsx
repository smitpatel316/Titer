// Long-Read Nanopore/PacBio N50, Coverage & Library Pool Dialog (Roadmap D4-260).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeLongReadCoverage,
  computeLongReadLibraryPool,
  computeLongReadN50Summary,
  parseStrictFinite,
} from "../lib/long-read-n50-nanopore-calc";

type Tab = "longread-n50-summary" | "longread-coverage" | "longread-library-pool";

export function LongReadN50NanoporeDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("longread-n50-summary");
  const [lengthsRaw, setLengthsRaw] = useState("1000 2000 5000 8000 12000");
  const [yieldGb, setYieldGb] = useState("90");
  const [genomeMb, setGenomeMb] = useState("3000");
  const [conc, setConc] = useState("10");
  const [n50Input, setN50Input] = useState("8000");

  const n50Res = useMemo(() => {
    const tokens = lengthsRaw.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length === 0) return { ok: false as const, error: "Enter at least 1 read length." };
    const nums = tokens.map(Number);
    return computeLongReadN50Summary({ lengthsBp: nums });
  }, [lengthsRaw]);

  const covRes = useMemo(() => {
    const y = parseStrictFinite(yieldGb);
    const g = parseStrictFinite(genomeMb);
    return y === null || g === null
      ? { ok: false as const, error: "Yield and genome size must be finite." }
      : computeLongReadCoverage({ yieldGb: y, genomeSizeMb: g });
  }, [yieldGb, genomeMb]);

  const poolRes = useMemo(() => {
    const c = parseStrictFinite(conc);
    const n = parseStrictFinite(n50Input);
    return c === null || n === null
      ? { ok: false as const, error: "Concentration and N50 must be finite." }
      : computeLongReadLibraryPool({ concNgUl: c, n50Bp: n });
  }, [conc, n50Input]);

  const active = tab === "longread-n50-summary" ? n50Res : tab === "longread-coverage" ? covRes : poolRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Long-Read N50 & Flowcell QC"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="lr-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Long-read QC modes">
          {(
            [
              ["longread-n50-summary", "N50 / L50"],
              ["longread-coverage", "Coverage"],
              ["longread-library-pool", "Library Pool"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`lr-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "longread-n50-summary" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Read Lengths (bp)</span>
            <input data-testid="lr-lengths" value={lengthsRaw} onChange={(e) => setLengthsRaw(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "longread-coverage" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Yield (Gb)</span>
              <input value={yieldGb} onChange={(e) => setYieldGb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Genome Size (Mb)</span>
              <input value={genomeMb} onChange={(e) => setGenomeMb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "longread-library-pool" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Conc (ng/µL)</span>
              <input value={conc} onChange={(e) => setConc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Library N50 (bp)</span>
              <input value={n50Input} onChange={(e) => setN50Input(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="lr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="lr-output">
            {tab === "longread-n50-summary" && n50Res.ok && <span>N50={n50Res.n50Bp} bp</span>}
            {tab === "longread-coverage" && covRes.ok && <span>Cov={covRes.coverageX.toFixed(1)}×</span>}
            {tab === "longread-library-pool" && poolRes.ok && <span>M={poolRes.molarityNm.toFixed(2)} nM</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
