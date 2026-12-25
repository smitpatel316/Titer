/** Double-clicking the tab bar's empty area opens a new tab (the
 *  browser/VS Code gesture). "Empty area" is the bar's two containers
 *  themselves — the outer bar and the scroll region the tabs sit in.
 *  A tab, its title, its close button and the "+" button are all
 *  descendants, so a double-click on any of them never opens a tab
 *  (the "+" keeps its own single-click behaviour, a tab keeps
 *  click-to-activate, the close button keeps click-to-close).
 *  Single clicks are untouched — there is no click handler here.
 *
 *  Both mousedowns must have started on the empty area, not just the
 *  `dblclick` target: double-clicking a close button closes the tab
 *  on the first click, so the second click lands on the empty area
 *  the tab vacated and the `dblclick` target becomes the container
 *  itself (likewise a first click on a tab edge and a second just
 *  past it). Requiring both presses to start empty keeps those
 *  gestures from opening a tab nobody asked for.
 *
 *  Drag region: the tab bar is deliberately NOT a Tauri drag region
 *  (the save strip below it is), so a double-click here cannot be
 *  claimed by the window as a drag/maximise gesture. The guard below
 *  keeps that true even if a container ever gains
 *  `data-tauri-drag-region`: such a surface belongs to the window,
 *  not to this gesture. */
export function shouldOpenTabOnTabBarDoubleClick(event: {
  /** The `dblclick` event's target. */
  target: unknown;
  /** The bar's empty-area surfaces (outer bar + scroll region). */
  emptySurfaces: readonly unknown[];
  /** Whether each recent primary-button mousedown in the bar started
   *  on the empty area, oldest first. The last two are the presses
   *  that make up this double-click. */
  mouseDownsOnEmptyArea: readonly boolean[];
}): boolean {
  if (event.target === null || event.target === undefined) return false;
  if (!event.emptySurfaces.includes(event.target)) return false;
  const surface = event.target as {
    hasAttribute?: (name: string) => boolean;
  };
  if (
    typeof surface.hasAttribute === "function" &&
    surface.hasAttribute("data-tauri-drag-region")
  ) {
    return false;
  }
  const presses = event.mouseDownsOnEmptyArea.slice(-2);
  return presses.length === 2 && presses.every(Boolean);
}
