// Publication P-Value, FDR & Compact Letter Display Dialog (Roadmap S2-24).
import { useEffect, useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  formatManuscriptStats,
  type AdjustmentMethod,
  type CitationStyle,
  type ManuscriptStatsResult,
  type PairwiseComparisonInput,
} from "../lib/manuscript-stats-format";
import { SampleDataBanner, workbenchTextareaCls } from "./sample-data-banner";

const DEFAULT_COMPARISONS: PairwiseComparisonInput[] = [
  { id: "c1", groupA: "Ctrl", groupB: "Low", pValue: 0.24 },
  { id: "c2", groupA: "Ctrl", groupB: "High", pValue: 0.0004 },
  { id: "c3", groupA: "Low", groupB: "High", pValue: 0.018 },
];

// Sweep 176 C3: comparisons are editable paste-in text seeded from the
// props — or the labelled sample above, with create-table disabled
// until the sample is edited.
const comparisonsToText = (comparisons: readonly PairwiseComparisonInput[]): string =>
  comparisons.map((c) => `${c.groupA}, ${c.groupB}, ${c.pValue}`).join("\n");

function parseComparisonsText(
  text: string,
): { comparisons: PairwiseComparisonInput[]; error: string | null } {
  const comparisons: PairwiseComparisonInput[] = [];
  for (const line of text.split(/\n+/)) {
    const t = line.trim();
    if (!t) continue;
    const fields = t.split(",").map((f) => f.trim());
    const [groupA, groupB, pText, ...extra] = fields;
    const pValue = Number(pText);
    if (!groupA || !groupB || extra.length > 0 || !Number.isFinite(pValue)) {
      return {
        comparisons: [],
        error: `Comparison line "${t}" is not "group A, group B, p-value" with a numeric p-value.`,
      };
    }
    comparisons.push({ id: `c${comparisons.length + 1}`, groupA, groupB, pValue });
  }
  return { comparisons, error: null };
}

export function ManuscriptStatsDialog({
  open,
  onClose,
  comparisons: comparisonsProp,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  comparisons?: readonly PairwiseComparisonInput[];
  onCreateTable?: (table: TableData, result: ManuscriptStatsResult) => void;
}) {
  const isSample = comparisonsProp === undefined;
  const seedText = comparisonsToText(comparisonsProp ?? DEFAULT_COMPARISONS);
  const [text, setText] = useState(seedText);
  const sampleUnedited = isSample && text === seedText;
  useEffect(() => {
    setText(seedText);
    // Content signature: an equivalent recreated prop must not clobber edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedText]);

  const [adjustment, setAdjustment] = useState<AdjustmentMethod>("bh");
  const [style, setStyle] = useState<CitationStyle>("nature");

  const parsed = useMemo(() => parseComparisonsText(text), [text]);
  const result = useMemo(
    () =>
      parsed.error
        ? { error: parsed.error }
        : formatManuscriptStats(parsed.comparisons, { adjustment, style }),
    [parsed, adjustment, style],
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Manuscript P-Value, FDR & Compact Letter Display"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable ? (
          <Button
            variant="accent"
            data-testid="ms-create-table"
            disabled={"error" in result || sampleUnedited}
            onClick={() => {
              if (!("error" in result)) onCreateTable(result.table, result);
            }}
          >
            Create Summary Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        {sampleUnedited && <SampleDataBanner testId="ms-sample-banner" />}
        <label className="flex flex-col gap-1">
          <span className="text-secondary">
            Comparisons — one per line: group A, group B, p-value (every pair, for the letter display)
          </span>
          <textarea
            data-testid="ms-comparisons-input"
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className={workbenchTextareaCls}
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-secondary">
            <span>Adjustment</span>
            <select
              data-testid="ms-adjustment"
              value={adjustment}
              onChange={(e) => setAdjustment(e.target.value as AdjustmentMethod)}
              className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
            >
              <option value="bh">Benjamini-Hochberg (FDR)</option>
              <option value="holm">Holm-Bonferroni</option>
              <option value="none">None (unadjusted)</option>
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-secondary">
            <span>Journal style</span>
            <select
              data-testid="ms-style"
              value={style}
              onChange={(e) => setStyle(e.target.value as CitationStyle)}
              className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
            >
              <option value="nature">Nature</option>
              <option value="apa">APA</option>
              <option value="nejm">NEJM</option>
              <option value="graphpad">GraphPad stars</option>
            </select>
          </label>
        </div>

        {"error" in result ? (
          <p data-testid="ms-error" className="text-support-red">
            {result.error}
          </p>
        ) : (
          <>
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-separator text-secondary">
                  <th className="py-1">Comparison</th>
                  <th className="py-1">Raw p</th>
                  <th className="py-1">Adj p</th>
                  <th className="py-1">Formatted</th>
                  <th className="py-1">Stars</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((r) => (
                  <tr
                    key={r.id}
                    data-testid={`ms-row-${r.id}`}
                    className="border-b border-separator/50"
                  >
                    <td className="py-1 text-primary">
                      {r.groupA} vs {r.groupB}
                    </td>
                    <td className="py-1">{r.rawP.toFixed(4)}</td>
                    <td className="py-1">{r.adjustedP.toFixed(4)}</td>
                    <td className="py-1 font-medium text-primary">{r.formatted}</td>
                    <td className="py-1">{r.stars}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="rounded bg-control p-2">
              <div className="mb-1 text-secondary">Compact Letter Display (groups sharing a letter are not significantly different)</div>
              <div data-testid="ms-cld" className="flex flex-wrap gap-2">
                {result.groups.map((g) => (
                  <span
                    key={g}
                    className="rounded border border-separator px-2 py-0.5 text-primary"
                  >
                    {g}: <strong>{result.cld[g]}</strong>
                  </span>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
