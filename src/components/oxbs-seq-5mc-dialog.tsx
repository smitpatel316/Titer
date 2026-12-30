import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeOxbs5hmcSubtract, computeOxbsEfficiencyQc, computeOxbsOxidationMix, parseStrictFinite } from "../lib/oxbs-seq-5mc-calc";
type Tab = "oxbs-oxidation-mix" | "oxbs-5hmc-subtract" | "oxbs-efficiency-qc";
export function OxbsSeq5mcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("oxbs-oxidation-mix");
  const [n, setN] = useState("10"); const [bs, setBs] = useState("0.80"); const [ox, setOx] = useState("0.55"); const [eff, setEff] = useState("94");
  const mRes = useMemo(() => { const v = parseStrictFinite(n); return v === null ? { ok: false as const, error: "Sample count must be finite." } : computeOxbsOxidationMix({ nSamples: v }); }, [n]);
  const sRes = useMemo(() => { const a = parseStrictFinite(bs), b = parseStrictFinite(ox); return a === null || b === null ? { ok: false as const, error: "Betas must be finite." } : computeOxbs5hmcSubtract({ bsBeta: a, oxbsBeta: b }); }, [bs, ox]);
  const eRes = useMemo(() => { const v = parseStrictFinite(eff); return v === null ? { ok: false as const, error: "Efficiency must be finite." } : computeOxbsEfficiencyQc({ spike5hmcConvertedPct: v }); }, [eff]);
  const active = tab === "oxbs-oxidation-mix" ? mRes : tab === "oxbs-5hmc-subtract" ? sRes : eRes;
  return (<Dialog open={open} onClose={onClose} title="oxBS-seq 5mC / 5hmC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["oxbs-oxidation-mix", "Ox Mix"], ["oxbs-5hmc-subtract", "5hmC"], ["oxbs-efficiency-qc", "Eff QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`oxbs-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "oxbs-oxidation-mix" && <input data-testid="oxbs-n" value={n} onChange={(e) => setN(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "oxbs-5hmc-subtract" && <div className="grid grid-cols-2 gap-2"><input value={bs} onChange={(e) => setBs(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={ox} onChange={(e) => setOx(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
    {tab === "oxbs-efficiency-qc" && <input data-testid="oxbs-eff" value={eff} onChange={(e) => setEff(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="oxbs-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="oxbs-output">{tab === "oxbs-oxidation-mix" && mRes.ok && `KRuO4=${mRes.oxidantUl.toFixed(1)} µL`}{tab === "oxbs-5hmc-subtract" && sRes.ok && `5hmC=${(sRes.delta5hmc * 100).toFixed(1)}%`}{tab === "oxbs-efficiency-qc" && eRes.ok && `QC=${eRes.pass ? "PASS" : "FAIL"}`}</div>{onCreateTable && <Button data-testid="oxbs-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
