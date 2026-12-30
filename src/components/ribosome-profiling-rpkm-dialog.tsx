// Ribosome Profiling (Ribo-seq) TE, RNase I & Sucrose Gradient Dialog (Roadmap D4-246).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeRiboFootprintRnaseDigest,
  computeRiboSucroseGradientPrep,
  computeRiboTranslationEfficiency,
  parseStrictFinite,
} from "../lib/ribosome-profiling-rpkm-calc";

type Tab = "ribo-translation-efficiency" | "ribo-footprint-rnase-digest" | "ribo-sucrose-gradient-prep";

export function RibosomeProfilingRpkmDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("ribo-translation-efficiency");
  const [rpf, setRpf] = useState("120");
  const [rna, setRna] = useState("40");
  const [mass, setMass] = useState("30");
  const [pct, setPct] = useState("30");
  const [vol, setVol] = useState("50");

  const teRes = useMemo(() => {
    const p = parseStrictFinite(rpf);
    const r = parseStrictFinite(rna);
    return p === null || r === null
      ? { ok: false as const, error: "RPF and RNA RPKM must be finite." }
      : computeRiboTranslationEfficiency({ rpfRpkm: p, rnaRpkm: r });
  }, [rpf, rna]);

  const rnRes = useMemo(() => {
    const m = parseStrictFinite(mass);
    return m === null
      ? { ok: false as const, error: "RNA mass must be finite." }
      : computeRiboFootprintRnaseDigest({ rnaMassUg: m });
  }, [mass]);

  const sgRes = useMemo(() => {
    const p = parseStrictFinite(pct);
    const v = parseStrictFinite(vol);
    return p === null || v === null
      ? { ok: false as const, error: "Percent and volume must be finite." }
      : computeRiboSucroseGradientPrep({ targetPctWV: p, totalVolMl: v });
  }, [pct, vol]);

  const active = tab === "ribo-translation-efficiency" ? teRes : tab === "ribo-footprint-rnase-digest" ? rnRes : sgRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Ribo-seq TE, RNase I & Sucrose Gradient"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="ribo-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Ribo-seq modes">
          {(
            [
              ["ribo-translation-efficiency", "Translation Eff."],
              ["ribo-footprint-rnase-digest", "RNase I Digest"],
              ["ribo-sucrose-gradient-prep", "Sucrose Cushion"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`ribo-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "ribo-translation-efficiency" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>RPF RPKM</span>
              <input data-testid="ribo-rpf" value={rpf} onChange={(e) => setRpf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>RNA RPKM</span>
              <input value={rna} onChange={(e) => setRna(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "ribo-footprint-rnase-digest" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Input RNA Mass (µg, 0.5 U/µg, 100 U/µL stock)</span>
            <input value={mass} onChange={(e) => setMass(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "ribo-sucrose-gradient-prep" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Sucrose (% w/v)</span>
              <input value={pct} onChange={(e) => setPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Total Volume (mL)</span>
              <input value={vol} onChange={(e) => setVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="ribo-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ribo-output">
            {tab === "ribo-translation-efficiency" && teRes.ok && <span>TE={teRes.translationEfficiency.toFixed(2)}</span>}
            {tab === "ribo-footprint-rnase-digest" && rnRes.ok && <span>RNase={rnRes.rnaseUnits.toFixed(1)} U</span>}
            {tab === "ribo-sucrose-gradient-prep" && sgRes.ok && <span>Sucrose={sgRes.sucroseMassG.toFixed(1)} g</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
