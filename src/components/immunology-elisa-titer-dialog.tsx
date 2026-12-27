// Immunology ELISA & Neutralization Titer Dialog (Roadmap D4-38).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeGmtCohort,
  computeNt50Interpolation,
  computeSerialDilutionPlan,
  parseNt50Rows,
  parsePositiveSeries,
  parseStrictFinite,
} from "../lib/immunology-elisa-titer";

const DEFAULT_PRE = "20, 40, 20, 80, 40, 20";
const DEFAULT_POST = "160, 320, 640, 320, 1280, 160";
const DEFAULT_NT50 = "20, 96\n80, 88\n320, 64\n1280, 28\n5120, 9";

export function ImmunologyElisaTiterDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"gmt" | "nt50" | "dilution">("gmt");
  const [preText, setPreText] = useState(DEFAULT_PRE);
  const [postText, setPostText] = useState(DEFAULT_POST);
  const [nt50Text, setNt50Text] = useState(DEFAULT_NT50);
  const [startDilText, setStartDilText] = useState("20");
  const [foldText, setFoldText] = useState("2");
  const [stepsText, setStepsText] = useState("8");
  const [volText, setVolText] = useState("100");

  const gmtOut = useMemo(() => {
    const post = parsePositiveSeries(postText);
    if (!post.ok) return post;
    if (preText.trim() === "") {
      return computeGmtCohort({ postTiters: post.values });
    }
    const pre = parsePositiveSeries(preText);
    if (!pre.ok) return pre;
    return computeGmtCohort({ preTiters: pre.values, postTiters: post.values });
  }, [preText, postText]);

  const nt50Out = useMemo(() => {
    const parsed = parseNt50Rows(nt50Text);
    if (!parsed.ok) return parsed;
    return computeNt50Interpolation(parsed.points);
  }, [nt50Text]);

  const dilOut = useMemo(() => {
    const startDilution = parseStrictFinite(startDilText);
    const foldFactor = parseStrictFinite(foldText);
    const steps = parseStrictFinite(stepsText);
    const finalVolumeUl = parseStrictFinite(volText);
    if (
      startDilution === null ||
      foldFactor === null ||
      steps === null ||
      finalVolumeUl === null
    ) {
      return { ok: false as const, error: "All dilution parameters must be finite numbers." };
    }
    return computeSerialDilutionPlan({ startDilution, foldFactor, steps, finalVolumeUl });
  }, [startDilText, foldText, stepsText, volText]);

  const activeResult = tab === "gmt" ? gmtOut : tab === "nt50" ? nt50Out : dilOut;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Immunology ELISA & Neutralization Titer"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="imm-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Immunology calculators">
          {(
            [
              ["gmt", "GMT / GMFR"],
              ["nt50", "NT50 Interpolation"],
              ["dilution", "Serial Dilution"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`imm-tab-${id}`}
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

        {tab === "gmt" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Pre titers (optional, paired)</span>
              <input
                data-testid="imm-pre-input"
                value={preText}
                onChange={(e) => setPreText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Post titers</span>
              <input
                data-testid="imm-post-input"
                value={postText}
                onChange={(e) => setPostText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
              />
            </label>
          </div>
        )}

        {tab === "nt50" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Serum dilution, % neutralization (one pair per line)</span>
            <textarea
              data-testid="imm-nt50-input"
              rows={5}
              value={nt50Text}
              onChange={(e) => setNt50Text(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
            />
          </label>
        )}

        {tab === "dilution" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Start (1:X)</span>
              <input
                data-testid="imm-start-input"
                value={startDilText}
                onChange={(e) => setStartDilText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Fold Factor</span>
              <input
                data-testid="imm-fold-input"
                value={foldText}
                onChange={(e) => setFoldText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Steps</span>
              <input
                data-testid="imm-steps-input"
                value={stepsText}
                onChange={(e) => setStepsText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Final Vol (µL)</span>
              <input
                data-testid="imm-vol-input"
                value={volText}
                onChange={(e) => setVolText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="imm-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : tab === "gmt" && gmtOut.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Post GMT</div>
              <div data-testid="imm-gmt" className="text-regular-strong text-primary">
                {gmtOut.gmtPost.toFixed(1)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">GMFR</div>
              <div data-testid="imm-gmfr" className="text-regular-strong text-primary">
                {gmtOut.gmfr !== null ? `${gmtOut.gmfr.toFixed(2)}×` : "—"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Seroconversion (≥4×)</div>
              <div data-testid="imm-seroconv" className="text-regular-strong text-primary">
                {gmtOut.seroconversionPct !== null ? `${gmtOut.seroconversionPct.toFixed(1)}%` : "—"}
              </div>
            </div>
          </div>
        ) : tab === "nt50" && nt50Out.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">NT50 Titer</div>
              <div data-testid="imm-nt50" className="text-regular-strong text-primary">
                1:{nt50Out.nt50.toFixed(1)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">log₁₀(NT50)</div>
              <div className="text-regular-strong text-primary">
                {nt50Out.log10Nt50.toFixed(4)}
              </div>
            </div>
          </div>
        ) : tab === "dilution" && dilOut.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Transfer Volume</div>
              <div data-testid="imm-transfer" className="text-regular-strong text-primary">
                {dilOut.transferUl.toFixed(1)} µL
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Well 1 Initial</div>
              <div className="text-regular-strong text-primary">
                {dilOut.initialWell1Ul.toFixed(1)} µL
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Final Dilution</div>
              <div className="text-regular-strong text-primary">
                1:{dilOut.steps[dilOut.steps.length - 1].dilution.toFixed(0)}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
