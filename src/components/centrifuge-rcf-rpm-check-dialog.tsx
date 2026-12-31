import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCrcRcf, computeCrcRpm, parseStrictFinite } from "../lib/centrifuge-rcf-rpm-check-calc";
type Tab = "crc-rcf" | "crc-rpm";
// Batch 220 hub calculator: every input carries a visible label.
export function CentrifugeRcfRpmCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("crc-rcf");
  const [radiusCm, setRadiusCm] = useState("10");
  const [rpm, setRpm] = useState("3000");
  const [targetRcfG, setTargetRcfG] = useState("1006.2");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(radiusCm); const v1 = parseStrictFinite(rpm); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCrcRcf({ radiusCm: v0, rpm: v1 }); }, [radiusCm, rpm]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(targetRcfG); const v1 = parseStrictFinite(radiusCm); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCrcRpm({ targetRcfG: v0, radiusCm: v1 }); }, [targetRcfG, radiusCm]);
  const active = tab === "crc-rcf" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Centrifuge RCF & RPM"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([[ "crc-rcf", "RCF from RPM"], ["crc-rpm", "RPM from RCF"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`crc-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "crc-rcf" && <><label className="flex flex-col gap-1 text-xs text-secondary">Rotor radius (cm)<input data-testid="crc-radiusCm" aria-label="Rotor radius (cm)" value={radiusCm} onChange={(e) => setRadiusCm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Speed (RPM)<input data-testid="crc-rpm" aria-label="Speed (RPM)" value={rpm} onChange={(e) => setRpm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "crc-rpm" && <><label className="flex flex-col gap-1 text-xs text-secondary">Target RCF (×g)<input data-testid="crc-targetRcfG" aria-label="Target RCF (×g)" value={targetRcfG} onChange={(e) => setTargetRcfG(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Rotor radius (cm)<input data-testid="crc-radiusCm" aria-label="Rotor radius (cm)" value={radiusCm} onChange={(e) => setRadiusCm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="crc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="crc-output">{tab === "crc-rcf" && r0.ok && `RCF (×g)=${Number(r0.rcfG.toPrecision(6))}`} {tab === "crc-rpm" && r1.ok && `Speed (RPM)=${Number(r1.rpm.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="crc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
