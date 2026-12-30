// Spatial Transcriptomics (Visium/Spot) Planning Dialog (Roadmap D4-268).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeVisiumReadBudget,
  computeVisiumSpotCoverage,
  computeVisiumTissueArea,
  parseStrictFinite,
} from "../lib/spatial-visium-spot-calc";

type Tab = "visium-spot-coverage" | "visium-read-budget" | "visium-tissue-area";

export function SpatialVisiumSpotDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("visium-spot-coverage");
  const [area, setArea] = useState("25");
  const [spots, setSpots] = useState("2500");
  const [width, setWidth] = useState("6.5");
  const [height, setHeight] = useState("6.5");

  const covRes = useMemo(() => {
    const a = parseStrictFinite(area);
    return a === null
      ? { ok: false as const, error: "Tissue area must be finite." }
      : computeVisiumSpotCoverage({ tissueAreaMm2: a });
  }, [area]);

  const readRes = useMemo(() => {
    const s = parseStrictFinite(spots);
    return s === null
      ? { ok: false as const, error: "Spot count must be finite." }
      : computeVisiumReadBudget({ spotsUnderTissue: s });
  }, [spots]);

  const fitRes = useMemo(() => {
    const w = parseStrictFinite(width);
    const h = parseStrictFinite(height);
    return w === null || h === null
      ? { ok: false as const, error: "Width and height must be finite." }
      : computeVisiumTissueArea({ tissueWidthMm: w, tissueHeightMm: h });
  }, [width, height]);

  const active = tab === "visium-spot-coverage" ? covRes : tab === "visium-read-budget" ? readRes : fitRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Spatial Visium Spot Planner"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="vis-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Visium modes">
          {(
            [
              ["visium-spot-coverage", "Spot Coverage"],
              ["visium-read-budget", "Read Budget"],
              ["visium-tissue-area", "Capture Fit"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`vis-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "visium-spot-coverage" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Tissue Area (mm²)</span>
            <input data-testid="vis-area" value={area} onChange={(e) => setArea(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "visium-read-budget" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Spots Under Tissue (50k reads/spot)</span>
            <input value={spots} onChange={(e) => setSpots(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "visium-tissue-area" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Width (mm)</span>
              <input value={width} onChange={(e) => setWidth(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Height (mm)</span>
              <input value={height} onChange={(e) => setHeight(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="vis-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="vis-output">
            {tab === "visium-spot-coverage" && covRes.ok && <span>Spots={covRes.estimatedSpots}</span>}
            {tab === "visium-read-budget" && readRes.ok && <span>Reads={readRes.totalReadsM.toFixed(1)} M</span>}
            {tab === "visium-tissue-area" && fitRes.ok && <span>Area={fitRes.areaMm2.toFixed(2)} mm²</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
