// MMSE / MoCA / Mini-Cog Bands Dialog (Roadmap D4-203).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMmse, computeMoca, computeMiniCog, parseStrictFinite } from "../lib/mmse-moca-cognitive-calc";

export function MmseMocaDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"mmse" | "moca" | "mini-cog">("mmse");
  const [v0, setV0] = useState("22");
  const [v1, setV1] = useState("27");
  const [v2, setV2] = useState("2");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "MMSE score 0-30 must be a finite number." } : computeMmse({ score: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "MoCA score 0-30 must be a finite number." } : computeMoca({ score: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Mini-Cog score 0-5 must be a finite number." } : computeMiniCog({ score: v });
  }, [v2]);
  const active = tab === "mmse" ? r0 : tab === "moca" ? r1 : tab === "mini-cog" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="MMSE / MoCA / Mini-Cog Bands" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="cogbands-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="MMSE / MoCA / Mini-Cog Bands">
          {([["mmse", "MMSE"], ["moca", "MoCA"], ["mini-cog", "Mini-Cog"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`cogbands-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "mmse" && <label className="flex flex-col gap-1 text-secondary"><span>MMSE score 0-30</span><input data-testid="cogbands-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "moca" && <label className="flex flex-col gap-1 text-secondary"><span>MoCA score 0-30</span><input data-testid="cogbands-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "mini-cog" && <label className="flex flex-col gap-1 text-secondary"><span>Mini-Cog score 0-5</span><input data-testid="cogbands-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="cogbands-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cogbands-output">
            {tab === "mmse" && r0.ok && <span>Band: {r0.band}</span>}
            {tab === "moca" && r1.ok && <span>Band: {r1.band}</span>}
            {tab === "mini-cog" && r2.ok && <span>Band: {r2.band}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
