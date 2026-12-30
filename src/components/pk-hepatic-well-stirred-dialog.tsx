// Hepatic Well-Stirred / Parallel-Tube PK Dialog (Roadmap D4-213).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFirstPassFhFg, computeParallelTubeClh, computeWellStirredClh, parseStrictFinite } from "../lib/pk-hepatic-well-stirred-calc";

export function PkHepaticWellStirredDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"well-stirred-clh" | "parallel-tube-clh" | "first-pass-fh-fg">("well-stirred-clh");
  const [clWs, setClWs] = useState("45");
  const [clPt, setClPt] = useState("45");
  const [eh, setEh] = useState("0.4");

  const wsRes = useMemo(() => {
    const c = parseStrictFinite(clWs);
    return c === null ? { ok: false as const, error: "CL_int must be finite." } : computeWellStirredClh({ qhMlMinKg: 21, fuBlood: 0.25, clIntMlMinKg: c });
  }, [clWs]);
  const ptRes = useMemo(() => {
    const c = parseStrictFinite(clPt);
    return c === null ? { ok: false as const, error: "CL_int must be finite." } : computeParallelTubeClh({ qhMlMinKg: 21, fuBlood: 0.25, clIntMlMinKg: c });
  }, [clPt]);
  const fpRes = useMemo(() => {
    const e = parseStrictFinite(eh);
    return e === null ? { ok: false as const, error: "E_H must be finite." } : computeFirstPassFhFg({ eh: e, fa: 0.9, fg: 0.85 });
  }, [eh]);
  const active = tab === "well-stirred-clh" ? wsRes : tab === "parallel-tube-clh" ? ptRes : fpRes;

  return (
    <Dialog open={open} onClose={onClose} title="Hepatic Clearance (Well-Stirred / Parallel-Tube)" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="hep-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Hepatic clearance calculators">
          {([["well-stirred-clh", "Well-Stirred"], ["parallel-tube-clh", "Parallel-Tube"], ["first-pass-fh-fg", "First-Pass F"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`hep-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "well-stirred-clh" && <label className="flex flex-col gap-1 text-secondary"><span>Intrinsic CL_int (mL/min/kg)</span><input data-testid="hep-cl" value={clWs} onChange={(e) => setClWs(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "parallel-tube-clh" && <label className="flex flex-col gap-1 text-secondary"><span>Intrinsic CL_int (mL/min/kg)</span><input value={clPt} onChange={(e) => setClPt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "first-pass-fh-fg" && <label className="flex flex-col gap-1 text-secondary"><span>Hepatic extraction E_H</span><input value={eh} onChange={(e) => setEh(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="hep-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hep-output">
            {tab === "well-stirred-clh" && wsRes.ok && <span>CL_H={wsRes.clHepatic.toFixed(2)}</span>}
            {tab === "parallel-tube-clh" && ptRes.ok && <span>CL_H={ptRes.clHepatic.toFixed(2)}</span>}
            {tab === "first-pass-fh-fg" && fpRes.ok && <span>F={fpRes.fMaxPct.toFixed(1)}%</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
