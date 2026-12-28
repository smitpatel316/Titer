// Exact Dunnett Many-to-One Multiple Comparisons Panel (Roadmap S2-155).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDunnettManyToOne,
  parseDunnettGroupsText,
} from "../stats/grouped/dunnett-many-to-one";

const DEFAULT_GROUPS = `Control: 10.1, 9.8, 10.5, 10.0, 9.6
Low: 11.2, 11.5, 10.9, 11.4, 11.1
Mid: 12.8, 13.1, 12.5, 13.0, 12.6
High: 14.2, 14.5, 13.9, 14.4, 14.0`;

export function DunnettManyToOnePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_GROUPS);
  const [alternative, setAlternative] = useState<"two-sided" | "greater" | "less">("two-sided");

  const result = useMemo(() => {
    const parsed = parseDunnettGroupsText(text);
    if (!parsed.ok) return parsed;
    return computeDunnettManyToOne({ groups: parsed.groups, controlIndex: 0, alpha: 0.05, alternative });
  }, [text, alternative]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="flex items-center gap-2">
        <span className="text-secondary">Alternative</span>
        {(["two-sided", "greater", "less"] as const).map((alt) => (
          <button
            key={alt}
            type="button"
            data-testid={`dunnett-alt-${alt}`}
            aria-pressed={alternative === alt}
            onClick={() => setAlternative(alt)}
            className={`rounded px-2.5 py-1 text-small-strong ${
              alternative === alt ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
            }`}
          >
            {alt}
          </button>
        ))}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Groups (first row = control; format: Name: v1, v2, …)</span>
        <textarea
          data-testid="dunnett-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control p-2 font-mono text-small text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="dunnett-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 rounded border border-separator bg-control p-2.5" data-testid="dunnett-output">
            <div>
              <div className="text-tiny text-secondary">Critical d (df={result.df})</div>
              <div className="font-mono text-primary">{result.criticalValue.toFixed(3)}</div>
            </div>
            <div>
              <div className="text-tiny text-secondary">Pooled SD</div>
              <div className="font-mono text-primary">{result.pooledSd.toFixed(4)}</div>
            </div>
            <div>
              <div className="text-tiny text-secondary">Significant</div>
              <div className="font-mono text-primary">
                {result.comparisons.filter((c) => c.significant).length} / {result.comparisons.length}
              </div>
            </div>
          </div>

          {onCreateTable && (
            <div className="flex justify-end">
              <Button variant="accent" data-testid="dunnett-insert-btn" onClick={() => onCreateTable(result.tableData)}>
                Insert Table
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
