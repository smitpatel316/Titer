// Michaelis-Menten & Cheng-Prusoff Dialog (Roadmap D4-67).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeChengPrusoff, computeMichaelisMenten, parseStrictFinite } from "../lib/michaelis-menten-ki-calc";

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

export function MichaelisMentenKiDialog({ open, onClose, onCreateTable }: {
  open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"mm" | "ki">("mm");
  const [vmax, setVmax] = useState("100");
  const [km, setKm] = useState("50");
  const [substrate, setSubstrate] = useState("50");
  const [ic50, setIc50] = useState("200");
  const [inhibitor, setInhibitor] = useState("");
  const mmRes = useMemo(() => {
    const [a, b, c] = [vmax, km, substrate].map(parseStrictFinite);
    if ([a, b, c].some((v) => v === null)) return { ok: false as const, error: "Vmax, Km and [S] are required." };
    return computeMichaelisMenten({ vmax: a!, km: b!, substrate: c! });
  }, [vmax, km, substrate]);
  const kiRes = useMemo(() => {
    const [a, b, c] = [ic50, substrate, km].map(parseStrictFinite);
    const inh = inhibitor.trim() === "" ? undefined : parseStrictFinite(inhibitor);
    if ([a, b, c].some((v) => v === null) || (inhibitor.trim() !== "" && inh === null))
      return { ok: false as const, error: "IC50, [S] and Km are required; [I] is optional." };
    return computeChengPrusoff({ ic50: a!, substrate: b!, km: c!, inhibitor: inh ?? undefined });
  }, [ic50, substrate, km, inhibitor]);
  const active = tab === "mm" ? mmRes : kiRes;
  return (
    <Dialog open={open} onClose={onClose} title="Michaelis–Menten & Ki/IC50 (Cheng–Prusoff)" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? (
        <Button variant="accent" data-testid="mmki-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>
      ) : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist">
          {([["mm", "Michaelis\u2013Menten"], ["ki", "IC50 \u2192 Ki"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`mmki-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {tab === "mm" && <Field label="Vmax" testId="mmki-vmax" value={vmax} onChange={setVmax} />}
          {tab === "ki" && <Field label="IC50" testId="mmki-ic50" value={ic50} onChange={setIc50} />}
          <Field label="Km" testId="mmki-km" value={km} onChange={setKm} />
          <Field label="[S]" testId="mmki-substrate" value={substrate} onChange={setSubstrate} />
          {tab === "ki" && <Field label="[I] (optional, for apparent Km)" testId="mmki-inhibitor" value={inhibitor} onChange={setInhibitor} />}
        </div>
        {!active.ok ? (
          <div role="alert" data-testid="mmki-error" className="rounded bg-control p-2 text-support-red">{active.error}</div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "mm" && mmRes.ok && (<>
              <div className="rounded bg-control p-2"><div className="text-secondary">Velocity v</div>
                <div data-testid="mmki-velocity" className="text-regular-strong text-primary">{mmRes.velocity.toPrecision(4)}</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">Fraction of Vmax</div>
                <div data-testid="mmki-frac" className="text-regular-strong text-primary">{mmRes.fractionVmax.toFixed(3)}</div></div>
            </>)}
            {tab === "ki" && kiRes.ok && (<>
              <div className="rounded bg-control p-2"><div className="text-secondary">Ki (competitive)</div>
                <div data-testid="mmki-ki" className="text-regular-strong text-primary">{kiRes.ki.toPrecision(4)}</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">Shift factor</div>
                <div data-testid="mmki-shift" className="text-regular-strong text-primary">{`${kiRes.shiftFactor.toFixed(2)}×`}</div></div>
              {kiRes.apparentKm !== null && (
                <div className="rounded bg-control p-2"><div className="text-secondary">Apparent Km with [I]</div>
                  <div data-testid="mmki-appkm" className="text-regular-strong text-primary">{kiRes.apparentKm.toPrecision(4)}</div></div>
              )}
            </>)}
          </div>
        )}
      </div>
    </Dialog>
  );
}
