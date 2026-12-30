// Linezolid PK/TDM & AUC24/MIC Dialog (Roadmap D4-261).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeLinezolidAucMic,
  computeLinezolidStartDose,
  computeLinezolidTroughAdjust,
  parseStrictFinite,
} from "../lib/linezolid-tdm-pk-calc";

type Tab = "lzd-start-dose" | "lzd-trough-adjust" | "lzd-auc-mic";

export function LinezolidTdmPkDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("lzd-start-dose");
  const [weight, setWeight] = useState("70");
  const [dailyDose, setDailyDose] = useState("1200");
  const [trough, setTrough] = useState("10");
  const [auc24, setAuc24] = useState("240");
  const [mic, setMic] = useState("2");

  const startRes = useMemo(() => {
    const w = parseStrictFinite(weight);
    return w === null
      ? { ok: false as const, error: "Weight must be finite." }
      : computeLinezolidStartDose({ weightKg: w });
  }, [weight]);

  const adjRes = useMemo(() => {
    const d = parseStrictFinite(dailyDose);
    const t = parseStrictFinite(trough);
    return d === null || t === null
      ? { ok: false as const, error: "Dose and trough must be finite." }
      : computeLinezolidTroughAdjust({ currentDailyMg: d, measuredTroughMgL: t });
  }, [dailyDose, trough]);

  const pkpdRes = useMemo(() => {
    const a = parseStrictFinite(auc24);
    const m = parseStrictFinite(mic);
    return a === null || m === null
      ? { ok: false as const, error: "AUC24 and MIC must be finite." }
      : computeLinezolidAucMic({ auc24MgHrL: a, micMgL: m });
  }, [auc24, mic]);

  const active = tab === "lzd-start-dose" ? startRes : tab === "lzd-trough-adjust" ? adjRes : pkpdRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Linezolid PK/TDM & AUC24/MIC"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="lzd-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Linezolid modes">
          {(
            [
              ["lzd-start-dose", "Start Dose"],
              ["lzd-trough-adjust", "Trough Adjust"],
              ["lzd-auc-mic", "AUC/MIC"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`lzd-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "lzd-start-dose" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Weight (kg)</span>
            <input data-testid="lzd-wt" value={weight} onChange={(e) => setWeight(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "lzd-trough-adjust" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Current Daily (mg)</span>
              <input value={dailyDose} onChange={(e) => setDailyDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Measured Trough (mg/L)</span>
              <input value={trough} onChange={(e) => setTrough(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "lzd-auc-mic" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>AUC24 (mg·h/L)</span>
              <input value={auc24} onChange={(e) => setAuc24(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>MIC (mg/L)</span>
              <input value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="lzd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="lzd-output">
            {tab === "lzd-start-dose" && startRes.ok && <span>Dose={startRes.doseMg.toFixed(0)} mg</span>}
            {tab === "lzd-trough-adjust" && adjRes.ok && <span>New={adjRes.newDailyMg.toFixed(0)} mg/d</span>}
            {tab === "lzd-auc-mic" && pkpdRes.ok && <span>Ratio={pkpdRes.aucMicRatio.toFixed(1)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
