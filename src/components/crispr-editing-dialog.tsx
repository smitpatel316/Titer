// CRISPR Editing & RNP Calculator Dialog (Roadmap D4-40).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClonalScreening,
  computeEditingOutcomes,
  computeRnpComplex,
  parseStrictFinite,
} from "../lib/crispr-editing-calc";

export function CrisprEditingDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"outcomes" | "rnp" | "screening">("outcomes");
  const [indelText, setIndelText] = useState("60");
  const [hdrText, setHdrText] = useState("20");
  const [ploidyText, setPloidyText] = useState("2");
  const [cas9PmolText, setCas9PmolText] = useState("20");
  const [ratioText, setRatioText] = useState("2");
  const [cas9StockText, setCas9StockText] = useState("20");
  const [sgrnaStockText, setSgrnaStockText] = useState("100");
  const [rxnText, setRxnText] = useState("4");
  const [targetPctText, setTargetPctText] = useState("10");
  const [confPctText, setConfPctText] = useState("95");

  const outRes = useMemo(() => {
    const indelPct = parseStrictFinite(indelText);
    const hdrPct = parseStrictFinite(hdrText);
    const ploidy = parseStrictFinite(ploidyText);
    if (indelPct === null || hdrPct === null || ploidy === null) {
      return { ok: false as const, error: "Indel %, HDR %, and ploidy are required." };
    }
    return computeEditingOutcomes({ indelPct, hdrPct, ploidy });
  }, [indelText, hdrText, ploidyText]);

  const rnpRes = useMemo(() => {
    const cas9Pmol = parseStrictFinite(cas9PmolText);
    const sgrnaToCas9Ratio = parseStrictFinite(ratioText);
    const cas9StockUm = parseStrictFinite(cas9StockText);
    const sgrnaStockUm = parseStrictFinite(sgrnaStockText);
    const reactions = parseStrictFinite(rxnText);
    if (
      cas9Pmol === null ||
      sgrnaToCas9Ratio === null ||
      cas9StockUm === null ||
      sgrnaStockUm === null ||
      reactions === null
    ) {
      return { ok: false as const, error: "All RNP parameters are required." };
    }
    return computeRnpComplex({ cas9Pmol, sgrnaToCas9Ratio, cas9StockUm, sgrnaStockUm, reactions });
  }, [cas9PmolText, ratioText, cas9StockText, sgrnaStockText, rxnText]);

  const screenRes = useMemo(() => {
    const targetClonePct = parseStrictFinite(targetPctText);
    const confidencePct = parseStrictFinite(confPctText);
    if (targetClonePct === null || confidencePct === null) {
      return { ok: false as const, error: "Target clone % and confidence % are required." };
    }
    return computeClonalScreening({ targetClonePct, confidencePct });
  }, [targetPctText, confPctText]);

  const activeResult = tab === "outcomes" ? outRes : tab === "rnp" ? rnpRes : screenRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="CRISPR Editing, RNP & Clonal Screening"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="cr-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="CRISPR calculators">
          {(
            [
              ["outcomes", "KO / HDR Outcomes"],
              ["rnp", "RNP Complex"],
              ["screening", "Clonal Screening"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`cr-tab-${id}`}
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

        {tab === "outcomes" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Indel / KO (%)</span>
              <input
                data-testid="cr-indel-input"
                value={indelText}
                onChange={(e) => setIndelText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>HDR (%)</span>
              <input
                data-testid="cr-hdr-input"
                value={hdrText}
                onChange={(e) => setHdrText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Ploidy (1–4)</span>
              <input
                data-testid="cr-ploidy-input"
                value={ploidyText}
                onChange={(e) => setPloidyText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "rnp" && (
          <div className="grid grid-cols-5 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Cas9 (pmol)</span>
              <input
                data-testid="cr-cas9-pmol"
                value={cas9PmolText}
                onChange={(e) => setCas9PmolText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>sgRNA:Cas9</span>
              <input
                data-testid="cr-ratio"
                value={ratioText}
                onChange={(e) => setRatioText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Cas9 (µM)</span>
              <input
                data-testid="cr-cas9-stock"
                value={cas9StockText}
                onChange={(e) => setCas9StockText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>sgRNA (µM)</span>
              <input
                data-testid="cr-sgrna-stock"
                value={sgrnaStockText}
                onChange={(e) => setSgrnaStockText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Reactions</span>
              <input
                data-testid="cr-rxns"
                value={rxnText}
                onChange={(e) => setRxnText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "screening" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target Clone Freq (%)</span>
              <input
                data-testid="cr-target-pct"
                value={targetPctText}
                onChange={(e) => setTargetPctText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Confidence (%)</span>
              <input
                data-testid="cr-conf-pct"
                value={confPctText}
                onChange={(e) => setConfPctText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="cr-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : tab === "outcomes" && outRes.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Homozygous KO</div>
              <div data-testid="cr-hom-ko" className="text-regular-strong text-primary">
                {outRes.homozygousKoPct.toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">≥1 HDR Allele</div>
              <div data-testid="cr-any-hdr" className="text-regular-strong text-primary">
                {outRes.atLeastOneHdrPct.toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Homozygous HDR</div>
              <div data-testid="cr-hom-hdr" className="text-regular-strong text-primary">
                {outRes.homozygousHdrPct.toFixed(1)}%
              </div>
            </div>
          </div>
        ) : tab === "rnp" && rnpRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Cas9 per Rxn / Total</div>
              <div data-testid="cr-cas9-vol" className="text-regular-strong text-primary">
                {rnpRes.cas9VolUl.toFixed(2)} / {rnpRes.totalCas9VolUl.toFixed(2)} µL
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">sgRNA per Rxn / Total</div>
              <div className="text-regular-strong text-primary">
                {rnpRes.sgrnaVolUl.toFixed(2)} / {rnpRes.totalSgrnaVolUl.toFixed(2)} µL
              </div>
            </div>
          </div>
        ) : tab === "screening" && screenRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Clones Required</div>
              <div data-testid="cr-clones" className="text-regular-strong text-primary">
                {screenRes.clonesRequired}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Expected Hits</div>
              <div className="text-regular-strong text-primary">
                {screenRes.expectedHits.toFixed(2)}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
