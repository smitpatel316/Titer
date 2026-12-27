// Mass Spectrometry Peptide Mass, Charge Deconvolution & ppm Error Dialog (Roadmap D4-30).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeChargeDeconvolution,
  computePeptideProperties,
  computePpmMassError,
  parseStrictFinite,
} from "../lib/mass-spec-peptide";

export function MassSpecPeptideDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"pep" | "deconv" | "ppm">("pep");

  // Tab 1: Peptide properties
  const [seq, setSeq] = useState("DRVYIHPF");
  const [phText, setPhText] = useState("7.4");

  // Tab 2: Charge deconvolution
  const [mzHigh, setMzHigh] = useState("1001.0073");
  const [mzLow, setMzLow] = useState("910.0982");

  // Tab 3: ppm error
  const [obsMz, setObsMz] = useState("500.0020");
  const [theoMz, setTheoMz] = useState("500.0000");
  const [tolPpm, setTolPpm] = useState("5");

  const pepOut = useMemo(() => {
    const ph = parseStrictFinite(phText);
    if (ph === null) return { ok: false as const, error: "pH must be a valid number." };
    return computePeptideProperties({ sequence: seq, ph });
  }, [seq, phText]);

  const deconvOut = useMemo(() => {
    const h = parseStrictFinite(mzHigh);
    const l = parseStrictFinite(mzLow);
    if (h === null || l === null) return { ok: false as const, error: "Both m/z values must be valid numbers." };
    return computeChargeDeconvolution({ mzHigh: h, mzLow: l });
  }, [mzHigh, mzLow]);

  const ppmOut = useMemo(() => {
    const o = parseStrictFinite(obsMz);
    const t = parseStrictFinite(theoMz);
    const tol = parseStrictFinite(tolPpm);
    if (o === null || t === null || tol === null) {
      return { ok: false as const, error: "All ppm error inputs must be valid numbers." };
    }
    return computePpmMassError({ observedMz: o, theoreticalMz: t, tolerancePpm: tol });
  }, [obsMz, theoMz, tolPpm]);

  const activeResult = tab === "pep" ? pepOut : tab === "deconv" ? deconvOut : ppmOut;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Mass Spec Peptide Mass, Deconvolution & ppm Error"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="ms-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Mass spec calculator">
          {(
            [
              ["pep", "Peptide Mass / pI"],
              ["deconv", "Charge Deconvolution"],
              ["ppm", "ppm Mass Error"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`ms-tab-${id}`}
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

        {tab === "pep" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-2">
              <label className="col-span-2 flex flex-col gap-0.5 text-secondary">
                <span>Peptide Sequence (1-letter AA)</span>
                <input
                  data-testid="ms-seq-input"
                  value={seq}
                  onChange={(e) => setSeq(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>pH</span>
                <input
                  value={phText}
                  onChange={(e) => setPhText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            </div>
            {!pepOut.ok ? (
              <div role="alert" data-testid="ms-error" className="rounded bg-control p-2 text-support-red">
                {pepOut.error}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Mono Mass</div>
                  <div data-testid="ms-mono" className="text-regular-strong text-primary">
                    {pepOut.monoisotopicMassDa.toFixed(4)} Da
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">[M+H]+</div>
                  <div className="text-regular-strong text-primary">
                    {pepOut.mzSeries[0].mz.toFixed(4)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">[M+2H]²⁺</div>
                  <div className="text-regular-strong text-primary">
                    {pepOut.mzSeries[1].mz.toFixed(4)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">pI / GRAVY</div>
                  <div className="text-regular-strong text-primary">
                    {pepOut.isoelectricPoint.toFixed(2)} / {pepOut.gravy.toFixed(2)}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "deconv" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Higher m/z peak (z)</span>
                <input
                  value={mzHigh}
                  onChange={(e) => setMzHigh(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Lower m/z peak (z+1)</span>
                <input
                  value={mzLow}
                  onChange={(e) => setMzLow(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            </div>
            {!deconvOut.ok ? (
              <div role="alert" data-testid="ms-error" className="rounded bg-control p-2 text-support-red">
                {deconvOut.error}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Inferred Charge</div>
                  <div data-testid="ms-charge" className="text-regular-strong text-primary">
                    +{deconvOut.chargeZ}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Neutral Mass</div>
                  <div data-testid="ms-mass" className="text-regular-strong text-primary">
                    {deconvOut.neutralMassDa.toFixed(1)} Da
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "ppm" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Observed m/z</span>
                <input
                  data-testid="ms-obs"
                  value={obsMz}
                  onChange={(e) => setObsMz(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Theoretical m/z</span>
                <input
                  value={theoMz}
                  onChange={(e) => setTheoMz(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Tolerance (ppm)</span>
                <input
                  value={tolPpm}
                  onChange={(e) => setTolPpm(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            </div>
            {!ppmOut.ok ? (
              <div role="alert" data-testid="ms-error" className="rounded bg-control p-2 text-support-red">
                {ppmOut.error}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Error (ppm)</div>
                  <div data-testid="ms-ppm" className="text-regular-strong text-primary">
                    {ppmOut.ppmError >= 0 ? "+" : ""}
                    {ppmOut.ppmError.toFixed(2)} ppm
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Error (mDa)</div>
                  <div className="text-regular-strong text-primary">
                    {ppmOut.deltaMda.toFixed(3)} mDa
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Status</div>
                  <div data-testid="ms-status" className="text-regular-strong text-primary">
                    {ppmOut.withinTolerance ? "Pass" : "Fail"}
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
