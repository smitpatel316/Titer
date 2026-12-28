// Nonparametric Mann-Whitney / Hodges-Lehmann Equivalence (TOST) Panel (Roadmap S2-148).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeNonparamTost,
  parseNumberSeries,
  parseStrictFinite,
} from "../stats/column/nonparam-equivalence-tost";

export function NonparamEquivalenceTostPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [groupAText, setGroupAText] = useState("10.0, 10.1, 9.9, 10.2, 10.0, 9.8, 10.1, 9.9");
  const [groupBText, setGroupBText] = useState("10.1, 10.0, 10.2, 9.9, 10.1, 10.0, 10.0, 9.9");
  const [margin, setMargin] = useState("0.5");

  const result = useMemo(() => {
    const a = parseNumberSeries(groupAText);
    if (!a.ok) return a;
    const b = parseNumberSeries(groupBText);
    if (!b.ok) return b;
    const m = parseStrictFinite(margin);
    if (m === null) return { ok: false as const, error: "Equivalence margin must be a finite number > 0." };
    return computeNonparamTost({ groupA: a.values, groupB: b.values, margin: m });
  }, [groupAText, groupBText, margin]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Nonparametric Equivalence (Mann–Whitney / HL TOST)
        </h2>
        {result.ok && (
          <span className="text-secondary">
            nA = {result.nA}, nB = {result.nB} · ±{result.margin} margin
          </span>
        )}
      </div>

      <div className="grid grid-cols-5 gap-2">
        <label className="col-span-2 flex flex-col gap-1 text-secondary">
          <span>Group A</span>
          <textarea data-testid="npt-a" rows={2} value={groupAText} onChange={(e) => setGroupAText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
        <label className="col-span-2 flex flex-col gap-1 text-secondary">
          <span>Group B</span>
          <textarea data-testid="npt-b" rows={2} value={groupBText} onChange={(e) => setGroupBText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Margin (±)</span>
          <input data-testid="npt-margin" value={margin} onChange={(e) => setMargin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="npt-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Verdict</div>
              <div data-testid="npt-verdict" className="text-regular-strong text-primary">
                {result.equivalent ? "Equivalent" : "Not Equivalent"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">HL Shift (B − A)</div>
              <div data-testid="npt-hl" className="text-regular-strong text-primary">
                {result.hodgesLehmann.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">TOST p-value</div>
              <div className="text-regular-strong text-primary">
                {result.pTost < 1e-4 ? result.pTost.toExponential(1) : result.pTost.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              90% HL CI: [{result.ciLow.toFixed(3)}, {result.ciHigh.toFixed(3)}]
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="npt-insert-btn"
                onClick={() => onCreateTable(result.tableData)}
              >
                Insert Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
