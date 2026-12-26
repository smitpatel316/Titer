// Michaelis-Menten & Allosteric Hill Enzyme Kinetics Comparison Panel (Roadmap S2-11).
import { useEffect, useMemo, useState } from "react";
import { Input } from "../ui/controls";
import {
  analyzeEnzymeKinetics,
  type KineticsPoint,
} from "../stats/xy/enzyme-kinetics-summary";
import { SampleDataBanner, workbenchTextareaCls } from "./sample-data-banner";

// Sweep 176 C3: the hub used to feed this panel hardcoded sample points
// with no input and no label. Points are now editable paste-in text,
// seeded from the props — or a labelled sample.
const SAMPLE_TEXT = [
  "1, 16.7",
  "2, 28.6",
  "5, 50.0",
  "10, 66.7",
  "25, 83.3",
  "50, 90.9",
].join("\n");

const pointsToText = (points: readonly KineticsPoint[]): string =>
  points.map((p) => `${p.substrate}, ${p.velocity}`).join("\n");

function parsePointsText(text: string): { points: KineticsPoint[]; error: string | null } {
  const points: KineticsPoint[] = [];
  for (const line of text.split(/\n+/)) {
    const t = line.trim();
    if (!t) continue;
    const parts = t.split(/[\s,;]+/).filter(Boolean).map(Number);
    if (parts.length !== 2 || parts.some((v) => !Number.isFinite(v))) {
      return { points: [], error: `Point line "${t}" is not "substrate, velocity" with numeric values.` };
    }
    points.push({ substrate: parts[0]!, velocity: parts[1]! });
  }
  return { points, error: null };
}

const fmt = (v: number | null, d = 3) => (v === null ? "—" : v.toFixed(d));

export function EnzymeKineticsPanel({
  points: pointsProp,
  initialEnzymeConc,
}: {
  points?: readonly KineticsPoint[];
  initialEnzymeConc?: number;
}) {
  const isSample = pointsProp === undefined;
  const seedText = pointsProp ? pointsToText(pointsProp) : SAMPLE_TEXT;
  const [text, setText] = useState(seedText);
  const sampleUnedited = isSample && text === seedText;
  useEffect(() => {
    setText(seedText);
    // Content signature: an equivalent recreated prop must not clobber edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedText]);

  const [eText, setEText] = useState(
    initialEnzymeConc !== undefined ? String(initialEnzymeConc) : "",
  );

  const parsedPoints = useMemo(() => parsePointsText(text), [text]);
  const result = useMemo(() => {
    if (parsedPoints.error) return { error: parsedPoints.error };
    const parsed = Number(eText);
    const enzymeConc = eText.trim() !== "" && Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
    return analyzeEnzymeKinetics(parsedPoints.points, { enzymeConc });
  }, [parsedPoints, eText]);

  const cooperativityNote =
    "error" in result
      ? null
      : result.hill.hillCoeff > 1.2
        ? "Positive cooperativity (h > 1.2)"
        : result.hill.hillCoeff < 0.8
          ? "Negative cooperativity (h < 0.8)"
          : "Non-cooperative (h ≈ 1.0)";

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Enzyme Kinetics (MM vs Hill)</h2>
        {!("error" in result) && (
          <span
            data-testid="ek-preferred"
            className="rounded bg-accent/15 px-2 py-0.5 text-small-strong text-accent"
          >
            {result.preferredModel === "hill"
              ? "Preferred: Hill Allosteric"
              : "Preferred: Michaelis-Menten"}
          </span>
        )}
      </div>

      {sampleUnedited && <SampleDataBanner testId="ek-sample-banner" />}
      <label className="flex flex-col gap-1 text-small">
        <span className="text-secondary">Points — one per line: substrate, velocity</span>
        <textarea
          data-testid="ek-points-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className={workbenchTextareaCls}
        />
      </label>

      <label className="flex flex-wrap items-center gap-2 text-small text-secondary">
        <span>Total enzyme [E]t (optional)</span>
        <Input
          type="number"
          min="0"
          step="any"
          placeholder="e.g. 2.0"
          data-testid="ek-enzyme-conc"
          className="w-28"
          value={eText}
          onChange={(e) => setEText(e.target.value)}
        />
      </label>

      {"error" in result ? (
        <div
          role="alert"
          data-testid="ek-error"
          className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red"
        >
          {result.error}
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-md border border-separator">
            <table className="w-full border-collapse text-left text-small">
              <thead className="bg-control text-secondary">
                <tr>
                  <th className="px-2 py-1">Parameter</th>
                  <th className="px-2 py-1">Michaelis-Menten</th>
                  <th className="px-2 py-1">Allosteric Hill</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                <tr className="border-t border-separator">
                  <td className="px-2 py-1 font-sans text-primary">Vmax</td>
                  <td data-testid="ek-mm-vmax" className="px-2 py-1 text-primary">{fmt(result.michaelisMenten.vmax, 2)}</td>
                  <td className="px-2 py-1 text-primary">{fmt(result.hill.vmax, 2)}</td>
                </tr>
                <tr className="border-t border-separator">
                  <td className="px-2 py-1 font-sans text-primary">Km / Khalf</td>
                  <td data-testid="ek-mm-km" className="px-2 py-1 text-primary">{fmt(result.michaelisMenten.km, 2)}</td>
                  <td className="px-2 py-1 text-primary">{fmt(result.hill.km, 2)}</td>
                </tr>
                <tr className="border-t border-separator">
                  <td className="px-2 py-1 font-sans text-primary">Hill h</td>
                  <td className="px-2 py-1 text-secondary">1.000</td>
                  <td data-testid="ek-hill-h" className="px-2 py-1 text-primary">{fmt(result.hill.hillCoeff, 3)}</td>
                </tr>
                <tr className="border-t border-separator">
                  <td className="px-2 py-1 font-sans text-primary">R²</td>
                  <td className="px-2 py-1 text-primary">{fmt(result.michaelisMenten.rSquared, 5)}</td>
                  <td className="px-2 py-1 text-primary">{fmt(result.hill.rSquared, 5)}</td>
                </tr>
                <tr className="border-t border-separator">
                  <td className="px-2 py-1 font-sans text-primary">AICc</td>
                  <td className="px-2 py-1 text-primary">{fmt(result.michaelisMenten.aicc, 2)}</td>
                  <td className="px-2 py-1 text-primary">{fmt(result.hill.aicc, 2)}</td>
                </tr>
                <tr className="border-t border-separator">
                  <td className="px-2 py-1 font-sans text-primary">kcat (Vmax/[E]t)</td>
                  <td data-testid="ek-mm-kcat" className="px-2 py-1 text-primary">{fmt(result.michaelisMenten.kcat, 2)}</td>
                  <td className="px-2 py-1 text-primary">{fmt(result.hill.kcat, 2)}</td>
                </tr>
                <tr className="border-t border-separator">
                  <td className="px-2 py-1 font-sans text-primary">kcat / Km</td>
                  <td className="px-2 py-1 text-primary">{fmt(result.michaelisMenten.catalyticEfficiency, 3)}</td>
                  <td className="px-2 py-1 text-primary">{fmt(result.hill.catalyticEfficiency, 3)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          {cooperativityNote && (
            <p className="text-small text-secondary">{cooperativityNote}</p>
          )}
        </>
      )}
    </section>
  );
}
