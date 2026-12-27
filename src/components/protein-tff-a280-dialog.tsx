// TFF Diafiltration, Ultrafiltration & Protein A280 (Pace) Dialog (Roadmap D4-33).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDiafiltration,
  computeProteinA280,
  computeUltrafiltration,
  parseStrictFinite,
} from "../lib/protein-tff-a280";

export function ProteinTffA280Dialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"diaf" | "uf" | "a280">("diaf");

  // Tab 1: Diafiltration
  const [dV0, setDV0] = useState("50");
  const [dN, setDN] = useState("5");
  const [dS, setDS] = useState("0");
  const [dTarget, setDTarget] = useState("99");

  // Tab 2: Ultrafiltration
  const [uV0, setUV0] = useState("100");
  const [uVf, setUVf] = useState("10");
  const [uC0, setUC0] = useState("1.0");
  const [uS, setUS] = useState("0.05");

  // Tab 3: Protein A280 (Pace)
  const [pTrp, setPTrp] = useState("10");
  const [pTyr, setPTyr] = useState("10");
  const [pSs, setPSs] = useState("4");
  const [pMw, setPMw] = useState("70400");
  const [pA280, setPA280] = useState("1.0");
  const [pPath, setPPath] = useState("1.0");

  const diafOut = useMemo(() => {
    const v0Ml = parseStrictFinite(dV0);
    const diavolumes = parseStrictFinite(dN);
    const sievingCoeff = parseStrictFinite(dS);
    const targetClearancePct = parseStrictFinite(dTarget);
    if (v0Ml === null || diavolumes === null || sievingCoeff === null || targetClearancePct === null) {
      return { ok: false as const, error: "All diafiltration inputs must be valid numbers." };
    }
    return computeDiafiltration({ v0Ml, diavolumes, sievingCoeff, targetClearancePct });
  }, [dV0, dN, dS, dTarget]);

  const ufOut = useMemo(() => {
    const v0Ml = parseStrictFinite(uV0);
    const vfMl = parseStrictFinite(uVf);
    const c0MgMl = parseStrictFinite(uC0);
    const sievingCoeff = parseStrictFinite(uS);
    if (v0Ml === null || vfMl === null || c0MgMl === null || sievingCoeff === null) {
      return { ok: false as const, error: "All ultrafiltration inputs must be valid numbers." };
    }
    return computeUltrafiltration({ v0Ml, vfMl, c0MgMl, sievingCoeff });
  }, [uV0, uVf, uC0, uS]);

  const a280Out = useMemo(() => {
    const nTrp = parseStrictFinite(pTrp);
    const nTyr = parseStrictFinite(pTyr);
    const nCystine = parseStrictFinite(pSs);
    const mwDa = parseStrictFinite(pMw);
    const a280 = parseStrictFinite(pA280);
    const pathlengthCm = parseStrictFinite(pPath);
    if (
      nTrp === null || nTyr === null || nCystine === null ||
      mwDa === null || a280 === null || pathlengthCm === null
    ) {
      return { ok: false as const, error: "All A280 inputs must be valid numbers." };
    }
    return computeProteinA280({ nTrp, nTyr, nCystine, mwDa, a280, pathlengthCm });
  }, [pTrp, pTyr, pSs, pMw, pA280, pPath]);

  const activeResult = tab === "diaf" ? diafOut : tab === "uf" ? ufOut : a280Out;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="TFF Diafiltration, Ultrafiltration & Protein A280"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="tff-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="TFF and A280 calculator">
          {(
            [
              ["diaf", "Diafiltration"],
              ["uf", "Ultrafiltration"],
              ["a280", "Protein A280 (Pace)"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`tff-tab-${id}`}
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

        {tab === "diaf" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>V₀ (mL)</span>
                <input data-testid="tff-dv0-input" value={dV0} onChange={(e) => setDV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Diavolumes (N)</span>
                <input data-testid="tff-dn-input" value={dN} onChange={(e) => setDN(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Sieving (S)</span>
                <input data-testid="tff-ds-input" value={dS} onChange={(e) => setDS(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Target (%)</span>
                <input data-testid="tff-dtarget-input" value={dTarget} onChange={(e) => setDTarget(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
            </div>
            {!diafOut.ok ? (
              <div role="alert" data-testid="tff-error" className="rounded bg-control p-2 text-support-red">{diafOut.error}</div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Clearance</div>
                  <div data-testid="tff-clear" className="text-regular-strong text-primary">{diafOut.clearancePct.toFixed(2)}%</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Buffer Volume</div>
                  <div data-testid="tff-buf" className="text-regular-strong text-primary">{diafOut.bufferVolMl.toFixed(1)} mL</div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "uf" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>V₀ (mL)</span>
                <input data-testid="tff-uv0-input" value={uV0} onChange={(e) => setUV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Vf (mL)</span>
                <input data-testid="tff-uvf-input" value={uVf} onChange={(e) => setUVf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>C₀ (mg/mL)</span>
                <input data-testid="tff-uc0-input" value={uC0} onChange={(e) => setUC0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Sieving (S)</span>
                <input data-testid="tff-us-input" value={uS} onChange={(e) => setUS(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
            </div>
            {!ufOut.ok ? (
              <div role="alert" data-testid="tff-error" className="rounded bg-control p-2 text-support-red">{ufOut.error}</div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">VCF</div>
                  <div data-testid="tff-vcf" className="text-regular-strong text-primary">{ufOut.vcf.toFixed(2)}×</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Yield</div>
                  <div data-testid="tff-yield" className="text-regular-strong text-primary">{ufOut.yieldPct.toFixed(2)}%</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Final Conc</div>
                  <div data-testid="tff-cf" className="text-regular-strong text-primary">{ufOut.finalConcMgMl.toFixed(2)} mg/mL</div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "a280" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Trp</span>
                <input data-testid="tff-trp-input" value={pTrp} onChange={(e) => setPTrp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Tyr</span>
                <input data-testid="tff-tyr-input" value={pTyr} onChange={(e) => setPTyr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>S–S</span>
                <input data-testid="tff-ss-input" value={pSs} onChange={(e) => setPSs(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>MW (Da)</span>
                <input data-testid="tff-mw-input" value={pMw} onChange={(e) => setPMw(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>A280</span>
                <input data-testid="tff-a280-input" value={pA280} onChange={(e) => setPA280(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Path (cm)</span>
                <input data-testid="tff-path-input" value={pPath} onChange={(e) => setPPath(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
            </div>
            {!a280Out.ok ? (
              <div role="alert" data-testid="tff-error" className="rounded bg-control p-2 text-support-red">{a280Out.error}</div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Molar ε₂₈₀</div>
                  <div data-testid="tff-eps" className="text-regular-strong text-primary">{a280Out.epsilonM} M⁻¹cm⁻¹</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Concentration</div>
                  <div data-testid="tff-conc" className="text-regular-strong text-primary">{a280Out.concMgMl.toFixed(3)} mg/mL</div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
