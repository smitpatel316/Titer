// Multi-Variable Correlation Matrix & Partial Correlation Panel (Roadmap S2-34).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCorrelationMatrix,
  computePartialCorrelation,
  type CorrelationMatrixResult,
  type CorrelationMethod,
} from "../stats/xy/correlation-suite";

function parseStrictList(raw: string): number[] | { error: string } {
  const tokens = raw.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
  const out: number[] = [];
  for (const tok of tokens) {
    const n = Number(tok);
    if (!Number.isFinite(n)) return { error: `Invalid numeric token "${tok}".` };
    out.push(n);
  }
  return out;
}

export function CorrelationSuitePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: CorrelationMatrixResult) => void;
}) {
  const [method, setMethod] = useState<CorrelationMethod>("pearson");
  const [xText, setXText] = useState("1, 2, 3, 4, 5, 6, 7, 8");
  const [yText, setYText] = useState("2.1, 3.9, 6.2, 7.8, 10.1, 12.2, 13.9, 16.0");
  const [zText, setZText] = useState("5, 3, 7, 2, 8, 4, 6, 9");

  const parsed = useMemo(() => {
    const x = parseStrictList(xText);
    if ("error" in x) return x;
    const y = parseStrictList(yText);
    if ("error" in y) return y;
    const z = parseStrictList(zText);
    if ("error" in z) return z;
    return { x, y, z };
  }, [xText, yText, zText]);

  const matrix = useMemo(() => {
    if ("error" in parsed) return parsed;
    return computeCorrelationMatrix(
      [
        { name: "X", values: parsed.x },
        { name: "Y", values: parsed.y },
        { name: "Z", values: parsed.z },
      ],
      method,
    );
  }, [parsed, method]);

  const partial = useMemo(() => {
    if ("error" in parsed) return parsed;
    return computePartialCorrelation(parsed.x, parsed.y, parsed.z);
  }, [parsed]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Correlation Matrix &amp; Partial Correlation
        </h2>
        <div className="flex gap-1" role="tablist" aria-label="Correlation method">
          {(
            [
              ["pearson", "Pearson"],
              ["spearman", "Spearman"],
              ["kendall", "Kendall τ-b"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={method === id}
              data-testid={`corr-m-${id}`}
              onClick={() => setMethod(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                method === id
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-secondary">
          <span>X</span>
          <input data-testid="corr-x" value={xText} onChange={(e) => setXText(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Y</span>
          <input data-testid="corr-y" value={yText} onChange={(e) => setYText(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Z (Control)</span>
          <input data-testid="corr-z" value={zText} onChange={(e) => setZText(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
        </label>
      </div>

      {"error" in matrix ? (
        <p data-testid="corr-error" className="text-support-red">
          {matrix.error}
        </p>
      ) : (
        <>
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-separator text-secondary">
                <th className="py-1">Var</th>
                {matrix.names.map((n) => (
                  <th key={n} className="py-1">{n}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.names.map((name, i) => (
                <tr key={name} className="border-b border-separator/50">
                  <td className="py-1 font-medium text-primary">{name}</td>
                  {matrix.matrix[i]!.map((cell, j) => (
                    <td
                      key={`${name}-${matrix.names[j]}`}
                      data-testid={`corr-cell-${i}-${j}`}
                      className="py-1"
                    >
                      {cell.r.toFixed(3)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>

          {!("error" in partial) && (
            <div data-testid="corr-partial" className="rounded bg-control p-2 text-secondary">
              Partial correlation: <strong className="text-primary">{partial.summary}</strong>
            </div>
          )}

          {onCreateTable && (
            <div className="flex justify-end">
              <Button size="small" variant="accent" data-testid="corr-create-table" onClick={() => onCreateTable(matrix.table, matrix)}>
                Create Matrix Table
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
