/** Copy text to the clipboard using the async Clipboard API with a
 *  synchronous textarea + `execCommand("copy")` fallback for restricted
 *  webviews. Returns `true` only when a copy path actually succeeded. */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // No async clipboard (permission refused): the synchronous textarea
    // path still runs inside the click, as older webviews require.
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const done = document.execCommand("copy");
      ta.remove();
      return done;
    } catch {
      return false;
    }
  }
}
