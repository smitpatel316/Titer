// Check-in-R panel (seq 941) on an analysis results sheet: recompute the
// headline quantities in R — in-app through webR, or from the exported
// commented script + companion CSV in any R (RStudio included) — and compare
// them, quantity by quantity, with the values Titer reported. Presentation
// only: nothing here changes a reported number, and an unsupported variant
// says so instead of checking against a different computation.
import { useEffect, useMemo, useRef, useState } from "react";
import { prepareCheckInR, type CheckInRBundle, type CheckInRReport } from "../../lib/checkin-r";
import { readTable, setColumns } from "../../lib/dataset";
import { num } from "../../lib/format";
import type { AnalysisResult } from "../../stats/types";
import type { TableData } from "../../store/types";
import { runCheckInR } from "../../stats/checkin-r";
import { appTempDir, isNative, openFileInDefaultApp, pickSavePath, writeFile } from "../../native";
import { Button } from "../../ui/controls";

export interface CheckInRPanelProps {
  result: AnalysisResult;
  /** The source table the analysis ran on (its current reading). */
  data: TableData;
  params?: unknown;
  /** Test injection: replaces the webR execution (headless mocked bridge). */
  runCheck?: (bundle: CheckInRBundle) => Promise<CheckInRReport>;
}

/** Where the companion CSV goes when the script is saved to `scriptPath`:
 *  beside it, under the exact name the script reads (`bundle.csvName` is
 *  baked into the script's `read.csv(...)`) — deriving it from the chosen
 *  script name (`foo.R` → `foo.csv`) saved a CSV the script never finds
 *  (sweep 138). */
export function checkInRCsvPath(scriptPath: string, csvName: string): string {
  const cut = Math.max(scriptPath.lastIndexOf("/"), scriptPath.lastIndexOf("\\"));
  return cut >= 0 ? `${scriptPath.slice(0, cut + 1)}${csvName}` : csvName;
}

const downloadText = (name: string, text: string, type: string) => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
};

export function CheckInRPanel({ result, data, params, runCheck }: CheckInRPanelProps) {
  const [report, setReport] = useState<CheckInRReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const bundle = useMemo(() => {
    const ds = readTable(data);
    const sets = (params as { sets?: string[] } | undefined)?.sets;
    const columns = sets ? setColumns(ds, sets) : ds.columns;
    return prepareCheckInR({ result, columns, params });
  }, [result, data, params]);
  // A report/status belongs to the bundle it was produced for: switching
  // analysis (or editing the source table) must not leave the previous
  // result's R verdicts standing under the new one (sweep 138).
  const bundleRef = useRef(bundle);
  bundleRef.current = bundle;
  useEffect(() => {
    setReport(null);
    setStatus(null);
  }, [bundle]);

  if ("error" in bundle) {
    return (
      <section data-testid="checkin-r-section" className="flex flex-col gap-2">
        <h3 className="text-strong">Check in R</h3>
        <p className="max-w-prose text-small text-secondary">{bundle.error}</p>
      </section>
    );
  }

  const fail = (err: unknown, what: string) =>
    setStatus(`${what} failed: ${err instanceof Error ? err.message : String(err)}`);

  const onCheck = async () => {
    const mine = bundle;
    setBusy(true);
    setStatus(null);
    try {
      const next = await (runCheck ?? runCheckInR)(mine);
      if (bundleRef.current === mine) setReport(next);
    } catch (err) {
      if (bundleRef.current === mine) fail(err, "Checking in R");
    } finally {
      setBusy(false);
    }
  };

  const onSave = async () => {
    setStatus(null);
    if (!isNative) {
      downloadText(bundle.scriptName, bundle.script, "text/x-rscript");
      downloadText(bundle.csvName, bundle.csv, "text/csv");
      setStatus(`Saved ${bundle.scriptName} and ${bundle.csvName} (downloads). Keep them together: the script reads the CSV beside it.`);
      return;
    }
    try {
      const path = await pickSavePath("Save R script", bundle.scriptName, "R script", "r");
      if (!path) return;
      await writeFile(path, bundle.script);
      const csvPath = checkInRCsvPath(path, bundle.csvName);
      await writeFile(csvPath, bundle.csv);
      setStatus(`Saved ${path} and ${csvPath}. Keep them together: the script reads the CSV beside it.`);
    } catch (err) {
      fail(err, "Saving the R script");
    }
  };

  const onOpen = async () => {
    setStatus(null);
    if (!isNative) return;
    try {
      const dir = await appTempDir();
      const scriptPath = `${dir}/${bundle.scriptName}`;
      const csvPath = `${dir}/${bundle.csvName}`;
      await writeFile(scriptPath, bundle.script);
      await writeFile(csvPath, bundle.csv);
      await openFileInDefaultApp(scriptPath);
      setStatus(`Opened ${bundle.scriptName} in its default app (RStudio, if associated) with ${bundle.csvName} beside it.`);
    } catch (err) {
      fail(err, "Opening the R script");
    }
  };

  return (
    <section data-testid="checkin-r-section" className="flex flex-col gap-2">
      <h3 className="text-strong">Check in R</h3>
      <p className="max-w-prose text-small text-secondary">
        Recomputes this analysis in R — here in webR, or from the exported script in RStudio or any R — and compares
        each quantity with Titer&rsquo;s value under its tolerance.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="accent" data-testid="checkin-r-run" disabled={busy} onClick={() => void onCheck()}>
          {busy ? "Checking…" : "Check in R"}
        </Button>
        <Button data-testid="checkin-r-save" onClick={() => void onSave()}>
          Save script…
        </Button>
        <Button
          data-testid="checkin-r-open"
          disabled={!isNative}
          title={isNative ? "Writes the .R script and its CSV to a temp folder and opens the script in its default app (RStudio, if associated)" : "Available in the desktop app"}
          onClick={() => void onOpen()}
        >
          Open in RStudio…
        </Button>
      </div>
      {status && (
        <p role="status" className="max-w-prose text-small text-secondary">
          {status}
        </p>
      )}
      {report && (
        <>
          <div className="w-fit max-w-full overflow-x-auto rounded-lg border border-separator">
            <table className="border-collapse" data-testid="checkin-r-table">
              <thead>
                <tr className="border-b border-separator">
                  {["Quantity", "Titer", "R (webR)", "Verdict"].map((h) => (
                    <th key={h} className="px-3 py-1.5 whitespace-nowrap text-small-strong text-secondary text-left">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.rows.map((r) => (
                  <tr key={r.key} data-testid="checkin-r-row" data-verdict={r.verdict} className="even:bg-control">
                    <td className="px-3 py-1.5 whitespace-nowrap text-regular">{r.label}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap text-regular text-right">{num(r.expected)}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap text-regular text-right">{num(r.actual)}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap text-regular">{r.verdict}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p data-testid="checkin-r-overall" className="text-regular">
            Overall: {report.overall}
          </p>
        </>
      )}
    </section>
  );
}
