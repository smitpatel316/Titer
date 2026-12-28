// Toxicology TI/CSF, Exposure MoS & hERG Margin Dialog (Roadmap D4-113).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeExposureMos, computeHergSafetyMargin, computeTiCsf, parseStrictFinite } from "../lib/toxicology-margin-ti-calc";

export function ToxicologyMarginTiDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"ti-csf" | "exposure-mos" | "herg-safety-margin">("ti-csf");
  const [td50, setTd50] = useState("100");
  const [ed50, setEd50] = useState("10");
  const [herg, setHerg] = useState("3000");
  const [cmax, setCmax] = useState("500");
  const [fu, setFu] = useState("0.1");

  const tiRes = useMemo(() => {
    const t = parseStrictFinite(td50); const e = parseStrictFinite(ed50);
    return t === null || e === null ? { ok: false as const, error: "TD50 and ED50 must be finite." } : computeTiCsf({ td50: t, ed50: e });
  }, [td50, ed50]);
  const mosRes = useMemo(() => {
    const n = parseStrictFinite(td50); const c = parseStrictFinite(ed50);
    return n === null || c === null ? { ok: false as const, error: "Exposures must be finite." } : computeExposureMos({ noaelCmax: n, clinicalCmax: c, noaelAuc: n * 5, clinicalAuc: c * 5 });
  }, [td50, ed50]);
  const hRes = useMemo(() => {
    const h = parseStrictFinite(herg); const cm = parseStrictFinite(cmax); const f = parseStrictFinite(fu);
    return h === null || cm === null || f === null ? { ok: false as const, error: "All fields must be finite." } : computeHergSafetyMargin({ hergIc50Nm: h, totalCmaxNm: cm, fuPlasma: f });
  }, [herg, cmax, fu]);

  const active = tab === "ti-csf" ? tiRes : tab === "exposure-mos" ? mosRes : hRes;

  return (
    <Dialog open={open} onClose={onClose} title="Toxicology TI/CSF, Exposure MoS & hERG Margin" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="tox-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Toxicology calculators">
          {([["ti-csf", "TI / CSF"], ["exposure-mos", "Exposure MoS"], ["herg-safety-margin", "hERG Margin"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`tox-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab !== "herg-safety-margin" ? (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>{tab === "ti-csf" ? "TD₅₀" : "NOAEL C_max"}</span><input data-testid="tox-td50" value={td50} onChange={(e) => setTd50(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>{tab === "ti-csf" ? "ED₅₀" : "Clinical C_max"}</span><input value={ed50} onChange={(e) => setEd50(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>hERG IC₅₀ (nM)</span><input value={herg} onChange={(e) => setHerg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Total C_max (nM)</span><input value={cmax} onChange={(e) => setCmax(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>fu_plasma</span><input value={fu} onChange={(e) => setFu(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="tox-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tox-output">
            {tab === "ti-csf" && tiRes.ok && <span>TI: {tiRes.therapeuticIndex.toFixed(1)} ({tiRes.windowVerdict})</span>}
            {tab === "exposure-mos" && mosRes.ok && <span>Limiting MoS: {mosRes.limitingMos.toFixed(1)}×</span>}
            {tab === "herg-safety-margin" && hRes.ok && <span>hERG Margin: {hRes.safetyMargin.toFixed(0)}× ({hRes.redfernStatus})</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
