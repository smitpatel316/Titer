// Group-Sequential Interim Boundaries & Conditional Power Panel (Roadmap S2-63).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeGroupSequential,
  parseFractions,
  type AlphaSpendingFn,
} from "../stats/column/group-sequential";

function strictNum(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function GroupSequentialPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [fractionsText, setFractionsText] = useState("0.25, 0.50, 0.75, 1.0");
  const [alphaText, setAlphaText] = useState("0.05");
  const [spending, setSpending] = useState<AlphaSpendingFn>("obf");
  const [ifracText, setIfracText] = useState("0.5");
  const [zObsText, setZObsText] = useState("1.8");

  const result = useMemo(() => {
    const parsed = parseFractions(fractionsText);
    if (!parsed.ok) return parsed;
    const alpha = strictNum(alphaText);
    const ifrac = strictNum(ifracText);
    const zObs = strictNum(zObsText);
    if (alpha === null || ifrac === null || zObs === null) {
      return { ok: false as const, error: "α, interim fraction, and observed Z must be valid numbers." };
    }
    return computeGroupSequential({
      fractions: parsed.fractions,
      alpha,
      spending,
      interim: { fraction: ifrac, observedZ: zObs },
    });
  }, [fractionsText, alphaText, spending, ifracText, zObsText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <p className="text-secondary">Worked example prefilled — replace with your data before creating a table.</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Group-Sequential Interim Boundaries &amp; Conditional Power
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>Spending</span>
          <select
            data-testid="gs-spending-select"
            value={spending}
            onChange={(e) => setSpending(e.target.value as AlphaSpendingFn)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          >
            <option value="obf">O&apos;Brien-Fleming</option>
            <option value="pocock">Pocock</option>
            <option value="haybittle-peto">Haybittle-Peto</option>
          </select>
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className="col-span-2 flex flex-col gap-0.5 text-secondary">
          <span>Information fractions (ending at 1.0)</span>
          <input
            data-testid="gs-fractions-input"
            value={fractionsText}
            onChange={(e) => setFractionsText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
          />
        </label>
        <label className="flex flex-col gap-0.5 text-secondary">
          <span>Two-sided α</span>
          <input
            data-testid="gs-alpha-input"
            value={alphaText}
            onChange={(e) => setAlphaText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
        <label className="flex flex-col gap-0.5 text-secondary">
          <span>Interim Fraction</span>
          <input
            data-testid="gs-ifrac-input"
            value={ifracText}
            onChange={(e) => setIfracText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
        <label className="flex flex-col gap-0.5 text-secondary">
          <span>Observed Interim Z</span>
          <input
            data-testid="gs-zobs-input"
            value={zObsText}
            onChange={(e) => setZObsText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
      </div>

      {!result.ok ? (
        <div
          role="alert"
          data-testid="gs-error"
          className="rounded bg-control p-2 text-support-red"
        >
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Look 1 Z Boundary</div>
              <div data-testid="gs-first-z" className="text-regular-strong text-primary">
                {result.stages[0].zCrit.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Final Z Boundary</div>
              <div data-testid="gs-final-z" className="text-regular-strong text-primary">
                {result.stages[result.stages.length - 1].zCrit.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Conditional Power</div>
              <div data-testid="gs-cp" className="text-regular-strong text-primary">
                {result.conditionalPower
                  ? `${(result.conditionalPower.conditionalPower * 100).toFixed(1)}%`
                  : "—"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Verdict</div>
              <div data-testid="gs-verdict" className="text-regular-strong text-primary">
                {result.conditionalPower ? result.conditionalPower.verdict : "—"}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded border border-separator">
            <table className="w-full text-left text-micro">
              <thead className="bg-control text-secondary">
                <tr>
                  {result.tableData.columns.map((c) => (
                    <th key={c} className="px-2 py-1 font-medium">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.tableData.rows.map((row, idx) => (
                  <tr key={idx} className="border-t border-separator">
                    {row.map((cell, ci) => (
                      <td key={ci} className="px-2 py-1 font-mono text-primary">{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="gs-insert-btn"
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
