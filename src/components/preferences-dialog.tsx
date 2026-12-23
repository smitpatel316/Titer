// Unified Preferences (seq 225): the settings that were scattered —
// autosave (General), the theme (View ▸ Appearance), AI Connections and
// feedback sharing (Settings), and the print setup (File ▸ Page Setup) —
// in one dialog, Settings ▸ Preferences… (⌘,). Every control writes
// through the same store its old home used, so changing it here and
// changing it there can never disagree. The seq 225 remainder adds the
// per-Mac preferences Prism offers that Titer was missing: note and
// default fonts, measurement units, title autocomplete, graph alerts, new
// graph defaults, P-value format, file locations, clipboard options, info
// auto-create, the extended log, and the print options.
import * as React from "react";
import { Button, Checkbox, Field, Input, NumberInput, RadioList, Segmented, Select, Switch } from "../ui/controls";
import { Dialog } from "../ui/dialog";
import { useProjectStore } from "../store/use-project-store";
import type { PreferenceSection } from "../store/use-project-store";
import { AUTOSAVE_DEBOUNCE_MS, isAutosaveEnabled, setAutosaveEnabled } from "../lib/autosave";
import { loadTheme, saveTheme, type Theme } from "../lib/theme";
import {
  loadPrintSettings,
  savePrintSettings,
  type PaperSize,
  type PrintOrientation,
  type PrintSettings,
} from "../lib/print-settings";
import {
  loadDecimalSeparator,
  saveDecimalSeparator,
  type DecimalSeparator,
} from "../lib/decimal-format";
import { loadCategoryAutocomplete, saveCategoryAutocomplete } from "../lib/category-autocomplete";
import { isFlowEnabled, setFlowEnabled, subscribeFlowEnabled } from "../flow/feature-flag";
import {
  loadAutoCreateInfo,
  loadAutoUpdateCheck,
  loadAutocompleteTitles,
  loadClipboardOptions,
  loadDefaultFont,
  loadDefaultLocations,
  loadExtendedLog,
  loadGraphAlerts,
  loadMeasurementUnit,
  loadNewGraphDefaults,
  loadNoteFont,
  loadPValueDigits,
  loadPValueFormat,
  loadZoomResetOnSwitch,
  saveAutoCreateInfo,
  saveAutoUpdateCheck,
  saveAutocompleteTitles,
  saveClipboardOptions,
  saveDefaultFont,
  saveDefaultLocations,
  saveExtendedLog,
  saveGraphAlerts,
  saveMeasurementUnit,
  saveNewGraphDefaults,
  saveNoteFont,
  savePValueDigits,
  savePValueFormat,
  saveZoomResetOnSwitch,
  type ClipboardOptions,
  type DefaultFont,
  type DefaultLocations,
  type MeasurementUnit,
  type NewGraphDefaults,
  type NoteFont,
  type PValueFormat,
} from "../lib/preferences";
import { TelemetryConsentPanel } from "./telemetry-consent-panel";
import { PALETTES } from "../lib/palettes";
import { resetAllZooms } from "../store/use-zoom";
import { isMac, isNative, mcpFeedbackConsent, mcpSetFeedbackConsent, pickFolder } from "../native";

const preferenceSections = {
  general: "General",
  "data-entry": "Data entry",
  appearance: "Appearance",
  graphs: "Graphs",
  files: "File locations",
  ai: "AI Connections",
  flow: "FlowJo",
  feedback: "Feedback",
  privacy: "Privacy",
  print: "Print",
} satisfies Record<PreferenceSection, string>;

function Section({
  id,
  activeSection,
  children,
}: {
  id: PreferenceSection;
  activeSection: PreferenceSection;
  children: React.ReactNode;
}) {
  if (id !== activeSection) return null;

  return (
    <section aria-labelledby={`preferences-${id}`} className="flex flex-col gap-3">
      <h3 id={`preferences-${id}`} className="text-regular font-semibold">{preferenceSections[id]}</h3>
      {children}
    </section>
  );
}

export function PreferencesDialog() {
  const { selector, closeSelector, openSelector } = useProjectStore();
  const open = selector?.kind === "preferences";
  const section = open ? (selector.section ?? "general") : "general";

  const [autosave, setAutosave] = React.useState(isAutosaveEnabled);
  const [autoUpdateCheck, setAutoUpdateCheck] = React.useState(loadAutoUpdateCheck);
  const [zoomResetOnSwitch, setZoomResetOnSwitch] = React.useState(loadZoomResetOnSwitch);
  const [theme, setThemeState] = React.useState<Theme>(loadTheme);
  const [print, setPrint] = React.useState<PrintSettings>(loadPrintSettings);
  const [printScaleDraft, setPrintScaleDraft] = React.useState<string | null>(null);
  const [printMarginDraft, setPrintMarginDraft] = React.useState<string | null>(null);
  const [decimalSeparator, setDecimalSeparator] = React.useState<DecimalSeparator>(loadDecimalSeparator);
  const [categoryAutocomplete, setCategoryAutocomplete] = React.useState(loadCategoryAutocomplete);
  const [noteFont, setNoteFont] = React.useState<NoteFont>(loadNoteFont);
  const [defaultFont, setDefaultFont] = React.useState<DefaultFont>(loadDefaultFont);
  const [measurementUnit, setMeasurementUnit] = React.useState<MeasurementUnit>(loadMeasurementUnit);
  const [autocompleteTitles, setAutocompleteTitles] = React.useState(loadAutocompleteTitles);
  const [graphAlerts, setGraphAlerts] = React.useState(loadGraphAlerts);
  const [newGraphDefaults, setNewGraphDefaults] = React.useState<NewGraphDefaults>(loadNewGraphDefaults);
  const [pValueFormat, setPValueFormat] = React.useState<PValueFormat>(loadPValueFormat);
  const [pValueDigits, setPValueDigits] = React.useState(loadPValueDigits);
  const [defaultLocations, setDefaultLocations] = React.useState<DefaultLocations>(loadDefaultLocations);
  const [clipboardOptions, setClipboardOptions] = React.useState<ClipboardOptions>(loadClipboardOptions);
  const [autoCreateInfo, setAutoCreateInfo] = React.useState(loadAutoCreateInfo);
  const [extendedLog, setExtendedLog] = React.useState(loadExtendedLog);
  const [flowEnabled, setFlowEnabledState] = React.useState(isFlowEnabled);
  const [feedbackSharing, setFeedbackSharing] = React.useState<boolean | null>(null);
  const [feedbackBusy, setFeedbackBusy] = React.useState(false);
  // FlowJo (seq 450): the opt-in module toggle — read live, so a flip
  // elsewhere (another window, the menu) is reflected here.
  const flowOn = React.useSyncExternalStore(subscribeFlowEnabled, isFlowEnabled, isFlowEnabled);

  const flowDescriptionId = React.useId();
  const feedbackDescriptionId = React.useId();
  // Seq 781: the explanatory <p> under each setting is its control's
  // description (aria-describedby), so a screen reader focused on the
  // checkbox/switch hears why — not only when browsing past the text.
  const autosaveDescriptionId = React.useId();
  const autoUpdateDescriptionId = React.useId();
  const autoInfoDescriptionId = React.useId();
  const zoomResetDescriptionId = React.useId();
  const zoomSwitchDescriptionId = React.useId();
  const extendedLogDescriptionId = React.useId();
  const flowGeneralDescriptionId = React.useId();
  const suggestCategoriesDescriptionId = React.useId();
  const autocompleteTitlesDescriptionId = React.useId();
  const graphAlertsDescriptionId = React.useId();
  const printGridDescriptionId = React.useId();
  const navigationRef = React.useRef<HTMLElement>(null);
  const bodyRef = React.useRef<HTMLDivElement>(null);

  // Re-read every setting on open: another window may have changed one.
  React.useEffect(() => {
    if (!open) return;
    setAutosave(isAutosaveEnabled());
    setAutoUpdateCheck(loadAutoUpdateCheck());
    setZoomResetOnSwitch(loadZoomResetOnSwitch());
    setThemeState(loadTheme());
    setPrint(loadPrintSettings());
    setPrintScaleDraft(null);
    setPrintMarginDraft(null);
    setDecimalSeparator(loadDecimalSeparator());
    setCategoryAutocomplete(loadCategoryAutocomplete());
    setNoteFont(loadNoteFont());
    setDefaultFont(loadDefaultFont());
    setMeasurementUnit(loadMeasurementUnit());
    setAutocompleteTitles(loadAutocompleteTitles());
    setGraphAlerts(loadGraphAlerts());
    setNewGraphDefaults(loadNewGraphDefaults());
    setPValueFormat(loadPValueFormat());
    setPValueDigits(loadPValueDigits());
    setDefaultLocations(loadDefaultLocations());
    setClipboardOptions(loadClipboardOptions());
    setAutoCreateInfo(loadAutoCreateInfo());
    setExtendedLog(loadExtendedLog());
    setFlowEnabledState(isFlowEnabled());
    if (!isNative) return;
    let cancelled = false;
    void (async () => {
      try {
        const consent = await mcpFeedbackConsent();
        if (!cancelled) setFeedbackSharing(consent);
      } catch {
        // No record readable — the section says so.
      }
    })();
    // Re-read feedback consent while open (CodeRabbit #517): an MCP
    // titer_set_feedback_sharing write must move this switch too.
    const timer = window.setInterval(() => {
      void mcpFeedbackConsent()
        .then((consent) => {
          if (!cancelled) setFeedbackSharing(consent);
        })
        .catch(() => {});
    }, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [open ]);

  React.useLayoutEffect(() => {
    if (!open) return;
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    navigationRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
  }, [open, section]);

  const changePrint = (patch: Partial<PrintSettings>) => {
    // Merge over a fresh load, not dialog state (CodeRabbit #517):
    // an MCP set while the dialog is open must not be overwritten
    // by the next field edit saving a stale whole object.
    const next = { ...loadPrintSettings(), ...patch };
    setPrint(next);
    savePrintSettings(next);
  };

  const commitPrintScale = () => {
    if (printScaleDraft === null) return;
    setPrintScaleDraft(null);
    const percent = Number(printScaleDraft);
    if (printScaleDraft !== "" && Number.isFinite(percent)) {
      changePrint({ scale: Math.min(2, Math.max(0.5, percent / 100)) });
    }
  };

  // BUG-REPORT #141: same draft-buffer as Scale — the old controlled
  // NumberInput discarded null and clamped every keystroke to [0, 25], so
  // the field could not be cleared past its last digit.
  const commitPrintMargin = () => {
    if (printMarginDraft === null) return;
    setPrintMarginDraft(null);
    const mm = Number(printMarginDraft);
    if (printMarginDraft !== "" && Number.isFinite(mm)) {
      changePrint({ marginMm: Math.min(25, Math.max(0, mm)) });
    }
  };

  const changeNewGraphDefaults = (patch: Partial<NewGraphDefaults>) => {
    const next = { ...loadNewGraphDefaults(), ...patch };
    setNewGraphDefaults(next);
    saveNewGraphDefaults(next);
  };

  const changeClipboardOptions = (patch: Partial<ClipboardOptions>) => {
    const next = { ...loadClipboardOptions(), ...patch };
    setClipboardOptions(next);
    saveClipboardOptions(next);
  };

  const changeDefaultLocations = (patch: Partial<DefaultLocations>) => {
    const next = { ...loadDefaultLocations(), ...patch };
    setDefaultLocations(next);
    saveDefaultLocations(next);
  };

  const chooseFolder = async (kind: "projects" | "imports" | "exports") => {
    const folder = await pickFolder(
      kind === "projects" ? "Choose the projects folder" : kind === "imports" ? "Choose the imports folder" : "Choose the exports folder",
      kind === "projects"
        ? defaultLocations.projectsFolder
        : kind === "imports"
          ? defaultLocations.importsFolder
          : defaultLocations.exportsFolder,
    );
    if (folder !== null)
      changeDefaultLocations({
        [kind === "projects" ? "projectsFolder" : kind === "imports" ? "importsFolder" : "exportsFolder"]: folder,
      });
  };

  const toggleFeedback = async (sharing: boolean) => {
    setFeedbackBusy(true);
    try {
      await mcpSetFeedbackConsent(sharing);
      setFeedbackSharing(sharing);
    } catch {
      // The record didn't stick — the switch stays where it was.
    } finally {
      setFeedbackBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => {
        commitPrintScale();
        commitPrintMargin();
        closeSelector();
      }}
      dismissLabel="Done"
      title="Preferences"
      size="wide"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
        <nav
          ref={navigationRef}
          aria-label="Preferences sections"
          className="flex gap-1 overflow-auto sm:flex-col sm:border-r sm:border-separator sm:pr-3"
        >
          {(Object.keys(preferenceSections) as PreferenceSection[]).map((id) => (
            <button
              key={id}
              type="button"
              aria-current={id === section ? "true" : undefined}
              onClick={() => openSelector({ kind: "preferences", section: id })}
              className={`shrink-0 rounded-md px-3 py-2 text-left text-regular focus-visible:outline-2 focus-visible:outline-offset-[-2px] ${id === section ? "bg-control font-semibold text-primary" : "text-secondary hover:bg-control"}`}
            >
              {preferenceSections[id]}
            </button>
          ))}
        </nav>
        <div ref={bodyRef} className="max-h-[60vh] min-h-[min(18rem,48vh)] min-w-0 overflow-auto pr-1">
          <Section id="general" activeSection={section}>
            <label className="flex items-center gap-2 text-regular">
              <Checkbox
                checked={autosave}
                aria-describedby={autosaveDescriptionId}
                onChange={(v) => {
                  setAutosave(v);
                  setAutosaveEnabled(v);
                }}
              />
              Autosave
            </label>
            <p id={autosaveDescriptionId} className="text-small text-secondary">
              {autosave
                ? `Saves ${AUTOSAVE_DEBOUNCE_MS / 1000} seconds after your last edit, when you switch sheets, and when you quit — only for projects that already have a file or cloud location.`
                : `Off — remember to save (${isMac ? "⌘S" : "Ctrl+S"}); Titer will still ask about unsaved changes when you close.`}
            </p>
            <label className="flex items-center justify-between gap-4 text-regular">
              Check for updates automatically
              <Checkbox
                checked={autoUpdateCheck}
                aria-describedby={autoUpdateDescriptionId}
                onChange={(v) => {
                  setAutoUpdateCheck(v);
                  saveAutoUpdateCheck(v);
                }}
              />
            </label>
            <p id={autoUpdateDescriptionId} className="text-small text-secondary">
              On — Titer quietly checks whether a newer version is out, about once a day (with a small check on
              launches later the same day, so a newer release can still prompt the same day).
              Off — no automatic check and no network request; Check for Updates… in the Titer menu still works
              whenever you ask. If that manual check finds a required update, this version can no longer run:
              closing the update dialog will quit Titer.
            </p>
            <label className="flex items-center justify-between gap-4 text-regular">
              Create an Info sheet with new data tables
              <Checkbox
                checked={autoCreateInfo}
                aria-describedby={autoInfoDescriptionId}
                onChange={(v) => {
                  setAutoCreateInfo(v);
                  saveAutoCreateInfo(v);
                }}
              />
            </label>
            <p id={autoInfoDescriptionId} className="text-small text-secondary">
              Off — a new table starts bare, as before. On — it gets a linked Info sheet for its constants and notes,
              as in Prism.
            </p>
            <div className="flex items-center justify-between gap-4">
              <span className="text-regular">Zoom</span>
              <Button aria-describedby={zoomResetDescriptionId} onClick={() => resetAllZooms()}>Reset zoom</Button>
            </div>
            <p id={zoomResetDescriptionId} className="text-small text-secondary">Every graph and figure sheet back to its fit, at once.</p>
            <label className="flex items-center justify-between gap-4 text-regular">
              Reset zoom when switching graphs
              <Checkbox
                checked={zoomResetOnSwitch}
                aria-describedby={zoomSwitchDescriptionId}
                onChange={(v) => {
                  setZoomResetOnSwitch(v);
                  saveZoomResetOnSwitch(v);
                }}
              />
            </label>
            <p id={zoomSwitchDescriptionId} className="text-small text-secondary">
              On — opening another graph or figure starts it at its fit. Off — each sheet keeps the zoom you left it at.
            </p>
            <label className="flex items-center justify-between gap-4 text-regular">
              Extended log file
              <Checkbox
                checked={extendedLog}
                aria-describedby={extendedLogDescriptionId}
                onChange={(v) => {
                  setExtendedLog(v);
                  saveExtendedLog(v);
                }}
              />
            </label>
            <p id={extendedLogDescriptionId} className="text-small text-secondary">
              On — the local log file also records the browser and location where an error happened. That detail is
              local-only and never sent with error reports.
            </p>
            <label className="flex items-center justify-between gap-4 text-regular">
              FlowJo (flow cytometry)
              <Checkbox checked={flowOn} aria-describedby={flowGeneralDescriptionId} onChange={(v) => setFlowEnabled(v)} />
            </label>
            <p id={flowGeneralDescriptionId} className="text-small text-secondary">
              On — flow samples appear in the sidebar, and their dot, density, contour, pseudocolor and histogram
              graphs can be made. Off — the FlowJo module stays out of the way.
            </p>
          </Section>

          <Section id="data-entry" activeSection={section}>
            <div className="flex items-center justify-between gap-4 text-regular">
              <span>Decimal separator</span>
              <div className="w-40">
              <Segmented<DecimalSeparator>
                ariaLabel="Decimal separator"
                value={decimalSeparator}
                onChange={(v) => {
                  setDecimalSeparator(v);
                  saveDecimalSeparator(v);
                }}
                options={[
                  { value: ".", label: "Period (1.5)" },
                  { value: ",", label: "Comma (1,5)" },
                ]}
              />
              </div>
            </div>
            <p className="text-small text-secondary">
              How numbers are entered, pasted, shown, copied and exported as text. Stored values always keep full
              precision with a period.
            </p>
            <label className="flex items-center justify-between gap-4 text-regular">
              Suggest categories while typing
              <Checkbox
                checked={categoryAutocomplete}
                aria-describedby={suggestCategoriesDescriptionId}
                onChange={(v) => {
                  setCategoryAutocomplete(v);
                  saveCategoryAutocomplete(v);
                }}
              />
            </label>
            <p id={suggestCategoriesDescriptionId} className="text-small text-secondary">
              In a categorical column, typing offers the column's existing levels, so you can pick the existing
              level instead of typing a new one by mistake.
            </p>
            <p className="text-regular font-medium">Clipboard</p>
            <label className="flex items-center justify-between gap-4 text-regular">
              Include column titles when copying
              <Checkbox
                checked={clipboardOptions.includeColumnTitles}
                onChange={(v) => changeClipboardOptions({ includeColumnTitles: v })}
              />
            </label>
            <label className="flex items-center justify-between gap-4 text-regular">
              Include row titles when copying
              <Checkbox
                checked={clipboardOptions.includeRowTitles}
                onChange={(v) => changeClipboardOptions({ includeRowTitles: v })}
              />
            </label>
            <Field label="Copy missing values as">
              <Input
                value={clipboardOptions.missingValue ?? ""}
                placeholder="Blank"
                onChange={(e) => changeClipboardOptions({ missingValue: e.target.value })}
              />
            </Field>
            <label className="flex items-center justify-between gap-4 text-regular">
              Copy shown digits instead of all digits
              <Checkbox checked={clipboardOptions.shownDigits === true} onChange={(v) => changeClipboardOptions({ shownDigits: v })} />
            </label>
            <label className="flex items-center justify-between gap-4 text-regular">
              Include cell backgrounds in rich-text paste
              <Checkbox checked={clipboardOptions.includeBackgroundColors === true} onChange={(v) => changeClipboardOptions({ includeBackgroundColors: v })} />
            </label>
          </Section>

          <Section id="appearance" activeSection={section}>
            <RadioList<Theme>
              label="Theme"
              value={theme}
              onChange={(v) => {
                setThemeState(v);
                saveTheme(v);
              }}
              options={[
                { value: "system", label: "Automatic (follow the system)" },
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
              ]}
            />
            <Field label="Default font">
              <Select<DefaultFont>
                value={defaultFont}
                onChange={(v) => {
                  setDefaultFont(v);
                  saveDefaultFont(v);
                }}
                options={[
                  { value: "arial", label: "Arial" },
                  { value: "helvetica", label: "Helvetica" },
                  { value: "times", label: "Times New Roman" },
                  { value: "courier", label: "Courier New" },
                ]}
              />
            </Field>
            <p className="text-small text-secondary">The font graphs and figures are set in.</p>
            <Field label="Note Font">
              <Select<NoteFont>
                value={noteFont}
                onChange={(v) => {
                  setNoteFont(v);
                  saveNoteFont(v);
                }}
                options={[
                  { value: "system", label: "System font" },
                  { value: "arial", label: "Arial" },
                  { value: "times", label: "Times New Roman" },
                  { value: "courier", label: "Courier New" },
                ]}
              />
            </Field>
            <p className="text-small text-secondary">The font Info sheets and floating notes are set in.</p>
            <div className="flex items-center justify-between gap-4 text-regular">
              <span>Measurement units</span>
              <div className="w-40">
                <Segmented<MeasurementUnit>
                  ariaLabel="Measurement units"
                  value={measurementUnit}
                  onChange={(v) => {
                    setMeasurementUnit(v);
                    saveMeasurementUnit(v);
                  }}
                  options={[
                    { value: "in", label: "Inches" },
                    { value: "cm", label: "Centimeters" },
                  ]}
                />
              </div>
            </div>
            <p className="text-small text-secondary">The unit figure sizes are shown in.</p>
          </Section>

          <Section id="graphs" activeSection={section}>
            <label className="flex items-center justify-between gap-4 text-regular">
              Autocomplete titles
              <Checkbox
                checked={autocompleteTitles}
                aria-describedby={autocompleteTitlesDescriptionId}
                onChange={(v) => {
                  setAutocompleteTitles(v);
                  saveAutocompleteTitles(v);
                }}
              />
            </label>
            <p id={autocompleteTitlesDescriptionId} className="text-small text-secondary">
              On — a new graph's title is suggested from its source table. Off — new graphs start with a blank title.
            </p>
            <label className="flex items-center justify-between gap-4 text-regular">
              Graph alerts
              <Checkbox
                checked={graphAlerts}
                aria-describedby={graphAlertsDescriptionId}
                onChange={(v) => {
                  setGraphAlerts(v);
                  saveGraphAlerts(v);
                }}
              />
            </label>
            <p id={graphAlertsDescriptionId} className="text-small text-secondary">
              On — a graph warns on its canvas when error bars have no error values to show, when points fall
              outside its axes, or when a linked analysis it needs is missing.
            </p>
            <p className="text-regular font-medium">New graphs</p>
            <label className="flex items-center justify-between gap-4 text-regular">
              Show data points on new graphs
              <Checkbox
                checked={newGraphDefaults.showPoints}
                onChange={(v) => changeNewGraphDefaults({ showPoints: v })}
              />
            </label>
            <div className="flex items-center justify-between gap-4 text-regular">
              <span>Error bars on new graphs</span>
              <div className="w-40">
                <Segmented<"sem" | "none">
                  ariaLabel="Error bars on new graphs"
                  value={newGraphDefaults.error}
                  onChange={(v) => changeNewGraphDefaults({ error: v })}
                  options={[
                    { value: "sem", label: "SEM" },
                    { value: "none", label: "None" },
                  ]}
                />
              </div>
            </div>
            <Field label="Color scheme for new graphs">
              <Select<string>
                value={newGraphDefaults.colorScheme}
                onChange={(v) => changeNewGraphDefaults({ colorScheme: v })}
                options={[
                  { value: "", label: "Each graph kind's own" },
                  ...PALETTES.map((p) => ({ value: p.name, label: p.label })),
                ]}
              />
            </Field>
            <p className="text-small text-secondary">
              The palette a new graph takes when its kind names none — a heatmap keeps its viridis, a volcano its
              coolwarm.
            </p>
            <Field label="Symbol size on new graphs (px)">
              <NumberInput
                value={newGraphDefaults.pointSize}
                onChange={(v) => {
                  if (v === null) return;
                  changeNewGraphDefaults({ pointSize: Math.min(20, Math.max(2, Math.round(v))) });
                }}
              />
            </Field>
            <Field label="Symbol shape on new graphs">
              <Select<NewGraphDefaults["pointShape"]>
                value={newGraphDefaults.pointShape}
                onChange={(v) => changeNewGraphDefaults({ pointShape: v })}
                options={[
                  { value: "circle", label: "Circle" },
                  { value: "square", label: "Square" },
                  { value: "diamond", label: "Diamond" },
                  { value: "triangle-up", label: "Triangle up" },
                  { value: "triangle-down", label: "Triangle down" },
                ]}
              />
            </Field>
            <Field label="Line width on new graphs (px)">
              <NumberInput
                value={newGraphDefaults.lineWidth}
                onChange={(v) => {
                  if (v === null) return;
                  changeNewGraphDefaults({ lineWidth: Math.min(6, Math.max(0.5, v)) });
                }}
              />
            </Field>
            <Field label="Line style on new graphs">
              <Select<NewGraphDefaults["lineDash"]>
                value={newGraphDefaults.lineDash}
                onChange={(v) => changeNewGraphDefaults({ lineDash: v })}
                options={[
                  { value: "solid", label: "Solid" },
                  { value: "dash", label: "Dashed" },
                  { value: "dot", label: "Dotted" },
                  { value: "dashdot", label: "Dash-dot" },
                ]}
              />
            </Field>
            <Field label="Error bar width on new graphs (px)">
              <NumberInput
                value={newGraphDefaults.errorWidth}
                onChange={(v) => {
                  if (v === null) return;
                  changeNewGraphDefaults({ errorWidth: Math.min(6, Math.max(0.5, v)) });
                }}
              />
            </Field>
            <Field label="Error bar cap length on new graphs (px)">
              <NumberInput
                value={newGraphDefaults.errorCaps}
                onChange={(v) => {
                  if (v === null) return;
                  changeNewGraphDefaults({ errorCaps: Math.min(20, Math.max(0, Math.round(v))) });
                }}
              />
            </Field>
            <div className="flex items-center justify-between gap-4 text-regular">
              <span>Error bar direction on new graphs</span>
              <div className="w-40">
                <Segmented<"both" | "above">
                  ariaLabel="Error bar direction on new graphs"
                  value={newGraphDefaults.errorDirection}
                  onChange={(v) => changeNewGraphDefaults({ errorDirection: v })}
                  options={[
                    { value: "both", label: "Both ways" },
                    { value: "above", label: "Above only" },
                  ]}
                />
              </div>
            </div>
            <Field label="Axis width on new graphs (px)">
              <NumberInput
                value={newGraphDefaults.axisWidth}
                onChange={(v) => {
                  if (v === null) return;
                  changeNewGraphDefaults({ axisWidth: Math.min(6, Math.max(0.5, v)) });
                }}
              />
            </Field>
            <Field label="Grid lines on new graphs (X axis)">
              <Select<NewGraphDefaults["gridX"]>
                value={newGraphDefaults.gridX}
                onChange={(v) => changeNewGraphDefaults({ gridX: v })}
                options={[
                  { value: "none", label: "None" },
                  { value: "major", label: "Major" },
                  { value: "major-minor", label: "Major + minor" },
                ]}
              />
            </Field>
            <Field label="Grid lines on new graphs (Y axis)">
              <Select<NewGraphDefaults["gridY"]>
                value={newGraphDefaults.gridY}
                onChange={(v) => changeNewGraphDefaults({ gridY: v })}
                options={[
                  { value: "none", label: "None" },
                  { value: "major", label: "Major" },
                  { value: "major-minor", label: "Major + minor" },
                ]}
              />
            </Field>
            <Field label="Tick direction on new graphs">
              <Select<NewGraphDefaults["tickDirection"]>
                value={newGraphDefaults.tickDirection}
                onChange={(v) => changeNewGraphDefaults({ tickDirection: v })}
                options={[
                  { value: "outside", label: "Outside" },
                  { value: "inside", label: "Inside" },
                  { value: "none", label: "None" },
                ]}
              />
            </Field>
            <Field label="Tick length on new graphs (px)">
              <NumberInput
                value={newGraphDefaults.tickLength}
                onChange={(v) => {
                  if (v === null) return;
                  changeNewGraphDefaults({ tickLength: Math.min(20, Math.max(0, Math.round(v))) });
                }}
              />
            </Field>
            <Field label="X axis title gap on new graphs (px)">
              <NumberInput
                value={newGraphDefaults.xTitleGap}
                onChange={(v) => {
                  if (v === null) return;
                  changeNewGraphDefaults({ xTitleGap: Math.min(40, Math.max(0, Math.round(v))) });
                }}
              />
            </Field>
            <Field label="Y axis title gap on new graphs (px)">
              <NumberInput
                value={newGraphDefaults.yTitleGap}
                onChange={(v) => {
                  if (v === null) return;
                  changeNewGraphDefaults({ yTitleGap: Math.min(40, Math.max(0, Math.round(v))) });
                }}
              />
            </Field>
            <Field label="Graph font size on new graphs (px)">
              <NumberInput
                value={newGraphDefaults.fontSize}
                onChange={(v) => {
                  if (v === null) return;
                  changeNewGraphDefaults({ fontSize: Math.min(28, Math.max(8, Math.round(v))) });
                }}
              />
            </Field>
            <p className="text-small text-secondary">
              Symbols, lines, error bars, axes, axis-title gaps and the graph font size a new graph starts with. A
              graph kind that styles its own (box-and-whisker points, the mean-error symbol) keeps its own. Existing
              graphs never change.
            </p>
            <Field label="P-value format">
              <Select<PValueFormat>
                value={pValueFormat}
                onChange={(v) => {
                  setPValueFormat(v);
                  savePValueFormat(v);
                }}
                options={[
                  { value: "p<0.0001", label: "P < 0.0001" },
                  { value: "p<0.001", label: "P < 0.001" },
                  { value: "exact", label: "Exact P values" },
                ]}
              />
            </Field>
            <p className="text-small text-secondary">
              How a small P value is written everywhere — below the threshold it shows as “&lt;”, or exactly as computed.
            </p>
            <Field label="P-value decimal places">
              <NumberInput
                value={pValueDigits}
                onChange={(v) => {
                  if (v === null) return;
                  const digits = Math.min(6, Math.max(0, Math.round(v)));
                  setPValueDigits(digits);
                  savePValueDigits(digits);
                }}
              />
            </Field>
            <p className="text-small text-secondary">
              How many decimal places an exact P value is written with. A value too small for those places goes
              scientific instead of reading as a flat zero.
            </p>
          </Section>

          <Section id="files" activeSection={section}>
            <Field label="Projects folder">
              <div className="flex gap-2">
                <Input
                  aria-label="Projects folder"
                  value={defaultLocations.projectsFolder}
                  placeholder="Default — wherever the system puts it"
                  onChange={(e) => changeDefaultLocations({ projectsFolder: e.target.value })}
                />
                <Button aria-label="Choose projects folder…" disabled={!isNative} onClick={() => void chooseFolder("projects")}>
                  Choose…
                </Button>
              </div>
            </Field>
            <Field label="Imports folder">
              <div className="flex gap-2">
                <Input
                  aria-label="Imports folder"
                  value={defaultLocations.importsFolder}
                  placeholder="Default — wherever the system puts it"
                  onChange={(e) => changeDefaultLocations({ importsFolder: e.target.value })}
                />
                <Button aria-label="Choose imports folder…" disabled={!isNative} onClick={() => void chooseFolder("imports")}>
                  Choose…
                </Button>
              </div>
            </Field>
            <Field label="Exports folder">
              <div className="flex gap-2">
                <Input
                  aria-label="Exports folder"
                  value={defaultLocations.exportsFolder}
                  placeholder="Default — wherever the system puts it"
                  onChange={(e) => changeDefaultLocations({ exportsFolder: e.target.value })}
                />
                <Button aria-label="Choose exports folder…" disabled={!isNative} onClick={() => void chooseFolder("exports")}>
                  Choose…
                </Button>
              </div>
            </Field>
            <p className="text-small text-secondary">
              Where new projects are saved, data files are imported from, and exports go, when a folder is set —
              otherwise the system picks.
            </p>
          </Section>

          <Section id="ai" activeSection={section}>
            <p className="text-regular text-secondary">
              The MCP server, its token, and which tools an AI assistant may use.
            </p>
            <div>
              <Button
                onClick={() => {
                  closeSelector();
                  openSelector({ kind: "ai-connections" });
                }}
              >
                Open AI Connections…
              </Button>
            </div>
          </Section>

          <Section id="flow" activeSection={section}>
            <label className="flex items-center justify-between gap-4 text-regular">
              Enable the FlowJo module
              <Switch
                checked={flowEnabled}
                aria-describedby={flowDescriptionId}
                onChange={(v) => {
                  setFlowEnabledState(v);
                  setFlowEnabled(v);
                }}
              />
            </label>
            <p id={flowDescriptionId} className="text-small text-secondary">
              {flowEnabled
                ? "On — FCS import, compensation, gating and population statistics are available in the app. AI assistants also need the FlowJo group on in AI Connections → Permissions."
                : "Off — FlowJo stays hidden and its jobs refuse. Turn it on to import FCS files."}
            </p>
          </Section>

          <Section id="feedback" activeSection={section}>
            <label className="flex items-center justify-between gap-4 text-regular">
              Share feedback with the Titer team
              <Switch checked={feedbackSharing ?? false} disabled={feedbackBusy || !isNative} aria-describedby={feedbackDescriptionId} onChange={(v) => void toggleFeedback(v)} />
            </label>
            <p id={feedbackDescriptionId} className="text-small text-secondary">
              {feedbackSharing === null
                ? "Not set yet — feedback stays on this computer until you choose."
                : feedbackSharing
                  ? "On — feedback you send also goes to the Titer team."
                  : "Off — feedback is saved on this computer for you to review."}
            </p>
          </Section>

          <Section id="privacy" activeSection={section}>
            <TelemetryConsentPanel />
          </Section>

          <Section id="print" activeSection={section}>
            <p className="text-small text-secondary">File ▸ Print prints the sheet as shown, on this paper.</p>
            <Field label="Paper size">
              <Select<PaperSize>
                value={print.paperSize}
                onChange={(v) => changePrint({ paperSize: v })}
                options={[
                  { value: "letter", label: "US Letter" },
                  { value: "a4", label: "A4" },
                ]}
              />
            </Field>
            <div className="flex items-center justify-between gap-4 text-regular">
              <span>Orientation</span>
              <div className="w-40">
                <Segmented<PrintOrientation>
                  ariaLabel="Orientation"
                  value={print.orientation}
                  onChange={(v) => changePrint({ orientation: v })}
                options={[
                  { value: "portrait", label: "Portrait" },
                  { value: "landscape", label: "Landscape" },
                  ]}
                />
              </div>
            </div>
            <Field label="Margins (mm)">
              <Input
                type="number"
                min={0}
                max={25}
                value={printMarginDraft ?? print.marginMm}
                onChange={(e) => setPrintMarginDraft(e.currentTarget.value)}
                onBlur={commitPrintMargin}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
                }}
              />
            </Field>
            <Field label="Scale (%)">
              <Input
                type="number"
                min={50}
                max={200}
                value={printScaleDraft ?? Math.round(print.scale * 100)}
                onChange={(e) => setPrintScaleDraft(e.currentTarget.value)}
                onBlur={commitPrintScale}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
                }}
              />
            </Field>
            <label className="flex items-center justify-between gap-4 text-regular">
              Grid lines
              <Checkbox checked={print.gridLines} aria-describedby={printGridDescriptionId} onChange={(v) => changePrint({ gridLines: v })} />
            </label>
            <label className="flex items-center justify-between gap-4 text-regular">
              Column titles
              <Checkbox checked={print.columnTitles} aria-describedby={printGridDescriptionId} onChange={(v) => changePrint({ columnTitles: v })} />
            </label>
            <p id={printGridDescriptionId} className="text-small text-secondary">
              Grid lines draw the data grid's cell borders on the printed page; column titles off hides the grid's
              header row.
            </p>
            <Field label="Header text">
              <Input
                value={print.headerText}
                placeholder="Printed at the top of the page"
                onChange={(e) => changePrint({ headerText: e.target.value })}
              />
            </Field>
            <label className="flex items-center justify-between gap-4 text-regular">
              Include file name in header
              <Checkbox checked={print.headerFileName === true} onChange={(v) => changePrint({ headerFileName: v })} />
            </label>
            <label className="flex items-center justify-between gap-4 text-regular">
              Include date in header
              <Checkbox checked={print.headerDate === true} onChange={(v) => changePrint({ headerDate: v })} />
            </label>
            <label className="flex items-center justify-between gap-4 text-regular">
              Include time in header
              <Checkbox checked={print.headerTime === true} onChange={(v) => changePrint({ headerTime: v })} />
            </label>
          </Section>
        </div>
      </div>
    </Dialog>
  );
}
