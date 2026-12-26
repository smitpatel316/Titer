// Receptor Binding Pharmacology Panel: Cheng-Prusoff Ki & Schild pA2 (Roadmap S2-14).
import { useMemo, useState } from "react";
import { Input } from "../ui/controls";
import {
  computeChengPrusoff,
  computeSchildRegression,
  type SchildPoint,
} from "../stats/xy/receptor-binding-summary";

function parseSchildPairs(raw: string): SchildPoint[] {
  return raw
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [concNm, dr] = line.split(/[,\s;]+/).map(Number);
      return { antagonistConcM: concNm! * 1e-9, doseRatio: dr! };
    });
}

const DEFAULT_SCHILD = ["10, 2", "30, 4", "100, 11", "300, 31"].join("\n");

export function ReceptorBindingPanel() {
  const [tab, setTab] = useState<"ki" | "schild">("ki");
  const [ic50Nm, setIc50Nm] = useState("100");
  const [ligandNm, setLigandNm] = useState("10");
  const [kdNm, setKdNm] = useState("10");
  const [schildText, setSchildText] = useState(DEFAULT_SCHILD);

  const kiRes = useMemo(
    () =>
      computeChengPrusoff({
        ic50M: Number(ic50Nm) * 1e-9,
        ligandConcM: Number(ligandNm) * 1e-9,
        kdM: Number(kdNm) * 1e-9,
      }),
    [ic50Nm, ligandNm, kdNm],
  );

  const schildRes = useMemo(
    () => computeSchildRegression(parseSchildPairs(schildText)),
    [schildText],
  );

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Receptor Binding Pharmacology</h2>
        <div className="flex gap-1" role="tablist" aria-label="Binding tool">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "ki"}
            data-testid="rb-tab-ki"
            onClick={() => setTab("ki")}
            className={`rounded px-2.5 py-1 text-small-strong ${
              tab === "ki" ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
            }`}
          >
            Cheng-Prusoff Ki
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "schild"}
            data-testid="rb-tab-schild"
            onClick={() => setTab("schild")}
            className={`rounded px-2.5 py-1 text-small-strong ${
              tab === "schild" ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
            }`}
          >
            Schild pA2
          </button>
        </div>
      </div>

      {tab === "ki" ? (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-2 text-small sm:grid-cols-3">
            <label className="flex flex-col gap-1">
              <span className="text-secondary">IC50 (nM)</span>
              <Input type="number" data-testid="rb-ic50" value={ic50Nm} onChange={(e) => setIc50Nm(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-secondary">Radioligand [L] (nM)</span>
              <Input type="number" data-testid="rb-ligand" value={ligandNm} onChange={(e) => setLigandNm(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-secondary">Kd (nM)</span>
              <Input type="number" data-testid="rb-kd" value={kdNm} onChange={(e) => setKdNm(e.target.value)} />
            </label>
          </div>

          {"error" in kiRes ? (
            <div role="alert" data-testid="rb-error" className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red">
              {kiRes.error}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2 rounded-md border border-separator bg-control/50 p-2.5 text-small">
              <div>
                <div className="text-secondary">Ki (nM)</div>
                <div data-testid="rb-ki" className="font-mono text-primary">{(kiRes.kiM * 1e9).toFixed(2)}</div>
              </div>
              <div>
                <div className="text-secondary">pKi</div>
                <div className="font-mono text-primary">{kiRes.pKi.toFixed(3)}</div>
              </div>
              <div>
                <div className="text-secondary">Shift factor</div>
                <div className="font-mono text-primary">{kiRes.shiftFactor.toFixed(2)}×</div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-small">
            <span className="text-secondary">Antagonist [B] (nM), Dose Ratio (one pair per line)</span>
            <textarea
              rows={4}
              data-testid="rb-schild-input"
              value={schildText}
              onChange={(e) => setSchildText(e.target.value)}
              className="rounded-md border border-separator bg-control p-2 font-mono text-small text-primary outline-none focus:ring-2 focus:ring-accent"
            />
          </label>

          {"error" in schildRes ? (
            <div role="alert" data-testid="rb-schild-error" className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red">
              {schildRes.error}
            </div>
          ) : (
            <>
              <span
                data-testid="rb-competitive"
                className={`self-start rounded px-2 py-0.5 text-small-strong ${
                  schildRes.competitiveConsistent
                    ? "bg-accent/15 text-accent"
                    : "bg-support-red/15 text-support-red"
                }`}
              >
                {schildRes.competitiveConsistent
                  ? "Consistent with competitive (slope ≈ 1)"
                  : "Non-competitive / allosteric deviation"}
              </span>
              <div className="grid grid-cols-2 gap-2 rounded-md border border-separator bg-control/50 p-2.5 text-small sm:grid-cols-4">
                <div>
                  <div className="text-secondary">pA2</div>
                  <div data-testid="rb-pa2" className="font-mono text-primary">{schildRes.pA2.toFixed(3)}</div>
                </div>
                <div>
                  <div className="text-secondary">Kb (nM)</div>
                  <div className="font-mono text-primary">{(schildRes.kbM * 1e9).toFixed(2)}</div>
                </div>
                <div>
                  <div className="text-secondary">Slope (95% CI)</div>
                  <div className="font-mono text-primary">
                    {schildRes.slope.toFixed(3)} [{schildRes.slopeCiLow.toFixed(2)}, {schildRes.slopeCiHigh.toFixed(2)}]
                  </div>
                </div>
                <div>
                  <div className="text-secondary">R²</div>
                  <div className="font-mono text-primary">{schildRes.rSquared.toFixed(5)}</div>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
