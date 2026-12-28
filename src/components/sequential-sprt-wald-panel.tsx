// Wald Sequential Probability Ratio Test (SPRT) Panel (Roadmap S2-152).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeWaldSprt,
  parseSprtSeries,
  parseStrictFinite,
} from "../stats/column/sequential-sprt-wald";

export function SequentialSprtWaldPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [model, setModel] = useState<"binomial" | "normal">("binomial");
  const [seriesText, setSeriesText] = useState("1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 1, 1");
  const [h0, setH0] = useState("0.2");
  const [h1, setH1] = useState("0.5");
  const [sigma, setSigma] = useState("1.0");
  const [alpha, setAlpha] = useState("0.05");
  const [beta, setBeta] = useState("0.1");

  const result = useMemo(() => {
    const parsed = parseSprtSeries(seriesText);
    if (!parsed.ok) return parsed;
    const vh0 = parseStrictFinite(h0);
    const vh1 = parseStrictFinite(h1);
    const va = parseStrictFinite(alpha);
    const vb = parseStrictFinite(beta);
    const vs = model === "normal" ? parseStrictFinite(sigma) : 1;
    if (vh0 === null || vh1 === null || va === null || vb === null || vs === null) {
      return { ok: false as const, error: "All hypothesis and error-rate parameters must be finite numbers." };
    }
    return computeWaldSprt({
      model,
      values: parsed.values,
      h0: vh0,
      h1: vh1,
      sigma: vs,
      alpha: va,
      beta: vb,
    });
  }, [model, seriesText, h0, h1, sigma, alpha, beta]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="flex items-center gap-2">
        <span className="text-secondary">Stream model</span>
        {(["binomial", "normal"] as const).map((m) => (
          <button
            key={m}
            type="button"
            data-testid={`sprt-model-${m}`}
            aria-pressed={model === m}
            onClick={() => {
              setModel(m);
              if (m === "binomial") {
                setH0("0.2");
                setH1("0.5");
                setSeriesText("1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 1, 1");
              } else {
                setH0("0");
                setH1("1");
                setSigma("1.0");
                setSeriesText("1.1, 0.9, 1.4, 0.8, 1.2, 0.7, 1.5");
              }
            }}
            className={`rounded px-2.5 py-1 text-small-strong ${
              model === m
                ? "bg-accent text-on-accent"
                : "bg-control text-secondary hover:text-primary"
            }`}
          >
            {m === "binomial" ? "Binomial (0/1)" : "Normal"}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-4 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>{model === "binomial" ? "p₀ (H₀)" : "μ₀ (H₀)"}</span>
          <input data-testid="sprt-h0" value={h0} onChange={(e) => setH0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>{model === "binomial" ? "p₁ (H₁)" : "μ₁ (H₁)"}</span>
          <input data-testid="sprt-h1" value={h1} onChange={(e) => setH1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>α (Type I)</span>
          <input data-testid="sprt-alpha" value={alpha} onChange={(e) => setAlpha(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>β (Type II)</span>
          <input data-testid="sprt-beta" value={beta} onChange={(e) => setBeta(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>

      {model === "normal" && (
        <label className="flex max-w-[160px] flex-col gap-1 text-secondary">
          <span>Known σ</span>
          <input data-testid="sprt-sigma" value={sigma} onChange={(e) => setSigma(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      )}

      <label className="flex flex-col gap-1 text-secondary">
        <span>Sequential observations</span>
        <textarea
          data-testid="sprt-series"
          rows={2}
          value={seriesText}
          onChange={(e) => setSeriesText(e.target.value)}
          className="rounded border border-separator bg-control p-2 font-mono text-small text-primary"
        />
      </label>

      {!result.ok ? (
        <div
          role="alert"
          data-testid="sprt-error"
          className="rounded border border-danger bg-control px-3 py-2 text-danger"
        >
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2 rounded border border-separator bg-control p-2.5">
            <div>
              <div className="text-tiny text-secondary">Decision</div>
              <div data-testid="sprt-decision" className="font-mono text-primary">
                {result.decision}
              </div>
            </div>
            <div>
              <div className="text-tiny text-secondary">Stop Step</div>
              <div data-testid="sprt-stop" className="font-mono text-primary">
                {result.stoppingStep ?? "—"}
              </div>
            </div>
            <div>
              <div className="text-tiny text-secondary">Bounds [B, A]</div>
              <div className="font-mono text-primary">
                [{result.lowerBoundB.toFixed(2)}, {result.upperBoundA.toFixed(2)}]
              </div>
            </div>
            <div>
              <div className="text-tiny text-secondary">ASN (H₀ / H₁)</div>
              <div className="font-mono text-primary">
                {result.asnH0.toFixed(1)} / {result.asnH1.toFixed(1)}
              </div>
            </div>
          </div>

          {onCreateTable && (
            <div className="flex justify-end">
              <Button
                variant="accent"
                data-testid="sprt-insert-btn"
                onClick={() => onCreateTable(result.tableData)}
              >
                Insert Table
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
