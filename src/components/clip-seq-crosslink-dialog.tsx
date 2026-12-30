// CLIP-seq / eCLIP RNase I, UV Crosslink & IP Enrichment Dialog (Roadmap D4-264).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClipIpEnrichment,
  computeClipRnaseDilution,
  computeClipUvFluence,
  parseStrictFinite,
} from "../lib/clip-seq-crosslink-calc";

type Tab = "clip-rnase-dilution" | "clip-uv-fluence" | "clip-ip-enrichment";

export function ClipSeqCrosslinkDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("clip-rnase-dilution");
  const [stock, setStock] = useState("100");
  const [target, setTarget] = useState("0.5");
  const [mj, setMj] = useState("400");
  const [mw, setMw] = useState("4.0");
  const [ipCpm, setIpCpm] = useState("400");
  const [inCpm, setInCpm] = useState("50");

  const rnRes = useMemo(() => {
    const s = parseStrictFinite(stock);
    const t = parseStrictFinite(target);
    return s === null || t === null
      ? { ok: false as const, error: "Stock and target must be finite." }
      : computeClipRnaseDilution({ stockUnitsPerUl: s, targetUnitsPerUl: t });
  }, [stock, target]);

  const uvRes = useMemo(() => {
    const a = parseStrictFinite(mj);
    const b = parseStrictFinite(mw);
    return a === null || b === null
      ? { ok: false as const, error: "Fluence and irradiance must be finite." }
      : computeClipUvFluence({ targetMjCm2: a, irradianceMwCm2: b });
  }, [mj, mw]);

  const ipRes = useMemo(() => {
    const a = parseStrictFinite(ipCpm);
    const b = parseStrictFinite(inCpm);
    return a === null || b === null
      ? { ok: false as const, error: "IP and Input CPM must be finite." }
      : computeClipIpEnrichment({ ipCpm: a, inputCpm: b });
  }, [ipCpm, inCpm]);

  const active = tab === "clip-rnase-dilution" ? rnRes : tab === "clip-uv-fluence" ? uvRes : ipRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="CLIP-seq / eCLIP Workflow Helper"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="clp-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="CLIP-seq modes">
          {(
            [
              ["clip-rnase-dilution", "RNase I Mix"],
              ["clip-uv-fluence", "UV Crosslink"],
              ["clip-ip-enrichment", "IP / Input"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`clp-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "clip-rnase-dilution" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Stock (U/µL)</span>
              <input value={stock} onChange={(e) => setStock(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target (U/µL)</span>
              <input data-testid="clp-target" value={target} onChange={(e) => setTarget(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "clip-uv-fluence" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target (mJ/cm²)</span>
              <input value={mj} onChange={(e) => setMj(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Lamp (mW/cm²)</span>
              <input value={mw} onChange={(e) => setMw(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "clip-ip-enrichment" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>IP CPM</span>
              <input value={ipCpm} onChange={(e) => setIpCpm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Input CPM</span>
              <input value={inCpm} onChange={(e) => setInCpm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="clp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="clp-output">
            {tab === "clip-rnase-dilution" && rnRes.ok && <span>Dil={rnRes.dilutionFactor.toFixed(0)}×</span>}
            {tab === "clip-uv-fluence" && uvRes.ok && <span>Time={uvRes.exposureSec.toFixed(1)} s</span>}
            {tab === "clip-ip-enrichment" && ipRes.ok && <span>Fold={ipRes.foldEnrichment.toFixed(2)}×</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
