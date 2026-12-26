// Analytical Calibration, ICH Q2(R1) LOD/LOQ & Weighted Regression Panel (Roadmap S2-31).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  analyzeCalibrationCurve,
  type CalibrationLodResult,
  type CalibrationStandard,
  type CalibrationWeighting,
} from "../stats/xy/calibration-lod";

const DEFAULT_STDS: CalibrationStandard[] = [
  { conc: 1, response: 2.1 },
  { conc: 5, response: 10.0 },
  { conc: 10, response: 20.3 },
  { conc: 50, response: 99.8 },
  { conc: 100, response: 200.5 },
];

export function CalibrationLodPanel({
  standards = DEFAULT_STDS,
  onCreateTable,
}: {
  standards?: readonly CalibrationStandard[];
  onCreateTable?: (table: TableData, result: CalibrationLodResult) => void;
}) {
  const [weighting, setWeighting] = useState<CalibrationWeighting>("none");
  const [blankSdText, setBlankSdText] = useState("");
  const [unknownText, setUnknownText] = useState("50.2");

  const result = useMemo(
    () =>
      analyzeCalibrationCurve(standards, {
        weighting,
        blankSd: blankSdText.trim() ? Number(blankSdText) : undefined,
        unknownResponse: unknownText.trim() ? Number(unknownText) : undefined,
      }),
    [standards, weighting, blankSdText, unknownText],
  );

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Calibration Curve &amp; ICH Q2(R1) LOD / LOQ
        </h2>
        <div className="flex gap-1" role="group" aria-label="Regression weighting">
          {(
            [
              ["none", "Unweighted"],
              ["1/x", "1/x"],
              ["1/x2", "1/x²"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={weighting === id}
              data-testid={`cal-w-${id.replace("/", "")}`}
              onClick={() => setWeighting(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                weighting === id
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Blank SD (optional; defaults to Sy.x)</span>
          <input
            data-testid="cal-blank-sd"
            type="number"
            step="any"
            placeholder="Auto (Sy.x)"
            value={blankSdText}
            onChange={(e) => setBlankSdText(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Unknown response (optional)</span>
          <input
            data-testid="cal-unknown"
            type="number"
            step="any"
            value={unknownText}
            onChange={(e) => setUnknownText(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
      </div>

      {"error" in result ? (
        <p data-testid="cal-error" role="alert" className="text-support-red">
          {result.error}
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Slope / R²</div>
              <div data-testid="cal-slope" className="text-regular-strong text-primary">
                {result.slope.toFixed(3)} / {result.rSquared.toFixed(5)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">ICH LOD</div>
              <div data-testid="cal-lod" className="text-regular-strong text-primary">
                {result.lod.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">ICH LOQ</div>
              <div data-testid="cal-loq" className="text-regular-strong text-primary">
                {result.loq.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Unknown Conc</div>
              <div data-testid="cal-unk-conc" className="text-regular-strong text-primary">
                {result.unknownConc !== null ? result.unknownConc.toFixed(2) : "—"}
              </div>
            </div>
          </div>

          {/* B5: surface warnings, intercept/SEs, unknown CI, back-calc rows. */}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-secondary">
            <span data-testid="cal-intercept">
              Intercept {result.intercept.toFixed(4)} ± {result.interceptSe.toFixed(4)} (SE)
            </span>
            <span>Slope SE {result.slopeSe.toFixed(4)}</span>
            {result.unknownConc !== null &&
              result.unknownCiLow !== null &&
              result.unknownCiHigh !== null && (
                <span data-testid="cal-unk-ci">
                  Unknown 95% CI [{result.unknownCiLow.toFixed(2)},{" "}
                  {result.unknownCiHigh.toFixed(2)}]
                </span>
              )}
          </div>
          {result.warnings.length > 0 && (
            <ul data-testid="cal-warnings" role="alert" className="list-disc pl-5 text-support-red">
              {result.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-separator text-secondary">
                <th scope="col" className="py-1">Nominal</th>
                <th scope="col" className="py-1">Response</th>
                <th scope="col" className="py-1">Back-calc</th>
                <th scope="col" className="py-1">%RE</th>
                <th scope="col" className="py-1">Flag</th>
              </tr>
            </thead>
            <tbody>
              {result.standards.map((s, i) => (
                <tr key={i} className="border-b border-separator/50">
                  <td className="py-1 text-primary">{s.conc}</td>
                  <td className="py-1">{s.response.toFixed(3)}</td>
                  <td className="py-1">{s.backCalcConc !== null ? s.backCalcConc.toFixed(3) : "—"}</td>
                  <td className="py-1">{s.percentRe !== null ? `${s.percentRe.toFixed(1)}%` : "—"}</td>
                  <td className={s.flag === "out-of-spec" ? "py-1 text-support-red" : "py-1"}>
                    {s.flag}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex items-center justify-between gap-2 text-secondary">
            <span>Sigma source: {result.sigmaSource} ({result.sigmaUsed.toFixed(4)})</span>
            {onCreateTable && (
              <Button
                size="small"
                variant="accent"
                data-testid="cal-create-table"
                onClick={() => onCreateTable(result.table, result)}
              >
                Create Back-Calc Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
