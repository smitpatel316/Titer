// Multiple-Testing FDR & Differential Expression Volcano Panel (Roadmap S2-61).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeFdrSuite,
  parseFdrTable,
  type FdrMethod,
} from "../stats/column/fdr-qvalue-suite";

const DEFAULT_DATA = [
  "TP53, 2.4, 0.0005",
  "BRCA1, -1.9, 0.002",
  "MYC, 1.4, 0.015",
  "CDK2, -0.8, 0.025",
  "AKT1, 1.1, 0.04",
  "GAPDH, 0.1, 0.62",
  "ACTB, -0.2, 0.78",
  "TUBA1A, 0.05, 0.91",
].join("\n");

export function FdrQvaluePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_DATA);
  const [method, setMethod] = useState<FdrMethod>("bh");
  const [alphaText, setAlphaText] = useState("0.05");
  const [fcText, setFcText] = useState("1.0");

  const result = useMemo(() => {
    if (alphaText.trim() === "" || fcText.trim() === "") {
      return { ok: false as const, error: "FDR alpha and |log2FC| cutoff are required." };
    }
    const fdrAlpha = Number(alphaText);
    const fcCutoff = Number(fcText);
    const parsed = parseFdrTable(dataText);
    if (!parsed.ok) return parsed;
    return computeFdrSuite({ rows: parsed.rows, method, fdrAlpha, fcCutoff });
  }, [dataText, method, alphaText, fcText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <p className="text-secondary">Worked example prefilled — replace with your data before creating a table.</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          FDR &amp; Differential Expression (BH, BY, Holm, Storey q)
        </h2>
        <div className="flex flex-wrap gap-2">
          <label className="flex items-center gap-1 text-secondary">
            <span>Method</span>
            <select
              data-testid="fdr-method-select"
              value={method}
              onChange={(e) => setMethod(e.target.value as FdrMethod)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            >
              <option value="bh">BH (FDR)</option>
              <option value="by">BY (Dependent)</option>
              <option value="holm">Holm (FWER)</option>
              <option value="storey">Storey q-value</option>
            </select>
          </label>
          <label className="flex items-center gap-1 text-secondary">
            <span>α</span>
            <input
              data-testid="fdr-alpha-input"
              value={alphaText}
              onChange={(e) => setAlphaText(e.target.value)}
              className="w-16 rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
          <label className="flex items-center gap-1 text-secondary">
            <span>|log2FC|</span>
            <input
              data-testid="fdr-fc-input"
              value={fcText}
              onChange={(e) => setFcText(e.target.value)}
              className="w-16 rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
        </div>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Features (feature, log2FC, pValue per line)</span>
        <textarea
          data-testid="fdr-data-input"
          rows={5}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div
          role="alert"
          data-testid="fdr-error"
          className="rounded bg-control p-2 text-support-red"
        >
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Storey π₀</div>
              <div data-testid="fdr-pi0" className="text-regular-strong text-primary">
                {result.pi0.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Up</div>
              <div data-testid="fdr-up-count" className="text-regular-strong text-primary">
                {result.upCount}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Down</div>
              <div data-testid="fdr-down-count" className="text-regular-strong text-primary">
                {result.downCount}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">NS</div>
              <div data-testid="fdr-ns-count" className="text-regular-strong text-primary">
                {result.nsCount}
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
                {result.tableData.rows.slice(0, 6).map((row, idx) => (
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
              data-testid="fdr-insert-btn"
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
