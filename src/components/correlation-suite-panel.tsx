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
  const [variables, setVariables] = useState([
    { name: "X", text: "1, 2, 3, 4, 5, 6, 7, 8" },
    { name: "Y", text: "2.1, 3.9, 6.2, 7.8, 10.1, 12.2, 13.9, 16.0" },
    { name: "Z", text: "5, 3, 7, 2, 8, 4, 6, 9" },
  ]);
  const [initialVariables] = useState(() => JSON.stringify(variables));
  const edited = JSON.stringify(variables) !== initialVariables;

  const parsed = useMemo(() => {
    const out: { name: string; values: number[] }[] = [];
    for (const v of variables) {
      const vals = parseStrictList(v.text);
      if ("error" in vals) return vals;
      out.push({ name: v.name.trim() || "Var", values: vals });
    }
    return out;
  }, [variables]);

  const matrix = useMemo(() => {
    if ("error" in parsed) return parsed;
    return computeCorrelationMatrix(parsed, method);
  }, [parsed, method]);

  const partial = useMemo(() => {
    if ("error" in parsed || parsed.length < 3) return { error: "needs 3 variables" };
    return computePartialCorrelation(parsed[0]!.values, parsed[1]!.values, parsed[2]!.values);
  }, [parsed]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Correlation Matrix &amp; Partial Correlation
        </h2>
        <div className="flex gap-1" role="group" aria-label="Correlation method">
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
              aria-pressed={method === id}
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

      {!edited && <p data-testid="corr-sample-note" className="text-secondary">{"Worked example data — edit the inputs to use your own data. Export is disabled until edited."}</p>}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {variables.map((v, i) => (
          <label key={i} className="flex flex-col gap-1 text-secondary">
            <span>{i === 2 ? `${v.name} (Control)` : v.name}</span>
            <input data-testid={i === 0 ? "corr-x" : i === 1 ? "corr-y" : i === 2 ? "corr-z" : `corr-v${i + 1}`} aria-label={`${v.name} values`} value={v.text} onChange={(e) => setVariables(variables.map((h, j) => (j === i ? { ...h, text: e.target.value } : h)))} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
          </label>
        ))}
      </div>
      <div className="flex gap-2">
        <Button size="small" data-testid="corr-add-var" onClick={() => setVariables([...variables, { name: `V${variables.length + 1}`, text: "" }])}>Add variable</Button>
        <Button size="small" data-testid="corr-remove-var" disabled={variables.length <= 2} onClick={() => setVariables(variables.slice(0, -1))}>Remove last variable</Button>
      </div>

      {"error" in matrix ? (
        <p role="alert" data-testid="corr-error" className="text-support-red">
          {matrix.error}
        </p>
      ) : (
        <>
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-separator text-secondary">
                <th scope="col" className="py-1">Var</th>
                {matrix.names.map((n) => (
                  <th scope="col" key={n} className="py-1">{n}</th>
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
              <Button size="small" variant="accent" data-testid="corr-create-table" disabled={!edited} onClick={() => onCreateTable(matrix.table, matrix)}>
                Create Matrix Table
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
