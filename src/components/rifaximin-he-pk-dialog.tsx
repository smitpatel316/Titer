import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRifaxCourseTabs, computeRifaxFecalMic, computeRifaxRegimen, parseStrictFinite } from "../lib/rifaximin-he-pk-calc";
type Tab = "rifax-regimen" | "rifax-course-tabs" | "rifax-fecal-mic";
export function RifaximinHePkDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("rifax-regimen");
  const [ind, setInd] = useState<"td" | "ibs_d" | "he">("he"); const [days, setDays] = useState("14"); const [mic, setMic] = useState("32");
  const rRes = useMemo(() => computeRifaxRegimen({ indication: ind }), [ind]);
  const tRes = useMemo(() => { const v = parseStrictFinite(days); return v === null ? { ok: false as const, error: "Days must be finite." } : computeRifaxCourseTabs({ indication: ind, days: v }); }, [ind, days]);
  const fRes = useMemo(() => { const v = parseStrictFinite(mic); return v === null ? { ok: false as const, error: "MIC must be finite." } : computeRifaxFecalMic({ micUgMl: v }); }, [mic]);
  const active = tab === "rifax-regimen" ? rRes : tab === "rifax-course-tabs" ? tRes : fRes;
  return (<Dialog open={open} onClose={onClose} title="Rifaximin HE PK"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["rifax-regimen", "Regimen"], ["rifax-course-tabs", "Tablets"], ["rifax-fecal-mic", "Fecal/MIC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`rif-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "rifax-regimen" && <select data-testid="rif-ind" value={ind} onChange={(e) => setInd(e.target.value as "td" | "ibs_d" | "he")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="he">HE (550 BID)</option><option value="ibs_d">IBS-D (550 TID)</option><option value="td">TD (200 TID)</option></select>}
    {tab === "rifax-course-tabs" && <input data-testid="rif-days" value={days} onChange={(e) => setDays(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "rifax-fecal-mic" && <input data-testid="rif-mic" value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="rif-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rif-output">{tab === "rifax-regimen" && rRes.ok && `Daily=${rRes.dailyMg} mg`}{tab === "rifax-course-tabs" && tRes.ok && `Tabs=${tRes.tablets}`}{tab === "rifax-fecal-mic" && fRes.ok && `Ratio=${fRes.ratio.toFixed(1)}x`}</div>{onCreateTable && <Button data-testid="rif-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
