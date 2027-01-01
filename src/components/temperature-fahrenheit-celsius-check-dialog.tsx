import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTfcCelsius, computeTfcFahrenheit, parseStrictFinite } from "../lib/temperature-fahrenheit-celsius-check-calc";
type Tab = "tfc-celsius" | "tfc-fahrenheit";
// Batch 222 hub calculator: every input carries a visible label.
export function TemperatureFahrenheitCelsiusCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("tfc-celsius");
  const [fahrenheit, setFahrenheit] = useState("98.6");
  const [celsius, setCelsius] = useState("37");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(fahrenheit); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeTfcCelsius({ fahrenheit: v0 }); }, [fahrenheit]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(celsius); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeTfcFahrenheit({ celsius: v0 }); }, [celsius]);
  const active = tab === "tfc-celsius" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Temperature Fahrenheit / Celsius"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["tfc-celsius", "To Celsius"], ["tfc-fahrenheit", "To Fahrenheit"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`tfc-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "tfc-celsius" && <><label className="flex flex-col gap-1 text-xs text-secondary">Temperature (Fahrenheit)<input data-testid="tfc-fahrenheit" aria-label="Temperature (Fahrenheit)" value={fahrenheit} onChange={(e) => setFahrenheit(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "tfc-fahrenheit" && <><label className="flex flex-col gap-1 text-xs text-secondary">Temperature (Celsius)<input data-testid="tfc-celsius" aria-label="Temperature (Celsius)" value={celsius} onChange={(e) => setCelsius(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="tfc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tfc-output">{tab === "tfc-celsius" && r0.ok && `Temperature (Celsius)=${String(Number(r0.celsius.toPrecision(6)))}`} {tab === "tfc-fahrenheit" && r1.ok && `Temperature (Fahrenheit)=${String(Number(r1.fahrenheit.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="tfc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
