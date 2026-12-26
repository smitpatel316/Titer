// One-Way ANCOVA, Adjusted Means & Homogeneity-of-Slopes Panel (Roadmap S2-45).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  runAncovaSuite,
  type AncovaAdjustment,
  type AncovaGroupInput,
  type AncovaResult,
} from "../stats/column/ancova-suite";

const DEFAULT_ROWS = [
  "Control, 1, 13",
  "Control, 2, 13",
  "Control, 3, 15",
  "Control, 4, 19",
  "Drug A, 2, 21",
  "Drug A, 3, 21",
  "Drug A, 4, 23",
  "Drug A, 5, 27",
].join("\n");

function parseGroups(raw: string): AncovaGroupInput[] | { error: string } {
  const lines = raw
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { error: "Enter rows as: Group, X, Y" };
  const map = new Map<string, { x: number; y: number }[]>();
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i]!.split(/[,;\t]+/).map((t) => t.trim()).filter(Boolean);
    if (tokens.length !== 3) {
      return { error: `Row ${i + 1} must have 3 fields (Group, X, Y).` };
    }
    const x = Number(tokens[1]);
    const y = Number(tokens[2]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return { error: `Row ${i + 1} has a non-numeric X or Y value.` };
    }
    const list = map.get(tokens[0]!) ?? [];
    list.push({ x, y });
    map.set(tokens[0]!, list);
  }
  return Array.from(map.entries()).map(([name, points]) => ({ name, points }));
}

export function AncovaSuitePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: AncovaResult) => void;
}) {
  const [text, setText] = useState(DEFAULT_ROWS);
  const [adjustment, setAdjustment] = useState<AncovaAdjustment>("holm");

  const result = useMemo(() => {
    const parsed = parseGroups(text);
    if ("error" in parsed) return parsed;
    return runAncovaSuite(parsed, { adjustment });
  }, [text, adjustment]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          One-Way ANCOVA, Adjusted Means &amp; Slope Check
        </h2>
        <label className="flex items-center gap-1.5 text-secondary">
          <span>Correction</span>
          <select
            data-testid="anc-adj"
            value={adjustment}
            onChange={(e) => setAdjustment(e.target.value as AncovaAdjustment)}
            className="rounded border border-separator bg-control px-2 py-0.5 text-primary"
          >
            <option value="holm">Holm</option>
            <option value="bonferroni">Bonferroni</option>
          </select>
        </label>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-secondary">
          Observations (<code>Group, Covariate X, Response Y</code> per line)
        </span>
        <textarea
          data-testid="anc-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          className="rounded border border-separator bg-control p-2 font-mono text-small text-primary"
        />
      </label>

      {"error" in result ? (
        <div role="alert" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Group F</div>
              <div data-testid="anc-fgroup" className="text-regular-strong text-primary">
                {result.fGroup.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Group p-value</div>
              <div data-testid="anc-pgroup" className="text-regular-strong text-primary">
                {result.pGroup < 0.0001 ? result.pGroup.toExponential(2) : result.pGroup.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Common Slope</div>
              <div data-testid="anc-slope" className="text-regular-strong text-primary">
                {result.commonSlope.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Equal Slopes</div>
              <div data-testid="anc-slopes-ok" className="text-regular-strong text-primary">
                {result.slopesHomogeneous ? "Pass" : "Fail"}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-secondary">
            <span>
              Partial η² (Group): {result.partialEtaSqGroup.toFixed(3)} · Slopes p ={" "}
              {result.pSlopes.toFixed(4)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="anc-create-table"
                onClick={() => onCreateTable(result.table, result)}
              >
                Create Adjusted Means Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
