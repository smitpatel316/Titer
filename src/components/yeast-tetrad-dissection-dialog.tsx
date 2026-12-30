// Yeast Tetrad Dissection Linkage & Viability Dialog (Roadmap D4-250).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeTetradChi2Segregation,
  computeTetradMapDistance,
  computeTetradSporeViability,
  parseStrictFinite,
} from "../lib/yeast-tetrad-dissection-calc";

type Tab = "tetrad-map-distance" | "tetrad-spore-viability" | "tetrad-chi2-segregation";

export function YeastTetradDissectionDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("tetrad-map-distance");
  const [pd, setPd] = useState("60");
  const [npd, setNpd] = useState("4");
  const [t, setT] = useState("36");
  const [viable, setViable] = useState("180");
  const [dissected, setDissected] = useState("50");

  const mapRes = useMemo(() => {
    const p = parseStrictFinite(pd);
    const n = parseStrictFinite(npd);
    const tv = parseStrictFinite(t);
    return p === null || n === null || tv === null
      ? { ok: false as const, error: "PD, NPD, and T must be finite." }
      : computeTetradMapDistance({ pd: p, npd: n, t: tv });
  }, [pd, npd, t]);

  const viaRes = useMemo(() => {
    const v = parseStrictFinite(viable);
    const d = parseStrictFinite(dissected);
    return v === null || d === null
      ? { ok: false as const, error: "Spore and tetrad counts must be finite." }
      : computeTetradSporeViability({ viableSpores: v, dissectedTetrads: d });
  }, [viable, dissected]);

  const chiRes = useMemo(() => {
    const p = parseStrictFinite(pd);
    const n = parseStrictFinite(npd);
    const tv = parseStrictFinite(t);
    return p === null || n === null || tv === null
      ? { ok: false as const, error: "PD, NPD, and T must be finite." }
      : computeTetradChi2Segregation({ pd: p, npd: n, t: tv });
  }, [pd, npd, t]);

  const active = tab === "tetrad-map-distance" ? mapRes : tab === "tetrad-spore-viability" ? viaRes : chiRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Yeast Tetrad Dissection & Linkage"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="tet-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Tetrad modes">
          {(
            [
              ["tetrad-map-distance", "Map Distance"],
              ["tetrad-spore-viability", "Viability"],
              ["tetrad-chi2-segregation", "χ² 1:1:4"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`tet-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {(tab === "tetrad-map-distance" || tab === "tetrad-chi2-segregation") && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>PD</span>
              <input data-testid="tet-pd" value={pd} onChange={(e) => setPd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>NPD</span>
              <input value={npd} onChange={(e) => setNpd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>T</span>
              <input value={t} onChange={(e) => setT(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "tetrad-spore-viability" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Viable Spores</span>
              <input value={viable} onChange={(e) => setViable(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Dissected Tetrads</span>
              <input value={dissected} onChange={(e) => setDissected(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="tet-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tet-output">
            {tab === "tetrad-map-distance" && mapRes.ok && <span>Dist={mapRes.mapDistanceCm.toFixed(1)} cM</span>}
            {tab === "tetrad-spore-viability" && viaRes.ok && <span>Viab={viaRes.viabilityPct.toFixed(1)}%</span>}
            {tab === "tetrad-chi2-segregation" && chiRes.ok && <span>χ²={chiRes.chi2.toFixed(1)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
