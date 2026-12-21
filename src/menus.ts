// The parts of the menu bar that don't depend on a project, shared by the project
// windows' menu bar (app-menu.ts) and the one the engine window sets while no
// project window is open (engine.ts).
import {
  alert,
  chooseProject,
  installMenuBar,
  newProject,
  openLink,
  openProjects,
  openSample,
  openSupportEmail,
  type MenuItems,
  type OpenFailure,
} from "./native";
import { openSendFeedback, openWhatsNew } from "./lib/feedback-ui";
import { fileName } from "./lib/paths";
import { checkForUpdates } from "./updates";
import { version } from "../package.json";
import { recentLabel, type RecentEntry } from "./store/recents";
import { isFcsFile, isWspFile } from "./store/document-helpers";

export const separator = { item: "Separator" } as const;

// The icon comes from the app bundle. GitHub and Buy Me a Coffee are in the Help menu.
const COFFEE_URL = "https://www.buymeacoffee.com/smitpatel316";
// Seq 943: the public validation page (generated from the known-answer pins
// in this repo by scripts/validation-report.mjs), named in the About credits
// and opened from Help ▸ Validation Results through the same fixed-address
// openLink as every other destination.
const VALIDATION_URL = "https://titer.smitpatel.net/validation.html";
// The coffee address is in the credits because the About dialog has no
// link field on macOS (AboutMetadata.website is Windows/Linux only).
// Credits are macOS-only, so Linux/Windows never saw the tagline or the
// coffee address: their native dialog renders comments and website instead
// (muda drops credits on those platforms), hence the same text here —
// comments as visible text, website as the clickable link.
// NOTE: the Mac panel in practice renders the bundle's values, not this
// metadata (v1.1 showed "Version 1.1.0 (1.1.0)" and the one-line bundle
// copyright, no credits) — so the credits that actually show on macOS
// come from src-tauri/Credits.rtf, shipped as a bundle resource. Keep
// the two in sync: this metadata for Linux/Windows, the RTF for macOS.
const ABOUT_CREDITS = `Scientific data analysis, simplified.\nValidation Results: ${VALIDATION_URL}\nBuy Me a Coffee: ${COFFEE_URL}`;
const ABOUT = {
  name: "Titer", // spelled out: in development the process is named "titer"
  version,
  // No shortVersion: Tauri renders one as "(<short>)" after the version, so an
  // empty string showed "1.0.7 ()". Omitting it shows just the version.
  credits: ABOUT_CREDITS,
  comments: ABOUT_CREDITS,
  website: COFFEE_URL,
  websiteLabel: "Buy Me a Coffee",
  copyright: "© 2026 mickaphd\nFree and open source. No warranty.",
};

/** A few things worth knowing, in-app (Help ▸ Titer Tips, seq 432): Prism's
 *  Tips open a tips page; Titer has no tips page, so the tips live here. */
const showTips = () =>
  alert(
    "Titer Tips",
    [
      "F1 opens the User Guide.",
      "With Autosave on (Settings ▸ Preferences), a saved project autosaves 10 seconds after you stop editing, and when you switch sheets or quit — only for projects that already have a file or cloud location. On quit, a background tab that lives only in the cloud prompts first instead. Untitled work is never autosaved.",
      "Change a value and every unfrozen analysis and graph on it updates at once — frozen sheets keep their snapshot.",
      "F6 cycles keyboard focus between the Navigator, the sheet, floating notes and the Inspector (Shift+F6 goes back).",
      "Ctrl+` (Cmd+` on macOS) toggles the terminal dock.",
      "Paste straight from Excel or Numbers into a table.",
      "Settings → AI Connections lets an AI assistant drive Titer through MCP.",
    ].join("\n"),
    "info",
  );

/** How to cite the app (Help ▸ How to Cite Titer, seq 432): Prism's entry
 *  shows its citation; Titer's shows its own — version, address, licence,
 *  and the Zenodo DOI (seq 549 Phase 2). Until a release mints a version
 *  DOI, the dialog names the concept DOI (all versions),
 *  10.5281/zenodo.24569160, labelled as covering all versions — never a
 *  version DOI from another release. Once a release mints its own version
 *  DOI, name that DOI with its version instead (2.0.19's was
 *  10.5281/zenodo.24765317, minted 2026-12-03); a version DOI must name
 *  the version above, never a later one. */
const showCitation = () =>
  alert(
    "How to Cite Titer",
    `Titer ${version} (https://github.com/smitpatel316/Titer). DOI (all versions): https://doi.org/10.5281/zenodo.24569160. Titer is free and open-source software under GPL-3.0, a modified fork of Helix by mickaphd. Cite the version you used and the address above.`,
    "info",
  );

/** Says a project file is gone (moved or deleted since). */
export const sayGone = (path: string) =>
  alert("Couldn't Open Project", `“${fileName(path)}” couldn't be found. It may have been moved or deleted.`, "error");

/** Opens projects (native.openProjects); one that is gone is said, and `forget` drops it;
 *  one that couldn't be made says why. */
export function openProjectsOrSay(paths: string[], forget: (path: string) => void = () => {}) {
  openProjects(paths).catch((failure: OpenFailure) => {
    if (failure.kind === "failed") return void alert("Couldn't Open Project", failure.message, "error");
    void sayGone(failure.path);
    forget(failure.path);
  });
}

/** File ▸ New Project, Open…, Open Recent: how every File menu starts. `forgetRecent`
 *  drops a recent project that is gone. Remote entries open from the cloud
 *  (via `openRemoteEntry`); without a project window to load into, a caller
 *  passes none and remote entries are left out by filtering first.
 *  TITER-468: in a project window, `tabActions` is passed — New Project
 *  opens a blank tab in this window instead of a new window, and the menu
 *  gains New Tab / Close Tab. The windowless engine menu passes none. */
export function projectItems(
  recents: RecentEntry[],
  forgetRecent: (entry: RecentEntry) => void,
  clearRecents: () => void,
  openRemoteEntry?: (entry: RecentEntry) => void,
  tabActions?: { openTab: () => void; closeActiveTab: () => void; openWelcome: () => void },
): MenuItems {
  const recentItems = recents.length
    ? [
        ...recents.map((entry) => ({
          text: recentLabel(entry),
          action: () =>
            entry.kind === "local" && !((isFcsFile(entry.path) || isWspFile(entry.path)) && openRemoteEntry)
              ? openProjectsOrSay([entry.path], (gone) => forgetRecent({ kind: "local", path: gone }))
              : openRemoteEntry?.(entry),
        })),
        separator,
        { text: "Clear Menu", action: clearRecents },
      ]
    : [{ text: "No Recent Projects", enabled: false }];
  return [
    {
      text: "New Project",
      accelerator: "CmdOrCtrl+N",
      // Seq 167 B1: Cmd+N routes through Welcome instead of landing on a
      // blank project directly — in a project window the new tab opens with
      // the Welcome dialog over it (blank table type, template, or a
      // shared-template-folder entry); without a window the new window
      // carries the shell's stamp and auto-shows Welcome the same way.
      // An explicit Cmd+N always shows Welcome: the show-at-startup
      // setting gates only the automatic first-window show, not a new
      // project the user just asked for.
      action: () => {
        if (tabActions) {
          tabActions.openTab();
          tabActions.openWelcome();
        } else {
          void newProject();
        }
      },
    },
    // TITER-468: a project window's File menu opens tabs; a new window
    // comes from the Window menu instead.
    ...(tabActions
      ? [
          { text: "New Tab", action: () => tabActions.openTab() },
          { text: "Close Tab", action: () => void tabActions.closeActiveTab() },
        ]
      : []),
    { text: "Open…", accelerator: "CmdOrCtrl+O", action: () => void chooseProject() },
    { text: "Open Recent", items: recentItems },
  ];
}

/** Sets the app's menu bar: the Titer menu, `menus`, then Window and Help.
 *  `extraHelpItems` (a project window's own Help entries, e.g. the startup
 *  guide — seq 454) land right after Titer Tips, with the rest of the
 *  in-app help; the engine window passes none. `hasProjectWindow` is false
 *  for the windowless menu: Send Feedback and What's New open dialogs that
 *  live in a project window's React tree, so with no project window open
 *  they are disabled there instead of enabled dead no-ops. */
export function setMenuBar(menus: MenuItems, extraHelpItems: MenuItems = [], hasProjectWindow = true) {
  const titer = {
    text: "Titer",
    items: [
      { item: { About: ABOUT }, text: "About Titer" },
      { text: "Check for Updates…", action: () => void checkForUpdates() },
      separator,
      { item: "Services" },
      separator,
      { item: "Hide", text: "Hide Titer" },
      { item: "HideOthers" },
      { item: "ShowAll" },
      separator,
      // The shell closes every project window first: each asks about its unsaved changes.
      { item: "Quit", text: "Quit Titer" },
    ],
  } as const;
  return installMenuBar(
    [titer, ...menus],
    [{ item: "Minimize" }, { item: "Maximize" }, separator, { item: "BringAllToFront" }],
    [
      // Prism's Help order (menus row K5, seq 432): Resources, User Guide,
      // Curve Fitting Guide, Statistics Guide, Tips, then How to Cite,
      // then the support entries, then the vendor site. Manage License is
      // N/A — open source, no licence — and is deliberately absent. The two
      // Prism guides are GraphPad's own documentation, labelled as Prism's;
      // Titer has no equivalent of its own to point at. Check for Updates
      // already lives in the Titer menu, and Free Web QuickCalcs has no
      // Titer equivalent, so neither is repeated here.
      // The support block (seq 453) is the feedback loop: Send Feedback
      // opens the in-app dialog (no AI, no browser); Contact Support
      // writes to smit@muse.ai; Ask the Community opens the repo's
      // GitHub Discussions; What's New shows what shipped from feedback.
      // The pre-filled GitHub-issue entry (seq 432) is gone: GitHub
      // Issues are off on the repo, so the link was dead.
      { text: "Titer on GitHub", action: () => openLink("github") },
      // The user guide lives in the repo's README (Help ▸ Titer User Guide,
      // seq 241): the same fixed address as the GitHub link, opened the
      // same way — the shell only ever opens fixed addresses.
      { text: "Titer User Guide", accelerator: "F1", action: () => openLink("guide") },
      { text: "Prism Curve Fitting Guide", action: () => openLink("curve-fitting") },
      { text: "Prism Statistics Guide", action: () => openLink("statistics") },
      { text: "Titer Tips", action: () => void showTips() },
      ...extraHelpItems,
      separator,
      { text: "How to Cite Titer", action: () => void showCitation() },
      separator,
      { text: "Send Feedback", enabled: hasProjectWindow, action: () => openSendFeedback() },
      { text: "Contact Support", action: () => void openSupportEmail() },
      { text: "Ask the Community", action: () => openLink("discussions") },
      { text: "Support Web Site", action: () => openLink("support") },
      { text: "Support Policies", action: () => openLink("support-policies") },
      { text: "What's New", enabled: hasProjectWindow, action: () => openWhatsNew() },
      separator,
      { text: "Go to titer.smitpatel.net", action: () => openLink("site") },
      { text: "Validation Results", action: () => openLink("validation") },
      { text: "Buy Me a Coffee", action: () => openLink("coffee") },
      separator,
      { text: "Sample Project", action: () => void openSample() },
    ],
  );
}
