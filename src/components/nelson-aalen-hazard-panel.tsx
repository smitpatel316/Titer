// Nelson-Aalen Cumulative Hazard & Fleming-Harrington Survival Panel (Roadmap S2-154).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeNelsonAalen,
  parseHazardSurvivalText,
  parseStrictFinite,
} from "../stats/survival/nelson-aalen-hazard";

const DEFAULT_SURVIVAL = `time,event
2,1
4,0
5,1
7,1
9,0
11,1
14,1
16,0`;

export function NelsonAalenHazardPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_SURVIVAL);
  const [horizon, setHorizon] = useState("10");

  const result = useMemo(() => {
    const parsed = parseHazardSurvivalText(text);
    if (!parsed.ok) return parsed;
    const hVal = horizon.trim() === "" ? undefined : parseStrictFinite(horizon);
    if (hVal === null) return { ok: false as const, error: "Horizon time must be a finite number or blank." };
    return computeNelsonAalen({ rows: parsed.rows, horizon: hVal });
  }, [text, horizon]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-[1fr_140px] gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Survival data (time, event 0=censored/1=event)</span>
          <textarea
            data-testid="na-input"
            rows={6}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="rounded border border-separator bg-control p-2 font-mono text-small text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Horizon t* (optional)</span>
          <input data-testid="na-horizon" value={horizon} onChange={(e) => setHorizon(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="na-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2 rounded border border-separator bg-control p-2.5" data-testid="na-output">
            <div>
              <div className="text-tiny text-secondary">Events / N</div>
              <div className="font-mono text-primary">
                {result.totalEvents} / {result.totalSubjects}
              </div>
            </div>
            <div>
              <div className="text-tiny text-secondary">Final H(t)</div>
              <div className="font-mono text-primary">{result.finalCumHazard.toFixed(4)}</div>
            </div>
            <div>
              <div className="text-tiny text-secondary">Final S_FH(t)</div>
              <div className="font-mono text-primary">{result.finalSurvivalFh.toFixed(4)}</div>
            </div>
            <div>
              <div className="text-tiny text-secondary">H(t*) / S(t*)</div>
              <div className="font-mono text-primary">
                {result.horizonCumHazard !== null
                  ? `${result.horizonCumHazard.toFixed(3)} / ${result.horizonSurvivalFh!.toFixed(3)}`
                  : "—"}
              </div>
            </div>
          </div>

          {onCreateTable && (
            <div className="flex justify-end">
              <Button variant="accent" data-testid="na-insert-btn" onClick={() => onCreateTable(result.tableData)}>
                Insert Table
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
