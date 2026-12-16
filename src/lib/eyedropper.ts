// Screen color picking (seq 320): the platform eyedropper (the web
// EyeDropper API) where the webview offers it — Chromium does; the macOS
// WKWebView does not, so every caller feature-detects first and the menu
// or button simply never appears there. Pure over the window handed in,
// so the checks pin it with a fake EyeDropper and no screen.

/** The slice of the EyeDropper API a pick needs. */
export interface EyeDropperLike {
  open: (options?: { signal?: AbortSignal }) => Promise<{ sRGBHex: string }>;
}

type EyeDropperHost = { EyeDropper?: unknown };

const HEX6 = /^#[0-9a-fA-F]{6}$/;

/** The host's EyeDropper constructor, or null when it has none (or what
 *  it calls EyeDropper is not a constructor with an `open`). */
export function eyeDropperOf(host: EyeDropperHost = globalThis as unknown as EyeDropperHost): EyeDropperLike | null {
  const Ctor = host.EyeDropper;
  if (typeof Ctor !== "function") return null;
  try {
    const dropper = new (Ctor as new () => EyeDropperLike)();
    return typeof dropper.open === "function" ? dropper : null;
  } catch {
    return null;
  }
}

/** Whether a screen pick can be offered in this webview at all. */
export function eyeDropperSupported(host: EyeDropperHost = globalThis as unknown as EyeDropperHost): boolean {
  return eyeDropperOf(host) !== null;
}

/** Pick a color from the screen: its `#rrggbb` sRGB hex, or null when the
 *  pick is cancelled, unsupported, or answers with something unusable —
 *  a cancelled pick is a normal outcome, never an error to the user. */
export async function pickScreenColor(host: EyeDropperHost = globalThis as unknown as EyeDropperHost): Promise<string | null> {
  const dropper = eyeDropperOf(host);
  if (!dropper) return null;
  try {
    const { sRGBHex } = await dropper.open();
    return HEX6.test(sRGBHex) ? sRGBHex : null;
  } catch {
    return null;
  }
}
