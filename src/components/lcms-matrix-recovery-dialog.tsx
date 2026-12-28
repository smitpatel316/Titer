// ICH M10 LC-MS/MS Matrix Factor, Carryover & ISR Compliance Dialog (Roadmap D4-80).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeIsrCompliance,
  computeLcmsCarryover,
  computeMatrixRecovery,
  parseIsrPairsText,
  parseStrictFinite,
} from "../lib/lcms-matrix-recovery-calc";

const DEFAULT_ISR = ["100, 108", "250, 232", "50, 56", "80, 72", "150, 195", "40, 44"].join("\n");

export function LcmsMatrixRecoveryDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"matrix-recovery" | "carryover" | "isr">("matrix-recovery");

  const [neat, setNeat] = useState("10000");
  const [post, setPost] = useState("8500");
  const [pre, setPre] = useState("6800");
  const [isNeat, setIsNeat] = useState("5000");
  const [isPost, setIsPost] = useState("4250");

  const [blank, setBlank] = useState("150");
  const [lloq, setLloq] = useState("1000");
  const [isBlank, setIsBlank] = useState("100");
  const [isLloq, setIsLloq] = useState("5000");

  const [isrText, setIsrText] = useState(DEFAULT_ISR);
  const [method, setMethod] = useState<"small-molecule" | "lba">("small-molecule");

  const mrRes = useMemo(() => {
    const vals = [neat, post, pre, isNeat, isPost].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All peak areas must be finite numbers." };
    }
    const [vn, vp, vr, vin, vip] = vals as number[];
    return computeMatrixRecovery({
      neatArea: vn,
      postSpikeArea: vp,
      preSpikeArea: vr,
      isNeatArea: vin,
      isPostArea: vip,
    });
  }, [neat, post, pre, isNeat, isPost]);

  const coRes = useMemo(() => {
    const vals = [blank, lloq, isBlank, isLloq].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "Blank and LLOQ peak areas must be finite numbers." };
    }
    const [vb, vl, vib, vil] = vals as number[];
    return computeLcmsCarryover({
      blankArea: vb,
      lloqArea: vl,
      isBlankArea: vib,
      isLloqArea: vil,
    });
  }, [blank, lloq, isBlank, isLloq]);

  const isrRes = useMemo(() => {
    const parsed = parseIsrPairsText(isrText);
    if (!parsed.ok) return parsed;
    return computeIsrCompliance({ pairs: parsed.pairs, method });
  }, [isrText, method]);

  const activeResult = tab === "matrix-recovery" ? mrRes : tab === "carryover" ? coRes : isrRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="ICH M10 LC-MS/MS Matrix Effect, Carryover & ISR"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="lcms-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="LC-MS QC calculators">
          {(
            [
              ["matrix-recovery", "Matrix & Recovery"],
              ["carryover", "Carryover %"],
              ["isr", "ISR Compliance"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`lcms-tab-${id}`}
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

        {tab === "matrix-recovery" && (
          <div className="grid grid-cols-5 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Neat Area</span>
              <input data-testid="lcms-neat" value={neat} onChange={(e) => setNeat(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Post-Spike</span>
              <input value={post} onChange={(e) => setPost(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Pre-Spike</span>
              <input value={pre} onChange={(e) => setPre(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>IS Neat</span>
              <input value={isNeat} onChange={(e) => setIsNeat(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>IS Post</span>
              <input value={isPost} onChange={(e) => setIsPost(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "carryover" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Blank Area</span>
              <input data-testid="lcms-blank" value={blank} onChange={(e) => setBlank(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>LLOQ Area</span>
              <input value={lloq} onChange={(e) => setLloq(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>IS Blank</span>
              <input value={isBlank} onChange={(e) => setIsBlank(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>IS LLOQ</span>
              <input value={isLloq} onChange={(e) => setIsLloq(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "isr" && (
          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Assay Method</span>
              <select
                data-testid="lcms-method"
                value={method}
                onChange={(e) => setMethod(e.target.value as "small-molecule" | "lba")}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              >
                <option value="small-molecule">Small Molecule (±20%)</option>
                <option value="lba">Ligand Binding Assay (±30%)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>ISR Pairs (original, repeat)</span>
              <textarea data-testid="lcms-isr-input" rows={4} value={isrText} onChange={(e) => setIsrText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="lcms-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "matrix-recovery" && mrRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Recovery</div>
                  <div data-testid="lcms-rec" className="text-regular-strong text-primary">
                    {mrRes.recoveryPct.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Process Eff.</div>
                  <div className="text-regular-strong text-primary">
                    {mrRes.processEfficiencyPct.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">IS-Norm MF</div>
                  <div data-testid="lcms-mf" className="text-regular-strong text-primary">
                    {mrRes.isNormalizedMf !== null ? mrRes.isNormalizedMf.toFixed(2) : "—"}
                  </div>
                </div>
              </>
            )}
            {tab === "carryover" && coRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Analyte %</div>
                  <div data-testid="lcms-co-pct" className="text-regular-strong text-primary">
                    {coRes.analyteCarryoverPct.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">IS %</div>
                  <div className="text-regular-strong text-primary">
                    {coRes.isCarryoverPct !== null ? `${coRes.isCarryoverPct.toFixed(1)}%` : "—"}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Verdict</div>
                  <div className="text-regular-strong text-primary">
                    {coRes.overallPass ? "PASS" : "FAIL"}
                  </div>
                </div>
              </>
            )}
            {tab === "isr" && isrRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Pass Rate</div>
                  <div data-testid="lcms-isr-rate" className="text-regular-strong text-primary">
                    {isrRes.passPct.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Passing Pairs</div>
                  <div className="text-regular-strong text-primary">
                    {isrRes.passCount} / {isrRes.totalPairs}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">ICH M10</div>
                  <div className="text-regular-strong text-primary">
                    {isrRes.compliant ? "COMPLIANT" : "FAIL"}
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
