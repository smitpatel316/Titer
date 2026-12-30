// CUT&RUN / CUT&Tag Mix, Spike-In & Library nM Dialog (Roadmap D4-258).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCutRunLibraryNm,
  computeCutRunReactionMix,
  computeCutRunSpikeInScale,
  parseStrictFinite,
} from "../lib/cut-and-run-tag-calc";

type Tab = "cutrun-reaction-mix" | "cutrun-spikein-scale" | "cutrun-library-nm";

export function CutAndRunTagDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("cutrun-reaction-mix");
  const [samples, setSamples] = useState("8");
  const [spikeReads, setSpikeReads] = useState("20000");
  const [totalReads, setTotalReads] = useState("2000000");
  const [conc, setConc] = useState("15");
  const [fragBp, setFragBp] = useState("300");

  const mixRes = useMemo(() => {
    const s = parseStrictFinite(samples);
    return s === null
      ? { ok: false as const, error: "Samples must be finite." }
      : computeCutRunReactionMix({ samples: s });
  }, [samples]);

  const spkRes = useMemo(() => {
    const sr = parseStrictFinite(spikeReads);
    const tr = parseStrictFinite(totalReads);
    return sr === null || tr === null
      ? { ok: false as const, error: "Read counts must be finite." }
      : computeCutRunSpikeInScale({ spikeInReads: sr, totalReads: tr });
  }, [spikeReads, totalReads]);

  const libRes = useMemo(() => {
    const c = parseStrictFinite(conc);
    const f = parseStrictFinite(fragBp);
    return c === null || f === null
      ? { ok: false as const, error: "Concentration and fragment length must be finite." }
      : computeCutRunLibraryNm({ concNgUl: c, avgFragBp: f });
  }, [conc, fragBp]);

  const active = tab === "cutrun-reaction-mix" ? mixRes : tab === "cutrun-spikein-scale" ? spkRes : libRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="CUT&RUN / CUT&Tag Planner"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="cnr-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="CUT&RUN modes">
          {(
            [
              ["cutrun-reaction-mix", "Reaction Mix"],
              ["cutrun-spikein-scale", "Spike-In"],
              ["cutrun-library-nm", "Library nM"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`cnr-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "cutrun-reaction-mix" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Samples (+10% overage)</span>
            <input data-testid="cnr-samples" value={samples} onChange={(e) => setSamples(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "cutrun-spikein-scale" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>E. coli Spike-In Reads</span>
              <input value={spikeReads} onChange={(e) => setSpikeReads(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Total Reads</span>
              <input value={totalReads} onChange={(e) => setTotalReads(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "cutrun-library-nm" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Conc (ng/µL)</span>
              <input value={conc} onChange={(e) => setConc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Avg Fragment (bp)</span>
              <input value={fragBp} onChange={(e) => setFragBp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="cnr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cnr-output">
            {tab === "cutrun-reaction-mix" && mixRes.ok && <span>Beads={mixRes.totalBeadsUl.toFixed(1)} µL</span>}
            {tab === "cutrun-spikein-scale" && spkRes.ok && <span>Scale={spkRes.scaleFactor.toFixed(2)}</span>}
            {tab === "cutrun-library-nm" && libRes.ok && <span>M={libRes.molarityNm.toFixed(2)} nM</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
