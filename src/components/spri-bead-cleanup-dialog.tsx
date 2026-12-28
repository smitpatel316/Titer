// SPRI Bead Cleanup & Size Selection Dialog (Roadmap D4-152).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSpriBeadRatio, computeSpriPegNaclFinal, computeSpriEthanolWash, parseStrictFinite } from "../lib/spri-bead-cleanup-calc";

export function SpriBeadCleanupDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"bead-ratio" | "peg-nacl-final" | "ethanol-wash">("bead-ratio");
  const [v0, setV0] = useState("0.8");
  const [v1, setV1] = useState("1");
  const [v2, setV2] = useState("200");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Bead ratio (50 uL sample) must be a finite number." } : computeSpriBeadRatio({ sampleVolUl: 50, ratio: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Bead ratio (20% PEG / 2.5 M NaCl stock) must be a finite number." } : computeSpriPegNaclFinal({ ratio: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Wash volume uL (80%, 2 washes) must be a finite number." } : computeSpriEthanolWash({ washVolUl: v });
  }, [v2]);
  const active = tab === "bead-ratio" ? r0 : tab === "peg-nacl-final" ? r1 : tab === "ethanol-wash" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="SPRI Bead Cleanup & Size Selection" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="spri-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="SPRI Bead Cleanup & Size Selection">
          {([["bead-ratio", "Bead Ratio"], ["peg-nacl-final", "PEG/NaCl Final"], ["ethanol-wash", "Ethanol Wash"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`spri-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "bead-ratio" && <label className="flex flex-col gap-1 text-secondary"><span>Bead ratio (50 uL sample)</span><input data-testid="spri-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "peg-nacl-final" && <label className="flex flex-col gap-1 text-secondary"><span>Bead ratio (20% PEG / 2.5 M NaCl stock)</span><input data-testid="spri-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "ethanol-wash" && <label className="flex flex-col gap-1 text-secondary"><span>Wash volume uL (80%, 2 washes)</span><input data-testid="spri-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="spri-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="spri-output">
            {tab === "bead-ratio" && r0.ok && <span>Beads={r0.beadVolUl.toFixed(1)} uL</span>}
            {tab === "peg-nacl-final" && r1.ok && <span>PEG={r1.pegFinalPct.toFixed(1)}%</span>}
            {tab === "ethanol-wash" && r2.ok && <span>EtOH={r2.ethanolVolUl.toFixed(0)} uL</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
