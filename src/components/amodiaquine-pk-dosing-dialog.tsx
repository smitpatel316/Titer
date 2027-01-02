import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAqSafetyGate, computeAqSupply, computeAqWhoBand, parseStrictFinite, type AqBandKey } from "../lib/amodiaquine-pk-dosing-calc";

type Tab = "aq-who-band" | "aq-tablet-supply" | "aq-safety-gate";

export function AmodiaquinePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("aq-who-band");
  const [weightKg, setWeightKg] = useState("60");

  const [patients, setPatients] = useState("25");
  const [band, setBand] = useState<AqBandKey>("36+");
  const [bufferPct, setBufferPct] = useState("10");

  const [proph, setProph] = useState<"no" | "yes">("no");
  const [hivDdi, setHivDdi] = useState<"no" | "yes">("no");
  const [alt, setAlt] = useState("1.0");
  const [anc, setAnc] = useState("2500");

  const bandRes = useMemo(() => {
    const w = parseStrictFinite(weightKg);
    if (w === null) return { ok: false as const, error: "Weight must be a finite number." };
    return computeAqWhoBand({ weightKg: w });
  }, [weightKg]);

  const supRes = useMemo(() => {
    const p = parseStrictFinite(patients); const b = parseStrictFinite(bufferPct);
    if (p === null || b === null) return { ok: false as const, error: "Patient count and buffer must be finite numbers." };
    return computeAqSupply({ patientCount: p, band, bufferPct: b });
  }, [patients, band, bufferPct]);

  const safeRes = useMemo(() => {
    const a = parseStrictFinite(alt); const n = parseStrictFinite(anc);
    if (a === null || n === null) return { ok: false as const, error: "ALT and ANC must be finite numbers." };
    return computeAqSafetyGate({ useForProphylaxis: proph, onEfavirenzOrZidovudine: hivDdi, baselineAltXuln: a, ancPerUl: n });
  }, [proph, hivDdi, alt, anc]);

  const active = tab === "aq-who-band" ? bandRes : tab === "aq-tablet-supply" ? supRes : safeRes;

  return (
    <Dialog open={open} onClose={onClose} title="Artesunate-Amodiaquine (ASAQ) PK">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["aq-who-band", "WHO Band"], ["aq-tablet-supply", "Supply"], ["aq-safety-gate", "Safety Gate"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`aq-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "aq-who-band" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg, &gt;= 4.5)</span><input aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        )}
        {tab === "aq-tablet-supply" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Patient count</span><input aria-label="Patient count" value={patients} onChange={(e) => setPatients(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Weight band</span><select aria-label="Weight band" value={band} onChange={(e) => setBand(e.target.value as AqBandKey)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="4.5-9">4.5 to &lt;9 kg (25/67.5 mg)</option><option value="9-18">9 to &lt;18 kg (50/135 mg)</option><option value="18-36">18 to &lt;36 kg (100/270 mg)</option><option value="36+">&gt;=36 kg (2x 100/270 mg)</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Buffer (%)</span><input aria-label="Buffer (%)" value={bufferPct} onChange={(e) => setBufferPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "aq-safety-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Intended for prophylaxis?</span><select aria-label="Intended for prophylaxis" value={proph} onChange={(e) => setProph(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No (acute treatment)</option><option value="yes">Yes (contraindicated)</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>On efavirenz or zidovudine?</span><select aria-label="On efavirenz or zidovudine" value={hivDdi} onChange={(e) => setHivDdi(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Baseline ALT (x ULN)</span><input aria-label="Baseline ALT (x ULN)" value={alt} onChange={(e) => setAlt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Baseline ANC (/uL)</span><input aria-label="Baseline ANC (/uL)" value={anc} onChange={(e) => setAnc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="aq-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="aq-output">
              {tab === "aq-who-band" && bandRes.ok && `${bandRes.bandLabel} · ${bandRes.dailyArtesunateMg}/${bandRes.dailyAmodiaquineBaseMg}mg/d x 3d · Tabs=${String(bandRes.totalTablets3Days)}`}
              {tab === "aq-tablet-supply" && supRes.ok && `${supRes.tabletStrength} · Total Tabs=${String(supRes.totalTabletsWithBuffer)}`}
              {tab === "aq-safety-gate" && safeRes.ok && `${safeRes.action}`}
            </div>
            {onCreateTable && <Button data-testid="aq-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
