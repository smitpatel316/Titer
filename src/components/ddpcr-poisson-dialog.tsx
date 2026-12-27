// Droplet Digital PCR (ddPCR) Poisson Dialog (Roadmap D4-44).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDdpcrCnv,
  computeDdpcrConcentration,
  computeRareMutationFa,
  parseStrictFinite,
} from "../lib/ddpcr-poisson-calc";

export function DdpcrPoissonDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"abs" | "cnv" | "fa">("abs");
  const [posText, setPosText] = useState("4000");
  const [totText, setTotText] = useState("20000");
  const [volText, setVolText] = useState("0.85");
  const [dilText, setDilText] = useState("1");

  const [tgtText, setTgtText] = useState("300");
  const [refText, setRefText] = useState("200");
  const [ploidyText, setPloidyText] = useState("2");

  const [mutText, setMutText] = useState("15");
  const [wtText, setWtText] = useState("985");

  const absRes = useMemo(() => {
    const positiveDroplets = parseStrictFinite(posText);
    const totalDroplets = parseStrictFinite(totText);
    const dropletVolNl = parseStrictFinite(volText);
    const dilutionFactor = parseStrictFinite(dilText);
    if (
      positiveDroplets === null ||
      totalDroplets === null ||
      dropletVolNl === null ||
      dilutionFactor === null
    ) {
      return { ok: false as const, error: "All ddPCR quantification inputs are required." };
    }
    return computeDdpcrConcentration({
      positiveDroplets,
      totalDroplets,
      dropletVolNl,
      dilutionFactor,
    });
  }, [posText, totText, volText, dilText]);

  const cnvRes = useMemo(() => {
    const targetCopiesUl = parseStrictFinite(tgtText);
    const refCopiesUl = parseStrictFinite(refText);
    const refPloidy = parseStrictFinite(ploidyText);
    if (targetCopiesUl === null || refCopiesUl === null || refPloidy === null) {
      return { ok: false as const, error: "All CNV inputs are required." };
    }
    return computeDdpcrCnv({ targetCopiesUl, refCopiesUl, refPloidy });
  }, [tgtText, refText, ploidyText]);

  const faRes = useMemo(() => {
    const mutantCopiesUl = parseStrictFinite(mutText);
    const wtCopiesUl = parseStrictFinite(wtText);
    if (mutantCopiesUl === null || wtCopiesUl === null) {
      return { ok: false as const, error: "Mutant and WT concentrations are required." };
    }
    return computeRareMutationFa({ mutantCopiesUl, wtCopiesUl });
  }, [mutText, wtText]);

  const activeResult = tab === "abs" ? absRes : tab === "cnv" ? cnvRes : faRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="ddPCR Poisson Absolute Quantification"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="ddpcr-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="ddPCR calculators">
          {(
            [
              ["abs", "Absolute Quant"],
              ["cnv", "Copy Number (CNV)"],
              ["fa", "Rare Mutation FA%"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`ddpcr-tab-${id}`}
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

        {tab === "abs" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Positive Droplets</span>
              <input
                data-testid="ddpcr-pos"
                value={posText}
                onChange={(e) => setPosText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Total Droplets</span>
              <input
                data-testid="ddpcr-tot"
                value={totText}
                onChange={(e) => setTotText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Droplet Vol (nL)</span>
              <input
                value={volText}
                onChange={(e) => setVolText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Dilution Factor</span>
              <input
                value={dilText}
                onChange={(e) => setDilText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "cnv" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target (cp/µL)</span>
              <input
                value={tgtText}
                onChange={(e) => setTgtText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Reference (cp/µL)</span>
              <input
                value={refText}
                onChange={(e) => setRefText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Ref Ploidy</span>
              <input
                value={ploidyText}
                onChange={(e) => setPloidyText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "fa" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Mutant (cp/µL)</span>
              <input
                value={mutText}
                onChange={(e) => setMutText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Wild-Type (cp/µL)</span>
              <input
                value={wtText}
                onChange={(e) => setWtText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="ddpcr-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : tab === "abs" && absRes.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Copies / µL</div>
              <div data-testid="ddpcr-cpul" className="text-regular-strong text-primary">
                {absRes.copiesPerUl.toFixed(1)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Copies / Droplet (λ)</div>
              <div className="text-regular-strong text-primary">
                {absRes.cpd.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">95% CI (cp/µL)</div>
              <div className="text-regular-strong text-primary">
                [{absRes.ciLowCopiesUl.toFixed(0)}, {absRes.ciHighCopiesUl.toFixed(0)}]
              </div>
            </div>
          </div>
        ) : tab === "cnv" && cnvRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Copy Number (CNV)</div>
              <div data-testid="ddpcr-cnv" className="text-regular-strong text-primary">
                {cnvRes.cnv.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Target / Ref Ratio</div>
              <div className="text-regular-strong text-primary">
                {cnvRes.ratio.toFixed(3)}
              </div>
            </div>
          </div>
        ) : tab === "fa" && faRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Fractional Abundance</div>
              <div data-testid="ddpcr-fa" className="text-regular-strong text-primary">
                {faRes.fractionalAbundancePct.toFixed(2)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">WT : Mutant Ratio</div>
              <div className="text-regular-strong text-primary">
                {Number.isFinite(faRes.wtToMutantRatio) ? faRes.wtToMutantRatio.toFixed(1) : "∞"}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
