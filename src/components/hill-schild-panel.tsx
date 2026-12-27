// Pharmacodynamics Panel: Cheng-Prusoff Ki, Schild pA2 & Hill Cooperativity (Roadmap S2-46).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeChengPrusoffKi,
  fitHillCooperativity,
  fitSchildRegression,
  type ConcUnit,
} from "../stats/xy/hill-schild-pd";

// Worked examples only — replace with your own data (C2: these tabs previously
// had no inputs at all and exported the hard-coded demo numbers).
const DEFAULT_SCHILD_TEXT = ["1e-8, 2", "1e-7, 11", "1e-6, 101"].join("\n");
const DEFAULT_HILL_TEXT = ["1, 0.0099", "10, 0.5", "100, 0.9901"].join("\n");

function parsePairs(raw: string, label: string): [number, number][] | { error: string } {
  const lines = raw
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { error: `Enter rows as: ${label} per line.` };
  const pairs: [number, number][] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i]!.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length !== 2) return { error: `Row ${i + 1} must have 2 numbers (${label}).` };
    const nums = tokens.map(Number);
    if (nums.some((v) => !Number.isFinite(v))) return { error: `Row ${i + 1} contains a non-numeric value.` };
    pairs.push([nums[0]!, nums[1]!]);
  }
  return pairs;
}

function fmtSig(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "—";
  if (v !== 0 && (Math.abs(v) < 0.01 || Math.abs(v) >= 1e6)) return v.toExponential(3);
  return v.toFixed(2);
}

export function HillSchildPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"cp" | "schild" | "hill">("cp");
  const [ic50, setIc50] = useState("100");
  const [ligandConc, setLigandConc] = useState("10");
  const [kd, setKd] = useState("10");
  const [enzymeConc, setEnzymeConc] = useState("0");
  const [unit, setUnit] = useState<ConcUnit>("nM");
  const [schildText, setSchildText] = useState(DEFAULT_SCHILD_TEXT);
  const [hillText, setHillText] = useState(DEFAULT_HILL_TEXT);

  const cp = useMemo(
    () =>
      computeChengPrusoffKi({
        ic50: Number(ic50),
        ligandConc: Number(ligandConc),
        kd: Number(kd),
        enzymeConc: Number(enzymeConc),
        unit,
      }),
    [ic50, ligandConc, kd, enzymeConc, unit],
  );
  const schild = useMemo(() => {
    const parsed = parsePairs(schildText, "[antagonist] (M), dose ratio");
    if ("error" in parsed) return parsed;
    return fitSchildRegression(parsed.map(([antagonistMolar, doseRatio]) => ({ antagonistMolar, doseRatio })));
  }, [schildText]);
  const hill = useMemo(() => {
    const parsed = parsePairs(hillText, "[ligand], fractional occupancy θ");
    if ("error" in parsed) return parsed;
    return fitHillCooperativity(
      parsed.map(([ligandConc, fractionalOccupancy]) => ({ ligandConc, fractionalOccupancy })),
    );
  }, [hillText]);

  const activeTable =
    tab === "cp" && !("error" in cp)
      ? cp.table
      : tab === "schild" && !("error" in schild)
        ? schild.table
        : tab === "hill" && !("error" in hill)
          ? hill.table
          : null;

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Pharmacodynamics: Cheng-Prusoff Ki, Schild pA2 &amp; Hill</h2>
        <div
          className="flex gap-1"
          role="tablist"
          tabIndex={-1}
          aria-label="PD analysis"
          onKeyDown={(e) => {
            if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
            const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
            const idx = tabs.indexOf(document.activeElement as HTMLButtonElement);
            if (idx < 0) return;
            const next = tabs[(idx + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]!;
            next.focus();
            next.click();
          }}
        >
          {(
            [
              ["cp", "Cheng-Prusoff Ki"],
              ["schild", "Schild pA2"],
              ["hill", "Hill Cooperativity"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`hs-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === "cp" && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>IC50</span>
              <input
                value={ic50}
                onChange={(e) => setIc50(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>[Ligand]</span>
              <input
                value={ligandConc}
                onChange={(e) => setLigandConc(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>Kd / Km</span>
              <input
                value={kd}
                onChange={(e) => setKd(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>[Enzyme]</span>
              <input
                value={enzymeConc}
                onChange={(e) => setEnzymeConc(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>Unit</span>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as ConcUnit)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              >
                <option value="nM">nM</option>
                <option value="uM">uM</option>
                <option value="M">M</option>
              </select>
            </label>
          </div>
          {"error" in cp ? (
            <div role="alert" className="rounded bg-control p-2 text-support-red">
              {cp.error}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Ki</div>
                <div data-testid="hs-ki" className="text-regular-strong text-primary">
                  {fmtSig(cp.ki)} {cp.unit}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">pKi</div>
                <div className="text-regular-strong text-primary">{cp.pKi.toFixed(2)}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "schild" && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-secondary">
              Antagonist data (<code>[antagonist] (M), dose ratio</code> per line; pre-filled worked example — replace
              with your data)
            </span>
            <textarea
              data-testid="hs-schild-input"
              value={schildText}
              onChange={(e) => setSchildText(e.target.value)}
              rows={4}
              className="rounded border border-separator bg-control p-2 font-mono text-small text-primary"
            />
          </label>
          {"error" in schild ? (
            <div role="alert" className="rounded bg-control p-2 text-support-red">
              {schild.error}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">pA2</div>
                  <div data-testid="hs-pa2" className="text-regular-strong text-primary">
                    {schild.pA2 !== null ? schild.pA2.toFixed(2) : "—"}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Slope</div>
                  <div className="text-regular-strong text-primary">{schild.slope.toFixed(3)}</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Constrained KB</div>
                  <div className="text-regular-strong text-primary">{fmtSig(schild.kbNanomolar)} nM</div>
                </div>
              </div>
              <div className="text-secondary">{schild.verdict}</div>
              {schild.warnings.map((w) => (
                <div key={w} className="text-secondary">
                  {w}
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {tab === "hill" && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-secondary">
              Binding data (<code>[ligand], fractional occupancy θ</code> per line; pre-filled worked example — replace
              with your data)
            </span>
            <textarea
              data-testid="hs-hill-input"
              value={hillText}
              onChange={(e) => setHillText(e.target.value)}
              rows={4}
              className="rounded border border-separator bg-control p-2 font-mono text-small text-primary"
            />
          </label>
          {"error" in hill ? (
            <div role="alert" className="rounded bg-control p-2 text-support-red">
              {hill.error}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Hill nH</div>
                  <div data-testid="hs-nh" className="text-regular-strong text-primary">
                    {hill.hillCoeff.toFixed(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">K0.5</div>
                  <div className="text-regular-strong text-primary">{fmtSig(hill.kHalf)}</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Binding</div>
                  <div className="text-regular-strong text-primary">{hill.cooperativity}</div>
                </div>
              </div>
              <div className="text-secondary">{hill.verdict}</div>
              {hill.warnings.map((w) => (
                <div key={w} className="text-secondary">
                  {w}
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {onCreateTable && activeTable && (
        <div className="flex justify-end">
          <Button variant="accent" data-testid="hs-create-table" onClick={() => onCreateTable(activeTable)}>
            Create PD Table
          </Button>
        </div>
      )}
    </section>
  );
}
