// Reproducible R Script Viewer & Project Script Exporter dialog (Roadmap D4-4b).
import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import { copyTextToClipboard } from "../lib/clipboard-text";
import { PACKAGE_REGISTRY } from "../stats/webr";
import {
  buildProjectRScripts,
  type ProjectRScriptInput,
} from "../lib/r-script-batch";

const pkgVersionOf = (name: string): string | null =>
  PACKAGE_REGISTRY.find((p) => p.name === name)?.version ?? null;

export function RScriptDialog({
  open,
  onClose,
  inputs,
  initialAnalysisId,
  omittedCount = 0,
  onDownloadScript,
}: {
  open: boolean;
  onClose: () => void;
  inputs: readonly ProjectRScriptInput[];
  initialAnalysisId?: string;
  /** Analyses not listed at all (plugin analyses / no parent table). */
  omittedCount?: number;
  onDownloadScript?: (filename: string, script: string) => void;
}) {
  const bundle = useMemo(() => buildProjectRScripts(inputs), [inputs]);
  const [activeId, setActiveId] = useState<string>(
    initialAnalysisId ?? bundle.entries[0]?.analysisId ?? "",
  );
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  // Sweep 176 C5: the initial analysis applies on open (or when the
  // host changes it), never on every tab click — the old effect
  // depended on activeId and reset the tab the user just chose.
  const appliedInitialRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      appliedInitialRef.current = null;
      return;
    }
    const initialKey = initialAnalysisId ?? "";
    if (appliedInitialRef.current !== initialKey) {
      appliedInitialRef.current = initialKey;
      if (initialAnalysisId && bundle.entries.some((e) => e.analysisId === initialAnalysisId)) {
        setActiveId(initialAnalysisId);
        return;
      }
    }
    if (!bundle.entries.some((e) => e.analysisId === activeId)) {
      setActiveId(bundle.entries[0]?.analysisId ?? "");
    }
  }, [open, initialAnalysisId, bundle.entries, activeId]);

  useEffect(() => {
    setCopied(false);
    setCopyFailed(false);
  }, [activeId, open]);

  const activeEntry = useMemo(
    () => bundle.entries.find((e) => e.analysisId === activeId) ?? bundle.entries[0],
    [bundle.entries, activeId],
  );

  const isSupported = activeEntry?.result.supported === true;
  const lineCount =
    activeEntry && activeEntry.result.supported
      ? activeEntry.result.script.split("\n").length
      : 0;

  const handleCopy = async () => {
    if (!activeEntry || !activeEntry.result.supported) return;
    if (await copyTextToClipboard(activeEntry.result.script)) {
      setCopied(true);
      setCopyFailed(false);
    } else {
      setCopied(false);
      setCopyFailed(true);
    }
  };

  const handleDownload = () => {
    if (!activeEntry || !activeEntry.result.supported) return;
    if (onDownloadScript) {
      onDownloadScript(activeEntry.filename, activeEntry.result.script);
      return;
    }
    const blob = new Blob([activeEntry.result.script], { type: "text/x-r;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = activeEntry.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Reproducible R Script Export"
      size="wide"
      dismissLabel="Close"
      footer={
        <>
          <Button
            data-testid="r-script-copy"
            disabled={!isSupported}
            onClick={() => void handleCopy()}
          >
            {copied ? "Copied" : "Copy R script"}
          </Button>
          <Button
            variant="accent"
            data-testid="r-script-download"
            disabled={!isSupported}
            onClick={handleDownload}
          >
            Download .R
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-small">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              data-testid="r-script-r-version"
              className="rounded bg-control px-2 py-0.5 font-mono text-small-strong text-primary"
            >
              R {bundle.rVersion}
            </span>
            <span
              data-testid="r-script-webr-version"
              className="rounded bg-control px-2 py-0.5 font-mono text-small-strong text-primary"
            >
              webR {bundle.webrVersion}
            </span>
          </div>
          <span data-testid="r-script-counts" className="text-secondary">
            {bundle.supportedCount} reproducible, {bundle.refusedCount} unsupported
            {omittedCount > 0 ? `, ${omittedCount} not listed (plugin or no data table)` : ""}
          </span>
        </div>

        {bundle.entries.length > 1 && (
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Analyses">
            {bundle.entries.map((entry) => (
              <button
                key={entry.analysisId}
                type="button"
                role="tab"
                aria-selected={entry.analysisId === activeEntry?.analysisId}
                data-testid={`r-script-tab-${entry.analysisId}`}
                onClick={() => setActiveId(entry.analysisId)}
                className={`rounded-md px-2.5 py-1 text-small-strong transition-colors ${
                  entry.analysisId === activeEntry?.analysisId
                    ? "bg-accent text-on-accent"
                    : "bg-control text-secondary hover:text-primary"
                }`}
              >
                {entry.title}
                {!entry.result.supported ? " (unsupported)" : ""}
              </button>
            ))}
          </div>
        )}

        {!activeEntry ? (
          <p className="text-small text-secondary">No analyses selected.</p>
        ) : activeEntry.result.supported ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-small">
              <span className="font-mono text-secondary">
                {activeEntry.filename} · {lineCount} lines
              </span>
              {activeEntry.result.packages.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {activeEntry.result.packages.map((pkg) => {
                    const ver = pkgVersionOf(pkg);
                    return (
                      <span
                        key={pkg}
                        className="rounded bg-control px-1.5 py-0.5 font-mono text-[11px] text-primary"
                      >
                        {pkg} {ver ?? "unpinned"}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
            <pre
              data-testid="r-script-code"
              className="max-h-80 overflow-auto rounded-md border border-separator bg-control p-3 font-mono text-small text-primary select-text"
            >
              {activeEntry.result.script}
            </pre>
            {copyFailed && (
              <p role="alert" className="text-small text-support-red">
                Copying failed — select the script above and copy it manually.
              </p>
            )}
          </div>
        ) : (
          <div
            role="alert"
            data-testid="r-script-refusal"
            className="rounded-md border border-support-red/40 bg-support-red/10 p-3 text-small text-support-red"
          >
            <p className="text-small-strong">R script export is not available for “{activeEntry.title}”</p>
            <p className="mt-1">{activeEntry.result.reason}</p>
          </div>
        )}
      </div>
    </Dialog>
  );
}
