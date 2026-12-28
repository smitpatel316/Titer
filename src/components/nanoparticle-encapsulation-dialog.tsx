// Nanoparticle Encapsulation Efficiency, Release & Dose Dialog (Roadmap D4-78).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeEncapsulationLoading,
  computeKorsmeyerPeppas,
  computeNanoparticleDose,
  parseReleaseProfileText,
  parseStrictFinite,
} from "../lib/nanoparticle-encapsulation-calc";

const DEFAULT_RELEASE = ["1, 0.12", "2, 0.18", "4, 0.27", "8, 0.40", "12, 0.50", "16, 0.58"].join("\n");

export function NanoparticleEncapsulationDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"ee-dl" | "release" | "dose">("ee-dl");

  const [totalDrug, setTotalDrug] = useState("10");
  const [freeDrug, setFreeDrug] = useState("1.5");
  const [carrier, setCarrier] = useState("76.5");

  const [releaseText, setReleaseText] = useState(DEFAULT_RELEASE);

  const [doseMgKg, setDoseMgKg] = useState("5");
  const [massKg, setMassKg] = useState("0.02");
  const [stockConc, setStockConc] = useState("1");
  const [batchMg, setBatchMg] = useState("8.5");
  const [dlPct, setDlPct] = useState("10");

  const eeRes = useMemo(() => {
    const vals = [totalDrug, freeDrug, carrier].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "Total drug, free drug, and carrier masses are required." };
    }
    const [t, f, c] = vals as number[];
    return computeEncapsulationLoading({ totalDrugMg: t, freeDrugMg: f, carrierMg: c });
  }, [totalDrug, freeDrug, carrier]);

  const relRes = useMemo(() => {
    const parsed = parseReleaseProfileText(releaseText);
    if (!parsed.ok) return parsed;
    return computeKorsmeyerPeppas({ points: parsed.points });
  }, [releaseText]);

  const doseRes = useMemo(() => {
    const vals = [doseMgKg, massKg, stockConc, batchMg, dlPct].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All dosing parameters are required." };
    }
    const [d, m, s, b, dl] = vals as number[];
    return computeNanoparticleDose({
      doseMgKg: d,
      subjectMassKg: m,
      stockConcMgMl: s,
      batchDrugMg: b,
      dlPct: dl,
    });
  }, [doseMgKg, massKg, stockConc, batchMg, dlPct]);

  const activeResult = tab === "ee-dl" ? eeRes : tab === "release" ? relRes : doseRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Nanoparticle Encapsulation, Release & Dosing"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="np-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Nanoparticle calculators">
          {(
            [
              ["ee-dl", "EE% & DL%"],
              ["release", "Korsmeyer–Peppas"],
              ["dose", "In-Vivo Dose"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`np-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "ee-dl" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Total Drug (mg)</span>
              <input data-testid="np-total" value={totalDrug} onChange={(e) => setTotalDrug(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Free Drug (mg)</span>
              <input data-testid="np-free" value={freeDrug} onChange={(e) => setFreeDrug(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Carrier Mass (mg)</span>
              <input data-testid="np-carrier" value={carrier} onChange={(e) => setCarrier(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "release" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Release profile (time h, fraction released 0–1; fits ≤ 0.60)</span>
            <textarea data-testid="np-release" rows={5} value={releaseText} onChange={(e) => setReleaseText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
          </label>
        )}

        {tab === "dose" && (
          <div className="grid grid-cols-5 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Dose (mg/kg)</span>
              <input data-testid="np-dose" value={doseMgKg} onChange={(e) => setDoseMgKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Mass (kg)</span>
              <input value={massKg} onChange={(e) => setMassKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>API Stock (mg/mL)</span>
              <input value={stockConc} onChange={(e) => setStockConc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Batch API (mg)</span>
              <input value={batchMg} onChange={(e) => setBatchMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>DL (%)</span>
              <input value={dlPct} onChange={(e) => setDlPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="np-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "ee-dl" && eeRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">EE%</div>
                  <div data-testid="np-ee" className="text-regular-strong text-primary">
                    {eeRes.eePct.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">DL%</div>
                  <div data-testid="np-dl" className="text-regular-strong text-primary">
                    {eeRes.dlPct.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Encapsulated</div>
                  <div className="text-regular-strong text-primary">
                    {eeRes.encapsulatedMg.toFixed(2)} mg
                  </div>
                </div>
              </>
            )}
            {tab === "release" && relRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Exponent (n)</div>
                  <div data-testid="np-n" className="text-regular-strong text-primary">
                    {relRes.nExponent.toFixed(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Mechanism</div>
                  <div className="text-regular-strong text-primary">
                    {relRes.mechanism}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">t₅₀</div>
                  <div className="text-regular-strong text-primary">
                    {relRes.t50H.toFixed(1)} h
                  </div>
                </div>
              </>
            )}
            {tab === "dose" && doseRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Inj. Volume</div>
                  <div data-testid="np-vol" className="text-regular-strong text-primary">
                    {doseRes.injVolUl.toFixed(0)} µL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Max Doses</div>
                  <div className="text-regular-strong text-primary">
                    {doseRes.maxDosesPerBatch}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Carrier Dose</div>
                  <div className="text-regular-strong text-primary">
                    {doseRes.carrierDoseMgKg.toFixed(1)} mg/kg
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
