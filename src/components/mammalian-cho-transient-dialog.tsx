// Mammalian CHO Transient Transfection Dialog (Roadmap D4-208).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeChoFeedEnhancer, computePeiDnaComplexMix, computeTiterSpecificQp, parseStrictFinite } from "../lib/mammalian-cho-transient-calc";

export function MammalianChoTransientDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"pei-dna-complex-mix" | "cho-feed-enhancer" | "titer-specific-qp">("pei-dna-complex-mix");
  const [volL, setVolL] = useState("1.0");
  const [volMl, setVolMl] = useState("500");
  const [titer, setTiter] = useState("300");

  const peiRes = useMemo(() => {
    const v = parseStrictFinite(volL);
    return v === null ? { ok: false as const, error: "Volume must be finite." } : computePeiDnaComplexMix({ cultureVolL: v });
  }, [volL]);
  const feedRes = useMemo(() => {
    const v = parseStrictFinite(volMl);
    return v === null ? { ok: false as const, error: "Volume must be finite." } : computeChoFeedEnhancer({ cultureVolMl: v });
  }, [volMl]);
  const qpRes = useMemo(() => {
    const t = parseStrictFinite(titer);
    return t === null ? { ok: false as const, error: "Titer must be finite." } : computeTiterSpecificQp({ titerMgL: t, ivcdMillionCellsDayMl: 20 });
  }, [titer]);
  const active = tab === "pei-dna-complex-mix" ? peiRes : tab === "cho-feed-enhancer" ? feedRes : qpRes;

  return (
    <Dialog open={open} onClose={onClose} title="Mammalian CHO Transient Transfection" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="cho-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="CHO transient calculators">
          {([["pei-dna-complex-mix", "PEI/DNA Mix"], ["cho-feed-enhancer", "Feed & VPA"], ["titer-specific-qp", "Specific qP"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`cho-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "pei-dna-complex-mix" && <label className="flex flex-col gap-1 text-secondary"><span>Culture volume (L)</span><input data-testid="cho-vol" value={volL} onChange={(e) => setVolL(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "cho-feed-enhancer" && <label className="flex flex-col gap-1 text-secondary"><span>Culture volume (mL)</span><input value={volMl} onChange={(e) => setVolMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "titer-specific-qp" && <label className="flex flex-col gap-1 text-secondary"><span>Harvest titer (mg/L)</span><input value={titer} onChange={(e) => setTiter(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="cho-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cho-output">
            {tab === "pei-dna-complex-mix" && peiRes.ok && <span>PEI={peiRes.peiMg.toFixed(1)} mg</span>}
            {tab === "cho-feed-enhancer" && feedRes.ok && <span>Feed={feedRes.feedVolMl.toFixed(1)} mL</span>}
            {tab === "titer-specific-qp" && qpRes.ok && <span>qP={qpRes.qpPgCellDay.toFixed(1)} pg/c/d</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
