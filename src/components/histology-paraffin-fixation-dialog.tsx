// Histology Paraffin Fixation & Dehydration Dialog (Roadmap D4-242).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeEthanolDehydrationSeries,
  computeFormalinFixationTime,
  computeParaffinBlockTrimYield,
  parseStrictFinite,
} from "../lib/histology-paraffin-fixation-calc";

type Tab = "formalin-fixation-time" | "ethanol-dehydration-series" | "paraffin-block-trim-yield";

export function HistologyParaffinFixationDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("formalin-fixation-time");
  const [thick, setThick] = useState("4");
  const [pct, setPct] = useState("70");
  const [vol, setVol] = useState("500");
  const [depth, setDepth] = useState("2");

  const fixRes = useMemo(() => {
    const t = parseStrictFinite(thick);
    return t === null
      ? { ok: false as const, error: "Thickness must be finite." }
      : computeFormalinFixationTime({ thicknessMm: t });
  }, [thick]);

  const ethRes = useMemo(() => {
    const p = parseStrictFinite(pct);
    const v = parseStrictFinite(vol);
    return p === null || v === null
      ? { ok: false as const, error: "Percent and volume must be finite." }
      : computeEthanolDehydrationSeries({ targetPct: p, totalVolMl: v });
  }, [pct, vol]);

  const parRes = useMemo(() => {
    const d = parseStrictFinite(depth);
    return d === null
      ? { ok: false as const, error: "Tissue depth must be finite." }
      : computeParaffinBlockTrimYield({ tissueDepthMm: d });
  }, [depth]);

  const active = tab === "formalin-fixation-time" ? fixRes : tab === "ethanol-dehydration-series" ? ethRes : parRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Histology Fixation & Paraffin Block Prep"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="hist-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Histology modes">
          {(
            [
              ["formalin-fixation-time", "10% NBF Fix"],
              ["ethanol-dehydration-series", "Ethanol Series"],
              ["paraffin-block-trim-yield", "Block Yield"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`hist-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "formalin-fixation-time" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Tissue Thickness (mm; assumes 2 mL tissue, 1 mm/hr, 10:1 fixative)</span>
            <input data-testid="hist-thick" value={thick} onChange={(e) => setThick(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "ethanol-dehydration-series" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target Ethanol (%)</span>
              <input value={pct} onChange={(e) => setPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Total Volume (mL)</span>
              <input value={vol} onChange={(e) => setVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "paraffin-block-trim-yield" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Tissue Depth (mm, 5 µm sections, 2/slide)</span>
            <input value={depth} onChange={(e) => setDepth(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="hist-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hist-output">
            {tab === "formalin-fixation-time" && fixRes.ok && <span>Time={fixRes.minFixationHr.toFixed(1)} hr</span>}
            {tab === "ethanol-dehydration-series" && ethRes.ok && <span>EtOH={ethRes.ethanol100Ml.toFixed(0)} mL</span>}
            {tab === "paraffin-block-trim-yield" && parRes.ok && <span>Sections={parRes.totalSections}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
