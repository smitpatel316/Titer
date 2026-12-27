// Population Genetics Panel: HWE, Linkage Disequilibrium & SNP Association (Roadmap S2-58).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeLinkageDisequilibrium,
  testHardyWeinberg,
  testSnpAssociation,
} from "../stats/contingency/hardy-weinberg-ld";

export function HardyWeinbergPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"hwe" | "ld" | "assoc">("hwe");
  const [nAA, setNAA] = useState("25");
  const [nAB, setNAB] = useState("50");
  const [nBB, setNBB] = useState("25");
  const [ldCounts, setLdCounts] = useState(["40", "10", "10", "40"]);
  const [caseCounts, setCaseCounts] = useState(["40", "40", "20"]);
  const [controlCounts, setControlCounts] = useState(["20", "40", "40"]);

  const hwe = useMemo(
    () => testHardyWeinberg({ nAA: Number(nAA), nAB: Number(nAB), nBB: Number(nBB) }),
    [nAA, nAB, nBB],
  );
  const ld = useMemo(
    () =>
      computeLinkageDisequilibrium({
        nAB: Number(ldCounts[0]),
        nAb: Number(ldCounts[1]),
        naB: Number(ldCounts[2]),
        nab: Number(ldCounts[3]),
      }),
    [ldCounts],
  );
  const assoc = useMemo(
    () =>
      testSnpAssociation({
        cases: [Number(caseCounts[0]), Number(caseCounts[1]), Number(caseCounts[2])],
        controls: [Number(controlCounts[0]), Number(controlCounts[1]), Number(controlCounts[2])],
      }),
    [caseCounts, controlCounts],
  );

  const activeTable =
    tab === "hwe" && !("error" in hwe)
      ? hwe.table
      : tab === "ld" && !("error" in ld)
        ? ld.table
        : tab === "assoc" && !("error" in assoc)
          ? assoc.table
          : null;

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <p className="text-secondary">Worked example prefilled — replace with your data before creating a table.</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Hardy-Weinberg Exact, LD &amp; SNP Association
        </h2>
        <div className="flex gap-1" role="tablist" aria-label="Genetics analysis">
          {(
            [
              ["hwe", "Exact HWE"],
              ["ld", "LD (D', r²)"],
              ["assoc", "SNP Assoc"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`hw-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2 py-1 text-small-strong ${
                tab === id
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === "hwe" && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>AA</span>
              <input value={nAA} onChange={(e) => setNAA(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>AB</span>
              <input value={nAB} onChange={(e) => setNAB(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>BB</span>
              <input value={nBB} onChange={(e) => setNBB(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
          {"error" in hwe ? (
            <div role="alert" className="rounded bg-control p-2 text-support-red">{hwe.error}</div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Exact p-value</div>
                <div data-testid="hw-pexact" className="text-regular-strong text-primary">
                  {hwe.pExact.toFixed(4)}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">MAF</div>
                <div data-testid="hw-maf" className="text-regular-strong text-primary">
                  {hwe.maf.toFixed(3)}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Inbreeding F</div>
                <div className="text-regular-strong text-primary">{hwe.inbreedingF.toFixed(3)}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "ld" && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-4 gap-2">
            {["AB", "Ab", "aB", "ab"].map((label, i) => (
              <label key={label} className="flex flex-col gap-0.5 text-secondary">
                <span>Haplotype {label}</span>
                <input
                  value={ldCounts[i]}
                  onChange={(e) => setLdCounts(ldCounts.map((v, j) => (j === i ? e.target.value : v)))}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            ))}
          </div>
          {"error" in ld ? (
            <div role="alert" className="rounded bg-control p-2 text-support-red">{ld.error}</div>
          ) : (
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded bg-control p-2">
            <div className="text-secondary">r²</div>
            <div data-testid="hw-r2" className="text-regular-strong text-primary">
              {ld.rSquared.toFixed(3)}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">D&apos;</div>
            <div className="text-regular-strong text-primary">{ld.dPrime.toFixed(3)}</div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">χ²</div>
            <div className="text-regular-strong text-primary">{ld.chi2.toFixed(2)}</div>
          </div>
        </div>
          )}
        </div>
      )}

      {tab === "assoc" && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-3 gap-2">
            {["AA", "AB", "BB"].map((label, i) => (
              <label key={`case-${label}`} className="flex flex-col gap-0.5 text-secondary">
                <span>Cases {label}</span>
                <input
                  value={caseCounts[i]}
                  onChange={(e) => setCaseCounts(caseCounts.map((v, j) => (j === i ? e.target.value : v)))}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            ))}
            {["AA", "AB", "BB"].map((label, i) => (
              <label key={`control-${label}`} className="flex flex-col gap-0.5 text-secondary">
                <span>Controls {label}</span>
                <input
                  value={controlCounts[i]}
                  onChange={(e) => setControlCounts(controlCounts.map((v, j) => (j === i ? e.target.value : v)))}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            ))}
          </div>
          {"error" in assoc ? (
            <div role="alert" className="rounded bg-control p-2 text-support-red">{assoc.error}</div>
          ) : (
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Trend p-value</div>
            <div data-testid="hw-trend-p" className="text-regular-strong text-primary">
              {assoc.trendP < 0.0001 ? assoc.trendP.toExponential(2) : assoc.trendP.toFixed(4)}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Allelic OR</div>
            <div className="text-regular-strong text-primary">
              {assoc.allelicOr !== null ? assoc.allelicOr.toFixed(2) : "—"}
            </div>
          </div>
        </div>
          )}
        </div>
      )}

      {onCreateTable && activeTable && (
        <div className="flex justify-end">
          <Button
            variant="accent"
            data-testid="hw-create-table"
            onClick={() => onCreateTable(activeTable)}
          >
            Create Genetics Table
          </Button>
        </div>
      )}
    </section>
  );
}
