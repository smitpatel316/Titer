// FAIR RO-Crate 1.1 Archive Builder & Verifier dialog (Roadmap D4-5b).
import { useEffect, useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button, Input } from "../ui/controls";
import type { ProvenanceProjectInput } from "../lib/provenance";
import {
  buildRoCrateArchive,
  inspectRoCrateArchive,
  type RoCrateBuildResult,
  type RoCrateInspectionResult,
} from "../lib/ro-crate";
import {
  summarizeRoCrateInspection,
  summarizeRoCrateProject,
} from "../lib/ro-crate-summary";

type TabId = "export" | "verify";

const ROW_BADGE = {
  verified: "bg-control text-primary",
  missing: "bg-support-red/15 text-support-red",
  tampered: "bg-support-red/15 text-support-red",
} as const;

export function RoCrateDialog({
  open,
  onClose,
  project,
  defaultTitle = "Titer Reproducible Archive",
  onBuildComplete,
  initialInspection,
  onVerifyBytes,
}: {
  open: boolean;
  onClose: () => void;
  project: ProvenanceProjectInput;
  defaultTitle?: string;
  onBuildComplete?: (result: RoCrateBuildResult) => void;
  initialInspection?: RoCrateInspectionResult;
  onVerifyBytes?: (bytes: Uint8Array) => Promise<RoCrateInspectionResult>;
}) {
  const [tab, setTab] = useState<TabId>("export");
  const [title, setTitle] = useState(defaultTitle);
  const [description, setDescription] = useState("");
  const [includeScriptsReadme, setIncludeScriptsReadme] = useState(true);
  const [building, setBuilding] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [built, setBuilt] = useState<RoCrateBuildResult | null>(null);
  const [inspection, setInspection] = useState<RoCrateInspectionResult | null>(
    initialInspection ?? null,
  );
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  // Sweep 176 C6/C16: a reused dialog starts fresh on open — no stale
  // title, built summary or inspection from the previous project.
  useEffect(() => {
    if (!open) return;
    setTitle(defaultTitle);
    setDescription("");
    setBuilt(null);
    setBuildError(null);
    setInspection(initialInspection ?? null);
    setVerifyError(null);
    // Only the open transition resets; prop identity churn must not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const preview = useMemo(
    () =>
      summarizeRoCrateProject(
        project,
        includeScriptsReadme ? ["scripts/README.txt"] : [],
      ),
    [project, includeScriptsReadme],
  );

  const verifySummary = useMemo(
    () => (inspection ? summarizeRoCrateInspection(inspection) : null),
    [inspection],
  );

  const handleBuild = async () => {
    setBuilding(true);
    setBuildError(null);
    try {
      const extraFiles = includeScriptsReadme
        ? [
            {
              path: "scripts/README.txt",
              content:
                "Export individual R scripts from Titer's Reproducible R Script dialog and place them in this folder.\n",
              encodingFormat: "text/plain",
              description: "Placeholder README for companion analysis scripts",
            },
          ]
        : [];
      const res = await buildRoCrateArchive(project, {
        title: title.trim() || defaultTitle,
        ...(description.trim() ? { description: description.trim() } : {}),
        extraFiles,
      });
      setBuilt(res);
      if (onBuildComplete) {
        onBuildComplete(res);
      } else {
        // No host save handler: download the archive here rather than
        // reporting a build that saved nothing (sweep 176 C6).
        const blob = new Blob([res.bytes as BlobPart], { type: "application/zip" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "ro-crate.zip";
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      setBuildError(err instanceof Error ? err.message : String(err));
    } finally {
      setBuilding(false);
    }
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setVerifying(true);
    // Sweep 176 C6: a new file invalidates the old inspection at once,
    // and a corrupt archive is an error the user sees — not an
    // unhandled rejection beside the previous file's verdict.
    setInspection(null);
    setVerifyError(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const res = onVerifyBytes
        ? await onVerifyBytes(bytes)
        : await inspectRoCrateArchive(bytes);
      setInspection(res);
    } catch (err) {
      setVerifyError(
        err instanceof Error
          ? `Couldn't verify "${file.name}": ${err.message}`
          : `Couldn't verify "${file.name}" — it may not be a RO-Crate .zip archive.`,
      );
    } finally {
      setVerifying(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={building || verifying ? undefined : onClose}
      title="FAIR RO-Crate 1.1 Archive"
      size="wide"
      dismissLabel="Close"
      footer={
        tab === "export" ? (
          <Button
            variant="accent"
            data-testid="ro-crate-build"
            disabled={building}
            onClick={() => void handleBuild()}
          >
            {building ? "Building…" : "Build RO-Crate (.zip)"}
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex gap-1.5" role="tablist" aria-label="RO-Crate mode">
          {(["export", "verify"] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`ro-crate-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded-md px-3 py-1.5 text-small-strong transition-colors ${
                tab === id
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {id === "export" ? "Export Archive" : "Verify Archive"}
            </button>
          ))}
        </div>

        {tab === "export" ? (
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-small">
              <span className="text-secondary">Archive title</span>
              <Input
                data-testid="ro-crate-title"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setBuilt(null);
                }}
              />
            </label>
            <label className="flex flex-col gap-1 text-small">
              <span className="text-secondary">Description (optional)</span>
              <Input
                data-testid="ro-crate-description"
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setBuilt(null);
                }}
                placeholder="Methods summary or dataset notes"
              />
            </label>
            <label className="flex items-center gap-2 text-small text-primary">
              <input
                type="checkbox"
                data-testid="ro-crate-include-scripts"
                checked={includeScriptsReadme}
                onChange={(e) => {
                  setIncludeScriptsReadme(e.target.checked);
                  setBuilt(null);
                }}
              />
              Include R scripts summary (scripts/README.txt)
            </label>

            <div className="rounded-md border border-separator bg-control/50 p-2.5 text-small">
              <div className="mb-1.5 flex items-center justify-between text-secondary">
                <span>
                  {preview.tableCount} table(s), {preview.analysisCount} analysis(es),{" "}
                  {preview.graphCount} graph(s)
                </span>
                <span data-testid="ro-crate-preview-count" className="font-mono">
                  {preview.expectedFiles.length} files
                </span>
              </div>
              <ul className="max-h-32 overflow-y-auto font-mono text-primary">
                {preview.expectedFiles.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </div>

            {buildError && (
              <p role="alert" className="text-small text-support-red">
                {buildError}
              </p>
            )}

            {built && (
              <div
                data-testid="ro-crate-built-summary"
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-separator bg-control p-2.5 text-small"
              >
                <span className="text-primary">
                  Built {built.files.length} files ({built.bytes.byteLength} bytes)
                </span>
                <span className="rounded bg-accent/15 px-2 py-0.5 text-small-strong text-accent">
                  SHA-256 checksums embedded
                </span>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-small">
              <span className="text-secondary">Select an RO-Crate .zip file to verify</span>
              <input
                type="file"
                accept=".zip,application/zip"
                data-testid="ro-crate-file-input"
                disabled={verifying}
                onChange={(e) => void handleFileChange(e.target.files?.[0])}
                className="text-small"
              />
            </label>

            {verifyError && (
              <p
                role="alert"
                data-testid="ro-crate-verify-error"
                className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red"
              >
                {verifyError}
              </p>
            )}

            {verifySummary ? (
              <div className="flex flex-col gap-2.5">
                <div
                  data-testid="ro-crate-verify-status"
                  className={`rounded-md border p-2.5 text-small-strong ${
                    verifySummary.overall === "valid"
                      ? "border-separator bg-control text-primary"
                      : "border-support-red/40 bg-support-red/10 text-support-red"
                  }`}
                >
                  {verifySummary.overall === "valid"
                    ? `Valid RO-Crate — ${verifySummary.totalChecked} file(s) verified`
                    : `Invalid RO-Crate — ${verifySummary.rows.filter((r) => r.status !== "verified").length} issue(s) found`}
                </div>

                {verifySummary.errors.length > 0 && (
                  <ul
                    role="alert"
                    data-testid="ro-crate-verify-errors"
                    className="list-disc pl-5 text-small text-support-red"
                  >
                    {verifySummary.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                )}

                <div className="overflow-x-auto rounded-md border border-separator">
                  <table className="w-full border-collapse text-left text-small">
                    <thead className="bg-control text-secondary">
                      <tr>
                        <th className="px-2 py-1.5">Path</th>
                        <th className="px-2 py-1.5">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {verifySummary.rows.map((row) => (
                        <tr key={row.path} className="border-t border-separator">
                          <td className="px-2 py-1.5 font-mono text-primary">{row.path}</td>
                          <td className="px-2 py-1.5">
                            <span
                              className={`inline-block rounded px-1.5 py-0.5 text-small-strong capitalize ${ROW_BADGE[row.status]}`}
                            >
                              {row.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <p className="text-small text-secondary">
                No archive inspected yet. Choose a .zip file to verify its metadata and SHA-256 digests.
              </p>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
