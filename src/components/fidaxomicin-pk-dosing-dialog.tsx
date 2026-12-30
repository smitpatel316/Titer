import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFidaxoCourseTabs, computeFidaxoFecalMic, computeFidaxoRegimen, parseStrictFinite } from "../lib/fidaxomicin-pk-dosing-calc";
type Tab = "fidaxo-regimen" | "fidaxo-course-tabs" | "fidaxo-fecal-mic";
export function FidaxomicinPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("fidaxo-regimen");
  const [reg, setReg] = useState<"standard" | "extended">("standard"); const [days, setDays] = useState("10"); const [mic, setMic] = useState("0.25");
  const rRes = useMemo(() => computeFidaxoRegimen({ regimen: reg }), [reg]);
  const cRes = useMemo(() => { const v = parseStrictFinite(days); return v === null ? { ok: false as const, error: "Days must be finite." } : computeFidaxoCourseTabs({ days: v }); }, [days]);
  const fRes = useMemo(() => { const v = parseStrictFinite(mic); return v === null ? { ok: false as const, error: "MIC must be finite." } : computeFidaxoFecalMic({ micUgMl: v }); }, [mic]);
  const active = tab === "fidaxo-regimen" ? rRes : tab === "fidaxo-course-tabs" ? cRes : fRes;
  return (<Dialog open={open} onClose={onClose} title="Fidaxomicin PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["fidaxo-regimen", "Regimen"], ["fidaxo-course-tabs", "Tabs"], ["fidaxo-fecal-mic", "Fecal/MIC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`fid-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "fidaxo-regimen" && <select data-testid="fid-reg" value={reg} onChange={(e) => setReg(e.target.value as "standard" | "extended")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="standard">Standard (q12h ×10d)</option><option value="extended">Extended-Pulsed</option></select>}
    {tab === "fidaxo-course-tabs" && <input data-testid="fid-days" value={days} onChange={(e) => setDays(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "fidaxo-fecal-mic" && <input data-testid="fid-mic" value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="fid-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fid-output">{tab === "fidaxo-regimen" && rRes.ok && `Tabs=${rRes.totalTabs}`}{tab === "fidaxo-course-tabs" && cRes.ok && `Tabs=${cRes.totalTabs.toFixed(1)}`}{tab === "fidaxo-fecal-mic" && fRes.ok && `Ratio=${fRes.ratio.toFixed(0)}x`}</div>{onCreateTable && <Button data-testid="fid-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
