// ATAC-seq Nuclei Input, Tn5 Tagmentation & PCR Cycles Dialog (Roadmap D4-226).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAtacPcrCycles,
  computeNucleiCountScale,
  computeTn5TagmentationMix,
  parseStrictFinite,
} from "../lib/atac-seq-tn5-transposase-calc";

type Tab = "nuclei-count-scale" | "tn5-tagmentation-mix" | "atac-pcr-cycles";

export function AtacSeqTn5TransposaseDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("nuclei-count-scale");
  const [stock, setStock] = useState("2500");
  const [samples, setSamples] = useState("10");
  const [extra, setExtra] = useState("4");

  const ncRes = useMemo(() => {
    const s = parseStrictFinite(stock);
    return s === null
      ? { ok: false as const, error: "Nuclei density must be finite." }
      : computeNucleiCountScale({ stockNucleiPerUl: s });
  }, [stock]);

  const tn5Res = useMemo(() => {
    const s = parseStrictFinite(samples);
    return s === null
      ? { ok: false as const, error: "Sample count must be finite." }
      : computeTn5TagmentationMix({ samples: s });
  }, [samples]);

  const pcrRes = useMemo(() => {
    const e = parseStrictFinite(extra);
    return e === null
      ? { ok: false as const, error: "Extra cycles must be finite." }
      : computeAtacPcrCycles({ qpcrExtraCycles: e });
  }, [extra]);

  const active = tab === "nuclei-count-scale" ? ncRes : tab === "tn5-tagmentation-mix" ? tn5Res : pcrRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="ATAC-seq Nuclei, Tn5 & PCR Cycles"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="atac-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="ATAC-seq calculators">
          {(
            [
              ["nuclei-count-scale", "Nuclei Input"],
              ["tn5-tagmentation-mix", "Tn5 Mix"],
              ["atac-pcr-cycles", "PCR Cycles"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`atac-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "nuclei-count-scale" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Stock Density (nuclei/µL, target 50,000)</span>
            <input data-testid="atac-stock" value={stock} onChange={(e) => setStock(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "tn5-tagmentation-mix" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Samples (10% overage)</span>
            <input value={samples} onChange={(e) => setSamples(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "atac-pcr-cycles" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>qPCR Side-Reaction Extra Cycles</span>
            <input value={extra} onChange={(e) => setExtra(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="atac-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="atac-output">
            {tab === "nuclei-count-scale" && ncRes.ok && <span>Stock={ncRes.stockVolUl.toFixed(1)} µL</span>}
            {tab === "tn5-tagmentation-mix" && tn5Res.ok && <span>Tn5={tn5Res.tn5EnzymeUl.toFixed(1)} µL</span>}
            {tab === "atac-pcr-cycles" && pcrRes.ok && <span>Cycles={pcrRes.recommendedCycles}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
