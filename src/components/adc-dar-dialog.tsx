// ADC Drug-to-Antibody Ratio (DAR) Dialog (Roadmap D4-42).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeConjugationReaction,
  computeHicWeightedDar,
  computeUvVisDar,
  parseHicPeaks,
  parseStrictFinite,
} from "../lib/adc-dar-calculator";

const DEFAULT_HIC = "0, 5\n2, 20\n4, 50\n6, 20\n8, 5";

export function AdcDarDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"uvvis" | "hic" | "conjugation">("uvvis");
  // Default corresponds to cMab = 10 uM, cDrug = 40 uM => exact DAR = 4.000
  const [a280Text, setA280Text] = useState("2.660");
  const [aDrugText, setADrugText] = useState("1.440");
  const [epsMab280Text, setEpsMab280Text] = useState("210000");
  const [epsMabDrugText, setEpsMabDrugText] = useState("0");
  const [epsDrug280Text, setEpsDrug280Text] = useState("14000");
  const [epsDrugDrugText, setEpsDrugDrugText] = useState("36000");

  const [hicText, setHicText] = useState(DEFAULT_HIC);

  const [mabMgText, setMabMgText] = useState("15");
  const [eqText, setEqText] = useState("6");
  const [stockMmText, setStockMmText] = useState("10");
  const [rxnMlText, setRxnMlText] = useState("1");

  const uvOut = useMemo(() => {
    const a280 = parseStrictFinite(a280Text);
    const aDrug = parseStrictFinite(aDrugText);
    const epsMab280 = parseStrictFinite(epsMab280Text);
    const epsMabDrug = parseStrictFinite(epsMabDrugText);
    const epsDrug280 = parseStrictFinite(epsDrug280Text);
    const epsDrugDrug = parseStrictFinite(epsDrugDrugText);
    if (
      a280 === null ||
      aDrug === null ||
      epsMab280 === null ||
      epsMabDrug === null ||
      epsDrug280 === null ||
      epsDrugDrug === null
    ) {
      return { ok: false as const, error: "All UV-Vis inputs are required." };
    }
    return computeUvVisDar({ a280, aDrug, epsMab280, epsMabDrug, epsDrug280, epsDrugDrug });
  }, [a280Text, aDrugText, epsMab280Text, epsMabDrugText, epsDrug280Text, epsDrugDrugText]);

  const hicOut = useMemo(() => {
    const parsed = parseHicPeaks(hicText);
    if (!parsed.ok) return parsed;
    return computeHicWeightedDar(parsed.peaks);
  }, [hicText]);

  const conjOut = useMemo(() => {
    const mabMassMg = parseStrictFinite(mabMgText);
    const payloadEquiv = parseStrictFinite(eqText);
    const payloadStockMm = parseStrictFinite(stockMmText);
    const reactionVolMl = parseStrictFinite(rxnMlText);
    if (
      mabMassMg === null ||
      payloadEquiv === null ||
      payloadStockMm === null ||
      reactionVolMl === null
    ) {
      return { ok: false as const, error: "All conjugation inputs are required." };
    }
    return computeConjugationReaction({ mabMassMg, payloadEquiv, payloadStockMm, reactionVolMl });
  }, [mabMgText, eqText, stockMmText, rxnMlText]);

  const activeResult = tab === "uvvis" ? uvOut : tab === "hic" ? hicOut : conjOut;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="ADC Drug-to-Antibody Ratio (DAR) Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="adc-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="ADC DAR calculators">
          {(
            [
              ["uvvis", "UV-Vis (2×2)"],
              ["hic", "HIC Weighted DAR"],
              ["conjugation", "Conjugation Mix"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`adc-tab-${id}`}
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

        {tab === "uvvis" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>A280</span>
              <input
                data-testid="adc-a280"
                value={a280Text}
                onChange={(e) => setA280Text(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>A(drug)</span>
              <input
                data-testid="adc-adrug"
                value={aDrugText}
                onChange={(e) => setADrugText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>ε(mAb, 280)</span>
              <input
                value={epsMab280Text}
                onChange={(e) => setEpsMab280Text(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>ε(mAb, drug)</span>
              <input
                value={epsMabDrugText}
                onChange={(e) => setEpsMabDrugText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>ε(drug, 280)</span>
              <input
                value={epsDrug280Text}
                onChange={(e) => setEpsDrug280Text(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>ε(drug, drug)</span>
              <input
                value={epsDrugDrugText}
                onChange={(e) => setEpsDrugDrugText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "hic" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>DAR state, peak area % (one per line)</span>
            <textarea
              data-testid="adc-hic-input"
              rows={5}
              value={hicText}
              onChange={(e) => setHicText(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
            />
          </label>
        )}

        {tab === "conjugation" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>mAb Mass (mg)</span>
              <input
                data-testid="adc-mab-mg"
                value={mabMgText}
                onChange={(e) => setMabMgText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Payload Eq.</span>
              <input
                data-testid="adc-eq"
                value={eqText}
                onChange={(e) => setEqText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Stock (mM)</span>
              <input
                data-testid="adc-stock"
                value={stockMmText}
                onChange={(e) => setStockMmText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Final Rxn Vol (mL)</span>
              <input
                data-testid="adc-rxn-ml"
                value={rxnMlText}
                onChange={(e) => setRxnMlText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="adc-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : tab === "uvvis" && uvOut.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">UV-Vis DAR</div>
              <div data-testid="adc-dar" className="text-regular-strong text-primary">
                {uvOut.dar.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">mAb (µM)</div>
              <div className="text-regular-strong text-primary">
                {(uvOut.cMabM * 1e6).toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Payload (µM)</div>
              <div className="text-regular-strong text-primary">
                {(uvOut.cDrugM * 1e6).toFixed(2)}
              </div>
            </div>
          </div>
        ) : tab === "hic" && hicOut.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Weighted Avg DAR</div>
              <div data-testid="adc-hic-dar" className="text-regular-strong text-primary">
                {hicOut.avgDar.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">DAR0 (Unconj.)</div>
              <div className="text-regular-strong text-primary">
                {hicOut.unconjugatedPct.toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">High-DAR (≥6)</div>
              <div className="text-regular-strong text-primary">
                {hicOut.highDarPct.toFixed(1)}%
              </div>
            </div>
          </div>
        ) : tab === "conjugation" && conjOut.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Payload Vol</div>
              <div data-testid="adc-payload-vol" className="text-regular-strong text-primary">
                {conjOut.payloadVolUl.toFixed(1)} µL
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">DMSO %</div>
              <div data-testid="adc-dmso" className="text-regular-strong text-primary">
                {conjOut.dmsoPct.toFixed(1)}% {conjOut.dmsoWarning ? "(>10%!)" : ""}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">mAb Amount</div>
              <div className="text-regular-strong text-primary">
                {conjOut.mabNmol.toFixed(1)} nmol
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
