// Hi-C Contact Matrix & Cis/Trans QC Dialog (Roadmap D4-266).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeHicCisTransQc,
  computeHicMatrixBins,
  computeHicReadDepth,
  parseStrictFinite,
} from "../lib/hi-c-contact-matrix-calc";

type Tab = "hic-matrix-bins" | "hic-read-depth" | "hic-cis-trans-qc";

export function HiCContactMatrixDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("hic-matrix-bins");
  const [genomeMb, setGenomeMb] = useState("3000");
  const [binKb, setBinKb] = useState("100");
  const [validM, setValidM] = useState("500");
  const [binPairsM, setBinPairsM] = useState("450");
  const [cis, setCis] = useState("700000");
  const [trans, setTrans] = useState("300000");

  const binRes = useMemo(() => {
    const g = parseStrictFinite(genomeMb);
    const b = parseStrictFinite(binKb);
    return g === null || b === null
      ? { ok: false as const, error: "Genome and bin size must be finite." }
      : computeHicMatrixBins({ genomeMb: g, binKb: b });
  }, [genomeMb, binKb]);

  const depRes = useMemo(() => {
    const v = parseStrictFinite(validM);
    const p = parseStrictFinite(binPairsM);
    return v === null || p === null
      ? { ok: false as const, error: "Pair counts must be finite." }
      : computeHicReadDepth({ validPairsM: v, binPairsM: p });
  }, [validM, binPairsM]);

  const qcRes = useMemo(() => {
    const c = parseStrictFinite(cis);
    const t = parseStrictFinite(trans);
    return c === null || t === null
      ? { ok: false as const, error: "Read counts must be finite." }
      : computeHicCisTransQc({ cisReads: c, transReads: t });
  }, [cis, trans]);

  const active = tab === "hic-matrix-bins" ? binRes : tab === "hic-read-depth" ? depRes : qcRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Hi-C Contact Matrix Planner"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="hic-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Hi-C modes">
          {(
            [
              ["hic-matrix-bins", "Matrix Bins"],
              ["hic-read-depth", "Read Depth"],
              ["hic-cis-trans-qc", "Cis / Trans QC"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`hic-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "hic-matrix-bins" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Genome (Mb)</span>
              <input value={genomeMb} onChange={(e) => setGenomeMb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Bin Size (kb)</span>
              <input data-testid="hic-bin" value={binKb} onChange={(e) => setBinKb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "hic-read-depth" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Valid Pairs (M)</span>
              <input value={validM} onChange={(e) => setValidM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Bin Pairs (M)</span>
              <input value={binPairsM} onChange={(e) => setBinPairsM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "hic-cis-trans-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Cis Reads</span>
              <input value={cis} onChange={(e) => setCis(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Trans Reads</span>
              <input value={trans} onChange={(e) => setTrans(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="hic-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hic-output">
            {tab === "hic-matrix-bins" && binRes.ok && <span>Bins={binRes.binCount}</span>}
            {tab === "hic-read-depth" && depRes.ok && <span>Avg={depRes.avgPairsPerBinPair.toFixed(2)}</span>}
            {tab === "hic-cis-trans-qc" && qcRes.ok && <span>Cis={qcRes.cisPct.toFixed(1)}%</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
