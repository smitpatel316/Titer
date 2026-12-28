// Ion-Exchange Chromatography (IEX) Dialog (Roadmap D4-118).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDbcLoadSizing, computeIexResinPh, computeSaltGradientCv, parseStrictFinite } from "../lib/chromatography-ion-exchange-calc";

export function ChromatographyIonExchangeDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"iex-resin-ph" | "salt-gradient-cv" | "dbc-load-sizing">("iex-resin-ph");
  const [pi, setPi] = useState("6.0");
  const [ph, setPh] = useState("8.0");
  const [cv, setCv] = useState("5");
  const [mass, setMass] = useState("100");

  const phRes = useMemo(() => {
    const a = parseStrictFinite(pi); const b = parseStrictFinite(ph);
    return a === null || b === null ? { ok: false as const, error: "pI and pH must be finite." } : computeIexResinPh({ proteinPi: a, bufferPh: b });
  }, [pi, ph]);
  const sgRes = useMemo(() => {
    const c = parseStrictFinite(cv);
    return c === null ? { ok: false as const, error: "CV must be finite." } : computeSaltGradientCv({ columnVolMl: c, gradientCv: 20, flowRateMlMin: 5, startSaltMm: 0, endSaltMm: 500 });
  }, [cv]);
  const dbcRes = useMemo(() => {
    const m = parseStrictFinite(mass); const c = parseStrictFinite(cv);
    return m === null || c === null ? { ok: false as const, error: "Mass and CV must be finite." } : computeDbcLoadSizing({ proteinMassMg: m, dbcMgMl: 40, columnVolMl: c });
  }, [mass, cv]);

  const active = tab === "iex-resin-ph" ? phRes : tab === "salt-gradient-cv" ? sgRes : dbcRes;

  return (
    <Dialog open={open} onClose={onClose} title="Ion-Exchange Chromatography (IEX) Planner" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="iex-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="IEX calculators">
          {([["iex-resin-ph", "Resin & pH"], ["salt-gradient-cv", "Salt Gradient"], ["dbc-load-sizing", "DBC Load"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`iex-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "iex-resin-ph" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Protein pI</span><input data-testid="iex-pi" value={pi} onChange={(e) => setPi(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Buffer pH</span><input value={ph} onChange={(e) => setPh(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "salt-gradient-cv" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Column volume (mL)</span><input value={cv} onChange={(e) => setCv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "dbc-load-sizing" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Protein mass (mg)</span><input value={mass} onChange={(e) => setMass(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Column CV (mL)</span><input value={cv} onChange={(e) => setCv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="iex-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="iex-output">
            {tab === "iex-resin-ph" && phRes.ok && <span>{phRes.recommendedResin}</span>}
            {tab === "salt-gradient-cv" && sgRes.ok && <span>Vol: {sgRes.gradientVolMl.toFixed(0)} mL | {sgRes.durationMin.toFixed(0)} min</span>}
            {tab === "dbc-load-sizing" && dbcRes.ok && <span>Min CV: {dbcRes.minColumnVolMl.toFixed(2)} mL | Cycles: {dbcRes.cyclesNeeded}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
