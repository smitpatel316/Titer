import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeOmadaCourseTabs, computeOmadaFastingGate, computeOmadaRegimen, parseStrictFinite } from "../lib/omadacycline-pk-dosing-calc";
type Tab = "omada-regimen" | "omada-course-tabs" | "omada-fasting-gate";
export function OmadacyclinePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("omada-regimen");
  const [reg, setReg] = useState<"absssi_iv_po" | "absssi_po_only" | "cabp_iv_po">("absssi_po_only"); const [days, setDays] = useState("7"); const [pre, setPre] = useState("4"); const [post, setPost] = useState("2");
  const rRes = useMemo(() => computeOmadaRegimen({ regimen: reg }), [reg]);
  const tRes = useMemo(() => { const v = parseStrictFinite(days); return v === null ? { ok: false as const, error: "Days must be finite." } : computeOmadaCourseTabs({ totalDays: v, poOnly: reg === "absssi_po_only" }); }, [days, reg]);
  const fRes = useMemo(() => { const v = parseStrictFinite(pre); return v === null ? { ok: false as const, error: "Hours must be finite." } : computeOmadaFastingGate({ hoursFastPre: v, hoursFastPost: parseStrictFinite(post) ?? NaN }); }, [pre, post]);
  const active = tab === "omada-regimen" ? rRes : tab === "omada-course-tabs" ? tRes : fRes;
  return (<Dialog open={open} onClose={onClose} title="Omadacycline PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["omada-regimen", "Regimen"], ["omada-course-tabs", "Tablets"], ["omada-fasting-gate", "Fasting"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`oma-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "omada-regimen" && <select data-testid="oma-reg" value={reg} onChange={(e) => setReg(e.target.value as "absssi_iv_po" | "absssi_po_only" | "cabp_iv_po")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="absssi_po_only">ABSSSI PO-only</option><option value="absssi_iv_po">ABSSSI IV→PO</option><option value="cabp_iv_po">CABP IV→PO</option></select>}
    {tab === "omada-course-tabs" && <select data-testid="oma-reg-course" value={reg} onChange={(e) => setReg(e.target.value as "absssi_iv_po" | "absssi_po_only" | "cabp_iv_po")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="absssi_po_only">ABSSSI PO-only</option><option value="absssi_iv_po">ABSSSI IV to PO</option><option value="cabp_iv_po">CABP IV to PO</option></select>}{tab === "omada-course-tabs" && <input data-testid="oma-days" value={days} onChange={(e) => setDays(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "omada-fasting-gate" && <input data-testid="oma-post" value={post} onChange={(e) => setPost(e.target.value)} placeholder="Hours fasted after dose" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "omada-fasting-gate" && <input data-testid="oma-pre" value={pre} onChange={(e) => setPre(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="oma-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="oma-output">{tab === "omada-regimen" && rRes.ok && `Load=${rRes.loadMg} mg`}{tab === "omada-course-tabs" && tRes.ok && `Tabs=${tRes.tablets150}`}{tab === "omada-fasting-gate" && fRes.ok && fRes.status}</div>{onCreateTable && <Button data-testid="oma-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
