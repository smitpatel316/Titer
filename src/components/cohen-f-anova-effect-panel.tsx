import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCohenFAnova, parseCohenFNum } from "../stats/column/cohen-f-anova-effect";

export function CohenFAnovaEffectPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [mode, setMode] = useState<"from-eta2" | "from-f-stat">("from-eta2");
  const [eta2, setEta2] = useState("0.14");
  const [fStat, setFStat] = useState("4.8");
  const [df1, setDf1] = useState("3");
  const [df2, setDf2] = useState("76");
  const [totalN, setTotalN] = useState("80");

  const result = useMemo(() => {
    const n = parseCohenFNum(totalN);
    if (n === null) return { ok: false as const, error: "Total N must be a finite integer >= 2." };
    if (mode === "from-eta2") {
      const e = parseCohenFNum(eta2);
      if (e === null) return { ok: false as const, error: "Partial eta^2 must be a finite number in [0, 1)." };
      return computeCohenFAnova({ mode, partialEtaSq: e, totalN: n });
    }
    const f = parseCohenFNum(fStat); const d1 = parseCohenFNum(df1); const d2 = parseCohenFNum(df2);
    if (f === null || d1 === null || d2 === null) return { ok: false as const, error: "F, df1, and df2 must be finite numbers." };
    return computeCohenFAnova({ mode, fStat: f, df1: d1, df2: d2, totalN: n });
  }, [mode, eta2, fStat, df1, df2, totalN]);

  return (
    <div data-testid="cohen-f-anova-effect-panel" className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Input mode</span>
          <select aria-label="Input mode" data-testid="cf-mode" value={mode} onChange={(e) => setMode(e.target.value as "from-eta2" | "from-f-stat")} className="rounded border border-separator bg-control px-2 py-1 text-primary">
            <option value="from-eta2">From partial eta^2</option>
            <option value="from-f-stat">From F(df1, df2)</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Total sample size (N)</span>
          <input aria-label="Total sample size N" value={totalN} onChange={(e) => setTotalN(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
        {mode === "from-eta2" ? (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Partial eta^2</span>
            <input aria-label="Partial eta squared" value={eta2} onChange={(e) => setEta2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
          </label>
        ) : (
          <>
            <label className="flex flex-col gap-1 text-secondary"><span>F statistic</span><input aria-label="F statistic" value={fStat} onChange={(e) => setFStat(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Numerator df1</span><input aria-label="Numerator df1" value={df1} onChange={(e) => setDf1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Denominator df2</span><input aria-label="Denominator df2" value={df2} onChange={(e) => setDf2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </>
        )}
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="cf-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cf-output">
            f={result.cohenF === null ? "undefined (overflow)" : result.cohenF.toFixed(4)} · f^2={result.cohenFSquared === null ? "undefined (overflow)" : result.cohenFSquared.toFixed(4)} · eta^2={result.partialEtaSq.toFixed(4)} · {result.benchmarkBand}
          </div>
          {onCreateTable && <Button data-testid="cf-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
