// Circular Dichroism (CD) Ellipticity & Secondary Structure Dialog (Roadmap D4-57).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCdMre,
  computeCdRatio222To208,
  computeHelixScholtzBaldwin,
  parseStrictFinite,
} from "../lib/cd-ellipticity-calc";

export function CdEllipticityDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"mre" | "helix" | "ratio">("mre");

  const [theta, setTheta] = useState("-22.0");
  const [mw, setMw] = useState("11000");
  const [nRes, setNRes] = useState("100");
  const [conc, setConc] = useState("0.1");
  const [path, setPath] = useState("0.1");

  const [mre222, setMre222] = useState("-19742.5");
  const [nResH, setNResH] = useState("100");
  const [tempC, setTempC] = useState("25");

  const [t222, setT222] = useState("-21.0");
  const [t208, setT208] = useState("-20.0");
  const [htV, setHtV] = useState("420");

  const mreRes = useMemo(() => {
    const vals = [theta, mw, nRes, conc, path].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All MRE inputs are required." };
    }
    const [vt, vmw, vn, vc, vp] = vals as number[];
    return computeCdMre({ thetaMdeg: vt, mwDa: vmw, nResidues: vn, concMgMl: vc, pathCm: vp });
  }, [theta, mw, nRes, conc, path]);

  const helixRes = useMemo(() => {
    const vals = [mre222, nResH, tempC].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All α-helix inputs are required." };
    }
    const [vm, vn, vt] = vals as number[];
    return computeHelixScholtzBaldwin({ mre222: vm, nResidues: vn, tempC: vt });
  }, [mre222, nResH, tempC]);

  const ratioRes = useMemo(() => {
    const vals = [t222, t208, htV].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All ratio & HT inputs are required." };
    }
    const [v222, v208, vht] = vals as number[];
    return computeCdRatio222To208({ theta222: v222, theta208: v208, htVoltageV: vht });
  }, [t222, t208, htV]);

  const activeResult = tab === "mre" ? mreRes : tab === "helix" ? helixRes : ratioRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Circular Dichroism (CD) Ellipticity Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="cd-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="CD calculators">
          {(
            [
              ["mre", "MRE / Δε"],
              ["helix", "% α-Helix (222 nm)"],
              ["ratio", "222/208 & HT QC"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`cd-tab-${id}`}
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

        {tab === "mre" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>θ (mdeg)</span>
              <input data-testid="cd-theta" value={theta} onChange={(e) => setTheta(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>MW (Da)</span>
              <input data-testid="cd-mw" value={mw} onChange={(e) => setMw(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Residues (n)</span>
              <input data-testid="cd-nres" value={nRes} onChange={(e) => setNRes(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Conc (mg/mL)</span>
              <input data-testid="cd-conc" value={conc} onChange={(e) => setConc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Pathlength (cm)</span>
              <input data-testid="cd-path" value={path} onChange={(e) => setPath(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "helix" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>[θ]222 (MRE)</span>
              <input data-testid="cd-mre222" value={mre222} onChange={(e) => setMre222(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Residues (n)</span>
              <input data-testid="cd-nres-h" value={nResH} onChange={(e) => setNResH(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Temp (°C)</span>
              <input data-testid="cd-temp" value={tempC} onChange={(e) => setTempC(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "ratio" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>θ(222 nm)</span>
              <input data-testid="cd-t222" value={t222} onChange={(e) => setT222(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>θ(208 nm)</span>
              <input data-testid="cd-t208" value={t208} onChange={(e) => setT208(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>HT Voltage (V)</span>
              <input data-testid="cd-ht" value={htV} onChange={(e) => setHtV(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="cd-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "mre" && mreRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">MRE [θ]</div>
                  <div data-testid="cd-mre" className="text-regular-strong text-primary">
                    {mreRes.mre.toFixed(0)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">MRW (Da/res)</div>
                  <div data-testid="cd-mrw" className="text-regular-strong text-primary">
                    {mreRes.mrwDa.toFixed(1)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Δε per residue (M⁻¹·cm⁻¹)</div>
                  <div data-testid="cd-de" className="text-regular-strong text-primary">
                    {mreRes.deltaEpsilon.toFixed(3)}
                  </div>
                </div>
              </>
            )}
            {tab === "helix" && helixRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">% α-Helix</div>
                  <div data-testid="cd-helix-pct" className="text-regular-strong text-primary">
                    {helixRes.clampedPct.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">[θ]100%</div>
                  <div className="text-regular-strong text-primary">
                    {helixRes.mre100.toFixed(0)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">[θ]0%</div>
                  <div className="text-regular-strong text-primary">
                    {helixRes.mre0.toFixed(0)}
                  </div>
                </div>
              </>
            )}
            {tab === "ratio" && ratioRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">222 / 208 Ratio</div>
                  <div data-testid="cd-ratio" className="text-regular-strong text-primary">
                    {ratioRes.ratio222To208.toFixed(3)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Conformation</div>
                  <div data-testid="cd-conf" className="text-regular-strong text-primary">
                    {ratioRes.conformation}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">HT Status</div>
                  <div data-testid="cd-ht-status" className="text-regular-strong text-primary">
                    {ratioRes.htStatus}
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
