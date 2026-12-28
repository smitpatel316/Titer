// Variable-Subgroup Shewhart p- and u-Charts with Laney sigma_z Panel (Roadmap S2-151).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAttributeChart,
  parseAttributeSubgroupsText,
} from "../stats/column/shewhart-p-u-chart";

const DEFAULT_P_ROWS = `Subgroup,count,n
S1,4,100
S2,6,120
S3,5,100
S4,18,100
S5,4,110
S6,5,100`;

export function ShewhartPUChartPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [chartType, setChartType] = useState<"p" | "u">("p");
  const [text, setText] = useState(DEFAULT_P_ROWS);

  const result = useMemo(() => {
    const parsed = parseAttributeSubgroupsText(text);
    if (!parsed.ok) return parsed;
    return computeAttributeChart({ rows: parsed.rows, chartType });
  }, [text, chartType]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="flex items-center gap-2">
        <span className="text-secondary">Chart type</span>
        {(["p", "u"] as const).map((t) => (
          <button
            key={t}
            type="button"
            data-testid={`shewhart-type-${t}`}
            aria-pressed={chartType === t}
            onClick={() => setChartType(t)}
            className={`rounded px-2.5 py-1 text-small-strong ${
              chartType === t
                ? "bg-accent text-on-accent"
                : "bg-control text-secondary hover:text-primary"
            }`}
          >
            {t}-chart ({t === "p" ? "Proportion" : "Rate"})
          </button>
        ))}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Subgroups ([label,] count, n — one per line)</span>
        <textarea
          data-testid="shewhart-input"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control p-2 font-mono text-small text-primary"
        />
      </label>

      {!result.ok ? (
        <div
          role="alert"
          data-testid="shewhart-error"
          className="rounded border border-danger bg-control px-3 py-2 text-danger"
        >
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2 rounded border border-separator bg-control p-2.5">
            <div>
              <div className="text-tiny text-secondary">Center ({result.chartType}̄)</div>
              <div data-testid="shewhart-center" className="font-mono text-primary">
                {result.center.toFixed(4)}
              </div>
            </div>
            <div>
              <div className="text-tiny text-secondary">Laney σz</div>
              <div data-testid="shewhart-sigmaz" className="font-mono text-primary">
                {result.sigmaZ.toFixed(3)}
              </div>
            </div>
            <div>
              <div className="text-tiny text-secondary">Standard OOC</div>
              <div data-testid="shewhart-ooc" className="font-mono text-primary">
                {result.oocCount}
              </div>
            </div>
            <div>
              <div className="text-tiny text-secondary">Laney OOC</div>
              <div data-testid="shewhart-laney-ooc" className="font-mono text-primary">
                {result.laneyOocCount}
              </div>
            </div>
          </div>

          {onCreateTable && (
            <div className="flex justify-end">
              <Button
                variant="accent"
                data-testid="shewhart-insert-btn"
                onClick={() => onCreateTable(result.tableData)}
              >
                Insert Table
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
