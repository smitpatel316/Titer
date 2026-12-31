import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeEthTabCount, computeEthTshLftGate, computeEthWeightDose, parseStrictFinite } from "../lib/ethionamide-pk-dosing-calc";
type Tab = "eth-weight-dose" | "eth-tab-count" | "eth-tsh-lft-gate";
export function EthionamidePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("eth-weight-dose");
  const [wt, setWt] = useState("60"); const [days, setDays] = useState("180"); const [alt, setAlt] = useState("1.0"); const [mgkg, setMgkg] = useState("15"); const [dmg, setDmg] = useState("750"); const [tsh, setTsh] = useState("2.5");
  const wRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeEthWeightDose({ weightKg: v, mgPerKg: parseStrictFinite(mgkg) ?? Number.NaN }); }, [wt, mgkg]);
  const cRes = useMemo(() => { const v = parseStrictFinite(days); return v === null ? { ok: false as const, error: "Days must be finite." } : computeEthTabCount({ days: v, dailyMg: parseStrictFinite(dmg) ?? Number.NaN }); }, [days, dmg]);
  const gRes = useMemo(() => { const v = parseStrictFinite(alt); return v === null ? { ok: false as const, error: "ALT/ULN must be finite." } : computeEthTshLftGate({ altUln: v, tshMiul: parseStrictFinite(tsh) ?? Number.NaN }); }, [alt, tsh]);
  const active = tab === "eth-weight-dose" ? wRes : tab === "eth-tab-count" ? cRes : gRes;
  return (<Dialog open={open} onClose={onClose} title="Ethionamide PK Dosing Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["eth-weight-dose", "Weight Dose"], ["eth-tab-count", "Tablet Count"], ["eth-tsh-lft-gate", "TSH/LFT Gate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`eth-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "eth-weight-dose" && <><input data-testid="eth-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="eth-mgkg" value={mgkg} onChange={(e) => setMgkg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "eth-tab-count" && <><input data-testid="eth-days" value={days} onChange={(e) => setDays(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="eth-dmg" value={dmg} onChange={(e) => setDmg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "eth-tsh-lft-gate" && <><input data-testid="eth-alt" value={alt} onChange={(e) => setAlt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="eth-tsh" value={tsh} onChange={(e) => setTsh(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {!active.ok ? <div role="alert" data-testid="eth-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="eth-output">{tab === "eth-weight-dose" && wRes.ok && `Dose=${wRes.dailyMg.toFixed(0)}mg · Tabs=${wRes.tabs250}`}{tab === "eth-tab-count" && cRes.ok && `TotalTabs=${cRes.totalTabs}`}{tab === "eth-tsh-lft-gate" && gRes.ok && `ALT=${gRes.altUln.toFixed(1)} · ${gRes.status}`}</div>{onCreateTable && <Button data-testid="eth-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
