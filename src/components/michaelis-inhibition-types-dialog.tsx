// Michaelis-Menten Inhibition Types, Dixon Ki & Mixed Velocity Dialog (Roadmap D4-98).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeApparentInhibition,
  computeDixonKi,
  computeMixedVelocity,
  parseStrictFinite,
} from "../lib/michaelis-inhibition-types-calc";

export function MichaelisInhibitionTypesDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"apparent-km-vmax" | "dixon-ki" | "mixed-inhibition">("apparent-km-vmax");
  const [vmax, setVmax] = useState("100");
  const [km, setKm] = useState("20");
  const [inhib, setInhib] = useState("10");
  const [ki, setKi] = useState("5");
  const [alpha, setAlpha] = useState("2");
  const [mech, setMech] = useState<"competitive" | "uncompetitive" | "noncompetitive" | "mixed">("competitive");
  const [sub, setSub] = useState("20");

  const appRes = useMemo(() => {
    const vals = [vmax, km, inhib, ki, alpha].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "All parameters must be finite." };
    const [v, k, i, kiV, a] = vals as number[];
    return computeApparentInhibition({ vmax: v, km: k, inhibitorConc: i, ki: kiV, alphaFactor: a, mechanism: mech });
  }, [vmax, km, inhib, ki, alpha, mech]);

  const dixonRes = useMemo(() => {
    const iVal = parseStrictFinite(inhib);
    if (iVal === null) return { ok: false as const, error: "[I] must be finite." };
    return computeDixonKi({ s1: 10, v1AtZero: 33.33, v1AtI: 14.29, s2: 40, v2AtZero: 66.67, v2AtI: 40, inhibitorConc: iVal });
  }, [inhib]);

  const mixRes = useMemo(() => {
    const vals = [vmax, km, sub, inhib, ki, alpha].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "All parameters must be finite." };
    const [v, k, s, i, kiV, a] = vals as number[];
    return computeMixedVelocity({ vmax: v, km: k, substrateConc: s, inhibitorConc: i, ki: kiV, alphaFactor: a });
  }, [vmax, km, sub, inhib, ki, alpha]);

  const activeResult = tab === "apparent-km-vmax" ? appRes : tab === "dixon-ki" ? dixonRes : mixRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog open={open} onClose={onClose} title="Enzyme Inhibition Types, Dixon Ki & Mixed Velocity" size="wide" dismissLabel="Close"
      footer={onCreateTable && activeTable ? <Button variant="accent" data-testid="inh-insert-btn" onClick={() => onCreateTable(activeTable)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Inhibition calculators">
          {([["apparent-km-vmax", "Apparent Km/Vmax"], ["dixon-ki", "Dixon Ki"], ["mixed-inhibition", "Mixed Velocity"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`inh-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>

        <div className="grid grid-cols-4 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>Vmax</span><input value={vmax} onChange={(e) => setVmax(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Km</span><input value={km} onChange={(e) => setKm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>[I]</span><input data-testid="inh-conc" value={inhib} onChange={(e) => setInhib(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>Ki</span><input value={ki} onChange={(e) => setKi(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        </div>
        {tab === "apparent-km-vmax" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Mechanism</span>
              <select value={mech} onChange={(e) => setMech(e.target.value as typeof mech)} className="rounded border border-separator bg-control px-2 py-1 text-primary">
                <option value="competitive">Competitive</option><option value="uncompetitive">Uncompetitive</option>
                <option value="noncompetitive">Noncompetitive</option><option value="mixed">Mixed</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-secondary"><span>α factor (mixed)</span><input value={alpha} onChange={(e) => setAlpha(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "mixed-inhibition" && (
          <label className="flex max-w-[160px] flex-col gap-1 text-secondary"><span>[S]</span><input value={sub} onChange={(e) => setSub(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="inh-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{activeResult.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="inh-output">
            {tab === "apparent-km-vmax" && appRes.ok && <span>Km_app: {appRes.kmApp.toFixed(1)} | Vmax_app: {appRes.vmaxApp.toFixed(1)}</span>}
            {tab === "dixon-ki" && dixonRes.ok && <span>Ki: {dixonRes.ki.toFixed(2)}</span>}
            {tab === "mixed-inhibition" && mixRes.ok && <span>Inhibition: {mixRes.pctInhibition.toFixed(1)}%</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
