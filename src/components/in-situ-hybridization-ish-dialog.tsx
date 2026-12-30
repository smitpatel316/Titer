// ISH / FISH Probe Dilution, Formamide Tm & SNR Dialog (Roadmap D4-262).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeIshFormamideTm,
  computeIshProbeDilution,
  computeIshSnr,
  parseStrictFinite,
} from "../lib/in-situ-hybridization-ish-calc";

type Tab = "ish-probe-dilution" | "ish-formamide-tm" | "ish-snr-calc";

export function InSituHybridizationIshDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("ish-probe-dilution");
  const [stockNm, setStockNm] = useState("1000");
  const [targetNm, setTargetNm] = useState("50");
  const [volUl, setVolUl] = useState("200");
  const [baseTm, setBaseTm] = useState("82");
  const [formamide, setFormamide] = useState("50");
  const [signal, setSignal] = useState("850");
  const [bgMean, setBgMean] = useState("50");
  const [bgSd, setBgSd] = useState("20");

  const dilRes = useMemo(() => {
    const s = parseStrictFinite(stockNm);
    const t = parseStrictFinite(targetNm);
    const v = parseStrictFinite(volUl);
    return s === null || t === null || v === null
      ? { ok: false as const, error: "Concentrations and volume must be finite." }
      : computeIshProbeDilution({ stockNm: s, targetNm: t, finalVolUl: v });
  }, [stockNm, targetNm, volUl]);

  const tmRes = useMemo(() => {
    const b = parseStrictFinite(baseTm);
    const f = parseStrictFinite(formamide);
    return b === null || f === null
      ? { ok: false as const, error: "Tm and formamide % must be finite." }
      : computeIshFormamideTm({ baseTmC: b, formamidePct: f });
  }, [baseTm, formamide]);

  const snrRes = useMemo(() => {
    const sg = parseStrictFinite(signal);
    const bm = parseStrictFinite(bgMean);
    const bs = parseStrictFinite(bgSd);
    return sg === null || bm === null || bs === null
      ? { ok: false as const, error: "Intensities must be finite." }
      : computeIshSnr({ signalIntensity: sg, backgroundMean: bm, backgroundSd: bs });
  }, [signal, bgMean, bgSd]);

  const active = tab === "ish-probe-dilution" ? dilRes : tab === "ish-formamide-tm" ? tmRes : snrRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="ISH / FISH Probe & Stringency"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="ish-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="ISH modes">
          {(
            [
              ["ish-probe-dilution", "Probe Mix"],
              ["ish-formamide-tm", "Formamide Tm"],
              ["ish-snr-calc", "Signal / Noise"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`ish-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "ish-probe-dilution" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Stock (nM)</span>
              <input value={stockNm} onChange={(e) => setStockNm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target (nM)</span>
              <input data-testid="ish-target" value={targetNm} onChange={(e) => setTargetNm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Volume (µL)</span>
              <input value={volUl} onChange={(e) => setVolUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "ish-formamide-tm" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Base Tm (°C)</span>
              <input value={baseTm} onChange={(e) => setBaseTm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Formamide (%)</span>
              <input value={formamide} onChange={(e) => setFormamide(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "ish-snr-calc" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Signal</span>
              <input value={signal} onChange={(e) => setSignal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>BG Mean</span>
              <input value={bgMean} onChange={(e) => setBgMean(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>BG SD</span>
              <input value={bgSd} onChange={(e) => setBgSd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="ish-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ish-output">
            {tab === "ish-probe-dilution" && dilRes.ok && <span>Probe={dilRes.probeVolUl.toFixed(1)} µL</span>}
            {tab === "ish-formamide-tm" && tmRes.ok && <span>Tm={tmRes.effectiveTmC.toFixed(1)} °C</span>}
            {tab === "ish-snr-calc" && snrRes.ok && <span>SNR={snrRes.snr.toFixed(1)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
