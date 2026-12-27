// Antimicrobial FICI Synergy & MIC/MBC Dialog (Roadmap D4-53).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBrothMicrodilution,
  computeFiciSynergy,
  computeMbcMicRatio,
  parseStrictFinite,
} from "../lib/antimicrobial-mic-fic";

export function AntimicrobialMicFicDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"fic" | "mbc" | "broth">("fic");
  const [micAText, setMicAText] = useState("16");
  const [micAComboText, setMicAComboText] = useState("4");
  const [micBText, setMicBText] = useState("8");
  const [micBComboText, setMicBComboText] = useState("2");

  const [micText, setMicText] = useState("2");
  const [mbcText, setMbcText] = useState("4");

  const [topText, setTopText] = useState("64");
  const [stepsText, setStepsText] = useState("8");
  const [repText, setRepText] = useState("3");

  const ficRes = useMemo(() => {
    const micAAlone = parseStrictFinite(micAText);
    const micACombo = parseStrictFinite(micAComboText);
    const micBAlone = parseStrictFinite(micBText);
    const micBCombo = parseStrictFinite(micBComboText);
    if (micAAlone === null || micACombo === null || micBAlone === null || micBCombo === null) {
      return { ok: false as const, error: "All four MIC values are required." };
    }
    return computeFiciSynergy({ micAAlone, micACombo, micBAlone, micBCombo });
  }, [micAText, micAComboText, micBText, micBComboText]);

  const mbcRes = useMemo(() => {
    const micUgMl = parseStrictFinite(micText);
    const mbcUgMl = parseStrictFinite(mbcText);
    if (micUgMl === null || mbcUgMl === null) {
      return { ok: false as const, error: "MIC and MBC values are required." };
    }
    return computeMbcMicRatio({ micUgMl, mbcUgMl });
  }, [micText, mbcText]);

  const brothRes = useMemo(() => {
    const topConcUgMl = parseStrictFinite(topText);
    const steps = parseStrictFinite(stepsText);
    const replicates = parseStrictFinite(repText);
    if (topConcUgMl === null || steps === null || replicates === null) {
      return { ok: false as const, error: "Top conc, steps, and replicates are required." };
    }
    return computeBrothMicrodilution({ topConcUgMl, steps, replicates });
  }, [topText, stepsText, repText]);

  const activeResult = tab === "fic" ? ficRes : tab === "mbc" ? mbcRes : brothRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Antimicrobial FICI Synergy & MIC/MBC Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="mic-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Antimicrobial calculators">
          {(
            [
              ["fic", "FICI Synergy"],
              ["mbc", "MBC / MIC Ratio"],
              ["broth", "Broth Dilution"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`mic-tab-${id}`}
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

        {tab === "fic" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>MIC A Alone</span>
              <input
                data-testid="mic-a-alone"
                value={micAText}
                onChange={(e) => setMicAText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>MIC A Combo</span>
              <input
                value={micAComboText}
                onChange={(e) => setMicAComboText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>MIC B Alone</span>
              <input
                value={micBText}
                onChange={(e) => setMicBText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>MIC B Combo</span>
              <input
                value={micBComboText}
                onChange={(e) => setMicBComboText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "mbc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>MIC (µg/mL)</span>
              <input
                value={micText}
                onChange={(e) => setMicText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>MBC (µg/mL)</span>
              <input
                value={mbcText}
                onChange={(e) => setMbcText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "broth" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Top Conc (µg/mL)</span>
              <input
                value={topText}
                onChange={(e) => setTopText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Steps (2–12)</span>
              <input
                value={stepsText}
                onChange={(e) => setStepsText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Replicates</span>
              <input
                value={repText}
                onChange={(e) => setRepText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="mic-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : tab === "fic" && ficRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">FICI Sum</div>
              <div data-testid="mic-fici" className="text-regular-strong text-primary">
                {ficRes.fici.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Interaction</div>
              <div data-testid="mic-class" className="text-regular-strong text-primary">
                {ficRes.classification}
              </div>
            </div>
          </div>
        ) : tab === "mbc" && mbcRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">MBC / MIC Ratio</div>
              <div data-testid="mic-ratio" className="text-regular-strong text-primary">
                {mbcRes.ratio.toFixed(1)}×
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Activity</div>
              <div className="text-regular-strong text-primary">
                {mbcRes.activity}
              </div>
            </div>
          </div>
        ) : tab === "broth" && brothRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">2× Working Stock</div>
              <div data-testid="mic-stock2x" className="text-regular-strong text-primary">
                {brothRes.workingStock2xUgMl.toFixed(1)} µg/mL
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Final Well Conc.</div>
              <div className="text-regular-strong text-primary">
                {brothRes.wells[brothRes.wells.length - 1].concUgMl.toFixed(3)} µg/mL
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
