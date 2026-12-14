// The hidden "engine" window, open as long as Titer is: the app's one R, which
// every project window uses, and the menu bar while no project window is open.
import {
  evalNamedVectorWithVectors,
  getEngineBootStatus,
  onEngineBootStatus,
  onEngineStuck,
} from "./stats/webr";
import { cancelR, onEngineBootStatusRequest, onNoWindows, publishEngineBootStatus, serveR } from "./native";
import { projectItems, setMenuBar } from "./menus";
import { loadRecents, saveRecents, recentKey, type RecentEntry } from "./store/recents";

// Publish every boot-status change to project windows (CC-m7) —
// subscribed BEFORE any boot starts, so a fast failure is published too.
// A failed boot is recorded as the engine boot status (webr.ts), not
// swallowed: the next request retries the boot, which reports it too.
//
// R boots lazily, on the first evaluation: every eval path awaits the
// memoized `startR()` (webr.ts), so the boot (~0.6–0.8s of WASM init plus
// a resident R in this hidden window) is no longer paid at launch by
// users who never run an analysis. Until that first boot the status
// stays "booting", which the views render as nothing (only a failed
// boot shows a line — engine-status.ts); the first analysis simply
// includes the boot it used to find already done.
onEngineBootStatus((status) => publishEngineBootStatus(status));
void onEngineBootStatusRequest(() => publishEngineBootStatus(getEngineBootStatus()));
void serveR(evalNamedVectorWithVectors);

/** A calculation the interrupt could not free: this window's R is wedged, so
 *  drop the shell's waiting requests (or the hung code is re-sent when this
 *  window says it is ready) and reload — a fresh page boots a fresh R, and
 *  the wedged worker dies with the old page. The timed reload covers the
 *  shell call not landing before the first reload. */
onEngineStuck(() => {
  void cancelR().finally(() => window.location.reload());
  setTimeout(() => window.location.reload(), 2000);
});

/** With no project open, Titer stays open (as Pages does) with a menu bar to open one. */
function setWindowlessMenuBar() {
  const keepRecents = (entries: RecentEntry[]) => {
    saveRecents(entries);
    setWindowlessMenuBar();
  };
  const recents = loadRecents();
  const forgetRecent = (entry: RecentEntry) => keepRecents(recents.filter((e) => recentKey(e) !== recentKey(entry)));
  // Local files only: a remote file needs a project window to load into,
  // and there is none while this menu is showing. Remote recents open from
  // a project window's File menu instead. No project window is open, so
  // the dialog Help items (Send Feedback, What's New) are disabled —
  // the engine window has no React tree to open them into.
  const local = recents.filter((e): e is Extract<RecentEntry, { kind: "local" }> => e.kind === "local");
  void setMenuBar([{ text: "File", items: projectItems(local, forgetRecent, () => keepRecents([])) }], [], false);
}
// The windowless menu is installed at startup too, not only when the last
// project window closes: "no-windows" fires only on a destroy transition,
// never at launch, so without this the app shows Tauri's default menu
// from launch until the first project window opens — with no
// "Check for Updates…" anywhere, and no manual re-trigger around the
// launch-check throttle (2.0.32, missing menu item). A project window
// that opens replaces this bar with its own when it gains focus.
setWindowlessMenuBar();
onNoWindows(setWindowlessMenuBar);
