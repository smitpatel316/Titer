// Southern/Northern Probe Tm, Specific Activity & SSC Wash Dialog (Roadmap D4-236).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeHybridizationWashSsc,
  computeProbeMeltingTemp,
  computeProbeSpecificActivity,
  parseStrictFinite,
} from "../lib/southern-northern-probe-calc";

type Tab = "probe-melting-temp" | "probe-specific-activity" | "hybridization-wash-ssc";

export function SouthernNorthernProbeDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("probe-melting-temp");
  const [gc, setGc] = useState("50");
  const [len, setLen] = useState("500");
  const [cpm, setCpm] = useState("5e6");
  const [mass, setMass] = useState("25");
  const [ssc, setSsc] = useState("2");
  const [vol, setVol] = useState("100");

  const tmRes = useMemo(() => {
    const g = parseStrictFinite(gc);
    const l = parseStrictFinite(len);
    return g === null || l === null
      ? { ok: false as const, error: "GC% and length must be finite." }
      : computeProbeMeltingTemp({ gcPct: g, lengthBp: l });
  }, [gc, len]);

  const saRes = useMemo(() => {
    const c = parseStrictFinite(cpm);
    const m = parseStrictFinite(mass);
    return c === null || m === null
      ? { ok: false as const, error: "CPM and probe mass must be finite." }
      : computeProbeSpecificActivity({ cpm: c, probeMassNg: m });
  }, [cpm, mass]);

  const washRes = useMemo(() => {
    const s = parseStrictFinite(ssc);
    const v = parseStrictFinite(vol);
    return s === null || v === null
      ? { ok: false as const, error: "SSC× and volume must be finite." }
      : computeHybridizationWashSsc({ targetSscX: s, totalVolMl: v });
  }, [ssc, vol]);

  const active = tab === "probe-melting-temp" ? tmRes : tab === "probe-specific-activity" ? saRes : washRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Southern/Northern Blot Probe & Wash"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="snp-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Blot probe modes">
          {(
            [
              ["probe-melting-temp", "Probe Tm"],
              ["probe-specific-activity", "Specific Activity"],
              ["hybridization-wash-ssc", "SSC Wash"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`snp-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "probe-melting-temp" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>GC (%)</span>
              <input data-testid="snp-gc" value={gc} onChange={(e) => setGc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Probe Length (bp)</span>
              <input value={len} onChange={(e) => setLen(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "probe-specific-activity" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Incorporated CPM</span>
              <input value={cpm} onChange={(e) => setCpm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Probe Mass (ng)</span>
              <input value={mass} onChange={(e) => setMass(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "hybridization-wash-ssc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target SSC (×)</span>
              <input value={ssc} onChange={(e) => setSsc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Total Volume (mL)</span>
              <input value={vol} onChange={(e) => setVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="snp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="snp-output">
            {tab === "probe-melting-temp" && tmRes.ok && <span>Tm={tmRes.tmC.toFixed(1)} °C</span>}
            {tab === "probe-specific-activity" && saRes.ok && <span>SA={saRes.dpmPerUg.toExponential(1)}</span>}
            {tab === "hybridization-wash-ssc" && washRes.ok && <span>20×SSC={washRes.ssc20xMl.toFixed(1)} mL</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
