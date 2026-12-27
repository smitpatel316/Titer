// Cluster-Randomized & Stepped-Wedge Trial Power Panel (Roadmap S2-94).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCrtBinary,
  computeCrtContinuous,
  computeSteppedWedgeDeff,
  parseStrictFinite,
} from "../stats/column/cluster-trial-power";

export function ClusterTrialPowerPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"continuous" | "binary" | "stepped">("continuous");

  const [dText, setDText] = useState("0.40");
  const [mText, setMText] = useState("25");
  const [iccText, setIccText] = useState("0.05");
  const [cvText, setCvText] = useState("0");

  const [p1Text, setP1Text] = useState("0.30");
  const [p2Text, setP2Text] = useState("0.45");

  const [kText, setKText] = useState("4");
  const [swMText, setSwMText] = useState("20");
  const [swIccText, setSwIccText] = useState("0");

  const contOut = useMemo(() => {
    const effectSizeD = parseStrictFinite(dText);
    const clusterSizeM = parseStrictFinite(mText);
    const icc = parseStrictFinite(iccText);
    const cv = parseStrictFinite(cvText);
    if (effectSizeD === null || clusterSizeM === null || icc === null || cv === null) {
      return { ok: false as const, error: "All CRT continuous inputs must be valid numbers." };
    }
    return computeCrtContinuous({ effectSizeD, clusterSizeM, icc, cv });
  }, [dText, mText, iccText, cvText]);

  const binOut = useMemo(() => {
    const p1 = parseStrictFinite(p1Text);
    const p2 = parseStrictFinite(p2Text);
    const clusterSizeM = parseStrictFinite(mText);
    const icc = parseStrictFinite(iccText);
    const cv = parseStrictFinite(cvText);
    if (p1 === null || p2 === null || clusterSizeM === null || icc === null || cv === null) {
      return { ok: false as const, error: "All CRT binary inputs must be valid numbers." };
    }
    return computeCrtBinary({ p1, p2, clusterSizeM, icc, cv });
  }, [p1Text, p2Text, mText, iccText, cvText]);

  const swOut = useMemo(() => {
    const stepsK = parseStrictFinite(kText);
    const subjectsPerStepM = parseStrictFinite(swMText);
    const icc = parseStrictFinite(swIccText);
    if (stepsK === null || subjectsPerStepM === null || icc === null) {
      return { ok: false as const, error: "All stepped-wedge inputs must be valid numbers." };
    }
    return computeSteppedWedgeDeff({ stepsK, subjectsPerStepM, icc });
  }, [kText, swMText, swIccText]);

  const activeResult = tab === "continuous" ? contOut : tab === "binary" ? binOut : swOut;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Cluster-Randomized &amp; Stepped-Wedge Trial Power
        </h2>
        <div className="flex gap-1" role="tablist" aria-label="Cluster trial mode">
          {(
            [
              ["continuous", "CRT Continuous"],
              ["binary", "CRT Binary"],
              ["stepped", "Stepped-Wedge"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`ctp-tab-${id}`}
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
      </div>

      {tab === "continuous" && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>Effect d</span>
              <input data-testid="ctp-d-input" value={dText} onChange={(e) => setDText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>Cluster Size m</span>
              <input data-testid="ctp-m-input" value={mText} onChange={(e) => setMText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>ICC (ρ)</span>
              <input data-testid="ctp-icc-input" value={iccText} onChange={(e) => setIccText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>CV</span>
              <input data-testid="ctp-cv-input" value={cvText} onChange={(e) => setCvText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
          </div>
          {!contOut.ok ? (
            <div role="alert" data-testid="ctp-error" className="rounded bg-control p-2 text-support-red">{contOut.error}</div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">DEFF</div>
                <div data-testid="ctp-deff" className="text-regular-strong text-primary">{contOut.deff.toFixed(2)}</div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Clusters / Arm</div>
                <div data-testid="ctp-clusters" className="text-regular-strong text-primary">{String(contOut.clustersPerArm)}</div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Total N</div>
                <div data-testid="ctp-total" className="text-regular-strong text-primary">{String(contOut.totalSubjects)}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "binary" && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>p₁</span>
              <input data-testid="ctp-p1-input" value={p1Text} onChange={(e) => setP1Text(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>p₂</span>
              <input data-testid="ctp-p2-input" value={p2Text} onChange={(e) => setP2Text(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>Cluster Size m</span>
              <input data-testid="ctp-bm-input" value={mText} onChange={(e) => setMText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>ICC (ρ)</span>
              <input data-testid="ctp-bicc-input" value={iccText} onChange={(e) => setIccText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
          </div>
          {!binOut.ok ? (
            <div role="alert" data-testid="ctp-error" className="rounded bg-control p-2 text-support-red">{binOut.error}</div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">DEFF</div>
                <div data-testid="ctp-bdeff" className="text-regular-strong text-primary">{binOut.deff.toFixed(2)}</div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Clusters / Arm</div>
                <div data-testid="ctp-bclusters" className="text-regular-strong text-primary">{String(binOut.clustersPerArm)}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "stepped" && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>Steps (k)</span>
              <input data-testid="ctp-k-input" value={kText} onChange={(e) => setKText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>Subjects / Step (m)</span>
              <input data-testid="ctp-swm-input" value={swMText} onChange={(e) => setSwMText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>ICC (ρ)</span>
              <input data-testid="ctp-swicc-input" value={swIccText} onChange={(e) => setSwIccText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
          </div>
          {!swOut.ok ? (
            <div role="alert" data-testid="ctp-error" className="rounded bg-control p-2 text-support-red">{swOut.error}</div>
          ) : (
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Woertman Stepped-Wedge DEFF</div>
              <div data-testid="ctp-sw-deff" className="text-regular-strong text-primary">{swOut.deffSw.toFixed(4)}</div>
            </div>
          )}
        </div>
      )}

      {activeTable && (
        <div className="flex justify-end">
          <Button variant="accent" data-testid="ctp-insert-btn" onClick={() => onCreateTable?.(activeTable)}>
            Insert Table
          </Button>
        </div>
      )}
    </section>
  );
}
