import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDftDegrees, computeDftSecond, parseStrictFinite } from "../lib/degrees-freedom-two-sample-check-calc";
type Tab = "dft-degrees" | "dft-second-sample";
// Batch 224 hub calculator: every input carries a visible label.
export function DegreesFreedomTwoSampleCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dft-degrees");
  const [firstSampleSize, setFirstSampleSize] = useState("12");
  const [secondSampleSize, setSecondSampleSize] = useState("14");
  const [degreesOfFreedom, setDegreesOfFreedom] = useState("24");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(firstSampleSize); const v1 = parseStrictFinite(secondSampleSize); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeDftDegrees({ firstSampleSize: v0, secondSampleSize: v1 }); }, [firstSampleSize, secondSampleSize]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(degreesOfFreedom); const v1 = parseStrictFinite(firstSampleSize); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeDftSecond({ degreesOfFreedom: v0, firstSampleSize: v1 }); }, [degreesOfFreedom, firstSampleSize]);
  const active = tab === "dft-degrees" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Degrees of Freedom (Two Sample)"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["dft-degrees", "Degrees of freedom"], ["dft-second-sample", "Second sample size"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dft-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dft-degrees" && <><label className="flex flex-col gap-1 text-xs text-secondary">First sample size<input data-testid="dft-firstSampleSize" aria-label="First sample size" value={firstSampleSize} onChange={(e) => setFirstSampleSize(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Second sample size<input data-testid="dft-secondSampleSize" aria-label="Second sample size" value={secondSampleSize} onChange={(e) => setSecondSampleSize(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "dft-second-sample" && <><label className="flex flex-col gap-1 text-xs text-secondary">Degrees of freedom<input data-testid="dft-degreesOfFreedom" aria-label="Degrees of freedom" value={degreesOfFreedom} onChange={(e) => setDegreesOfFreedom(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">First sample size<input data-testid="dft-firstSampleSize" aria-label="First sample size" value={firstSampleSize} onChange={(e) => setFirstSampleSize(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="dft-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dft-output">{tab === "dft-degrees" && r0.ok && `Degrees of freedom=${String(Number(r0.degreesOfFreedom.toPrecision(6)))}`} {tab === "dft-second-sample" && r1.ok && `Second sample size=${String(Number(r1.secondSampleSize.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="dft-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
