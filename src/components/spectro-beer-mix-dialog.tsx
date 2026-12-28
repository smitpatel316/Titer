// UV-Vis Two-Component Deconvolution & Nucleic Acid Purity Dialog (Roadmap D4-75).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeNucleicAcidPurity,
  computePathlengthNorm,
  computeVierordtMix,
  parseStrictFinite,
  type NucleicAcidType,
} from "../lib/spectro-beer-mix-calc";

export function SpectroBeerMixDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"mix" | "purity" | "path">("mix");

  const [a1, setA1] = useState("0.38");
  const [a2, setA2] = useState("0.35");
  const [ea1, setEa1] = useState("0.10");
  const [eb1, setEb1] = useState("0.02");
  const [ea2, setEa2] = useState("0.01");
  const [eb2, setEb2] = useState("0.08");
  const [pathCm, setPathCm] = useState("1");

  const [naType, setNaType] = useState<NucleicAcidType>("dsDNA");
  const [a260, setA260] = useState("2.0");
  const [a280, setA280] = useState("1.08");
  const [a230, setA230] = useState("0.95");
  const [dil, setDil] = useState("1");

  const [aMeas, setAMeas] = useState("0.25");
  const [mPath, setMPath] = useState("0.1");
  const [tPath, setTPath] = useState("1.0");

  const mixRes = useMemo(() => {
    const vals = [a1, a2, ea1, eb1, ea2, eb2, pathCm].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All 2-component Beer-Lambert fields are required." };
    }
    const [va1, va2, vea1, veb1, vea2, veb2, vp] = vals as number[];
    return computeVierordtMix({ a1: va1, a2: va2, eA1: vea1, eB1: veb1, eA2: vea2, eB2: veb2, pathCm: vp });
  }, [a1, a2, ea1, eb1, ea2, eb2, pathCm]);

  const purRes = useMemo(() => {
    const vals = [a260, a280, a230, dil].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All nucleic acid absorbance fields are required." };
    }
    const [v260, v280, v230, vd] = vals as number[];
    return computeNucleicAcidPurity({ type: naType, a260: v260, a280: v280, a230: v230, dilution: vd });
  }, [naType, a260, a280, a230, dil]);

  const pathRes = useMemo(() => {
    const vals = [aMeas, mPath, tPath].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All pathlength normalization fields are required." };
    }
    const [va, vm, vt] = vals as number[];
    return computePathlengthNorm({ aMeasured: va, measuredPathCm: vm, targetPathCm: vt });
  }, [aMeas, mPath, tPath]);

  const activeResult = tab === "mix" ? mixRes : tab === "purity" ? purRes : pathRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="UV–Vis Beer–Lambert Mixture & Nucleic Acid Purity"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="spec-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="UV-Vis calculators">
          {(
            [
              ["mix", "2-Comp. Deconv."],
              ["purity", "NA Purity"],
              ["path", "Pathlength Norm."],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`spec-tab-${id}`}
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

        {tab === "mix" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>A(λ1)</span>
              <input data-testid="spec-a1" value={a1} onChange={(e) => setA1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>A(λ2)</span>
              <input data-testid="spec-a2" value={a2} onChange={(e) => setA2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>εA(λ1) / εB(λ1) (µM⁻¹·cm⁻¹)</span>
              <div className="flex gap-1">
                <input data-testid="spec-ea1" value={ea1} onChange={(e) => setEa1(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
                <input data-testid="spec-eb1" value={eb1} onChange={(e) => setEb1(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
              </div>
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>εA(λ2) / εB(λ2) (µM⁻¹·cm⁻¹)</span>
              <div className="flex gap-1">
                <input data-testid="spec-ea2" value={ea2} onChange={(e) => setEa2(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
                <input data-testid="spec-eb2" value={eb2} onChange={(e) => setEb2(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
              </div>
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Pathlength (cm)</span>
              <input data-testid="spec-path" value={pathCm} onChange={(e) => setPathCm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "purity" && (
          <div className="grid grid-cols-5 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Type</span>
              <select
                data-testid="spec-type"
                value={naType}
                onChange={(e) => setNaType(e.target.value as NucleicAcidType)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              >
                <option value="dsDNA">dsDNA</option>
                <option value="ssDNA">ssDNA</option>
                <option value="RNA">RNA</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>A260</span>
              <input data-testid="spec-a260" value={a260} onChange={(e) => setA260(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>A280</span>
              <input data-testid="spec-a280" value={a280} onChange={(e) => setA280(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>A230</span>
              <input data-testid="spec-a230" value={a230} onChange={(e) => setA230(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Dilution</span>
              <input data-testid="spec-dil" value={dil} onChange={(e) => setDil(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "path" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Measured AU</span>
              <input data-testid="spec-ameas" value={aMeas} onChange={(e) => setAMeas(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Measured Path (cm)</span>
              <input data-testid="spec-mpath" value={mPath} onChange={(e) => setMPath(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target Path (cm)</span>
              <input data-testid="spec-tpath" value={tPath} onChange={(e) => setTPath(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="spec-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "mix" && mixRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">[A]</div>
                  <div data-testid="spec-ca" className="text-regular-strong text-primary">
                    {mixRes.concAUm.toFixed(2)} µM
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">[B]</div>
                  <div data-testid="spec-cb" className="text-regular-strong text-primary">
                    {mixRes.concBUm.toFixed(2)} µM
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">A Fraction</div>
                  <div className="text-regular-strong text-primary">
                    {mixRes.fracAPct.toFixed(1)}%
                  </div>
                </div>
              </>
            )}
            {tab === "purity" && purRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Concentration</div>
                  <div data-testid="spec-ngul" className="text-regular-strong text-primary">
                    {purRes.concNgUl.toFixed(1)} ng/µL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">A260 / A280</div>
                  <div className="text-regular-strong text-primary">
                    {purRes.r260280.toFixed(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Status</div>
                  <div data-testid="spec-status" className="text-regular-strong text-primary">
                    {purRes.status}
                  </div>
                </div>
              </>
            )}
            {tab === "path" && pathRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Normalized AU</div>
                  <div data-testid="spec-norm" className="text-regular-strong text-primary">
                    {pathRes.aNormalized.toFixed(2)} AU
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Rec. Dilution</div>
                  <div data-testid="spec-rdil" className="text-regular-strong text-primary">
                    {pathRes.recDilutionFactor.toFixed(1)}×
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
