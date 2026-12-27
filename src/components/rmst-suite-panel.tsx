// Restricted Mean Survival Time (RMST) Comparison Panel (Roadmap S2-65).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeRmstComparison,
  parseSurvivalArm,
} from "../stats/survival/rmst-suite";

const DEFAULT_ARM_A = [
  "4, 1",
  "6, 1",
  "8, 1",
  "10, 1",
  "11, 1",
  "13, 1",
  "15, 0",
  "18, 1",
  "20, 1",
  "24, 0",
].join("\n");

const DEFAULT_ARM_B = [
  "6, 1",
  "12, 1",
  "18, 0",
  "20, 0",
  "22, 1",
  "24, 0",
  "24, 0",
  "24, 0",
  "24, 0",
  "24, 0",
].join("\n");

export function RmstSuitePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [armAText, setArmAText] = useState(DEFAULT_ARM_A);
  const [armBText, setArmBText] = useState(DEFAULT_ARM_B);
  const [tauText, setTauText] = useState("24");
  const [alphaText, setAlphaText] = useState("0.05");

  const result = useMemo(() => {
    if (tauText.trim() === "") {
      return { ok: false as const, error: "Truncation time τ is required." };
    }
    const tau = Number(tauText);
    const parsedA = parseSurvivalArm(armAText);
    if (!parsedA.ok) return { ok: false as const, error: `Control: ${parsedA.error}` };
    const parsedB = parseSurvivalArm(armBText);
    if (!parsedB.ok) return { ok: false as const, error: `Treatment: ${parsedB.error}` };
    return computeRmstComparison({
      armA: parsedA.obs,
      armB: parsedB.obs,
      tau,
      alpha: Number(alphaText),
    });
  }, [armAText, armBText, tauText, alphaText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <p className="text-secondary">Worked example prefilled — replace with your data before creating a table.</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Restricted Mean Survival Time (RMST) Two-Arm Comparison
        </h2>
        <div className="flex flex-wrap gap-2">
          <label className="flex items-center gap-1 text-secondary">
            <span>τ (truncation)</span>
            <input
              data-testid="rmst-tau-input"
              value={tauText}
              onChange={(e) => setTauText(e.target.value)}
              className="w-16 rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
          <label className="flex items-center gap-1 text-secondary">
            <span>α</span>
            <select
              data-testid="rmst-alpha-select"
              value={alphaText}
              onChange={(e) => setAlphaText(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            >
              <option value="0.05">0.05 (95% CI)</option>
              <option value="0.01">0.01 (99% CI)</option>
              <option value="0.10">0.10 (90% CI)</option>
            </select>
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Control Arm (time, event 0/1)</span>
          <textarea
            data-testid="rmst-arm-a-input"
            rows={5}
            value={armAText}
            onChange={(e) => setArmAText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Treatment Arm (time, event 0/1)</span>
          <textarea
            data-testid="rmst-arm-b-input"
            rows={5}
            value={armBText}
            onChange={(e) => setArmBText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
      </div>

      {!result.ok ? (
        <div
          role="alert"
          data-testid="rmst-error"
          className="rounded bg-control p-2 text-support-red"
        >
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">RMST (Control)</div>
              <div data-testid="rmst-a" className="text-regular-strong text-primary">
                {result.armA.rmst.toFixed(2)}
              </div>
              <div className="text-micro text-secondary">
                SE {result.armA.se.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">RMST (Treatment)</div>
              <div data-testid="rmst-b" className="text-regular-strong text-primary">
                {result.armB.rmst.toFixed(2)}
              </div>
              <div className="text-micro text-secondary">
                SE {result.armB.se.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Δ RMST (B − A)</div>
              <div data-testid="rmst-diff" className="text-regular-strong text-primary">
                {result.diff >= 0 ? `+${result.diff.toFixed(2)}` : result.diff.toFixed(2)}
              </div>
              <div className="text-micro text-secondary">
                [{result.diffCi[0].toFixed(2)}, {result.diffCi[1].toFixed(2)}]
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Two-Sided p</div>
              <div data-testid="rmst-p" className="text-regular-strong text-primary">
                {result.pValue < 1e-4 ? result.pValue.toExponential(2) : result.pValue.toFixed(4)}
              </div>
              <div className="text-micro text-secondary">
                Ratio {result.rmstRatio !== null ? result.rmstRatio.toFixed(2) : "—"}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="rmst-insert-btn"
              onClick={() => onCreateTable?.(result.tableData)}
            >
              Insert Table
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
