// Schild pA2, Functional Kb & Black-Leff Operational Model Dialog (Roadmap D4-103).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBlackLeffResponse, computeFunctionalKb, computeSchildRegression, parseSchildPairsText, parseStrictFinite } from "../lib/radioligand-cheng-ki-calc";

export function RadioligandChengKiDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"schild-pa2" | "functional-kb" | "black-leff">("schild-pa2");
  const [schildText, setSchildText] = useState("concM,doseRatio\n1e-9,2\n1e-8,11\n1e-7,101");
  const [ic50, setIc50] = useState("1e-7");
  const [ag, setAg] = useState("1e-8");
  const [ec50, setEc50] = useState("1e-8");
  const [tau, setTau] = useState("10");

  const scRes = useMemo(() => {
    const p = parseSchildPairsText(schildText);
    return p.ok ? computeSchildRegression({ points: p.points }) : p;
  }, [schildText]);
  const kbRes = useMemo(() => {
    const v = [ic50, ag, ec50].map(parseStrictFinite);
    if (v.some((x) => x === null)) return { ok: false as const, error: "IC50, [A], EC50 must be finite." };
    const [i, a, e] = v as number[];
    return computeFunctionalKb({ ic50M: i, agonistConcM: a, ec50M: e });
  }, [ic50, ag, ec50]);
  const blRes = useMemo(() => {
    const a = parseStrictFinite(ag); const t = parseStrictFinite(tau);
    return a === null || t === null ? { ok: false as const, error: "[A] and τ must be finite." } : computeBlackLeffResponse({ emax: 100, kaM: 1e-7, tau: t, agonistConcM: a });
  }, [ag, tau]);

  const activeResult = tab === "schild-pa2" ? scRes : tab === "functional-kb" ? kbRes : blRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog open={open} onClose={onClose} title="Schild pA₂, Functional Kb & Black–Leff Model" size="wide" dismissLabel="Close"
      footer={onCreateTable && activeTable ? <Button variant="accent" data-testid="schild-insert-btn" onClick={() => onCreateTable(activeTable)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Pharmacology calculators">
          {([["schild-pa2", "Schild pA₂"], ["functional-kb", "Functional Kb"], ["black-leff", "Black–Leff"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`schild-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "schild-pa2" && <textarea data-testid="schild-input" rows={4} value={schildText} onChange={(e) => setSchildText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />}
        {tab === "functional-kb" && <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>IC₅₀ (M)</span><input value={ic50} onChange={(e) => setIc50(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>[Agonist] (M)</span><input value={ag} onChange={(e) => setAg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>EC₅₀ (M)</span><input value={ec50} onChange={(e) => setEc50(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        </div>}
        {tab === "black-leff" && <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>[A] (M)</span><input value={ag} onChange={(e) => setAg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>τ (transducer)</span><input value={tau} onChange={(e) => setTau(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        </div>}
        {!activeResult.ok ? <div role="alert" data-testid="schild-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{activeResult.error}</div> : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="schild-output">
            {tab === "schild-pa2" && scRes.ok && <span>pA₂: {scRes.pA2.toFixed(2)} | Slope: {scRes.slope.toFixed(2)}</span>}
            {tab === "functional-kb" && kbRes.ok && <span>pKb: {kbRes.pKb.toFixed(2)}</span>}
            {tab === "black-leff" && blRes.ok && <span>Response: {blRes.response.toFixed(1)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
