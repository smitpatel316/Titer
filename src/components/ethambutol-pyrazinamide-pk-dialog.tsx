import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeEmbC2hrCheck, computeEmbPzaWeightDose, computePzaC2hrCheck, parseStrictFinite } from "../lib/ethambutol-pyrazinamide-pk-calc";

type Tab = "emb-c2hr-check" | "pza-c2hr-check" | "emb-pza-weight-dose";

export function EthambutolPyrazinamidePkDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("emb-c2hr-check");
  const [emb, setEmb] = useState("4"); const [pza, setPza] = useState("35"); const [wt, setWt] = useState("65"); const [crcl, setCrcl] = useState("80");
  const eRes = useMemo(() => { const v = parseStrictFinite(emb), c = parseStrictFinite(crcl); return v === null || c === null ? { ok: false as const, error: "EMB level and CrCl must be finite." } : computeEmbC2hrCheck({ c2hrMgL: v, crclMlMin: c }); }, [emb, crcl]);
  const pRes = useMemo(() => { const v = parseStrictFinite(pza); return v === null ? { ok: false as const, error: "PZA must be finite." } : computePzaC2hrCheck({ c2hrMgL: v }); }, [pza]);
  const wRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeEmbPzaWeightDose({ weightKg: v }); }, [wt]);
  const active = tab === "emb-c2hr-check" ? eRes : tab === "pza-c2hr-check" ? pRes : wRes;
  return (
    <Dialog open={open} onClose={onClose} title="EMB / PZA TB TDM">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">{([["emb-c2hr-check", "EMB C2h"], ["pza-c2hr-check", "PZA C2h"], ["emb-pza-weight-dose", "Weight Band"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ep-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
        {tab === "emb-c2hr-check" && <div className="grid grid-cols-2 gap-2"><input data-testid="ep-emb" value={emb} onChange={(e) => setEmb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="ep-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
        {tab === "pza-c2hr-check" && <input value={pza} onChange={(e) => setPza(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
        {tab === "emb-pza-weight-dose" && <input value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
        {!active.ok ? <div role="alert" data-testid="ep-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (
          <><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep-output">{tab === "emb-c2hr-check" && eRes.ok && eRes.status}{tab === "pza-c2hr-check" && pRes.ok && pRes.status}{tab === "emb-pza-weight-dose" && wRes.ok && `EMB=${wRes.embMg} mg`}</div>{onCreateTable && <Button data-testid="ep-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>
        )}
      </div>
    </Dialog>
  );
}
