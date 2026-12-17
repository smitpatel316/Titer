// Lane D (plane14) — CodeRabbit ui/a11y/dialogs/keyboard remainder after
// #232: Low#134 (native dismissal signal), Low#230 (fallback submenu
// invoker), Low#226/#227/#228/#229 (fallback menu bar/popup renderer).
// Standalone: node --import tsx tests/plane14/d.ts
// Source-contract pins (the pattern plane13/d.ts uses for DOM surfaces):
// every FIX check fails on base 6458ce43 and passes on head; controls
// pass on both. Low#104 (Rust cross-process settings lock) is dispositioned
// remaining cross-lane in the PR body — no JS pin can prove a Rust lock.
import { readFileSync } from "node:fs";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
};
const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const between = (t: string, a: string, b: string) => {
  const i = t.indexOf(a);
  const j = i >= 0 ? t.indexOf(b, i + a.length) : -1;
  return i >= 0 && j > i ? t.slice(i, j) : "";
};

const native = src("src/native.ts");
const statusBar = src("src/components/status-bar.tsx");
const appMenu = src("src/app-menu.ts");

// ── Low#134: aria-expanded hangs off a named dismissal signal ──
{
  const popup = native.slice(native.indexOf("export async function popupMenu"));
  check("L134 popupMenu takes an onDismiss signal", popup.includes("onDismiss?: () => void"));
  check("L134 dismissal fires exactly once (once-guard)", popup.includes("if (dismissed) return;") && popup.includes("fireDismissed"));
  check(
    "L134 native path fires after the popup settles, fallback at its close",
    popup.includes("fireDismissed();\n  }).catch(") && popup.includes("() => fireDismissed()"),
  );
  check(
    "L134 status bar clears expanded via the signal (finally is belt-and-braces)",
    statusBar.includes("() => setLinkedOpen(false)") && statusBar.includes("} finally {"),
  );
  check("L134 control: aria-expanded still bound to linkedOpen", statusBar.includes("aria-expanded={linkedOpen}"));
}

// ── Low#230: submenu Escape returns focus to the ORIGINAL invoker ──
{
  const open = between(native, "function openFallbackMenu", "const el = document.createElement");
  check(
    "L230 invoker captured before the entry closeFallback",
    open.includes("invokerOverride") &&
      open.indexOf("fallbackMenu?.invoker ?? document.activeElement") >= 0 &&
      open.indexOf("fallbackMenu?.invoker ?? document.activeElement") < open.indexOf("closeFallback(false);"),
  );
  check(
    "L230 submenu click captures before closing and passes it down",
    native.includes("const originalInvoker = fallbackMenu?.invoker ?? document.activeElement;") &&
      native.indexOf("const originalInvoker") < native.indexOf("closeFallback(clipboardKind") &&
      native.includes("}, originalInvoker).then(resolve, resolve)"),
  );
  check("L230 control: first-menu Escape still restores focus", native.includes('e.key === "Escape"') && native.includes("closeFallback(true);"));
}

// ── Low#227: fallback popup height capped, scrolls internally ──
{
  const css = between(native, "const MENU_CSS", "function closeFallback");
  check("L227 popup max-height is viewport-relative", css.includes("max-height:min(70vh,calc(100vh - 16px))"));
  check("L227 popup scrolls vertically", css.includes("overflow-y:auto"));
}

// ── Low#228: predefined clipboard commands are buttons, not separators ──
{
  const render = between(native, "const buttonFor", "const focusable");
  check("L228 only item:\"Separator\" renders a separator", render.includes('predefined === "Separator"'));
  check(
    "L228 Cut/Copy/Paste render as labeled buttons running the clipboard action",
    render.includes('predefined === "Cut" || predefined === "Copy" || predefined === "Paste"') &&
      render.includes("runPredefinedClipboard(clipboardKind, originalInvoker)"),
  );
  check(
    "L228 clipboard helper drives the invoker (event + execCommand + readText paste)",
    native.includes("function runPredefinedClipboard") &&
      native.includes('document.execCommand(kind.toLowerCase())') &&
      native.includes("navigator.clipboard?.readText"),
  );
  check("L228 non-clipboard predefined items render named + disabled, not as separators",
    render.includes("(predefined !== undefined && !clipboardKind)"));
}

// ── Low#229: picture-only choices render the picture, named distinctly ──
{
  const render = between(native, "const buttonFor", "const focusable");
  check("L229 picture is painted to a canvas in the button", render.includes('document.createElement("canvas")') && render.includes("putImageData"));
  check("L229 picture-only button gets a distinguishing accessible name", render.includes("Picture choice ${pictureCount}"));
}

// ── Low#226: web builds can install the fallback menu bar ──
{
  check(
    "L226 web window no longer blocked by the native-only focus gate",
    appMenu.includes("if (isNative && !focused) return;") && !appMenu.includes("if (!isNative || !focused) return;"),
  );
  check(
    "L226 control: installMenuBar still routes !isNative to the fallback bar",
    native.includes("if (!isNative) {\n    installFallbackMenuBar(menus, windowItems, helpItems);"),
  );
}

console.log(`\nplane14/d: ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
