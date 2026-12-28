// Oligo Duplex SantaLucia Gibbs, Owczarzy Salt Tm & ε_260 Dialog (Roadmap D4-104).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeNnDuplexThermo, computeOligoExtinction260, computeOwczarzySaltTm, parseStrictFinite } from "../lib/oligo-duplex-gibbs-calc";

export function OligoDuplexGibbsDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"nn-duplex" | "salt-correction" | "extinction-260">("nn-duplex");
  const [seq, setSeq] = useState("ATGCGTACGCAT");
  const [naMm, setNaMm] = useState("50");
  const [mgMm, setMgMm] = useState("1.5");
  const [tm1M, setTm1M] = useState("65");
  const [a260, setA260] = useState("0.5");

  const nnRes = useMemo(() => {
    const na = parseStrictFinite(naMm);
    return na === null ? { ok: false as const, error: "[Na+] must be finite." } : computeNnDuplexThermo({ sequence: seq, naMm: na });
  }, [seq, naMm]);

  const saltRes = useMemo(() => {
    const t = parseStrictFinite(tm1M);
    const na = parseStrictFinite(naMm);
    const mg = parseStrictFinite(mgMm);
    if (t === null || na === null || mg === null) return { ok: false as const, error: "Tm, [Na+], and [Mg2+] must be finite." };
    return computeOwczarzySaltTm({ tm1MC: t, gcFraction: 0.5, lengthBp: 20, naMm: na, mgMm: mg });
  }, [tm1M, naMm, mgMm]);

  const extRes = useMemo(() => {
    const a = parseStrictFinite(a260);
    return a === null ? { ok: false as const, error: "A260 must be finite." } : computeOligoExtinction260({ sequence: seq, a260: a });
  }, [seq, a260]);

  const active = tab === "nn-duplex" ? nnRes : tab === "salt-correction" ? saltRes : extRes;

  return (
    <Dialog open={open} onClose={onClose} title="Oligo Duplex Gibbs, Owczarzy Salt Tm & ε₂₆₀" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="oligo-gibbs-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Oligo thermodynamics calculators">
          {([["nn-duplex", "NN Duplex ΔG/Tm"], ["salt-correction", "Owczarzy Salt"], ["extinction-260", "ssDNA ε₂₆₀"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`oligo-gibbs-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {(tab === "nn-duplex" || tab === "extinction-260") && (
          <label className="flex flex-col gap-1 text-secondary"><span>DNA sequence (5′→3′, ACGT)</span>
            <input data-testid="oligo-gibbs-seq" value={seq} onChange={(e) => setSeq(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
          </label>
        )}
        {tab === "nn-duplex" && (
          <label className="flex flex-col gap-1 text-secondary"><span>[Na⁺] (mM)</span>
            <input data-testid="oligo-gibbs-na" value={naMm} onChange={(e) => setNaMm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "salt-correction" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Tm at 1 M Na⁺ (°C)</span><input value={tm1M} onChange={(e) => setTm1M(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>[Na⁺] (mM)</span><input value={naMm} onChange={(e) => setNaMm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>[Mg²⁺] (mM)</span><input value={mgMm} onChange={(e) => setMgMm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "extinction-260" && (
          <label className="flex flex-col gap-1 text-secondary"><span>A₂₆₀ (1 cm pathlength)</span>
            <input value={a260} onChange={(e) => setA260(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="oligo-gibbs-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="oligo-gibbs-output">
            {tab === "nn-duplex" && nnRes.ok && <span>ΔG°₃₇: {nnRes.deltaG37.toFixed(2)} kcal/mol | Tm: {nnRes.tmC.toFixed(1)} °C</span>}
            {tab === "salt-correction" && saltRes.ok && <span>Tm ({saltRes.regime}): {saltRes.tmSaltC.toFixed(2)} °C | R={saltRes.ratioR.toFixed(2)}</span>}
            {tab === "extinction-260" && extRes.ok && <span>ε₂₆₀: {extRes.eps260} L/(mol·cm) | Conc: {extRes.concUm.toFixed(2)} µM</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
