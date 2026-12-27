// FDA / EMA Average Bioequivalence (ABE) TOST Panel (Roadmap S2-4c).
import { useMemo, useState } from "react";
import {
  computeBioequivalence,
  type BioequivalenceDesign,
  type BioequivalenceInput,
} from "../stats/xy/bioequivalence";

function parseList(raw: string): number[] {
  return raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number);
}

export function BioequivalencePanel({
  initialInput,
}: {
  initialInput?: Partial<BioequivalenceInput>;
}) {
  const [design, setDesign] = useState<BioequivalenceDesign>(
    initialInput?.design ?? "paired-crossover",
  );
  const [preset, setPreset] = useState<"standard" | "nti">("standard");
  const [testText, setTestText] = useState(
    (initialInput?.testValues ?? [115, 118, 120, 116, 119, 117]).join(", "),
  );
  const [refText, setRefText] = useState(
    (initialInput?.referenceValues ?? [100, 101, 102, 100, 101, 100]).join(", "),
  );
  // Sweep 179 A11: optional per-subject sequence (TR/RT) for the
  // standard 2x2 crossover model; blank = paired approximation.
  const [seqText, setSeqText] = useState((initialInput?.sequences ?? []).join(", "));

  const lowerBoundPct = preset === "nti" ? 90 : 80;
  const upperBoundPct = preset === "nti" ? 111.11 : 125;

  const result = useMemo(
    () =>
      computeBioequivalence({
        parameterName: initialInput?.parameterName ?? "AUC0-inf",
        testValues: parseList(testText),
        referenceValues: parseList(refText),
        design,
        ...(design === "paired-crossover" && seqText.trim() !== ""
          ? {
              sequences: seqText
                .split(/[\s,;]+/)
                .filter(Boolean)
                .map((s) => s.toUpperCase()) as ("TR" | "RT")[],
            }
          : {}),
        lowerBoundPct,
        upperBoundPct,
      }),
    [initialInput?.parameterName, testText, refText, seqText, design, lowerBoundPct, upperBoundPct],
  );

  // Visual bar scale: 70% to 140%
  const toPct = (v: number) => `${Math.max(0, Math.min(100, ((v - 70) / 70) * 100))}%`;

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Average Bioequivalence (TOST)</h2>
        {"error" in result ? (
          <span
            data-testid="be-badge"
            className="rounded bg-support-red/15 px-2 py-0.5 text-small-strong text-support-red"
          >
            Invalid input
          </span>
        ) : (
          <span
            data-testid="be-badge"
            className={`rounded px-2 py-0.5 text-small-strong ${
              result.bioequivalent
                ? "bg-accent/15 text-accent"
                : "bg-support-red/15 text-support-red"
            }`}
          >
            {result.bioequivalent ? "Bioequivalent (Pass)" : "Not Bioequivalent (Fail)"}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Study design">
          {(["paired-crossover", "parallel"] as const).map((d) => (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={design === d}
              data-testid={`be-design-${d}`}
              onClick={() => setDesign(d)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                design === d
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {d === "paired-crossover" ? "Paired 2×2 Crossover" : "Parallel"}
            </button>
          ))}
        </div>

        <div className="flex gap-1" role="tablist" aria-label="Regulatory bounds">
          <button
            type="button"
            role="tab"
            aria-selected={preset === "standard"}
            data-testid="be-preset-standard"
            onClick={() => setPreset("standard")}
            className={`rounded px-2.5 py-1 text-small-strong ${
              preset === "standard"
                ? "bg-accent text-on-accent"
                : "bg-control text-secondary hover:text-primary"
            }`}
          >
            FDA/EMA 80–125%
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={preset === "nti"}
            data-testid="be-preset-nti"
            onClick={() => setPreset("nti")}
            className={`rounded px-2.5 py-1 text-small-strong ${
              preset === "nti"
                ? "bg-accent text-on-accent"
                : "bg-control text-secondary hover:text-primary"
            }`}
          >
            NTI 90–111.11%
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-small">
          <span className="text-secondary">Test PK values</span>
          <textarea
            data-testid="be-test-values"
            rows={2}
            value={testText}
            onChange={(e) => setTestText(e.target.value)}
            className="rounded-md border border-separator bg-control p-2 font-mono text-small text-primary outline-none focus:ring-2 focus:ring-accent"
          />
        </label>
        <label className="flex flex-col gap-1 text-small">
          <span className="text-secondary">Reference PK values</span>
          <textarea
            data-testid="be-ref-values"
            rows={2}
            value={refText}
            onChange={(e) => setRefText(e.target.value)}
            className="rounded-md border border-separator bg-control p-2 font-mono text-small text-primary outline-none focus:ring-2 focus:ring-accent"
          />
        </label>
      </div>

      {design === "paired-crossover" && (
        <label className="flex flex-col gap-1 text-small">
          <span className="text-secondary">
            Sequences per subject (optional, e.g. TR, RT, TR, RT — blank uses the paired
            approximation, df n−2)
          </span>
          <input
            data-testid="be-sequences"
            value={seqText}
            onChange={(e) => setSeqText(e.target.value)}
            placeholder="TR, RT, …"
            className="rounded-md border border-separator bg-control p-2 font-mono text-small text-primary outline-none focus:ring-2 focus:ring-accent"
          />
        </label>
      )}

      {"error" in result ? (
        <div
          role="alert"
          data-testid="be-error"
          className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red"
        >
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 rounded-md border border-separator bg-control/50 p-2.5 text-small sm:grid-cols-4">
            <div>
              <div className="text-secondary">GMR (%)</div>
              <div data-testid="be-gmr" className="font-mono text-primary">
                {result.gmrPct.toFixed(2)}%
              </div>
            </div>
            <div>
              <div className="text-secondary">90% CI</div>
              <div data-testid="be-ci" className="font-mono text-primary">
                [{result.ci90LowPct.toFixed(2)}%, {result.ci90HighPct.toFixed(2)}%]
              </div>
            </div>
            <div>
              <div className="text-secondary">TOST P-value</div>
              <div className="font-mono text-primary">
                {result.tostPValue < 0.0001 ? "< 0.0001" : result.tostPValue.toFixed(4)}
              </div>
            </div>
            <div>
              <div className="text-secondary">Within-subject CV%</div>
              <div className="font-mono text-primary">
                {result.withinSubjectCvPct !== null
                  ? `${result.withinSubjectCvPct.toFixed(2)}%`
                  : "—"}
              </div>
            </div>
          </div>

          <div className="relative h-6 rounded bg-control" aria-label="90% CI against bounds">
            <div
              className="absolute top-0 bottom-0 bg-accent/15"
              style={{
                left: toPct(result.lowerBoundPct),
                right: `calc(100% - ${toPct(result.upperBoundPct)})`,
              }}
            />
            <div
              className={`absolute top-2 h-2 rounded ${
                result.bioequivalent ? "bg-accent" : "bg-support-red"
              }`}
              style={{
                left: toPct(result.ci90LowPct),
                width: `max(4px, calc(${toPct(result.ci90HighPct)} - ${toPct(result.ci90LowPct)}))`,
              }}
            />
          </div>

          <p className="text-small text-secondary">{result.summary}</p>
        </>
      )}
    </section>
  );
}
