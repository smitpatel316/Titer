// Hybrid dense-scatter vector SVG export preview & inspector dialog (Roadmap G3-4b).
import { useEffect, useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import {
  composeHybridVectorSvg,
  type HybridPlotBox,
  type HybridSvgResult,
} from "../lib/hybrid-svg-export";
import {
  estimateHybridExport,
  type HybridExportDpi,
} from "../lib/hybrid-export-plan";

function estimatedPngBytesFromBase64(b64: string): number {
  const clean = b64.replace(/^data:image\/png;base64,/i, "").replace(/\s+/g, "");
  if (!clean) return 0;
  const pad = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - pad);
}

export function HybridExportDialog({
  open,
  onClose,
  pointCount,
  vectorSvg,
  rasterPngBase64,
  plotBox,
  rasterBox,
  onExportHybrid,
}: {
  open: boolean;
  onClose: () => void;
  pointCount: number;
  vectorSvg: string;
  rasterPngBase64: string;
  plotBox: HybridPlotBox;
  /** Full-frame rect for a full-graph raster render (sweep 183 E). */
  rasterBox?: HybridPlotBox;
  onExportHybrid?: (
    result: HybridSvgResult,
    dpi: HybridExportDpi,
    stripVectorPoints: boolean,
  ) => void;
}) {
  const [dpi, setDpi] = useState<HybridExportDpi>(600);
  const [stripVectorPoints, setStripVectorPoints] = useState(true);
  // The composed result snapshots the DPI/strip choices it was made
  // with; changing any input clears it (sweep 176 C11).
  const [result, setResult] = useState<{
    composed: HybridSvgResult;
    dpi: HybridExportDpi;
    stripVectorPoints: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setResult(null);
    setError(null);
  }, [dpi, stripVectorPoints, vectorSvg, rasterPngBase64, plotBox, rasterBox, pointCount]);

  const estimate = useMemo(() => {
    // Estimate the stripped shell when stripping is on — the full
    // vector SVG overstates the hybrid size it claims to predict.
    const pngBytes = estimatedPngBytesFromBase64(rasterPngBase64);
    let shellBytes = new TextEncoder().encode(vectorSvg).byteLength;
    if (stripVectorPoints) {
      try {
        const composed = composeHybridVectorSvg({
          vectorSvg,
          rasterPngBase64,
          plotBox,
          rasterBox,
          pointCount,
          stripVectorPoints,
        });
        shellBytes = Math.max(0, composed.byteLength - pngBytes);
      } catch {
        // Keep the unstripped estimate; Compose will name the error.
      }
    }
    return estimateHybridExport(pointCount, pngBytes, shellBytes);
  }, [pointCount, vectorSvg, rasterPngBase64, stripVectorPoints, plotBox, rasterBox]);

  const handleCompose = () => {
    setError(null);
    try {
      const composed = composeHybridVectorSvg({
        vectorSvg,
        rasterPngBase64,
        plotBox,
        rasterBox,
        pointCount,
        stripVectorPoints,
      });
      setResult({ composed, dpi, stripVectorPoints });
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Hybrid Dense-Scatter SVG Export"
      size="wide"
      dismissLabel="Close"
      footer={
        <>
          <Button data-testid="hybrid-export-compose" onClick={handleCompose}>
            Compose Hybrid SVG
          </Button>
          {onExportHybrid && (
            <Button
              variant="accent"
              data-testid="hybrid-export-export"
              disabled={!result}
              onClick={() => result && onExportHybrid(result.composed, result.dpi, result.stripVectorPoints)}
            >
              Export Hybrid SVG
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-small">
          <span
            data-testid="hybrid-export-badge"
            className={`rounded px-2 py-0.5 text-small-strong ${
              estimate.recommended
                ? "bg-accent/15 text-accent"
                : "bg-control text-secondary"
            }`}
          >
            {estimate.recommended
              ? `Hybrid recommended (>${estimate.threshold.toLocaleString()} pts)`
              : "Pure vector sufficient"}
          </span>
          <span className="font-mono text-secondary">
            {estimate.pointCount.toLocaleString()} points
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-small text-primary">
          <span className="text-secondary">Raster point-cloud DPI:</span>
          {([300, 600] as const).map((d) => (
            <label key={d} className="flex items-center gap-1.5">
              <input
                type="radio"
                name="hybrid-dpi"
                data-testid={`hybrid-export-dpi-${d}`}
                checked={dpi === d}
                onChange={() => setDpi(d)}
              />
              {d} DPI
            </label>
          ))}
        </div>

        <label className="flex items-center gap-2 text-small text-primary">
          <input
            type="checkbox"
            data-testid="hybrid-export-strip"
            checked={stripVectorPoints}
            onChange={(e) => setStripVectorPoints(e.target.checked)}
          />
          Strip duplicate vector points (&lt;g class=&quot;points&quot;&gt;)
        </label>

        <div
          data-testid="hybrid-export-estimate"
          className="grid grid-cols-3 gap-2 rounded-md border border-separator bg-control/60 p-3 text-small"
        >
          <div>
            <div className="text-secondary">Estimated raw SVG</div>
            <div className="font-mono text-primary">{estimate.estimatedRawSvgKb} KB</div>
          </div>
          <div>
            <div className="text-secondary">Estimated hybrid SVG</div>
            <div className="font-mono text-primary">{estimate.estimatedHybridSvgKb} KB</div>
          </div>
          <div>
            <div className="text-secondary">Estimated delta</div>
            <div className="font-mono text-primary">
              {estimate.savingsPercent >= 0
                ? `${estimate.savingsPercent}% smaller`
                : `${Math.abs(estimate.savingsPercent)}% larger`}
            </div>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            data-testid="hybrid-export-error"
            className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red"
          >
            {error}
          </div>
        )}

        {result && (
          <div
            data-testid="hybrid-export-result"
            className="rounded-md border border-separator bg-control p-2.5 font-mono text-small text-primary"
          >
            Composed {result.composed.byteLength} bytes (embedded raster:{" "}
            {result.composed.embeddedRasterBytes} bytes, {result.dpi} DPI)
          </div>
        )}
      </div>
    </Dialog>
  );
}
