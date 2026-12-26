// Export print preflight dialog (G3-1 wiring): pick an exported
// PDF/EPS/TIFF, inspect it with inspectExportPreflight, and show the
// journal-readiness report before submission.
import * as React from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import {
  inspectExportPreflight,
  type PreflightFormat,
  type PreflightJournal,
  type PreflightReport,
} from "../lib/export-preflight";

const JOURNALS: { value: PreflightJournal | ""; label: string }[] = [
  { value: "", label: "No journal limit" },
  { value: "nature", label: "Nature (max 183 mm)" },
  { value: "science", label: "Science (max 184 mm)" },
  { value: "cell", label: "Cell (max 174 mm)" },
  { value: "pnas", label: "PNAS (max 178 mm)" },
  { value: "plos", label: "PLOS (max 190.5 mm)" },
];

function formatOf(name: string): PreflightFormat | null {
  const ext = name.toLowerCase().split(".").pop();
  if (ext === "pdf") return "pdf";
  if (ext === "eps") return "eps";
  if (ext === "tif" || ext === "tiff") return "tiff";
  return null;
}

export function ExportPreflightDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [bytes, setBytes] = React.useState<Uint8Array | null>(null);
  const [format, setFormat] = React.useState<PreflightFormat | null>(null);
  const [journal, setJournal] = React.useState<PreflightJournal | "">("");
  const [requireOutlined, setRequireOutlined] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Sweep 176 C8: an inspect failure is shown, never swallowed into a
  // blank report beside the filename.
  const inspected = React.useMemo((): { report: PreflightReport | null; error: string | null } => {
    if (!bytes || !format) return { report: null, error: null };
    try {
      return {
        report: inspectExportPreflight(bytes, format, {
          journal: journal || undefined,
          requireOutlinedText: requireOutlined,
        }),
        error: null,
      };
    } catch (err) {
      return {
        report: null,
        error:
          err instanceof Error
            ? `Couldn't inspect ${fileName ?? "that file"}: ${err.message}`
            : `Couldn't inspect ${fileName ?? "that file"} — it may be corrupt or not a real ${format.toUpperCase()} export.`,
      };
    }
  }, [bytes, format, journal, requireOutlined, fileName]);
  const report = inspected.report;

  // A fresh dialog every time it opens (it stays mounted when closed).
  React.useEffect(() => {
    if (!open) return;
    setFileName(null);
    setBytes(null);
    setFormat(null);
    setError(null);
  }, [open]);

  const readTokenRef = React.useRef(0);
  const onFile = async (file: File | undefined) => {
    const token = ++readTokenRef.current;
    setError(null);
    if (!file) return;
    const fmt = formatOf(file.name);
    if (!fmt) {
      // An invalid pick clears the previous file's report too.
      setFileName(null);
      setBytes(null);
      setFormat(null);
      setError("Choose a PDF, EPS or TIFF figure export.");
      return;
    }
    // Clear first, then publish name/format/bytes together once read —
    // picking A then B can never leave B's name over A's bytes.
    setFileName(null);
    setBytes(null);
    setFormat(null);
    try {
      const nextBytes = new Uint8Array(await file.arrayBuffer());
      if (readTokenRef.current !== token) return;
      setFileName(file.name);
      setFormat(fmt);
      setBytes(nextBytes);
    } catch (err) {
      if (readTokenRef.current !== token) return;
      setError(
        err instanceof Error
          ? `Couldn't read "${file.name}": ${err.message}`
          : `Couldn't read "${file.name}".`,
      );
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="Export Print Preflight" size="wide">
      <div className="flex flex-col gap-3 text-small">
        <p className="text-secondary">
          Inspect an exported figure for journal submission: dimensions, resolution, colour space,
          embedded fonts and whether text is outlined as paths.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="font-medium" htmlFor="preflight-file">
            Figure file (PDF / EPS / TIFF)
          </label>
          <input
            id="preflight-file"
            type="file"
            accept=".pdf,.eps,.tif,.tiff"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
          {fileName && <span className="text-secondary">{fileName}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5">
            Journal
            <select
              aria-label="Journal"
              value={journal}
              onChange={(e) => setJournal(e.target.value as PreflightJournal | "")}
            >
              {JOURNALS.map((j) => (
                <option key={j.value} value={j.value}>
                  {j.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={requireOutlined}
              onChange={(e) => setRequireOutlined(e.target.checked)}
            />
            Require outlined text (no font references)
          </label>
        </div>
        {(error || inspected.error) && (
          <p role="alert" className="text-red-700 dark:text-red-400">
            {error ?? inspected.error}
          </p>
        )}
        {report && (
          <section aria-label="Preflight report" className="flex flex-col gap-1.5">
            <p className="font-medium">
              {report.ok ? "Preflight passed" : "Preflight warnings"} — {report.format.toUpperCase()}
            </p>
            <ul className="list-disc pl-5">
              <li>
                Size:{" "}
                {report.widthMm != null && report.heightMm != null
                  ? `${report.widthMm.toFixed(1)} × ${report.heightMm.toFixed(1)} mm`
                  : "unknown"}
              </li>
              <li>Resolution: {report.dpi != null ? `${report.dpi} DPI` : "not recorded"}</li>
              <li>Colour space: {report.colorSpace}</li>
              <li>
                Fonts:{" "}
                {report.textAsPaths
                  ? "text outlined as paths"
                  : report.fontCount > 0
                    ? report.fonts.join(", ")
                    : "none found"}
              </li>
            </ul>
            {report.warnings.length > 0 && (
              <ul className="list-disc pl-5 text-red-700 dark:text-red-400">
                {report.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
          </section>
        )}
        <div className="flex justify-end">
          <Button onClick={onClose}>Close</Button>
        </div>
      </div>
    </Dialog>
  );
}
