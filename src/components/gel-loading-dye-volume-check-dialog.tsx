import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGldDye, computeGldSample, parseStrictFinite } from "../lib/gel-loading-dye-volume-check-calc";
type Tab = "gld-dye" | "gld-sample";
// Batch 222 hub calculator: every input carries a visible label.
export function GelLoadingDyeVolumeCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("gld-dye");
  const [sampleVolumeUl, setSamplevolumeul] = useState("25");
  const [dyeFold, setDyefold] = useState("6");
  const [dyeVolumeUl, setDyevolumeul] = useState("5");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(sampleVolumeUl); const v1 = parseStrictFinite(dyeFold); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeGldDye({ sampleVolumeUl: v0, dyeFold: v1 }); }, [sampleVolumeUl, dyeFold]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(dyeVolumeUl); const v1 = parseStrictFinite(dyeFold); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeGldSample({ dyeVolumeUl: v0, dyeFold: v1 }); }, [dyeVolumeUl, dyeFold]);
  const active = tab === "gld-dye" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Gel Loading Dye Volume"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["gld-dye", "Dye volume"], ["gld-sample", "Sample volume"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`gld-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "gld-dye" && <><label className="flex flex-col gap-1 text-xs text-secondary">Sample volume (uL)<input data-testid="gld-sampleVolumeUl" aria-label="Sample volume (uL)" value={sampleVolumeUl} onChange={(e) => setSamplevolumeul(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Dye fold (x, e.g. 6)<input data-testid="gld-dyeFold" aria-label="Dye fold (x, e.g. 6)" value={dyeFold} onChange={(e) => setDyefold(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "gld-sample" && <><label className="flex flex-col gap-1 text-xs text-secondary">Dye volume (uL)<input data-testid="gld-dyeVolumeUl" aria-label="Dye volume (uL)" value={dyeVolumeUl} onChange={(e) => setDyevolumeul(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Dye fold (x, e.g. 6)<input data-testid="gld-dyeFold" aria-label="Dye fold (x, e.g. 6)" value={dyeFold} onChange={(e) => setDyefold(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="gld-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gld-output">{tab === "gld-dye" && r0.ok && `Dye volume (uL)=${String(Number(r0.dyeVolumeUl.toPrecision(6)))}`} {tab === "gld-sample" && r1.ok && `Sample volume (uL)=${String(Number(r1.sampleVolumeUl.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="gld-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
