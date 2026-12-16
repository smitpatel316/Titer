// The Welcome dialog (seq 167): what a fresh window opens with — Prism's
// Welcome dialog, Titer's shape. New project (one blank table per type),
// the template gallery (worked examples), the Graph Portfolio (one example
// per graph type), a Learn section (seq 315: the startup tour, What's New,
// and the user/statistics/curve-fitting guides — the same destinations the
// Help menu opens, nothing more), shared templates from registered template folders
// (seq 167 remainder, M6), recent projects, and Open…. Picking a template replaces
// the fresh window's untouched table and adds one anywhere else (the plan
// in src/lib/templates.ts decides); the dialog itself never touches the
// project — it reports the choice and the owner applies it.
//
// The Clone a Graph section (seq 167 M4) is Prism's Clone tab in this
// dialog's section shape: pick a graph from this project, a recent file,
// or an example, and it becomes a whole new project — the graph with its
// data table and the analyses shown on it, Y values cleared by default
// (Prism's defaults). The owner resolves the source and loads the clone;
// the dialog only reports the choice.
import * as React from "react";
import { Dialog } from "../ui/dialog";
import { Button, Checkbox } from "../ui/controls";
import {
  addTemplateFolder,
  parseTemplateFolders,
  removeTemplateFolder,
  serializeTemplateFolders,
  sharedTemplatesForFolder,
  templateFolderLabel,
  TEMPLATES,
  TEMPLATE_FOLDERS_KEY,
  WELCOME_KEY,
  graphPortfolio,
  parseWelcomeSetting,
  templateById,
  type SharedTemplateEntry,
  type TemplateFolder,
} from "../lib/templates";
import { GRAPHS } from "../views/graphs";
import { TABLE_TYPE_OPTIONS } from "../views/tables";
import { chooseProject, listTemplateFiles, openLink, pickFolder } from "../native";
import { openWhatsNew } from "../lib/feedback-ui";
import { recentKey, recentLabel, type RecentEntry } from "../store/recents";
import {
  DEFAULT_CLONE_OPTIONS,
  type ClonableGraph,
  type CloneOptions,
  type CloneSource,
} from "../lib/clone-graph";

/** One gallery row: a label, a one-line description, and what picking it does. */
function Row({ label, description, onPick }: { label: string; description: string; onPick: () => void }) {
  return (
    <li>
      <button
        type="button"
        className="group w-full rounded-md px-2 py-1.5 text-left outline-none focus:bg-accent focus:text-on-accent"
        onClick={onPick}
      >
        <span className="block text-regular">{label}</span>
        <span className="block text-small text-secondary group-focus:text-on-accent">{description}</span>
      </button>
    </li>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-small-strong text-secondary">{title}</h3>
      <ul className="-mx-2 flex flex-col gap-0.5">{children}</ul>
    </div>
  );
}

/** A pickable row (Clone section): like Row, but stays marked while it is
 *  the selection — `bg-separator`, the layout's selected-row style. */
function PickRow({
  label,
  description,
  selected,
  onPick,
}: {
  label: string;
  description: string;
  selected: boolean;
  onPick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        className={`group w-full rounded-md px-2 py-1.5 text-left outline-none focus:bg-accent focus:text-on-accent ${
          selected ? "bg-separator" : ""
        }`}
        onClick={onPick}
      >
        <span className="block text-regular">{label}</span>
        <span className="block text-small text-secondary group-focus:text-on-accent">{description}</span>
      </button>
    </li>
  );
}

/** The stored "show on startup" setting, or show when nothing is stored. Never throws. */
function readShowOnStartup(): boolean {
  try {
    if (typeof localStorage === "undefined") return true;
    return parseWelcomeSetting(localStorage.getItem(WELCOME_KEY));
  } catch {
    return true;
  }
}

/** The registered template folders, or none when nothing is stored. Never throws. */
function readTemplateFolders(): TemplateFolder[] {
  try {
    if (typeof localStorage === "undefined") return [];
    return parseTemplateFolders(localStorage.getItem(TEMPLATE_FOLDERS_KEY));
  } catch {
    return [];
  }
}

/** Persists the registered template folders. Never throws. */
function writeTemplateFolders(folders: TemplateFolder[]): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(TEMPLATE_FOLDERS_KEY, serializeTemplateFolders(folders));
    }
  } catch {
    // A registry that can't be stored doesn't stick; the folders simply
    // aren't there next launch. Never throw on save.
  }
}

export function WelcomeDialog({
  open,
  onClose,
  onApplyTemplate,
  recents,
  onOpenRecent,
  openGraphs,
  onCloneGraph,
  onListRecentGraphs,
  onOpenSharedTemplate,
  onOpenGuide,
}: {
  open: boolean;
  onClose: () => void;
  /** The Learn section's startup tour (seq 315): the owner opens the
   *  startup guide, which closes this dialog itself. Optional so test
   *  fixtures that mount the dialog without a document still render. */
  onOpenGuide?: () => void;
  /** The template to start from (a blank table type, or a gallery example). */
  onApplyTemplate: (templateId: string) => void;
  recents: RecentEntry[];
  onOpenRecent: (entry: RecentEntry) => void;
  /** The graphs in the project open in this window (the Clone tab's "This project" source). */
  openGraphs: ClonableGraph[];
  /** Clone the chosen graph into a new project; the owner resolves the source and applies it. */
  onCloneGraph: (source: CloneSource, options: CloneOptions) => void;
  /** The graphs a recent file holds, for the Clone tab (a file that can't be read reports why). */
  onListRecentGraphs: (path: string) => Promise<ClonableGraph[] | { error: string }>;
  /** Open a shared template file: it opens as a new untitled project. */
  onOpenSharedTemplate: (path: string) => void;
}) {
  const [showOnStartup, setShowOnStartup] = React.useState(readShowOnStartup);
  const [folders, setFolders] = React.useState<TemplateFolder[]>(readTemplateFolders);
  const [sharedTemplates, setSharedTemplates] = React.useState<SharedTemplateEntry[]>([]);
  // Clone state: which source is open, what it offers, and the selection.
  const [cloneKind, setCloneKind] = React.useState<"current" | "recent" | "example" | null>(null);
  const [cloneRecentPath, setCloneRecentPath] = React.useState<string | null>(null);
  const [cloneExampleId, setCloneExampleId] = React.useState<string | null>(null);
  const [cloneRecentGraphs, setCloneRecentGraphs] = React.useState<ClonableGraph[] | null>(null);
  const [cloneLoading, setCloneLoading] = React.useState(false);
  const [cloneError, setCloneError] = React.useState<string | null>(null);
  const [cloneSelection, setCloneSelection] = React.useState<CloneSource | null>(null);
  const [clearY, setClearY] = React.useState(DEFAULT_CLONE_OPTIONS.clearY);
  const [clearX, setClearX] = React.useState(DEFAULT_CLONE_OPTIONS.clearX);
  const [clearTitles, setClearTitles] = React.useState(DEFAULT_CLONE_OPTIONS.clearTitles);
  // Guards a slow recent-file read against the user moving on meanwhile.
  const cloneRequest = React.useRef(0);
  // Re-read when the dialog opens: another window may have changed the setting or the folders.
  React.useEffect(() => {
    if (open) {
      setShowOnStartup(readShowOnStartup());
      setFolders(readTemplateFolders());
      // A fresh opening starts the Clone section over.
      cloneRequest.current += 1;
      setCloneKind(null);
      setCloneRecentPath(null);
      setCloneExampleId(null);
      setCloneRecentGraphs(null);
      setCloneLoading(false);
      setCloneError(null);
      setCloneSelection(null);
      setClearY(DEFAULT_CLONE_OPTIONS.clearY);
      setClearX(DEFAULT_CLONE_OPTIONS.clearX);
      setClearTitles(DEFAULT_CLONE_OPTIONS.clearTitles);
    }
  }, [open ]);

  // The shared templates: each registered folder's .pzt files, re-listed
  // whenever the dialog opens or the folders change. A folder that can't
  // be read lists nothing under it instead of dropping out of the registry.
  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void Promise.all(
      folders.map((folder) =>
        listTemplateFiles(folder.path)
          .then((files) => sharedTemplatesForFolder(folder, files, {}))
          .catch(() => [] as SharedTemplateEntry[]),
      ),
    ).then((perFolder) => {
      if (!cancelled) setSharedTemplates(perFolder.flat());
    });
    return () => {
      cancelled = true;
    };
  }, [open, folders]);

  const addFolder = () => {
    void pickFolder("Choose a template folder", "").then((picked) => {
      if (!picked) return;
      setFolders((current) => {
        const next = addTemplateFolder(current, { path: picked, shared: false });
        if (next !== current) writeTemplateFolders(next);
        return next;
      });
    });
  };

  const removeFolder = (path: string) => {
    setFolders((current) => {
      const next = removeTemplateFolder(current, path);
      if (next !== current) writeTemplateFolders(next);
      return next;
    });
  };

  const pick = (templateId: string) => {
    onApplyTemplate(templateId);
    onClose();
  };

  /** Open a Clone source: the graphs it offers, and a cleared selection. */
  const openCloneKind = (kind: "current" | "recent" | "example") => {
    cloneRequest.current += 1;
    setCloneKind(kind);
    setCloneRecentPath(null);
    setCloneExampleId(null);
    setCloneRecentGraphs(null);
    setCloneLoading(false);
    setCloneError(null);
    setCloneSelection(null);
  };

  /** Read a recent file's graphs for the Clone tab; a file that is gone or
   *  unreadable says so instead of offering nothing. */
  const pickCloneRecent = async (path: string) => {
    const request = ++cloneRequest.current;
    setCloneRecentPath(path);
    setCloneLoading(true);
    setCloneError(null);
    setCloneRecentGraphs(null);
    setCloneSelection(null);
    const result = await onListRecentGraphs(path);
    if (cloneRequest.current !== request) return; // the user moved on meanwhile
    setCloneLoading(false);
    if ("error" in result) setCloneError(result.error);
    else setCloneRecentGraphs(result);
  };

  const localRecents = recents.filter((entry) => entry.kind === "local");
  // The graphs the open Clone source offers (examples list their graphs
  // from the template itself; the owner materializes the chosen one).
  const cloneGraphs: ClonableGraph[] | null =
    cloneKind === "current" ? openGraphs : cloneKind === "recent" ? cloneRecentGraphs : null;
  // The selected graph's table: decides whether "Delete X values" applies.
  const selection = cloneSelection;
  const selectedGraph =
    selection && selection.kind !== "example"
      ? cloneGraphs?.find((g) => g.id === selection.graphId) ?? null
      : null;
  const selectedTableType =
    selection?.kind === "example"
      ? templateById(selection.templateId)?.tableType
      : selectedGraph?.tableType;
  const hasX = selectedTableType === "xy" || selectedTableType === "survival";

  const runClone = () => {
    if (!cloneSelection) return;
    onCloneGraph(cloneSelection, { clearY, clearX, clearTitles });
    onClose();
  };

  const setShow = (show: boolean) => {
    setShowOnStartup(show);
    try {
      if (typeof localStorage !== "undefined") localStorage.setItem(WELCOME_KEY, show ? "true" : "false");
    } catch {
      // A setting that can't be stored doesn't stick; the dialog simply
      // appears again next launch. Never throw on save.
    }
  };

  const examples = TEMPLATES.filter((t) => t.kind === "example");
  return (
    <Dialog
      open={open}
      onClose={onClose}
      dismissLabel="Close"
      title="Welcome to Titer"
      description="Start a new project, open a template, or pick up where you left off."
      footer={
        <Button
          onClick={() => {
            void chooseProject();
            onClose();
          }}
        >
          Open…
        </Button>
      }
      start={
        <label className="flex cursor-pointer items-center gap-1.5 text-regular text-secondary">
          <input type="checkbox" checked={showOnStartup} onChange={(e) => setShow(e.target.checked)} />
          Show this dialog when Titer starts
        </label>
      }
    >
      <div className="flex flex-col gap-4">
        <Section title="New project">
          {TABLE_TYPE_OPTIONS.map((type) => (
            <Row
              key={type.value}
              label={`${type.label} table`}
              description={`Start with an empty ${type.label} table.`}
              onPick={() => pick(`blank-${type.value}`)}
            />
          ))}
        </Section>

        <Section title="Templates">
          {examples.map((template) => (
            <Row
              key={template.id}
              label={template.name}
              description={template.description}
              onPick={() => pick(template.id)}
            />
          ))}
        </Section>

        <Section title="Graph Portfolio">
          {graphPortfolio.map((entry) => (
            <Row
              key={entry.graphType}
              label={entry.label}
              description="Opens the example template that shows this graph."
              onPick={() => pick(entry.templateId)}
            />
          ))}
        </Section>

        {/* Learn (seq 315): the same destinations as the Help menu — the
            startup tour and What's New dialogs in-app, and the guides the
            shell's fixed link table opens. Nothing here promises content
            Titer doesn't ship. */}
        <Section title="Learn">
          <Row
            label="Startup Guide"
            description="A one-minute tour: bring data in, run an analysis, make a graph, export."
            onPick={() => (onOpenGuide ? onOpenGuide() : onClose())}
          />
          <Row
            label="What's New"
            description="What changed in this version of Titer."
            onPick={() => {
              onClose();
              openWhatsNew();
            }}
          />
          <Row
            label="Titer User Guide"
            description="The Titer user guide on the web (also Help ▸ Titer User Guide, F1)."
            onPick={() => {
              onClose();
              void openLink("guide");
            }}
          />
          <Row
            label="Prism Statistics Guide"
            description="GraphPad's statistics guide on the web — the methods behind the analyses."
            onPick={() => {
              onClose();
              void openLink("statistics");
            }}
          />
          <Row
            label="Prism Curve Fitting Guide"
            description="GraphPad's curve-fitting guide on the web — the models behind the fits."
            onPick={() => {
              onClose();
              void openLink("curve-fitting");
            }}
          />
        </Section>

        {recents.length > 0 && (
          <Section title="Recent projects">
            {recents.slice(0, 5).map((entry) => (
              <Row
                key={recentKey(entry)}
                label={recentLabel(entry)}
                description={entry.kind === "local" ? "Open this project." : "Open this cloud project."}
                onPick={() => {
                  onOpenRecent(entry);
                  onClose();
                }}
              />
            ))}
          </Section>
        )}

        <Section title="Clone a Graph">
          <li>
            <p className="px-2 py-1 text-small text-secondary">
              Start a new project from a graph in this project, a recent file, or an example — its table and
              formatting come along, with Y values cleared by default.
            </p>
          </li>
          <PickRow
            label="This project"
            description={openGraphs.length === 0 ? "This project has no graphs yet." : "Clone a graph from the project open in this window."}
            selected={cloneKind === "current"}
            onPick={() => openCloneKind("current")}
          />
          <PickRow
            label="Recent file"
            description="Clone a graph from a file you opened before."
            selected={cloneKind === "recent"}
            onPick={() => openCloneKind("recent")}
          />
          <PickRow
            label="Example"
            description="Clone a graph from a worked example."
            selected={cloneKind === "example"}
            onPick={() => openCloneKind("example")}
          />
          {cloneKind === "current" &&
            cloneGraphs?.map((g) => (
              <PickRow
                key={g.id}
                label={g.name}
                description={`From “${g.tableName}”.`}
                selected={cloneSelection?.kind === "current" && cloneSelection.graphId === g.id}
                onPick={() => setCloneSelection({ kind: "current", graphId: g.id })}
              />
            ))}
          {cloneKind === "recent" &&
            (localRecents.length === 0 ? (
              <li>
                <p className="px-2 py-1 text-small text-secondary">No recent local files yet.</p>
              </li>
            ) : (
              localRecents.slice(0, 5).map((entry) => (
                <PickRow
                  key={recentKey(entry)}
                  label={recentLabel(entry)}
                  description="List the graphs in this file."
                  selected={cloneRecentPath === entry.path}
                  onPick={() => void pickCloneRecent(entry.path)}
                />
              ))
            ))}
          {cloneKind === "recent" && cloneLoading && (
            <li>
              <p className="px-2 py-1 text-small text-secondary">Reading the file…</p>
            </li>
          )}
          {cloneKind === "recent" && cloneError && (
            <li>
              <p className="px-2 py-1 text-small text-secondary">{cloneError}</p>
            </li>
          )}
          {cloneKind === "recent" &&
            cloneRecentGraphs?.length === 0 && (
              <li>
                <p className="px-2 py-1 text-small text-secondary">That file has no graphs to clone.</p>
              </li>
            )}
          {cloneKind === "recent" &&
            cloneRecentGraphs?.map((g) => (
              <PickRow
                key={g.id}
                label={g.name}
                description={`From “${g.tableName}”.`}
                selected={
                  cloneSelection?.kind === "recent" &&
                  cloneSelection.path === cloneRecentPath &&
                  cloneSelection.graphId === g.id
                }
                onPick={() =>
                  cloneRecentPath && setCloneSelection({ kind: "recent", path: cloneRecentPath, graphId: g.id })
                }
              />
            ))}
          {cloneKind === "example" &&
            examples.map((template) => (
              <PickRow
                key={template.id}
                label={template.name}
                description={template.description}
                selected={cloneExampleId === template.id}
                onPick={() => {
                  setCloneExampleId(template.id);
                  setCloneSelection(null);
                }}
              />
            ))}
          {cloneKind === "example" &&
            cloneExampleId &&
            (templateById(cloneExampleId)?.graphs ?? []).map((g) => (
              <PickRow
                key={g.graphType}
                label={GRAPHS[g.graphType].label}
                description={`From the “${templateById(cloneExampleId)?.name}” example.`}
                selected={
                  cloneSelection?.kind === "example" &&
                  cloneSelection.templateId === cloneExampleId &&
                  cloneSelection.graphType === g.graphType
                }
                onPick={() =>
                  setCloneSelection({ kind: "example", templateId: cloneExampleId, graphType: g.graphType })
                }
              />
            ))}
          {cloneSelection && (
            <li className="flex flex-col gap-2 px-2 py-1">
              <label className="flex items-center gap-2">
                <Checkbox checked={clearY} onChange={setClearY} />
                Delete Y values
              </label>
              {hasX && (
                <label className="flex items-center gap-2">
                  <Checkbox checked={clearX} onChange={setClearX} />
                  Delete X values
                </label>
              )}
              <label className="flex items-center gap-2">
                <Checkbox checked={clearTitles} onChange={setClearTitles} />
                Delete row titles
              </label>
              <p className="text-small text-secondary">
                {clearY || clearX || clearTitles
                  ? "Enter new data in the cloned table and it is graphed the same way."
                  : "The cloned table keeps all its values — edit the copy to start the new project."}
              </p>
              <div>
                <Button variant="accent" onClick={runClone}>
                  Clone Graph
                </Button>
              </div>
            </li>
          )}
        </Section>

        {sharedTemplates.length > 0 && (
          <Section title="Shared templates">
            {sharedTemplates.map((entry) => (
              <Row
                key={entry.id}
                label={entry.name}
                description={entry.description ?? `From ${templateFolderLabel(entry.folderPath)}.`}
                onPick={() => {
                  onOpenSharedTemplate(entry.path);
                  onClose();
                }}
              />
            ))}
          </Section>
        )}

        <Section title="Template folders">
          {folders.map((folder) => (
            <li key={folder.path} className="flex items-center gap-2 px-2 py-1.5">
              <span className="block flex-1 text-regular">{templateFolderLabel(folder.path)}</span>
              <span className="block text-small text-secondary">{folder.shared ? "Shared" : "Managed"}</span>
              <Button onClick={() => removeFolder(folder.path)}>Remove</Button>
            </li>
          ))}
          <li>
            <button
              type="button"
              className="w-full rounded-md px-2 py-1.5 text-left text-regular outline-none focus:bg-accent focus:text-on-accent"
              onClick={addFolder}
            >
              Add template folder…
            </button>
          </li>
        </Section>
      </div>
    </Dialog>
  );
}
