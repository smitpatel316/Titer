// Graph Style Preset Library & One-Click Lab Theme Picker (Roadmap G3-3b).
import { useEffect, useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import { copyTextToClipboard } from "../lib/clipboard-text";
import {
  applyStylePresetBatch,
  BUILTIN_STYLE_PRESETS,
  parseStylePreset,
  serializeStylePreset,
  type BatchStyleApplyResult,
  type GraphStylePreset,
} from "../lib/graph-style-presets";
import type { GraphOptions } from "../store/types";

export interface StylePresetTargetGraph {
  id: string;
  name: string;
  options: GraphOptions;
}

export function StylePresetPicker({
  open,
  onClose,
  graphs,
  customPresets = [],
  onApplyPreset,
  onUndoApply,
  onImportPreset,
}: {
  open: boolean;
  onClose: () => void;
  graphs: readonly StylePresetTargetGraph[];
  customPresets?: readonly GraphStylePreset[];
  onApplyPreset: (payload: {
    preset: GraphStylePreset;
    result: BatchStyleApplyResult<StylePresetTargetGraph>;
  }) => void;
  onUndoApply?: (previousOptionsById: Record<string, GraphOptions>) => void;
  onImportPreset?: (preset: GraphStylePreset) => void;
}) {
  const [localCustom, setLocalCustom] = useState<GraphStylePreset[]>([]);
  const presets = useMemo(
    () => [...BUILTIN_STYLE_PRESETS, ...customPresets, ...localCustom],
    [customPresets, localCustom],
  );

  const [activeId, setActiveId] = useState<string>(BUILTIN_STYLE_PRESETS[0]!.id);
  const [selectedGraphIds, setSelectedGraphIds] = useState<Set<string>>(
    () => new Set(graphs.map((g) => g.id)),
  );
  const [lastUndo, setLastUndo] = useState<Record<string, GraphOptions> | null>(null);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  // Sweep 176 C7: reset the target selection only when the set of
  // graph ids actually changes (or on open) — a host recreating the
  // graphs array must not undo the user's tick choices. Undo is
  // scoped to the open session: it never survives close/reopen into a
  // different project or graph set.
  const graphIdsKey = graphs.map((g) => g.id).join("\u0000");
  useEffect(() => {
    if (!open) {
      setLastUndo(null);
      return;
    }
    setSelectedGraphIds(new Set(graphIdsKey ? graphIdsKey.split("\u0000") : []));
  }, [open, graphIdsKey]);

  useEffect(() => {
    setCopied(false);
    setCopyFailed(false);
  }, [activeId, open]);

  const activePreset = useMemo(
    () => presets.find((p) => p.id === activeId) ?? presets[0],
    [presets, activeId],
  );

  const selectedGraphs = useMemo(
    () => graphs.filter((g) => selectedGraphIds.has(g.id)),
    [graphs, selectedGraphIds],
  );

  const toggleGraph = (id: string) => {
    setSelectedGraphIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleApply = () => {
    if (!activePreset || selectedGraphs.length === 0) return;
    const result = applyStylePresetBatch(selectedGraphs, activePreset);
    setLastUndo(result.previousOptionsById);
    onApplyPreset({ preset: activePreset, result });
  };

  const handleUndo = () => {
    if (!lastUndo) return;
    onUndoApply?.(lastUndo);
    setLastUndo(null);
  };

  const handleCopyJson = async () => {
    if (!activePreset) return;
    const json = serializeStylePreset(activePreset);
    if (await copyTextToClipboard(json)) {
      setCopied(true);
      setCopyFailed(false);
    } else {
      setCopied(false);
      setCopyFailed(true);
    }
  };

  const handleImport = () => {
    const parsed = parseStylePreset(importText);
    if (!parsed.ok) {
      setImportError(parsed.error);
      return;
    }
    // Sweep 176 C7: an id colliding with a built-in or host-supplied
    // preset would duplicate keys and shadow the import — refuse it
    // by name instead. Re-importing a locally imported id replaces it.
    const collision =
      BUILTIN_STYLE_PRESETS.find((p) => p.id === parsed.preset.id) ??
      customPresets.find((p) => p.id === parsed.preset.id);
    if (collision) {
      setImportError(
        `A preset with id "${parsed.preset.id}" already exists ("${collision.name}") — rename the imported preset's id and try again.`,
      );
      return;
    }
    setImportError(null);
    setLocalCustom((prev) => {
      const withoutDup = prev.filter((p) => p.id !== parsed.preset.id);
      return [...withoutDup, parsed.preset];
    });
    setActiveId(parsed.preset.id);
    setImportText("");
    onImportPreset?.(parsed.preset);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Graph Style Presets & Lab Themes"
      size="wide"
      dismissLabel="Close"
      start={
        lastUndo ? (
          <Button data-testid="style-preset-undo" onClick={handleUndo}>
            Undo last apply
          </Button>
        ) : undefined
      }
      footer={
        <>
          <Button
            data-testid="style-preset-copy"
            disabled={!activePreset}
            onClick={() => void handleCopyJson()}
          >
            {copied ? "Copied JSON" : "Copy preset JSON"}
          </Button>
          <Button
            variant="accent"
            data-testid="style-preset-apply"
            disabled={!activePreset || selectedGraphs.length === 0}
            onClick={handleApply}
          >
            {`Apply to ${selectedGraphs.length} graph${selectedGraphs.length === 1 ? "" : "s"}`}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {copyFailed && (
          <p role="alert" className="text-small text-support-red">
            Copying preset JSON failed.
          </p>
        )}

        <div
          className="grid grid-cols-1 gap-2 sm:grid-cols-2"
          role="radiogroup"
          aria-label="Style presets"
        >
          {presets.map((preset) => {
            const isActive = preset.id === activePreset?.id;
            return (
              <button
                key={preset.id}
                type="button"
                role="radio"
                aria-checked={isActive}
                data-testid={`style-preset-card-${preset.id}`}
                onClick={() => setActiveId(preset.id)}
                className={`flex flex-col gap-1.5 rounded-md border p-2.5 text-left transition-colors ${
                  isActive
                    ? "border-accent bg-accent/10"
                    : "border-separator bg-control/40 hover:bg-control"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-small-strong text-primary">{preset.name}</span>
                  {preset.palette && (
                    <span className="flex items-center gap-0.5" aria-label={`${preset.palette.name} palette`}>
                      {preset.palette.colors.slice(0, 6).map((hex, i) => (
                        <span
                          key={`${preset.id}-${i}`}
                          className="inline-block size-3 rounded-sm border border-separator/50"
                          style={{ backgroundColor: hex }}
                          title={hex}
                        />
                      ))}
                    </span>
                  )}
                </div>
                {preset.description && (
                  <p className="text-small text-secondary">{preset.description}</p>
                )}
                <div className="flex flex-wrap gap-1 font-mono text-[11px] text-secondary">
                  {preset.options.fontSize !== undefined && (
                    <span className="rounded bg-control px-1.5 py-0.5">
                      {preset.options.fontSize}pt
                    </span>
                  )}
                  {preset.options.frameStyle && (
                    <span className="rounded bg-control px-1.5 py-0.5">
                      frame:{preset.options.frameStyle}
                    </span>
                  )}
                  {preset.options.axisWidth !== undefined && (
                    <span className="rounded bg-control px-1.5 py-0.5">
                      axis:{preset.options.axisWidth}
                    </span>
                  )}
                  {preset.options.tickDirection && (
                    <span className="rounded bg-control px-1.5 py-0.5">
                      ticks:{preset.options.tickDirection}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <div className="rounded-md border border-separator p-2.5">
          <div className="mb-2 flex items-center justify-between text-small">
            <span className="text-small-strong text-primary">
              Target graphs ({selectedGraphs.length}/{graphs.length})
            </span>
            <div className="flex gap-1.5">
              <Button
                size="small"
                onClick={() => setSelectedGraphIds(new Set(graphs.map((g) => g.id)))}
              >
                All
              </Button>
              <Button size="small" onClick={() => setSelectedGraphIds(new Set())}>
                None
              </Button>
            </div>
          </div>
          {graphs.length === 0 ? (
            <p className="text-small text-secondary">No graphs available in this project.</p>
          ) : (
            <div className="flex flex-wrap gap-3">
              {graphs.map((g) => (
                <label key={g.id} className="flex items-center gap-1.5 text-small text-primary">
                  <input
                    type="checkbox"
                    data-testid={`style-preset-graph-${g.id}`}
                    checked={selectedGraphIds.has(g.id)}
                    onChange={() => toggleGraph(g.id)}
                  />
                  {g.name}
                </label>
              ))}
            </div>
          )}
        </div>

        <details className="rounded-md border border-separator p-2.5" open={importError !== null}>
          <summary className="cursor-pointer text-small-strong text-primary">
            Import .titer-style.json
          </summary>
          <div className="mt-2 flex flex-col gap-2">
            <textarea
              data-testid="style-preset-import-input"
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              rows={4}
              placeholder='{"schemaVersion":1,"id":"my-lab","name":"My Lab Theme","options":{"fontSize":10}}'
              className="w-full rounded-md border border-separator bg-control p-2 font-mono text-small text-primary outline-none focus:ring-2 focus:ring-accent"
            />
            {importError && (
              <p
                role="alert"
                data-testid="style-preset-import-error"
                className="text-small text-support-red"
              >
                {importError}
              </p>
            )}
            <div className="flex justify-end">
              <Button
                data-testid="style-preset-import-submit"
                disabled={!importText.trim()}
                onClick={handleImport}
              >
                Validate & Add
              </Button>
            </div>
          </div>
        </details>
      </div>
    </Dialog>
  );
}
