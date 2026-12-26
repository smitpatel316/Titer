// Bench Biophysics & Spectroscopy Dialog: Centrifuge, NanoDrop A260, Beer-Lambert A280 (Roadmap D4-15).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  ROTOR_PRESETS,
  analyzeNucleicAcidUv,
  computeBeerLambert,
  convertCentrifuge,
  type NucleicAcidUvResult,
  type UvNucleicAcidKind,
} from "../lib/bench-biophysics";

export function BenchBiophysicsDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData, result: NucleicAcidUvResult) => void;
}) {
  const [tab, setTab] = useState<"centrifuge" | "nanodrop" | "beer">("centrifuge");
  const [radiusCm, setRadiusCm] = useState("8.5");
  const [rpm, setRpm] = useState("10000");

  const [naKind, setNaKind] = useState<UvNucleicAcidKind>("dsdna");
  const [a260, setA260] = useState("1.0");
  const [a280, setA280] = useState("0.54");
  const [a230, setA230] = useState("0.48");
  const [elutionVol, setElutionVol] = useState("50");

  const [abs, setAbs] = useState("0.75");
  const [eps, setEps] = useState("43824");
  const [mwDa, setMwDa] = useState("66430");

  const cent = useMemo(
    () => convertCentrifuge({ radiusCm: Number(radiusCm), rpm: Number(rpm) }),
    [radiusCm, rpm],
  );
  const uv = useMemo(
    () =>
      analyzeNucleicAcidUv({
        kind: naKind,
        a260: Number(a260),
        a280: Number(a280),
        a230: Number(a230),
        elutionVolUl: Number(elutionVol),
      }),
    [naKind, a260, a280, a230, elutionVol],
  );
  const beer = useMemo(
    () =>
      computeBeerLambert({
        absorbance: Number(abs),
        extinctionCoeffM: Number(eps),
        mwDa: Number(mwDa),
      }),
    [abs, eps, mwDa],
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Bench Biophysics & Spectroscopy"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && tab === "nanodrop" ? (
          <Button
            variant="accent"
            data-testid="bio-create-table"
            disabled={"error" in uv}
            onClick={() => {
              if (!("error" in uv)) onCreateTable(uv.table, uv);
            }}
          >
            Create NanoDrop Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Biophysics tool">
          {(
            [
              ["centrifuge", "Centrifuge RCF↔RPM"],
              ["nanodrop", "NanoDrop A260"],
              ["beer", "Beer-Lambert A280"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`bio-tab-${id}`}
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

        {tab === "centrifuge" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <label className="flex flex-col gap-1 text-secondary">
                <span>Rotor preset</span>
                <select
                  data-testid="cent-preset"
                  value={radiusCm}
                  onChange={(e) => setRadiusCm(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                >
                  {ROTOR_PRESETS.map((p) => (
                    <option key={p.id} value={String(p.radiusCm)}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Radius (cm)</span>
                <input
                  data-testid="cent-radius"
                  type="number"
                  step="0.1"
                  value={radiusCm}
                  onChange={(e) => setRadiusCm(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Speed (RPM)</span>
                <input
                  data-testid="cent-rpm"
                  type="number"
                  step="100"
                  value={rpm}
                  onChange={(e) => setRpm(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                />
              </label>
            </div>
            {"error" in cent ? (
              <p className="text-support-red">{cent.error}</p>
            ) : (
              <div className="rounded bg-control p-3">
                <div className="text-secondary">Relative Centrifugal Force (RCF)</div>
                <div data-testid="cent-rcf" className="text-regular-strong text-primary">
                  {Math.round(cent.rcf)} ×g
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "nanodrop" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <label className="flex flex-col gap-1 text-secondary">
                <span>Type</span>
                <select
                  data-testid="uv-kind"
                  value={naKind}
                  onChange={(e) => setNaKind(e.target.value as UvNucleicAcidKind)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                >
                  <option value="dsdna">dsDNA (50)</option>
                  <option value="ssdna">ssDNA (33)</option>
                  <option value="rna">RNA (40)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>A260</span>
                <input data-testid="uv-a260" type="number" step="0.05" value={a260} onChange={(e) => setA260(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>A280</span>
                <input data-testid="uv-a280" type="number" step="0.05" value={a280} onChange={(e) => setA280(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>A230</span>
                <input data-testid="uv-a230" type="number" step="0.05" value={a230} onChange={(e) => setA230(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Elution (µL)</span>
                <input data-testid="uv-vol" type="number" value={elutionVol} onChange={(e) => setElutionVol(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
              </label>
            </div>
            {"error" in uv ? (
              <p className="text-support-red">{uv.error}</p>
            ) : (
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded bg-control p-2">
                    <div className="text-secondary">Conc (ng/µL)</div>
                    <div data-testid="uv-conc" className="text-regular-strong text-primary">
                      {uv.concNgUl.toFixed(1)}
                    </div>
                  </div>
                  <div className="rounded bg-control p-2">
                    <div className="text-secondary">Yield (µg)</div>
                    <div className="text-regular-strong text-primary">
                      {uv.totalYieldUg !== null ? uv.totalYieldUg.toFixed(2) : "—"}
                    </div>
                  </div>
                  <div className="rounded bg-control p-2">
                    <div className="text-secondary">A260/A280</div>
                    <div className="text-regular-strong text-primary">
                      {uv.ratio260_280 !== null ? uv.ratio260_280.toFixed(2) : "—"}
                    </div>
                  </div>
                  <div className="rounded bg-control p-2">
                    <div className="text-secondary">Purity</div>
                    <div data-testid="uv-grade" className="text-regular-strong text-primary">
                      {uv.purityGrade}
                    </div>
                  </div>
                </div>
                {uv.warnings.length > 0 && (
                  <ul data-testid="uv-warnings" className="list-disc pl-5 text-support-red">
                    {uv.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

        {tab === "beer" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1 text-secondary">
                <span>A280</span>
                <input data-testid="bl-abs" type="number" step="0.05" value={abs} onChange={(e) => setAbs(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>ε (M⁻¹cm⁻¹)</span>
                <input data-testid="bl-eps" type="number" value={eps} onChange={(e) => setEps(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>MW (Da)</span>
                <input data-testid="bl-mw" type="number" value={mwDa} onChange={(e) => setMwDa(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
              </label>
            </div>
            {"error" in beer ? (
              <p className="text-support-red">{beer.error}</p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Molar (µM)</div>
                  <div data-testid="bl-um" className="text-regular-strong text-primary">
                    {beer.concUm.toFixed(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Mass (mg/mL)</div>
                  <div data-testid="bl-mgml" className="text-regular-strong text-primary">
                    {beer.concMgMl !== null ? beer.concMgMl.toFixed(3) : "—"}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
