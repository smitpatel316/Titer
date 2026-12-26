// Western Blot / Densitometry Lane Normalization Dialog (Roadmap D4-8).
import { useEffect, useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  normalizeWesternBlot,
  type WesternLaneInput,
  type WesternNormResult,
} from "../lib/western-blot-norm";
import { SampleDataBanner, workbenchTextareaCls } from "./sample-data-banner";

// Sweep 176 C1/C3: reachable from the workbench hub with no host data,
// so lanes are editable paste-in text seeded from the props — or a
// labelled sample, with create-table disabled until it is edited.
const SAMPLE_TEXT = [
  "Lane 1, Ctrl, 1200, 3000, 100, 150",
  "Lane 2, Ctrl, 1350, 3100, 110, 160",
  "Lane 3, Treated, 2600, 2950, 105, 145",
  "Lane 4, Treated, 2450, 3050, 95, 155",
].join("\n");

const lanesToText = (lanes: readonly WesternLaneInput[]): string =>
  lanes
    .map((l) =>
      [l.lane, l.group, l.targetIntensity, l.loadingIntensity, l.targetBg ?? 0, l.loadingBg ?? 0].join(", "),
    )
    .join("\n");

function parseLanesText(text: string): { lanes: WesternLaneInput[]; error: string | null } {
  const lanes: WesternLaneInput[] = [];
  for (const line of text.split(/\n+/)) {
    const t = line.trim();
    if (!t) continue;
    const fields = t.split(",").map((f) => f.trim());
    const [lane, group, ...numTexts] = fields;
    const nums = numTexts.map(Number);
    if (
      !lane ||
      !group ||
      (nums.length !== 2 && nums.length !== 4) ||
      nums.some((v) => !Number.isFinite(v))
    ) {
      return {
        lanes: [],
        error: `Lane line "${t}" is not "lane, group, target, loading[, target background, loading background]" with numeric intensities.`,
      };
    }
    lanes.push({
      lane,
      group,
      targetIntensity: nums[0]!,
      loadingIntensity: nums[1]!,
      ...(nums.length === 4 ? { targetBg: nums[2]!, loadingBg: nums[3]! } : {}),
    });
  }
  return { lanes, error: null };
}

export function WesternBlotDialog({
  open,
  onClose,
  lanes: lanesProp,
  defaultControlGroup,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  lanes?: readonly WesternLaneInput[];
  defaultControlGroup?: string;
  onCreateTable?: (table: TableData, result: WesternNormResult) => void;
}) {
  const isSample = lanesProp === undefined;
  const seedText = lanesProp ? lanesToText(lanesProp) : SAMPLE_TEXT;
  const [text, setText] = useState(seedText);
  const sampleUnedited = isSample && text === seedText;
  useEffect(() => {
    setText(seedText);
    // Content signature: an equivalent recreated prop must not clobber edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedText]);

  const parsed = useMemo(() => parseLanesText(text), [text]);
  const lanes = parsed.lanes;
  const groups = useMemo(() => [...new Set(lanes.map((l) => l.group))], [lanes]);
  const [controlGroup, setControlGroup] = useState(
    defaultControlGroup ?? groups[0] ?? "",
  );
  const [subtractBg, setSubtractBg] = useState(true);

  // Sweep 176 C16: never keep a calibrator group the lanes do not have.
  useEffect(() => {
    if (groups.length > 0 && !groups.includes(controlGroup)) {
      setControlGroup(
        defaultControlGroup && groups.includes(defaultControlGroup)
          ? defaultControlGroup
          : groups[0]!,
      );
    }
  }, [groups, controlGroup, defaultControlGroup]);

  const result = useMemo(
    () =>
      parsed.error
        ? { error: parsed.error }
        : normalizeWesternBlot(lanes, {
            controlGroup,
            subtractBackground: subtractBg,
          }),
    [parsed, lanes, controlGroup, subtractBg],
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Western Blot Densitometry Normalization"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable ? (
          <Button
            variant="accent"
            data-testid="wb-create-table"
            disabled={"error" in result || sampleUnedited}
            onClick={() => {
              if (!("error" in result)) onCreateTable(result.table, result);
            }}
          >
            Create Normalized Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3">
        {sampleUnedited && <SampleDataBanner testId="wb-sample-banner" />}
        <label className="flex flex-col gap-1 text-small">
          <span className="text-secondary">
            Lanes — one per line: lane, group, target, loading[, target background, loading background]
          </span>
          <textarea
            data-testid="wb-lanes-input"
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className={workbenchTextareaCls}
          />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-2 text-small">
          <label className="flex items-center gap-2 text-secondary">
            <span>Calibrator group</span>
            <select
              data-testid="wb-control"
              value={controlGroup}
              onChange={(e) => setControlGroup(e.target.value)}
              className="h-7 rounded-md border border-separator bg-control px-2 text-regular text-primary"
            >
              {groups.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-primary">
            <input
              type="checkbox"
              data-testid="wb-sub-bg"
              checked={subtractBg}
              onChange={(e) => setSubtractBg(e.target.checked)}
            />
            Subtract lane background
          </label>
        </div>

        {"error" in result ? (
          <div role="alert" data-testid="wb-error" className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red">
            {result.error}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3 rounded-md border border-separator bg-control/50 px-3 py-2 text-small">
              <span>
                Control mean ratio: <strong className="font-mono">{result.controlMeanRatio.toFixed(3)}</strong>
              </span>
              {result.loadingCvPct !== null && (
                <span data-testid="wb-loading-cv">
                  Loading %CV: <strong className="font-mono">{result.loadingCvPct.toFixed(1)}%</strong>
                </span>
              )}
            </div>

            {result.warnings.length > 0 && (
              <ul
                role="alert"
                data-testid="wb-warnings"
                className="list-disc rounded-md border border-support-red/40 bg-support-red/10 py-2 pr-3 pl-6 text-small text-support-red"
              >
                {result.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}

            <div className="overflow-x-auto rounded-md border border-separator">
              <table className="w-full border-collapse text-left text-small">
                <thead className="bg-control text-secondary">
                  <tr>
                    <th className="px-2 py-1">Lane</th>
                    <th className="px-2 py-1">Group</th>
                    <th className="px-2 py-1">Net target</th>
                    <th className="px-2 py-1">Net loading</th>
                    <th className="px-2 py-1">Ratio</th>
                    <th className="px-2 py-1">Fold change</th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {result.lanes.map((l) => (
                    <tr key={l.lane} data-testid={`wb-row-${l.lane}`} className="border-t border-separator">
                      <td className="px-2 py-1 font-sans text-primary">{l.lane}</td>
                      <td className="px-2 py-1 font-sans text-secondary">{l.group}</td>
                      <td className="px-2 py-1 text-primary">{l.netTarget.toFixed(1)}</td>
                      <td className="px-2 py-1 text-primary">{l.netLoading.toFixed(1)}</td>
                      <td className="px-2 py-1 text-primary">{l.ratio.toFixed(3)}</td>
                      <td className="px-2 py-1 text-primary">{l.relativeFold.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
