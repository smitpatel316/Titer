// Comet Assay DNA Damage & Olive Tail Moment Dialog (Roadmap D4-234).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCometMigrationIndex,
  computeCometTailDnaPct,
  computeOliveTailMoment,
  parseStrictFinite,
} from "../lib/comet-assay-dna-damage-calc";

type Tab = "comet-tail-dna-pct" | "olive-tail-moment" | "comet-migration-index";

export function CometAssayDnaDamageDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("comet-tail-dna-pct");
  const [headInt, setHeadInt] = useState("750");
  const [tailInt, setTailInt] = useState("250");
  const [headPos, setHeadPos] = useState("10");
  const [tailPos, setTailPos] = useState("42");
  const [totalLen, setTotalLen] = useState("60");
  const [headDiam, setHeadDiam] = useState("25");

  const pctRes = useMemo(() => {
    const h = parseStrictFinite(headInt);
    const t = parseStrictFinite(tailInt);
    return h === null || t === null
      ? { ok: false as const, error: "Head and tail intensities must be finite." }
      : computeCometTailDnaPct({ headIntensity: h, tailIntensity: t });
  }, [headInt, tailInt]);

  const otmRes = useMemo(() => {
    const hp = parseStrictFinite(headPos);
    const tp = parseStrictFinite(tailPos);
    if (!pctRes.ok) return pctRes;
    return hp === null || tp === null
      ? { ok: false as const, error: "Centroid positions must be finite." }
      : computeOliveTailMoment({ tailDnaPct: pctRes.tailDnaPct, headMeanPosUm: hp, tailMeanPosUm: tp });
  }, [pctRes, headPos, tailPos]);

  const migRes = useMemo(() => {
    const tl = parseStrictFinite(totalLen);
    const hd = parseStrictFinite(headDiam);
    return tl === null || hd === null
      ? { ok: false as const, error: "Total length and head diameter must be finite." }
      : computeCometMigrationIndex({ totalLengthUm: tl, headDiameterUm: hd });
  }, [totalLen, headDiam]);

  const active = tab === "comet-tail-dna-pct" ? pctRes : tab === "olive-tail-moment" ? otmRes : migRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Comet Assay DNA Damage & OTM"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="comet-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Comet assay modes">
          {(
            [
              ["comet-tail-dna-pct", "% Tail DNA"],
              ["olive-tail-moment", "Olive Tail Moment"],
              ["comet-migration-index", "Migration Index"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`comet-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "comet-tail-dna-pct" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Head Intensity</span>
              <input value={headInt} onChange={(e) => setHeadInt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Tail Intensity</span>
              <input data-testid="comet-tail" value={tailInt} onChange={(e) => setTailInt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "olive-tail-moment" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Head Centroid (µm)</span>
              <input value={headPos} onChange={(e) => setHeadPos(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Tail Centroid (µm)</span>
              <input value={tailPos} onChange={(e) => setTailPos(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "comet-migration-index" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Total Length (µm)</span>
              <input value={totalLen} onChange={(e) => setTotalLen(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Head Diameter (µm)</span>
              <input value={headDiam} onChange={(e) => setHeadDiam(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="comet-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="comet-output">
            {tab === "comet-tail-dna-pct" && pctRes.ok && <span>TailDNA={pctRes.tailDnaPct.toFixed(1)}%</span>}
            {tab === "olive-tail-moment" && otmRes.ok && <span>OTM={otmRes.oliveTailMoment.toFixed(2)} µm</span>}
            {tab === "comet-migration-index" && migRes.ok && <span>NetTail={migRes.netTailLengthUm.toFixed(1)} µm</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
