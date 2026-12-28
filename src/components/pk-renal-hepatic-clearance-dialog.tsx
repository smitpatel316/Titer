// Hepatic Well-Stirred Clearance, Oral Bioavailability/DDI & Renal Secretion Dialog (Roadmap D4-105).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHepaticWellStirred, computeOralBioavailability, computeRenalSecretion, parseStrictFinite } from "../lib/pk-renal-hepatic-clearance-calc";

export function PkRenalHepaticClearanceDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"hepatic-well-stirred" | "oral-bioavailability" | "renal-secretion">("hepatic-well-stirred");
  const [qh, setQh] = useState("1500");
  const [fu, setFu] = useState("0.1");
  const [clInt, setClInt] = useState("15000");
  const [fa, setFa] = useState("0.8");
  const [fg, setFg] = useState("0.5");
  const [fh, setFh] = useState("0.5");
  const [clRenal, setClRenal] = useState("30");

  const hepRes = useMemo(() => {
    const q = parseStrictFinite(qh); const f = parseStrictFinite(fu); const c = parseStrictFinite(clInt);
    if (q === null || f === null || c === null) return { ok: false as const, error: "Q_H, fu, and CL_int must be finite." };
    return computeHepaticWellStirred({ qhMlMin: q, fuPlasma: f, clIntMlMin: c });
  }, [qh, fu, clInt]);

  const oralRes = useMemo(() => {
    const a = parseStrictFinite(fa); const g = parseStrictFinite(fg); const h = parseStrictFinite(fh);
    if (a === null || g === null || h === null) return { ok: false as const, error: "fa, fg, and fh must be finite." };
    return computeOralBioavailability({ fa: a, fg: g, fh: h, doseMg: 100, clSysLPerH: 20 });
  }, [fa, fg, fh]);

  const renRes = useMemo(() => {
    const cr = parseStrictFinite(clRenal); const f = parseStrictFinite(fu);
    if (cr === null || f === null) return { ok: false as const, error: "CL_renal and fu must be finite." };
    return computeRenalSecretion({ clRenalMlMin: cr, fuPlasma: f, gfrMlMin: 120 });
  }, [clRenal, fu]);

  const active = tab === "hepatic-well-stirred" ? hepRes : tab === "oral-bioavailability" ? oralRes : renRes;

  return (
    <Dialog open={open} onClose={onClose} title="Hepatic Clearance, Oral F/DDI & Renal Secretion" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="pk-cl-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Clearance calculators">
          {([["hepatic-well-stirred", "Hepatic Well-Stirred"], ["oral-bioavailability", "Oral F & DDI"], ["renal-secretion", "Renal Ratio"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`pk-cl-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "hepatic-well-stirred" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Q_H (mL/min)</span><input value={qh} onChange={(e) => setQh(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>fu_plasma (0–1]</span><input data-testid="pk-cl-fu" value={fu} onChange={(e) => setFu(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>CL_int (mL/min)</span><input value={clInt} onChange={(e) => setClInt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "oral-bioavailability" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>fa</span><input value={fa} onChange={(e) => setFa(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>fg</span><input value={fg} onChange={(e) => setFg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>fh</span><input value={fh} onChange={(e) => setFh(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "renal-secretion" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>CL_renal (mL/min)</span><input value={clRenal} onChange={(e) => setClRenal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>fu_plasma (0–1]</span><input value={fu} onChange={(e) => setFu(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="pk-cl-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pk-cl-output">
            {tab === "hepatic-well-stirred" && hepRes.ok && <span>CL_H: {hepRes.clH.toFixed(1)} mL/min | E_H: {hepRes.eh.toFixed(2)} | F_H: {hepRes.fh.toFixed(2)}</span>}
            {tab === "oral-bioavailability" && oralRes.ok && <span>F: {(oralRes.fTotal * 100).toFixed(1)}% | CL/F: {oralRes.clOverF.toFixed(1)} L/h</span>}
            {tab === "renal-secretion" && renRes.ok && <span>Ratio: {renRes.clearanceRatio.toFixed(2)} ({renRes.mechanism})</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
