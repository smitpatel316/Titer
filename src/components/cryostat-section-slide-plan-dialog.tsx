// Cryostat Sectioning, Slide Antibody & Wash Buffer Dialog (Roadmap D4-220).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBlockSectionCount,
  computeBufferWashBatch,
  computeSlideAntibodyVolume,
  parseStrictFinite,
} from "../lib/cryostat-section-slide-plan-calc";

type Tab = "block-section-count" | "slide-antibody-volume" | "buffer-wash-batch";

export function CryostatSectionSlidePlanDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("block-section-count");
  const [depth, setDepth] = useState("300");
  const [slides, setSlides] = useState("10");
  const [dilution, setDilution] = useState("100");
  const [washes, setWashes] = useState("3");

  const bsRes = useMemo(() => {
    const d = parseStrictFinite(depth);
    return d === null
      ? { ok: false as const, error: "Block depth must be finite." }
      : computeBlockSectionCount({ blockDepthUm: d });
  }, [depth]);

  const abRes = useMemo(() => {
    const s = parseStrictFinite(slides);
    const n = parseStrictFinite(dilution);
    return s === null || n === null
      ? { ok: false as const, error: "Slides and dilution must be finite." }
      : computeSlideAntibodyVolume({ slides: s, volPerSlideUl: 100, dilutionDenom: n, overagePct: 10 });
  }, [slides, dilution]);

  const wbRes = useMemo(() => {
    const w = parseStrictFinite(washes);
    return w === null
      ? { ok: false as const, error: "Washes must be a finite integer." }
      : computeBufferWashBatch({ washesPerStep: w, slides: 15 });
  }, [washes]);

  const active = tab === "block-section-count" ? bsRes : tab === "slide-antibody-volume" ? abRes : wbRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Cryostat Sectioning & Slide Staining"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="cryo-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Cryostat calculators">
          {(
            [
              ["block-section-count", "Sections"],
              ["slide-antibody-volume", "Antibody Prep"],
              ["buffer-wash-batch", "Wash Buffer"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`cryo-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "block-section-count" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Block Depth (µm, 10 µm thick)</span>
            <input data-testid="cryo-depth" value={depth} onChange={(e) => setDepth(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "slide-antibody-volume" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Slides</span>
              <input value={slides} onChange={(e) => setSlides(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Dilution (1:N)</span>
              <input value={dilution} onChange={(e) => setDilution(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "buffer-wash-batch" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Washes per Step</span>
            <input value={washes} onChange={(e) => setWashes(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="cryo-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cryo-output">
            {tab === "block-section-count" && bsRes.ok && <span>Sections={bsRes.totalSections} · Slides={bsRes.slidesNeeded}</span>}
            {tab === "slide-antibody-volume" && abRes.ok && <span>Ab={abRes.antibodyStockUl.toFixed(1)} µL</span>}
            {tab === "buffer-wash-batch" && wbRes.ok && <span>Wash={wbRes.totalWashMl} mL</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
