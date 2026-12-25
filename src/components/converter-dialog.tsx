// File ▸ Convert… (plan prism-format-work, sub-task (e)): convert a file
// both ways between Prism and the open `.hlx` format, with an honest
// transfer report — what came across, and what didn't.
//
//   Prism → Titer: pick a `.prism` file, convert it, save the result as
//     `.hlx` or open it in Titer. Tables and the analyses Titer offers
//     come across; graphs and layouts don't (Prism stores them in a binary
//     format it doesn't document), and fitted results aren't carried —
//     Titer recomputes every analysis from the table when the file opens.
//   Titer → Prism: write the current project as `.prism` (Prism 10 — the
//     richer path for Prism 10 collaborators, it carries analyses as well
//     as tables) or as `.pzfx` (tables only, for Prism 5–9 and older
//     workflows). The transfer report says exactly what was written and
//     what wasn't — analyses, graphs and results are never in a `.pzfx`
//     file, and need re-creating in Prism from the tables; info sheets
//     are written.
//
// The source file is only ever read, never written. The picker is the
// non-blocking one (the Nov 9 deadlock fix): `pick_file`, never
// `blocking_pick_file` on the main thread. No "100% compatible" claim
// anywhere: the report lists exactly what transferred and what didn't.
import * as React from "react";
import { Button, RadioList } from "../ui/controls";
import { Dialog } from "../ui/dialog";
import * as native from "../native";
import { useProjectStore } from "../store/use-project-store";
import { clearLoadWarnings } from "../lib/load-warnings";
import { confirmDiscardDirty } from "../lib/dirty-confirm";
import { convertPrism, formatReport, loadPrismZip, type ConvertResult } from "../lib/prism";
import {
  getRegenPlans,
  planGraphRegeneration,
  regenPlanCounts,
  setRegenPlans,
  type GraphPlan,
} from "../lib/prism-graph-regen";
import { yieldToPaint } from "../lib/yield-to-paint";
import { defaultSaveFolder } from "../lib/preferences";
import { formatWriteReport, type PrismWriteResult } from "../lib/prism-write-report";
import { prismImportSummary, prismWriteSummary, type LossBuckets } from "../lib/import-loss-summary";
import { ImportLossSummaryPanel } from "./import-loss-summary";
import { formatPzfxWriteReport, writePzfx } from "../lib/pzfx-write";
import { serializeProjectFile } from "../lib/project-file";
import { fileTitle } from "../lib/paths";
import { tccImportRecourse, withGuiReadTimeout } from "../lib/tcc-import";
import pkg from "../../package.json" with { type: "json" };
const packageVersion = pkg.version;

type Direction = "prism-to-hlx" | "hlx-to-prism" | "hlx-to-pzfx";

interface Done {
  direction: Direction;
  sourceName: string;
  reportText: string;
  /** The converted project (Prism → Titer), or the written bytes (Titer → Prism). */
  project?: ConvertResult["project"];
  bytes?: Uint8Array;
  savedPath?: string;
  /** Graph-regen plans for the converted project (Prism → Titer only). */
  graphPlans?: GraphPlan[];
  /** Plane 31: transferred / regenerated / dropped buckets (the same
   *  loss report the CLI writes), shown above the text report. */
  summary: LossBuckets;
}

const baseName = (name: string) => name.replace(/\.(prism|hlx)$/i, "");

/** Let the progress line paint before the conversion starts. */
const paint = yieldToPaint;

export function ConverterDialog({ onOpenRegenerate }: { onOpenRegenerate?: () => void }) {
  const { selector, closeSelector, get, loadProject, activeTabId } = useProjectStore();
  const [direction, setDirection] = React.useState<Direction>("prism-to-hlx");
  const [progress, setProgress] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  // Seq 279: the error is a TCC-protected-folder refusal — offer the
  // Privacy Settings pane beside it, not just the generic wording.
  const [privacyRecourse, setPrivacyRecourse] = React.useState(false);
  const [done, setDone] = React.useState<Done | null>(null);
  const [copied, setCopied] = React.useState(false);
  // Sweep 133: one busy flag for every async leg (pick, convert,
  // save, open, regenerate). The progress line gated only the
  // convert buttons, so during a save panel / open confirm the
  // dialog could be closed, re-picked, or double-saved underneath.
  const [busy, setBusy] = React.useState(false);
  const busyRef = React.useRef(false);
  const beginBusy = (): boolean => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    return true;
  };
  const endBusy = () => {
    busyRef.current = false;
    setBusy(false);
  };
  const runBusy = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (!beginBusy()) return undefined;
    try {
      return await fn();
    } finally {
      endBusy();
    }
  };
  const open = selector?.kind === "converter";
  // Sweep 135: the live active tab, readable after an await — the
  // render-time `activeTabId` goes stale while a native confirm is
  // queued, and a tab switch in that window must abort the discard
  // instead of retargeting it (see lib/dirty-confirm).
  const activeTabIdRef = React.useRef(activeTabId);
  activeTabIdRef.current = activeTabId;

  // A fresh dialog every time it opens.
  React.useEffect(() => {
    if (!open) return;
    setDirection("prism-to-hlx");
    setProgress(null);
    setError(null);
    setPrivacyRecourse(false);
    setDone(null);
    setCopied(false);
    setBusy(false);
    busyRef.current = false;
  }, [open]);

  if (!open) return null;

  // The done panel's regen offer reads the live registry (not
  // done.graphPlans): a run that consumed the plans hides the button when
  // the dialog reopens.
  const liveRegenPlans = done?.direction === "prism-to-hlx" ? getRegenPlans() : null;

  const convertPrismFile = async (data: Uint8Array, name: string) => {
    setError(null);
    setPrivacyRecourse(false);
    setDone(null);
    setProgress(`Reading tables from “${name}”…`);
    await paint();
    try {
      // One unzip for the conversion and the regen planning.
      const zip = await loadPrismZip(data, name);
      const converted = await convertPrism(data, name, zip);
      const graphPlans = await planGraphRegeneration(zip, converted);
      converted.graphPlans = graphPlans;
      converted.report.regenerableGraphs = regenPlanCounts(graphPlans).regenerable;
      // The done panel's "Regenerate graphs…" button reads the live
      // offer; record it now (opening another project clears it).
      setRegenPlans(null, graphPlans);
      setProgress(`Converted ${converted.report.tables.length} tables — writing the report…`);
      await paint();
      setDone({
        direction: "prism-to-hlx",
        sourceName: name,
        reportText: formatReport(converted.report),
        project: converted.project,
        graphPlans,
        summary: prismImportSummary(converted.report),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "This file couldn't be converted.");
    } finally {
      setProgress(null);
    }
  };

  const pickPrismFile = async () => {
    // Busy spans the panel itself, not just opening it: the picked
    // callback lands later, and a second click meanwhile stacked a
    // second listener/panel (sweep 133).
    if (!beginBusy()) return;
    if (native.isNative) {
      // Listen first, then open the panel — the same non-blocking pattern
      // as Import Prism File (Nov 9 deadlock fix).
      // Sweep 134: hoist `off` — when choosePrismFile threw, the catch
      // could not unlisten, so a later Import pick fired this stale
      // callback (converting in a closed dialog, clearing a later
      // leg's busy flag).
      let off: (() => void) | undefined;
      try {
        off = await native.onPrismFilePicked(async (path) => {
          off?.();
          try {
            if (!path) return;
            const pickedPath = path;
            await convertPrismFile(
              await withGuiReadTimeout(() => native.readPrismBytes(pickedPath), pickedPath),
              fileTitle(pickedPath),
            );
          } catch (err) {
            const recourse = path ? tccImportRecourse(path, err, native.isMac) : null;
            setPrivacyRecourse(recourse !== null);
            setError(recourse?.message ?? `“${path}” couldn't be read.`);
          } finally {
            endBusy();
          }
        });
        await native.choosePrismFile(defaultSaveFolder("projects", ""));
      } catch {
        off?.();
        endBusy();
      }
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".prism";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        endBusy();
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        void convertPrismFile(new Uint8Array(reader.result as ArrayBuffer), file.name).finally(endBusy);
      };
      reader.onerror = () => {
        setError(`“${file.name}” couldn't be read.`);
        endBusy();
      };
      reader.readAsArrayBuffer(file);
    };
    input.oncancel = () => endBusy();
    input.click();
  };

  const convertCurrentProject = (format: "prism" | "pzfx") =>
    runBusy(async () => {
    setError(null);
    setDone(null);
    const project = get();
    setProgress(`Writing ${project.rootOrder.length} tables as .${format}…`);
    await paint();
    try {
      const version = native.isNative ? await native.appVersion().catch(() => packageVersion) : packageVersion;
      const payload = {
        nodes: project.nodes,
        rootOrder: project.rootOrder,
        childOrder: project.childOrder,
        activeNodeId: project.activeNodeId,
      };
      const written: PrismWriteResult =
        format === "prism"
          ? await (await import("../lib/prism-write")).writePrism(payload, version)
          : await writePzfx(payload, version);
      setDone({
        direction: format === "prism" ? "hlx-to-prism" : "hlx-to-pzfx",
        sourceName: project.filePath ? fileTitle(project.filePath) : "Untitled",
        reportText: format === "prism" ? formatWriteReport(written.report) : formatPzfxWriteReport(written.report),
        bytes: written.bytes,
        summary: prismWriteSummary(written.report, format),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : `This project couldn't be written as .${format}.`);
    } finally {
      setProgress(null);
    }
    });

  /** The extension, save-panel title and filter label for a done direction. */
  const doneFormat = (direction: Direction): { ext: string; title: string; label: string } =>
    direction === "prism-to-hlx"
      ? { ext: "hlx", title: "Save Converted Project", label: "Titer Project" }
      : direction === "hlx-to-prism"
        ? { ext: "prism", title: "Save as Prism", label: "GraphPad Prism File" }
        : { ext: "pzfx", title: "Save as .pzfx", label: "GraphPad Prism File" };

  const saveDone = () =>
    runBusy(async () => {
    if (!done) return;
    const format = doneFormat(done.direction);
    const fallback = `${baseName(done.sourceName)}.${format.ext}`;
    if (native.isNative) {
      const target = await native.pickSavePath(
        format.title,
        fallback,
        format.label,
        format.ext,
        defaultSaveFolder("exports", ""),
      );
      if (!target) return;
      try {
        await native.writeFile(
          target,
          done.direction === "prism-to-hlx" ? serializeProjectFile(done.project!) : done.bytes!,
        );
        setDone({ ...done, savedPath: target });
      } catch {
        setError(`“${target}” couldn't be written there. Try another folder.`);
      }
      return;
    }
    // Web build: download the file.
    const blob = new Blob(
      [done.direction === "prism-to-hlx" ? serializeProjectFile(done.project!) : (done.bytes as BlobPart)],
      {
        type: "application/octet-stream",
      },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fallback;
    a.click();
    URL.revokeObjectURL(url);
    setDone({ ...done, savedPath: fallback });
    });

  /** Load the converted project (Prism → Titer), with the same dirty
   *  check "Open in Titer" uses. The load clears the regen registry, so
   *  the conversion's plans are recorded again for the preview. Returns
   *  false when the user kept the current project instead. */
  const openConvertedProject = async () => {
    if (!done?.project) return false;
    // Sweep 134: re-check after the confirm — an edit landing while
    // it queued (MCP, another path) made the project dirty (or
    // dirtier) after the confirm named the stakes; confirm again
    // instead of discarding unnamed work. Sweep 135: the re-check
    // keys on the content revision + tab identity, bounded — whole-
    // state identity re-confirmed on any non-mutating replacement,
    // unbounded, and a tab switch retargeted the discard.
    const tabId = activeTabIdRef.current;
    const discard = await confirmDiscardDirty({
      snapshot: () => {
        const s = get();
        return {
          revision: s.revision,
          isDirty: s.isDirty,
          tabId: activeTabIdRef.current,
          // Sweep 136: relocate rebases refs + moves filePath without
          // bumping revision; the comparator must see it.
          filePath: s.filePath,
        };
      },
      confirm: () =>
        native.confirmDelete(
          "Open Converted Project?",
          "The current project has unsaved changes. Opening the converted project discards them.",
        ),
    });
    if (!discard) return false;
    loadProject({ ...done.project, filePath: null, edited: true });
    clearLoadWarnings(tabId); // seq 728: a different project, no carried-over load warnings
    if (done.graphPlans?.length) setRegenPlans(null, done.graphPlans);
    closeSelector();
    return true;
  };

  const openInTiter = () =>
    runBusy(async () => {
      if (!done?.project) return;
      await openConvertedProject();
    });

  /** "Regenerate graphs…" on the done panel: open the converted project
   *  (it must be open before graphs can be built into it), then open the
   *  regen preview on it. */
  const regenerateGraphs = () =>
    runBusy(async () => {
      if (!done?.graphPlans?.length) return;
      if (!(await openConvertedProject())) return;
      setRegenPlans(null, done.graphPlans);
      onOpenRegenerate?.();
    });

  const copyReport = async () => {
    if (!done) return;
    try {
      await navigator.clipboard.writeText(done.reportText);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={progress || busy ? undefined : closeSelector}
      title="Convert"
      description="Convert between Prism files and the open Titer format. The original file is never changed. Graphs and layouts don't transfer — Prism stores them in a binary format it doesn't document."
    >
      <RadioList
        value={direction}
        disabled={busy}
        onChange={(v) => {
          // Sweep 134: direction was the one ungated control — changing
          // it mid-save/convert cleared `done`, then the leg resurrected
          // the old direction's done panel under the new radio.
          if (busyRef.current) return;
          setDirection(v);
          setError(null);
          setPrivacyRecourse(false);
          setDone(null);
        }}
        options={[
          { value: "prism-to-hlx", label: "Prism (.prism) → Titer (.hlx)" },
          { value: "hlx-to-prism", label: "Titer (this project) → Prism (.prism)" },
          { value: "hlx-to-pzfx", label: "Titer (this project) → Prism (.pzfx)" },
        ]}
      />
      {direction === "prism-to-hlx" ? (
        <p className="text-regular text-secondary">
          Tables and the analyses Titer offers come across. Graphs and layouts aren&apos;t transferred, but the auto-created
          graphs can be rebuilt here (Regenerate graphs… on the done panel), and layouts re-created with the figure
          builder. Fitted results aren&apos;t carried — Titer recomputes every analysis from the table when the file opens.
        </p>
      ) : direction === "hlx-to-prism" ? (
        <p className="text-regular text-secondary">
          Writes this project as a Prism 10 file — the richer path for Prism 10 collaborators, since it carries analyses
          as well as tables. For Prism 5–9, or an older workflow that needs .pzfx, use the .pzfx direction below
          instead.
        </p>
      ) : (
        <p className="text-regular text-secondary">
          Writes this project as a .pzfx file for Prism 5–9 and older workflows. Tables only — analyses, graphs and
          results are not written, so re-create them in Prism from the tables. Info sheets are written.
        </p>
      )}
      {progress && <p className="text-regular">{progress}</p>}
      {error && <p className="text-regular text-support-red">{error}</p>}
      {error && privacyRecourse && (
        <div className="flex gap-2">
          <Button onClick={() => native.openLink("macos-privacy-files-and-folders")}>
            Open Privacy Settings
          </Button>
        </div>
      )}
      {done && (
        <div className="flex flex-col gap-2">
          <ImportLossSummaryPanel summary={done.summary} />
          <pre className="max-h-64 overflow-auto rounded-md bg-control p-3 text-small whitespace-pre-wrap">
            {done.reportText}
          </pre>
          {done.savedPath && <p className="text-regular text-secondary">Saved to “{done.savedPath}”.</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="accent" disabled={busy} onClick={() => void saveDone()}>
              {done.direction === "prism-to-hlx"
                ? "Save .hlx…"
                : done.direction === "hlx-to-prism"
                  ? "Save .prism…"
                  : "Save .pzfx…"}
            </Button>
            {done.direction === "prism-to-hlx" && (
              <Button disabled={busy} onClick={() => void openInTiter()}>
                Open in Titer
              </Button>
            )}
            {done.direction === "prism-to-hlx" && liveRegenPlans?.some((p) => p.reconstructible) && (
              <Button variant="accent" disabled={busy} onClick={() => void regenerateGraphs()}>
                Regenerate graphs…
              </Button>
            )}
            <Button onClick={() => void copyReport()}>{copied ? "Copied" : "Copy report"}</Button>
          </div>
        </div>
      )}
      {!done && (
        <div className="flex gap-2">
          {direction === "prism-to-hlx" ? (
            <Button variant="accent" disabled={progress !== null || busy} onClick={() => void pickPrismFile()}>
              Choose .prism file…
            </Button>
          ) : (
            <Button
              variant="accent"
              disabled={progress !== null || busy}
              onClick={() => void convertCurrentProject(direction === "hlx-to-prism" ? "prism" : "pzfx")}
            >
              Convert this project…
            </Button>
          )}
        </div>
      )}
    </Dialog>
  );
}
