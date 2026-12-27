// Buffer Ionic Strength, Debye Length, Henderson-Hasselbalch & Tris pKa(T) Dialog (Roadmap D4-63).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeHendersonHasselbalch,
  computeIonicStrength,
  computeTrisTemperature,
  parseIonText,
  parseStrictFinite,
} from "../lib/buffer-ionic-strength-calc";

function Field({ label, testId, value, onChange }: {
  label: string; testId: string; value: string; onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-secondary">
      <span>{label}</span>
      <input data-testid={testId} value={value} onChange={(e) => onChange(e.target.value)}
        className="rounded border border-separator bg-control px-2 py-1 text-primary" />
    </label>
  );
}

const DEFAULT_IONS = ["Na+, 150, 1", "Cl-, 150, -1", "Mg2+, 2, 2", "SO4--, 2, -2"].join("\n");

export function BufferIonicStrengthDialog({ open, onClose, onCreateTable }: {
  open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"ionic" | "hh" | "tris">("ionic");
  const [ionsText, setIonsText] = useState(DEFAULT_IONS);
  const [tempC, setTempC] = useState("25");
  const [pKa, setPKa] = useState("7.2");
  const [pH, setPH] = useState("7.4");
  const [totalMm, setTotalMm] = useState("50");
  const [trisPh, setTrisPh] = useState("8.0");
  const [trisSet, setTrisSet] = useState("25");
  const [trisUse, setTrisUse] = useState("4");

  const ionicRes = useMemo(() => {
    const t = parseStrictFinite(tempC);
    if (t === null) return { ok: false as const, error: "Temperature must be a finite number." };
    const parsed = parseIonText(ionsText);
    if (!parsed.ok) return parsed;
    return computeIonicStrength(parsed.ions, t);
  }, [ionsText, tempC]);
  const hhRes = useMemo(() => {
    const [a, b, c] = [pKa, pH, totalMm].map(parseStrictFinite);
    if ([a, b, c].some((v) => v === null))
      return { ok: false as const, error: "pKa, pH and total concentration are required." };
    return computeHendersonHasselbalch({ pKa: a!, pH: b!, totalMm: c! });
  }, [pKa, pH, totalMm]);
  const trisRes = useMemo(() => {
    const [a, b, c] = [trisPh, trisSet, trisUse].map(parseStrictFinite);
    if ([a, b, c].some((v) => v === null))
      return { ok: false as const, error: "Set pH and both temperatures are required." };
    return computeTrisTemperature({ pHSet: a!, tempSetC: b!, tempUseC: c! });
  }, [trisPh, trisSet, trisUse]);

  const active = tab === "ionic" ? ionicRes : tab === "hh" ? hhRes : trisRes;
  return (
    <Dialog open={open} onClose={onClose} title="Buffer Ionic Strength, Debye Length & Tris pKa(T)" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? (
        <Button variant="accent" data-testid="buf-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>
      ) : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Buffer calculators">
          {([["ionic", "Ionic Strength / Debye"], ["hh", "Henderson–Hasselbalch"], ["tris", "Tris pKa(T)"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`buf-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>
              {label}
            </button>
          ))}
        </div>
        {tab === "ionic" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="col-span-2 flex flex-col gap-1 text-secondary">
              <span>Ions (name, mM, charge per line)</span>
              <textarea data-testid="buf-ions-input" rows={4} value={ionsText} onChange={(e) => setIonsText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" />
            </label>
            <Field label="Temperature (°C)" testId="buf-temp" value={tempC} onChange={setTempC} />
          </div>
        )}
        {tab === "hh" && (
          <div className="grid grid-cols-3 gap-2">
            <Field label="pKa" testId="buf-pka" value={pKa} onChange={setPKa} />
            <Field label="pH" testId="buf-ph" value={pH} onChange={setPH} />
            <Field label="Total buffer (mM)" testId="buf-total-mm" value={totalMm} onChange={setTotalMm} />
          </div>
        )}
        {tab === "tris" && (
          <div className="grid grid-cols-3 gap-2">
            <Field label="pH set to" testId="buf-tris-ph" value={trisPh} onChange={setTrisPh} />
            <Field label="Set at (°C)" testId="buf-tris-set" value={trisSet} onChange={setTrisSet} />
            <Field label="Used at (°C)" testId="buf-tris-use" value={trisUse} onChange={setTrisUse} />
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="buf-error" className="rounded bg-control p-2 text-support-red">{active.error}</div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "ionic" && ionicRes.ok && (<>
              <div className="rounded bg-control p-2"><div className="text-secondary">Ionic strength</div>
                <div data-testid="buf-ionic-mm" className="text-regular-strong text-primary">{ionicRes.ionicStrengthMm.toFixed(1)} mM</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">Debye length</div>
                <div data-testid="buf-debye" className="text-regular-strong text-primary">{ionicRes.debyeLengthNm.toFixed(3)} nm</div></div>
            </>)}
            {tab === "hh" && hhRes.ok && (<>
              <div className="rounded bg-control p-2"><div className="text-secondary">[A⁻]/[HA]</div>
                <div data-testid="buf-ratio" className="text-regular-strong text-primary">{hhRes.ratioBaseToAcid.toFixed(3)}</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">Acid / Base</div>
                <div data-testid="buf-acid-base" className="text-regular-strong text-primary">{hhRes.acidMm.toFixed(2)} / {hhRes.baseMm.toFixed(2)} mM</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">Buffer capacity</div>
                <div data-testid="buf-capacity" className="text-regular-strong text-primary">{hhRes.bufferCapacityMmPerPh.toFixed(2)} mM/pH</div></div>
            </>)}
            {tab === "tris" && trisRes.ok && (<>
              <div className="rounded bg-control p-2"><div className="text-secondary">pKa at use temp</div>
                <div data-testid="buf-tris-pka" className="text-regular-strong text-primary">{trisRes.pKaAtTemp.toFixed(3)}</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">Actual pH at use temp</div>
                <div data-testid="buf-tris-actual-ph" className="text-regular-strong text-primary">{trisRes.pHAtTemp.toFixed(3)}</div></div>
            </>)}
          </div>
        )}
      </div>
    </Dialog>
  );
}
