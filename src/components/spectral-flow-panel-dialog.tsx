// Spectral Flow Cytometry Panel Calculator Dialog (Roadmap D4-50).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAntibodyMasterMix,
  computeSpilloverSpread,
  computeStainIndex,
  parseStrictFinite,
} from "../lib/spectral-flow-panel-calc";

export function SpectralFlowPanelDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"si" | "ssm" | "mix">("si");
  const [mfiPosText, setMfiPosText] = useState("10200");
  const [mfiNegText, setMfiNegText] = useState("200");
  const [rsdNegText, setRsdNegText] = useState("100");

  const [priPosText, setPriPosText] = useState("10100");
  const [priNegText, setPriNegText] = useState("100");
  const [secPosText, setSecPosText] = useState("1600");
  const [secNegText, setSecNegText] = useState("100");
  const [rsdSecPosText, setRsdSecPosText] = useState("500");
  const [rsdSecNegText, setRsdSecNegText] = useState("300");

  const [samplesText, setSamplesText] = useState("10");
  const [volTestText, setVolTestText] = useState("100");
  const [abVolText, setAbVolText] = useState("5");
  const [overageText, setOverageText] = useState("10");

  const siRes = useMemo(() => {
    const mfiPos = parseStrictFinite(mfiPosText);
    const mfiNeg = parseStrictFinite(mfiNegText);
    const rsdNeg = parseStrictFinite(rsdNegText);
    if (mfiPos === null || mfiNeg === null || rsdNeg === null) {
      return { ok: false as const, error: "All stain index inputs are required." };
    }
    return computeStainIndex({ mfiPos, mfiNeg, rsdNeg });
  }, [mfiPosText, mfiNegText, rsdNegText]);

  const ssmRes = useMemo(() => {
    const mfiPriPos = parseStrictFinite(priPosText);
    const mfiPriNeg = parseStrictFinite(priNegText);
    const mfiSecPos = parseStrictFinite(secPosText);
    const mfiSecNeg = parseStrictFinite(secNegText);
    const rsdSecPos = parseStrictFinite(rsdSecPosText);
    const rsdSecNeg = parseStrictFinite(rsdSecNegText);
    if (
      mfiPriPos === null ||
      mfiPriNeg === null ||
      mfiSecPos === null ||
      mfiSecNeg === null ||
      rsdSecPos === null ||
      rsdSecNeg === null
    ) {
      return { ok: false as const, error: "All spillover/SSM inputs are required." };
    }
    return computeSpilloverSpread({
      mfiPriPos,
      mfiPriNeg,
      mfiSecPos,
      mfiSecNeg,
      rsdSecPos,
      rsdSecNeg,
    });
  }, [priPosText, priNegText, secPosText, secNegText, rsdSecPosText, rsdSecNegText]);

  const mixRes = useMemo(() => {
    const samples = parseStrictFinite(samplesText);
    const volumePerTestUl = parseStrictFinite(volTestText);
    const abVolPerTestUl = parseStrictFinite(abVolText);
    const overagePct = parseStrictFinite(overageText);
    if (samples === null || volumePerTestUl === null || abVolPerTestUl === null || overagePct === null) {
      return { ok: false as const, error: "All master mix inputs are required." };
    }
    return computeAntibodyMasterMix({ samples, volumePerTestUl, abVolPerTestUl, overagePct });
  }, [samplesText, volTestText, abVolText, overageText]);

  const activeResult = tab === "si" ? siRes : tab === "ssm" ? ssmRes : mixRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Spectral Flow Cytometry Panel Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="sf-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Spectral flow calculators">
          {(
            [
              ["si", "Stain Index"],
              ["ssm", "Spillover & SSM"],
              ["mix", "Ab Master Mix"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`sf-tab-${id}`}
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

        {tab === "si" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>MFI Positive</span>
              <input
                value={mfiPosText}
                onChange={(e) => setMfiPosText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>MFI Negative</span>
              <input
                value={mfiNegText}
                onChange={(e) => setMfiNegText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>rSD Negative</span>
              <input
                data-testid="sf-rsd-neg"
                value={rsdNegText}
                onChange={(e) => setRsdNegText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "ssm" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Pri MFI (+)</span>
              <input
                value={priPosText}
                onChange={(e) => setPriPosText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Pri MFI (−)</span>
              <input
                value={priNegText}
                onChange={(e) => setPriNegText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Sec MFI (+)</span>
              <input
                value={secPosText}
                onChange={(e) => setSecPosText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Sec MFI (−)</span>
              <input
                value={secNegText}
                onChange={(e) => setSecNegText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Sec rSD (+)</span>
              <input
                value={rsdSecPosText}
                onChange={(e) => setRsdSecPosText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Sec rSD (−)</span>
              <input
                value={rsdSecNegText}
                onChange={(e) => setRsdSecNegText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "mix" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Samples</span>
              <input
                value={samplesText}
                onChange={(e) => setSamplesText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Vol / Test (µL)</span>
              <input
                value={volTestText}
                onChange={(e) => setVolTestText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Ab / Test (µL)</span>
              <input
                value={abVolText}
                onChange={(e) => setAbVolText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Overage (%)</span>
              <input
                value={overageText}
                onChange={(e) => setOverageText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="sf-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : tab === "si" && siRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Stain Index</div>
              <div data-testid="sf-si" className="text-regular-strong text-primary">
                {siRes.stainIndex.toFixed(1)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Grade</div>
              <div data-testid="sf-grade" className="text-regular-strong text-primary">
                {siRes.grade}
              </div>
            </div>
          </div>
        ) : tab === "ssm" && ssmRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Spillover %</div>
              <div data-testid="sf-spill" className="text-regular-strong text-primary">
                {ssmRes.spilloverPct.toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">SSM</div>
              <div data-testid="sf-ssm" className="text-regular-strong text-primary">
                {ssmRes.ssm.toFixed(2)}
              </div>
            </div>
          </div>
        ) : tab === "mix" && mixRes.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Total Ab</div>
              <div data-testid="sf-ab-vol" className="text-regular-strong text-primary">
                {mixRes.totalAbUl.toFixed(1)} µL
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Total Buffer</div>
              <div className="text-regular-strong text-primary">
                {mixRes.totalBufferUl.toFixed(1)} µL
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Total Mix</div>
              <div className="text-regular-strong text-primary">
                {mixRes.totalMixUl.toFixed(1)} µL
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
