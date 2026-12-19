// Floating-note helpers (seq 330): collapse state and the note's link.
// Pure, so the reader, the component and the checks share one rule.

/** Longest link a note carries; longer input is refused, never truncated
 *  into a different address. */
export const MAX_NOTE_LINK_CHARS = 2048;

/** A note link as stored, or null: only http/https addresses are kept
 *  (a note is screen-only, but its link opens in the system browser, so
 *  file:/javascript:/data: and friends never ride along). A bare host
 *  ("example.com/paper") gains https://, as a browser address bar does. */
export function validNoteLink(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (!text || text.length > MAX_NOTE_LINK_CHARS || /\s/.test(text)) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (!url.hostname) return null;
  return url.toString();
}

/** The one line a collapsed note shows: its first non-empty line,
 *  ellipsised past a glanceable length. */
export function noteSummary(text: string): string {
  const line = text.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  return line.length > 42 ? `${line.slice(0, 41)}…` : line;
}
