import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDelaAlbuminGate, computeDelaCourseTabs, computeDelaRegimen, parseStrictFinite } from "../lib/delamanid-pk-dosing-calc";
type Tab = "dela-regimen" | "dela-course-tabs" | "dela-albumin-gate";
export function DelamanidPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dela-regimen");
  const [band, setBand] = useState<"adult" | "pediatric_30_50kg" | "pediatric_20_30kg" | "pediatric_10_20kg">("adult"); const [wks, setWks] = useState("24"); const [alb, setAlb] = useState("3.5");
  const rRes = useMemo(() => computeDelaRegimen({ band }), [band]);
  const tRes = useMemo(() => { const v = parseStrictFinite(wks); return v === null ? { ok: false as const, error: "Weeks must be finite." } : computeDelaCourseTabs({ weeks: v, band }); }, [wks, band]);
  const aRes = useMemo(() => { const v = parseStrictFinite(alb); return v === null ? { ok: false as const, error: "Albumin must be finite." } : computeDelaAlbuminGate({ albuminGdL: v }); }, [alb]);
  const active = tab === "dela-regimen" ? rRes : tab === "dela-course-tabs" ? tRes : aRes;
  return (<Dialog open={open} onClose={onClose} title="Delamanid PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["dela-regimen", "Regimen"], ["dela-course-tabs", "Tablets"], ["dela-albumin-gate", "Albumin"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`del-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dela-regimen" && <select aria-label="Weight band" data-testid="del-band" value={band} onChange={(e) => setBand(e.target.value as "adult" | "pediatric_30_50kg" | "pediatric_20_30kg" | "pediatric_10_20kg")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="adult">Adult (100 BID)</option><option value="pediatric_30_50kg">30 to &lt;50 kg (50 BID)</option><option value="pediatric_20_30kg">20 to &lt;30 kg (50 AM + 25 PM)</option><option value="pediatric_10_20kg">10 to &lt;20 kg (25 BID)</option></select>}
    {tab === "dela-course-tabs" && <select aria-label="Weight band" data-testid="del-band-course" value={band} onChange={(e) => setBand(e.target.value as "adult" | "pediatric_30_50kg" | "pediatric_20_30kg" | "pediatric_10_20kg")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="adult">Adult (100 BID)</option><option value="pediatric_30_50kg">30 to &lt;50 kg (50 BID)</option><option value="pediatric_20_30kg">20 to &lt;30 kg (50 AM + 25 PM)</option><option value="pediatric_10_20kg">10 to &lt;20 kg (25 BID)</option></select>}{tab === "dela-course-tabs" && <input aria-label="Course weeks" data-testid="del-wks" value={wks} onChange={(e) => setWks(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "dela-albumin-gate" && <input aria-label="Albumin (g/dL)" data-testid="del-alb" value={alb} onChange={(e) => setAlb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="del-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="del-output">{tab === "dela-regimen" && rRes.ok && `Daily=${rRes.dailyMg} mg`}{tab === "dela-course-tabs" && tRes.ok && `Tabs=${tRes.tablets50}`}{tab === "dela-albumin-gate" && aRes.ok && aRes.status}</div>{onCreateTable && <Button data-testid="del-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
