// Privacy-guaranteed Redacted Diagnostic Bug-Report Bundle dialog (Roadmap M7-3c).
import { useEffect, useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import { copyTextToClipboard } from "../lib/clipboard-text";
import {
  buildRedactedDiagnosticBundle,
  verifyBundleRedaction,
  type RedactedDiagnosticInput,
} from "../lib/redacted-diag";

export function RedactedDiagDialog({
  open,
  onClose,
  input,
  forbiddenTokens = [],
  onDownloadBundle,
}: {
  open: boolean;
  onClose: () => void;
  input: RedactedDiagnosticInput;
  forbiddenTokens?: readonly string[];
  onDownloadBundle?: (filename: string, json: string) => void;
}) {
  const [includeProject, setIncludeProject] = useState(true);
  const [includeErrorLog, setIncludeErrorLog] = useState(true);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const bundleJson = useMemo(() => {
    const bundle = buildRedactedDiagnosticBundle({
      ...input,
      project: includeProject ? input.project : undefined,
      errorLog: includeErrorLog ? input.errorLog : undefined,
    });
    return JSON.stringify(bundle, null, 2);
  }, [input, includeProject, includeErrorLog]);

  const audit = useMemo(
    () => verifyBundleRedaction(bundleJson, forbiddenTokens),
    [bundleJson, forbiddenTokens],
  );

  useEffect(() => {
    setCopied(false);
    setCopyFailed(false);
  }, [bundleJson, open]);

  const filename = "titer-diagnostic-redacted.json";

  const handleCopy = async () => {
    if (!audit.clean) return;
    if (await copyTextToClipboard(bundleJson)) {
      setCopied(true);
      setCopyFailed(false);
    } else {
      setCopied(false);
      setCopyFailed(true);
    }
  };

  const handleDownload = () => {
    if (!audit.clean) return;
    if (onDownloadBundle) {
      onDownloadBundle(filename, bundleJson);
      return;
    }
    const blob = new Blob([bundleJson], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Redacted Diagnostic Bundle"
      size="wide"
      dismissLabel="Close"
      footer={
        <>
          <Button
            data-testid="redacted-diag-copy"
            disabled={!audit.clean}
            onClick={() => void handleCopy()}
          >
            {copied ? "Copied JSON" : "Copy JSON"}
          </Button>
          <Button
            variant="accent"
            data-testid="redacted-diag-download"
            disabled={!audit.clean}
            onClick={handleDownload}
          >
            Download .json
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-small text-secondary">
          Review the exact anonymized payload before attaching it to a bug report. Table cell values,
          column/node names, emails, paths, and API keys are stripped automatically. Nothing is uploaded automatically.
        </p>

        <div className="flex flex-wrap gap-4 text-small text-primary">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              data-testid="redacted-diag-include-project"
              checked={includeProject}
              onChange={(e) => setIncludeProject(e.target.checked)}
            />
            Include anonymized project schema counts
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              data-testid="redacted-diag-include-errors"
              checked={includeErrorLog}
              onChange={(e) => setIncludeErrorLog(e.target.checked)}
            />
            Include scrubbed error log
          </label>
        </div>

        <div
          role={audit.clean ? "status" : "alert"}
          data-testid="redacted-diag-audit"
          className={`rounded-md border p-2 text-small-strong ${
            audit.clean
              ? "border-separator bg-control text-primary"
              : "border-support-red/40 bg-support-red/10 text-support-red"
          }`}
        >
          {audit.clean
            ? forbiddenTokens.length === 0
              ? "Privacy audit: no sensitive tokens were supplied to check — the bundle was still scrubbed, but nothing was verified against your project"
              : `Privacy audit passed — none of the ${forbiddenTokens.length} supplied sensitive token${forbiddenTokens.length === 1 ? "" : "s"} appear in the bundle`
            : // Never print the leaked tokens themselves (sweep 176
              // C13): this dialog is what gets screenshotted for support.
              `Privacy audit failed — ${audit.leaks.length} sensitive token${audit.leaks.length === 1 ? "" : "s"} still appear${audit.leaks.length === 1 ? "s" : ""} in the bundle (values withheld). Do not send it.`}
        </div>

        <pre
          data-testid="redacted-diag-json"
          className="max-h-72 overflow-auto rounded-md border border-separator bg-control p-3 font-mono text-small text-primary select-text"
        >
          {bundleJson}
        </pre>

        {copyFailed && (
          <p role="alert" className="text-small text-support-red">
            Copying failed — select the JSON above and copy it manually.
          </p>
        )}
      </div>
    </Dialog>
  );
}
