// Homogeneity of Variance Panel (Roadmap S2-69).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeVarianceHomogeneity,
  parseLabeledGroups,
} from "../stats/column/variance-homogeneity";

const DEFAULT_GROUPS = [
  "Control: 10.1, 10.3, 9.9, 10.2, 10.0, 10.1",
  "LowDose: 10.0, 10.5, 9.6, 10.4, 9.8, 10.2",
  "HighDose: 6.0, 14.5, 8.2, 15.8, 5.5, 16.0",
].join("\n");

export function VarianceHomogeneityPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [groupsText, setGroupsText] = useState(DEFAULT_GROUPS);
  const [alphaText, setAlphaText] = useState("0.05");

  const result = useMemo(() => {
    const parsed = parseLabeledGroups(groupsText);
    if (!parsed.ok) return parsed;
    return computeVarianceHomogeneity(parsed.groups, Number(alphaText));
  }, [groupsText, alphaText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Homogeneity of Variance (Brown-Forsythe, Levene, Bartlett, F_max)
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>α</span>
          <select
            data-testid="vh-alpha-select"
            value={alphaText}
            onChange={(e) => setAlphaText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          >
            <option value="0.05">0.05</option>
            <option value="0.01">0.01</option>
            <option value="0.10">0.10</option>
          </select>
        </label>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Groups (one per line: Name: v1, v2, ...)</span>
        <textarea
          data-testid="vh-groups-input"
          rows={4}
          value={groupsText}
          onChange={(e) => setGroupsText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="vh-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Brown-Forsythe p</div>
              <div data-testid="vh-bf-p" className="text-regular-strong text-primary">
                {result.brownForsytheP < 1e-4
                  ? result.brownForsytheP.toExponential(2)
                  : result.brownForsytheP.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Bartlett p</div>
              <div data-testid="vh-bartlett-p" className="text-regular-strong text-primary">
                {result.bartlettP !== null
                  ? result.bartlettP < 1e-4
                    ? result.bartlettP.toExponential(2)
                    : result.bartlettP.toFixed(4)
                  : "—"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Hartley F_max</div>
              <div data-testid="vh-fmax" className="text-regular-strong text-primary">
                {result.hartleyFMax !== null ? result.hartleyFMax.toFixed(1) : "∞"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Verdict</div>
              <div data-testid="vh-verdict" className="text-regular-strong text-primary">
                {result.verdict}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="vh-insert-btn"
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
