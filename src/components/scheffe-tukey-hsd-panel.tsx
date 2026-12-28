// Tukey-Kramer Studentized Range HSD & Scheffé Linear Contrasts Panel (Roadmap S2-157).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeScheffeContrast,
  computeTukeyKramerHsd,
  parseStrictFinite,
  parseTukeyGroupsText,
} from "../stats/grouped/scheffe-tukey-hsd";

const DEFAULT_GROUPS = `Ctrl: 10.1, 9.8, 10.5, 10.0, 9.6
Low: 11.2, 11.5, 10.9, 11.4, 11.1
High: 14.2, 14.5, 13.9, 14.4, 14.0`;

export function ScheffeTukeyHsdPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [mode, setMode] = useState<"tukey-kramer" | "scheffe-contrast">("tukey-kramer");
  const [text, setText] = useState(DEFAULT_GROUPS);
  const [weightsText, setWeightsText] = useState("-1, 0, 1");

  const result = useMemo(() => {
    const parsed = parseTukeyGroupsText(text);
    if (!parsed.ok) return parsed;
    if (mode === "tukey-kramer") {
      return computeTukeyKramerHsd({ groups: parsed.groups, alpha: 0.05 });
    }
    const wTokens = weightsText.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
    const weights = wTokens.map(parseStrictFinite);
    if (weights.some((v) => v === null)) {
      return { ok: false as const, error: "Contrast weights must be finite numbers." };
    }
    return computeScheffeContrast({ groups: parsed.groups, weights: weights as number[], alpha: 0.05 });
  }, [mode, text, weightsText]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="flex gap-2">
        {(
          [
            ["tukey-kramer", "Tukey–Kramer HSD"],
            ["scheffe-contrast", "Scheffé Contrast"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            data-testid={`tukey-mode-${id}`}
            aria-pressed={mode === id}
            onClick={() => setMode(id)}
            className={`rounded px-2.5 py-1 text-small-strong ${
              mode === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Groups (Name: v1, v2, …)</span>
        <textarea
          data-testid="tukey-input"
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control p-2 font-mono text-small text-primary"
        />
      </label>

      {mode === "scheffe-contrast" && (
        <label className="flex flex-col gap-1 text-secondary">
          <span>Contrast weights (must sum to 0)</span>
          <input data-testid="scheffe-weights" value={weightsText} onChange={(e) => setWeightsText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
      )}

      {!result.ok ? (
        <div role="alert" data-testid="tukey-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tukey-output">
            {"qCritical" in result ? (
              <span>q_crit = {result.qCritical.toFixed(3)} | df = {result.df} | Sig: {result.pairs.filter((p) => p.significant).length}/{result.pairs.length}</span>
            ) : (
              <span>L = {result.estimate.toFixed(3)} | F = {result.fStat.toFixed(2)} | p = {result.pValue < 0.0001 ? "<0.0001" : result.pValue.toFixed(4)}</span>
            )}
          </div>
          {onCreateTable && (
            <div className="flex justify-end">
              <Button variant="accent" data-testid="tukey-insert-btn" onClick={() => onCreateTable(result.tableData)}>
                Insert Table
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
