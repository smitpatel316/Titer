// Detergent CMC/Micelles, Liposome Lamellarity & Thin-Film Lipid Stock Dialog (Roadmap D4-110).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDetergentMicelle, computeLipidStockFilm, computeLiposomeLamellarity, parseLipidFilmText, parseStrictFinite } from "../lib/membrane-lipid-cmc-calc";

export function MembraneLipidCmcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"detergent-micelle" | "liposome-lamellarity" | "lipid-stock-film">("detergent-micelle");
  const [preset, setPreset] = useState("DDM");
  const [concMm, setConcMm] = useState("2");
  const [diam, setDiam] = useState("100");
  const [lipidText, setLipidText] = useState("name,molPct,mwDa,stockMgMl\nPOPC,70,760.1,25\nCholesterol,30,386.7,10");

  const detRes = useMemo(() => {
    const c = parseStrictFinite(concMm);
    return c === null ? { ok: false as const, error: "Total concentration must be finite." } : computeDetergentMicelle({ preset, totalConcMm: c });
  }, [preset, concMm]);
  const lipRes = useMemo(() => {
    const d = parseStrictFinite(diam); const c = parseStrictFinite(concMm);
    return d === null || c === null ? { ok: false as const, error: "Diameter and lipid conc must be finite." } : computeLiposomeLamellarity({ diameterNm: d, lipidConcMm: c });
  }, [diam, concMm]);
  const filmRes = useMemo(() => {
    const p = parseLipidFilmText(lipidText);
    return p.ok ? computeLipidStockFilm({ totalUmol: 10, components: p.components }) : p;
  }, [lipidText]);

  const active = tab === "detergent-micelle" ? detRes : tab === "liposome-lamellarity" ? lipRes : filmRes;

  return (
    <Dialog open={open} onClose={onClose} title="Detergent CMC, Liposomes & Lipid Film Stocks" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="lipid-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Lipid and detergent calculators">
          {([["detergent-micelle", "Detergent CMC"], ["liposome-lamellarity", "Liposome"], ["lipid-stock-film", "Thin-Film Mix"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`lipid-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "detergent-micelle" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Detergent preset</span>
              <select value={preset} onChange={(e) => setPreset(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary">
                <option value="DDM">DDM</option><option value="LMNG">LMNG</option><option value="CHAPS">CHAPS</option>
                <option value="OG">OG</option><option value="Triton-X100">Triton-X100</option><option value="SDS">SDS</option><option value="Tween-20">Tween-20</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-secondary"><span>Total conc (mM)</span><input data-testid="lipid-conc" value={concMm} onChange={(e) => setConcMm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "liposome-lamellarity" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Diameter (nm)</span><input value={diam} onChange={(e) => setDiam(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Lipid conc (mM)</span><input value={concMm} onChange={(e) => setConcMm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "lipid-stock-film" && (
          <textarea data-testid="lipid-film" rows={3} value={lipidText} onChange={(e) => setLipidText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
        )}
        {!active.ok ? (
          <div role="alert" data-testid="lipid-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="lipid-output">
            {tab === "detergent-micelle" && detRes.ok && <span>Fold CMC: {detRes.foldCmc.toFixed(1)}× | Micelles: {(detRes.micelleConcMm * 1000).toFixed(1)} µM</span>}
            {tab === "liposome-lamellarity" && lipRes.ok && <span>Lipids/vesicle: {Math.round(lipRes.lipidsPerVesicle)} | Conc: {lipRes.vesicleConcNm.toFixed(2)} nM</span>}
            {tab === "lipid-stock-film" && filmRes.ok && <span>Total mass: {filmRes.totalMassMg.toFixed(2)} mg | Vol: {filmRes.totalVolUl.toFixed(0)} µL</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
