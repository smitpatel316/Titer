// ELISA 4PL Back-Calculation & Dilution Linearity Dialog (D4-68).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDilutionLinearity, computeElisaBackcalc, parseSignalsText, parseStrictFinite } from "../lib/elisa-4pl-backcalc-calc";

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

export function Elisa4plBackcalcDialog({ open, onClose, onCreateTable }: {
  open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void;
}) {

  const [tab, setTab] = useState<"backcalc" | "linearity">("backcalc");
  const [bottom, setBottom] = useState("0.05");
  const [top, setTop] = useState("2.5");
  const [ec50, setEc50] = useState("100");
  const [hill, setHill] = useState("1.1");
  const [dilution, setDilution] = useState("10");
  const [signals, setSignals] = useState("0.4, 0.9, 1.6");
  const [expected, setExpected] = useState("100, 50, 25, 12.5");
  const [observed, setObserved] = useState("98, 52, 24, 13.1");
  const backRes = useMemo(() => {
    const vals = [bottom, top, ec50, hill, dilution].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "Curve parameters and dilution are required." };
    const parsed = parseSignalsText(signals);
    if (!parsed.ok) return { ok: false as const, error: parsed.error };
    return computeElisaBackcalc({ bottom: vals[0]!, top: vals[1]!, ec50: vals[2]!, hill: vals[3]!, signals: parsed.values, dilutionFactor: vals[4]! });
  }, [bottom, top, ec50, hill, dilution, signals]);
  const linRes = useMemo(() => {
    const e = parseSignalsText(expected); const o = parseSignalsText(observed);
    if (!e.ok) return { ok: false as const, error: e.error };
    if (!o.ok) return { ok: false as const, error: o.error };
    return computeDilutionLinearity({ expected: e.values, observed: o.values });
  }, [expected, observed]);
  const active = tab === "backcalc" ? backRes : linRes;
  return (
    <Dialog open={open} onClose={onClose} title="ELISA 4PL Back-Calculation & Dilution Linearity" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? (
        <Button variant="accent" data-testid="elisa4pl-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>
      ) : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist">
          {([["backcalc", "Back-calculate"], ["linearity", "Dilution linearity"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`elisa4pl-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>
              {label}
            </button>
          ))}
        </div>
        {tab === "backcalc" && (<>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Bottom asymptote" testId="elisa4pl-bottom" value={bottom} onChange={setBottom} />
            <Field label="Top asymptote" testId="elisa4pl-top" value={top} onChange={setTop} />
            <Field label="EC50" testId="elisa4pl-ec50" value={ec50} onChange={setEc50} />
            <Field label="Hill slope" testId="elisa4pl-hill" value={hill} onChange={setHill} />
            <Field label="Dilution factor" testId="elisa4pl-dilution" value={dilution} onChange={setDilution} />
          </div>
          <label className="flex flex-col gap-1 text-secondary"><span>Sample signals</span>
            <textarea data-testid="elisa4pl-signals" rows={2} value={signals} onChange={(e) => setSignals(e.target.value)} className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" /></label>
        </>)}
        {tab === "linearity" && (<>
          <label className="flex flex-col gap-1 text-secondary"><span>Expected concentrations</span>
            <textarea data-testid="elisa4pl-expected" rows={2} value={expected} onChange={(e) => setExpected(e.target.value)} className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Observed concentrations</span>
            <textarea data-testid="elisa4pl-observed" rows={2} value={observed} onChange={(e) => setObserved(e.target.value)} className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" /></label>
        </>)}
        {!active.ok ? (
          <div role="alert" data-testid="elisa4pl-error" className="rounded bg-control p-2 text-support-red">{active.error}</div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "backcalc" && backRes.ok && (<>
              <div className="rounded bg-control p-2"><div className="text-secondary">First sample (corrected)</div>
                <div data-testid="elisa4pl-first" className="text-regular-strong text-primary">{backRes.samples[0].corrected.toPrecision(4)}</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">Samples</div>
                <div data-testid="elisa4pl-count" className="text-regular-strong text-primary">{backRes.samples.length}</div></div>
            </>)}
            {tab === "linearity" && linRes.ok && (<>
              <div className="rounded bg-control p-2"><div className="text-secondary">Mean recovery</div>
                <div data-testid="elisa4pl-recovery" className="text-regular-strong text-primary">{`${linRes.meanRecoveryPct.toFixed(1)}%`}</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">Slope / R²</div>
                <div data-testid="elisa4pl-slope" className="text-regular-strong text-primary">{`${linRes.slope.toFixed(3)} / ${linRes.rSquared.toFixed(3)}`}</div></div>
            </>)}
          </div>
        )}
      </div>
    </Dialog>
  );
}
