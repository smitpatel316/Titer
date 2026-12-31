import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePretoAltGate, computePretoCourseTabs, computePretoRegimen, parseStrictFinite } from "../lib/pretomanid-pk-dosing-calc";
type Tab = "preto-regimen" | "preto-course-tabs" | "preto-alt-gate";
export function PretomanidPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("preto-regimen");
  const [reg, setReg] = useState<"bpal" | "bpalm">("bpal"); const [wks, setWks] = useState("26"); const [alt, setAlt] = useState("1.5"); const [symp, setSymp] = useState(false);
  const rRes = useMemo(() => computePretoRegimen({ regimen: reg }), [reg]);
  const tRes = useMemo(() => { const v = parseStrictFinite(wks); return v === null ? { ok: false as const, error: "Weeks must be finite." } : computePretoCourseTabs({ weeks: v }); }, [wks]);
  const aRes = useMemo(() => { const v = parseStrictFinite(alt); return v === null ? { ok: false as const, error: "ALT/ULN must be finite." } : computePretoAltGate({ altOverUln: v, symptomatic: symp }); }, [alt, symp]);
  const active = tab === "preto-regimen" ? rRes : tab === "preto-course-tabs" ? tRes : aRes;
  return (<Dialog open={open} onClose={onClose} title="Pretomanid PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["preto-regimen", "Regimen"], ["preto-course-tabs", "Tablets"], ["preto-alt-gate", "ALT Gate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`pre-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "preto-regimen" && <select aria-label="Regimen" data-testid="pre-reg" value={reg} onChange={(e) => setReg(e.target.value as "bpal" | "bpalm")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="bpal">BPaL (200 mg qd)</option><option value="bpalm">BPaLM (200 mg qd)</option></select>}
    {tab === "preto-course-tabs" && <input aria-label="Course weeks" data-testid="pre-wks" value={wks} onChange={(e) => setWks(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "preto-alt-gate" && <label className="flex items-center gap-2 text-secondary"><input type="checkbox" data-testid="pre-symp" checked={symp} onChange={(e) => setSymp(e.target.checked)} />Symptomatic (hepatitis symptoms)</label>}{tab === "preto-alt-gate" && <input aria-label="ALT / ULN" data-testid="pre-alt" value={alt} onChange={(e) => setAlt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="pre-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pre-output">{tab === "preto-regimen" && rRes.ok && `Daily=${rRes.dailyMg} mg`}{tab === "preto-course-tabs" && tRes.ok && `Tabs=${tRes.tablets200}`}{tab === "preto-alt-gate" && aRes.ok && aRes.status}</div>{onCreateTable && <Button data-testid="pre-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
