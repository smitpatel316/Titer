// NGS Library Molarity, Coverage & Pool Balance Dialog (Roadmap D4-31).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeLibraryMolarity,
  computePoolBalance,
  computeSequencingCoverage,
  parseStrictFinite,
} from "../lib/ngs-sequencing-calc";

export function NgsSequencingDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"molarity" | "coverage" | "pool">("molarity");

  // Tab 1: Library molarity & dilution
  const [concText, setConcText] = useState("13.2");
  const [fragText, setFragText] = useState("400");
  const [targetNmText, setTargetNmText] = useState("4");
  const [targetVolText, setTargetVolText] = useState("25");

  // Tab 2: Coverage & Lander-Waterman
  const [genomeText, setGenomeText] = useState("3000");
  const [depthText, setDepthText] = useState("30");
  const [readLenText, setReadLenText] = useState("150");
  const [mode, setMode] = useState<"paired" | "single">("paired");
  const [overheadText, setOverheadText] = useState("10");

  // Tab 3: Pool balance
  const [totalText, setTotalText] = useState("400");
  const [phixText, setPhixText] = useState("5");
  const [samplesText, setSamplesText] = useState("20");
  const [minText, setMinText] = useState("15");

  const molOut = useMemo(() => {
    const concNgPerUl = parseStrictFinite(concText);
    const fragmentBp = parseStrictFinite(fragText);
    const targetNm = parseStrictFinite(targetNmText);
    const targetVolUl = parseStrictFinite(targetVolText);
    if (concNgPerUl === null || fragmentBp === null || targetNm === null || targetVolUl === null) {
      return { ok: false as const, error: "All molarity inputs must be valid numbers." };
    }
    return computeLibraryMolarity({ concNgPerUl, fragmentBp, targetNm, targetVolUl });
  }, [concText, fragText, targetNmText, targetVolText]);

  const covOut = useMemo(() => {
    const genomeMb = parseStrictFinite(genomeText);
    const targetDepth = parseStrictFinite(depthText);
    const readLengthBp = parseStrictFinite(readLenText);
    const overheadPct = parseStrictFinite(overheadText);
    if (genomeMb === null || targetDepth === null || readLengthBp === null || overheadPct === null) {
      return { ok: false as const, error: "All coverage inputs must be valid numbers." };
    }
    return computeSequencingCoverage({
      genomeMb,
      targetDepth,
      readLengthBp,
      pairedEnd: mode === "paired",
      overheadPct,
    });
  }, [genomeText, depthText, readLenText, mode, overheadText]);

  const poolOut = useMemo(() => {
    const totalClustersM = parseStrictFinite(totalText);
    const phixPct = parseStrictFinite(phixText);
    const nSamples = parseStrictFinite(samplesText);
    const minClustersPerSampleM = parseStrictFinite(minText);
    if (
      totalClustersM === null ||
      phixPct === null ||
      nSamples === null ||
      minClustersPerSampleM === null
    ) {
      return { ok: false as const, error: "All pool balance inputs must be valid numbers." };
    }
    return computePoolBalance({ totalClustersM, phixPct, nSamples, minClustersPerSampleM });
  }, [totalText, phixText, samplesText, minText]);

  const activeResult = tab === "molarity" ? molOut : tab === "coverage" ? covOut : poolOut;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="NGS Library Molarity, Coverage & Pool Balance"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="ngs-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="NGS calculator">
          {(
            [
              ["molarity", "Library Molarity"],
              ["coverage", "Coverage & Yield"],
              ["pool", "Pool Balance"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`ngs-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "molarity" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Conc (ng/µL)</span>
                <input
                  data-testid="ngs-conc-input"
                  value={concText}
                  onChange={(e) => setConcText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Fragment (bp)</span>
                <input
                  data-testid="ngs-frag-input"
                  value={fragText}
                  onChange={(e) => setFragText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Target (nM)</span>
                <input
                  data-testid="ngs-target-nm-input"
                  value={targetNmText}
                  onChange={(e) => setTargetNmText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Final Vol (µL)</span>
                <input
                  data-testid="ngs-target-vol-input"
                  value={targetVolText}
                  onChange={(e) => setTargetVolText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
            </div>
            {!molOut.ok ? (
              <div role="alert" data-testid="ngs-error" className="rounded bg-control p-2 text-support-red">
                {molOut.error}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Stock Molarity</div>
                  <div data-testid="ngs-stock-nm" className="text-regular-strong text-primary">
                    {molOut.stockNm.toFixed(2)} nM
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Library Volume</div>
                  <div data-testid="ngs-lib-vol" className="text-regular-strong text-primary">
                    {molOut.libraryVolUl !== null ? `${molOut.libraryVolUl.toFixed(2)} µL` : "Below target"}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Buffer Volume</div>
                  <div data-testid="ngs-buf-vol" className="text-regular-strong text-primary">
                    {molOut.bufferVolUl !== null ? `${molOut.bufferVolUl.toFixed(2)} µL` : "—"}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "coverage" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Genome (Mb)</span>
                <input
                  data-testid="ngs-genome-input"
                  value={genomeText}
                  onChange={(e) => setGenomeText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Depth (×)</span>
                <input
                  data-testid="ngs-depth-input"
                  value={depthText}
                  onChange={(e) => setDepthText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Read Len (bp)</span>
                <input
                  data-testid="ngs-readlen-input"
                  value={readLenText}
                  onChange={(e) => setReadLenText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Mode</span>
                <select
                  data-testid="ngs-mode-select"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as "paired" | "single")}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                >
                  <option value="paired">Paired-end</option>
                  <option value="single">Single-end</option>
                </select>
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Overhead (%)</span>
                <input
                  data-testid="ngs-overhead-input"
                  value={overheadText}
                  onChange={(e) => setOverheadText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
            </div>
            {!covOut.ok ? (
              <div role="alert" data-testid="ngs-error" className="rounded bg-control p-2 text-support-red">
                {covOut.error}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Raw Yield</div>
                  <div data-testid="ngs-raw-gb" className="text-regular-strong text-primary">
                    {covOut.rawGb.toFixed(2)} Gb
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Clusters Needed</div>
                  <div data-testid="ngs-clusters" className="text-regular-strong text-primary">
                    {covOut.clustersMillions.toFixed(2)} M
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">LW Coverage</div>
                  <div data-testid="ngs-lw-cov" className="text-regular-strong text-primary">
                    {(covOut.coveredFraction * 100).toFixed(2)}%
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "pool" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Total (M)</span>
                <input
                  data-testid="ngs-total-input"
                  value={totalText}
                  onChange={(e) => setTotalText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>PhiX (%)</span>
                <input
                  data-testid="ngs-phix-input"
                  value={phixText}
                  onChange={(e) => setPhixText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Samples</span>
                <input
                  data-testid="ngs-samples-input"
                  value={samplesText}
                  onChange={(e) => setSamplesText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Min / Sample (M)</span>
                <input
                  data-testid="ngs-min-input"
                  value={minText}
                  onChange={(e) => setMinText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
            </div>
            {!poolOut.ok ? (
              <div role="alert" data-testid="ngs-error" className="rounded bg-control p-2 text-support-red">
                {poolOut.error}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Clusters / Sample</div>
                  <div data-testid="ngs-per-sample" className="text-regular-strong text-primary">
                    {poolOut.clustersPerSampleM.toFixed(2)} M
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">QC Status</div>
                  <div data-testid="ngs-status" className="text-regular-strong text-primary">
                    {poolOut.pass ? "Pass" : "Below Target"}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
