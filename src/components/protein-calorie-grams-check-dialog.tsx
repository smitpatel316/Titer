import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePcgGrams, computePcgPercent, parseStrictFinite } from "../lib/protein-calorie-grams-check-calc";
type Tab = "pcg-grams" | "pcg-percent";
// Batch 223 hub calculator: every input carries a visible label.
export function ProteinCalorieGramsCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("pcg-grams");
  const [totalCaloriesKcal, setTotalCaloriesKcal] = useState("2000");
  const [proteinPercent, setProteinPercent] = useState("20");
  const [proteinGrams, setProteinGrams] = useState("100");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(totalCaloriesKcal); const v1 = parseStrictFinite(proteinPercent); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePcgGrams({ totalCaloriesKcal: v0, proteinPercent: v1 }); }, [totalCaloriesKcal, proteinPercent]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(proteinGrams); const v1 = parseStrictFinite(totalCaloriesKcal); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePcgPercent({ proteinGrams: v0, totalCaloriesKcal: v1 }); }, [proteinGrams, totalCaloriesKcal]);
  const active = tab === "pcg-grams" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Protein Calorie Grams"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["pcg-grams", "Protein (g)"], ["pcg-percent", "Protein (%)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`pcg-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "pcg-grams" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total calories (kcal)<input data-testid="pcg-totalCaloriesKcal" aria-label="Total calories (kcal)" value={totalCaloriesKcal} onChange={(e) => setTotalCaloriesKcal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Protein (%)<input data-testid="pcg-proteinPercent" aria-label="Protein (%)" value={proteinPercent} onChange={(e) => setProteinPercent(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "pcg-percent" && <><label className="flex flex-col gap-1 text-xs text-secondary">Protein (g)<input data-testid="pcg-proteinGrams" aria-label="Protein (g)" value={proteinGrams} onChange={(e) => setProteinGrams(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Total calories (kcal)<input data-testid="pcg-totalCaloriesKcal" aria-label="Total calories (kcal)" value={totalCaloriesKcal} onChange={(e) => setTotalCaloriesKcal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="pcg-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pcg-output">{tab === "pcg-grams" && r0.ok && `Protein (g)=${String(Number(r0.proteinGrams.toPrecision(6)))}`} {tab === "pcg-percent" && r1.ok && `Protein (%)=${String(Number(r1.proteinPercent.toPrecision(15)))}`} </div>{onCreateTable && <Button data-testid="pcg-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
