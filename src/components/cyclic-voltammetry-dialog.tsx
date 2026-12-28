// Cyclic Voltammetry (Randles-Ševčík, Reversibility & Cottrell) Dialog (Roadmap D4-84).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCottrellDiffusion,
  computeCvReversibility,
  computeRandlesSevcik,
  parseStrictFinite,
} from "../lib/cyclic-voltammetry-calc";

export function CyclicVoltammetryDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"randles-sevcik" | "reversibility" | "cottrell">("randles-sevcik");

  const [ip, setIp] = useState("15.0");
  const [nE, setNE] = useState("1");
  const [area, setArea] = useState("0.0707");
  const [conc, setConc] = useState("1.0");
  const [scan, setScan] = useState("0.1");

  const [epa, setEpa] = useState("250");
  const [epc, setEpc] = useState("191");
  const [ipa, setIpa] = useState("15.0");
  const [ipc, setIpc] = useState("-14.8");

  const [slope, setSlope] = useState("10.0");

  const rsRes = useMemo(() => {
    const vals = [ip, nE, area, conc, scan].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All Randles–Ševčík inputs are required." };
    }
    const [vip, vn, va, vc, vs] = vals as number[];
    return computeRandlesSevcik({ peakCurrentUa: vip, electronsN: vn, areaCm2: va, concMm: vc, scanRateVs: vs });
  }, [ip, nE, area, conc, scan]);

  const revRes = useMemo(() => {
    const vals = [epa, epc, ipa, ipc, nE].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All CV reversibility inputs are required." };
    }
    const [vea, vec, via, vic, vn] = vals as number[];
    return computeCvReversibility({ epaMv: vea, epcMv: vec, ipaUa: via, ipcUa: vic, electronsN: vn });
  }, [epa, epc, ipa, ipc, nE]);

  const cotRes = useMemo(() => {
    const vals = [slope, nE, area, conc].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All Cottrell inputs are required." };
    }
    const [vm, vn, va, vc] = vals as number[];
    return computeCottrellDiffusion({ slopeUaSqrtS: vm, electronsN: vn, areaCm2: va, concMm: vc });
  }, [slope, nE, area, conc]);

  const activeResult = tab === "randles-sevcik" ? rsRes : tab === "reversibility" ? revRes : cotRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Cyclic Voltammetry (Randles–Ševčík, Reversibility & Cottrell)"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="cv-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="CV calculators">
          {(
            [
              ["randles-sevcik", "Randles–Ševčík"],
              ["reversibility", "Reversibility"],
              ["cottrell", "Cottrell"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`cv-tab-${id}`}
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

        {tab === "randles-sevcik" && (
          <div className="grid grid-cols-5 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>ip (µA)</span>
              <input value={ip} onChange={(e) => setIp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Electrons (n)</span>
              <input data-testid="cv-n" value={nE} onChange={(e) => setNE(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Area (cm²)</span>
              <input value={area} onChange={(e) => setArea(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Conc (mM)</span>
              <input value={conc} onChange={(e) => setConc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Scan ν (V/s)</span>
              <input value={scan} onChange={(e) => setScan(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "reversibility" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Epa (mV)</span>
              <input value={epa} onChange={(e) => setEpa(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Epc (mV)</span>
              <input value={epc} onChange={(e) => setEpc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>ipa (µA)</span>
              <input value={ipa} onChange={(e) => setIpa(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>ipc (µA)</span>
              <input value={ipc} onChange={(e) => setIpc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "cottrell" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Slope (µA·s^½)</span>
              <input value={slope} onChange={(e) => setSlope(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Electrons (n)</span>
              <input value={nE} onChange={(e) => setNE(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Area (cm²)</span>
              <input value={area} onChange={(e) => setArea(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Conc (mM)</span>
              <input value={conc} onChange={(e) => setConc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="cv-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "randles-sevcik" && rsRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Diffusion D</div>
                  <div data-testid="cv-d" className="text-regular-strong text-primary">
                    {rsRes.diffusionCm2S.toExponential(2)} cm²/s
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">ip / √ν</div>
                  <div className="text-regular-strong text-primary">
                    {rsRes.ipOverSqrtNu.toFixed(1)}
                  </div>
                </div>
              </>
            )}
            {tab === "reversibility" && revRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">ΔEp</div>
                  <div data-testid="cv-dep" className="text-regular-strong text-primary">
                    {revRes.deltaEpMv.toFixed(0)} mV
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">E₁/₂</div>
                  <div className="text-regular-strong text-primary">
                    {revRes.eHalfMv.toFixed(1)} mV
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Verdict</div>
                  <div data-testid="cv-verdict" className="text-regular-strong text-primary">
                    {revRes.verdict}
                  </div>
                </div>
              </>
            )}
            {tab === "cottrell" && cotRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Cottrell D</div>
                  <div data-testid="cv-cot-d" className="text-regular-strong text-primary">
                    {cotRes.diffusionCm2S.toExponential(2)} cm²/s
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">i(1 s)</div>
                  <div className="text-regular-strong text-primary">
                    {cotRes.currentAt1sUa.toFixed(1)} µA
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
