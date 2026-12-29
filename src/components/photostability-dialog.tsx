// Photostability ICH Q1B Exposure Dialog (Roadmap D4-188).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeVisibleExposure, computeUvExposure, computeExposureTime, parseStrictFinite } from "../lib/photostability-ich-q1b-calc";

export function PhotostabilityDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"visible" | "uv" | "time">("visible");
  const [v0, setV0] = useState("600000");
  const [v1, setV1] = useState("200");
  const [v2, setV2] = useState("10000");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Visible exposure (lux-hours) must be a finite number." } : computeVisibleExposure({ luxHours: v });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Near-UV exposure (Wh/m2) must be a finite number." } : computeUvExposure({ wattHoursPerM2: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Illuminance (lux) must be a finite number." } : computeExposureTime({ illuminanceLux: v });
  }, [v2]);
  const active = tab === "visible" ? r0 : tab === "uv" ? r1 : tab === "time" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Photostability ICH Q1B Exposure" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="photoq1b-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Photostability ICH Q1B Exposure">
          {([["visible", "Visible"], ["uv", "Near-UV"], ["time", "Time"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`photoq1b-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "visible" && <label className="flex flex-col gap-1 text-secondary"><span>Visible exposure (lux-hours)</span><input data-testid="photoq1b-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "uv" && <label className="flex flex-col gap-1 text-secondary"><span>Near-UV exposure (Wh/m2)</span><input data-testid="photoq1b-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "time" && <label className="flex flex-col gap-1 text-secondary"><span>Illuminance (lux)</span><input data-testid="photoq1b-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="photoq1b-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="photoq1b-output">
            {tab === "visible" && r0.ok && <span>{r0.pctOfTarget.toPrecision(4)}% of target</span>}
            {tab === "uv" && r1.ok && <span>{r1.pctOfTarget.toPrecision(4)}% of target</span>}
            {tab === "time" && r2.ok && <span>{r2.hours.toPrecision(5)} hours</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
