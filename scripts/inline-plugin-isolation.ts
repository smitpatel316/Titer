// Build-time inliner for the Plugin Isolation frame (seq 598).
//
// macOS WebKit blocks the frame's EXTERNAL bootstrap: the iframe is
// sandboxed (`allow-scripts`, no `allow-same-origin`), so it has an
// opaque origin, and `script-src 'self'` never matches
// `tauri://localhost/plugin-isolation.js` — the JS is never requested
// and the frame emits no ready. An INLINE bootstrap is authorized
// instead: Tauri codegen (tauri-codegen `inject_script_hashes`) hashes
// every non-empty inline `<script>` of each HTML asset and the runtime
// (`manager::set_csp`) adds that `'sha256-…'` to the asset's CSP, so
// the exact bytes are allowed without widening the CSP.
//
// This module inlines the bootstrap — `public/plugin-isolation.js`, the
// single source of truth — into the frame HTML at build time (the Vite
// plugin in vite.config.ts calls it in `writeBundle`; dev is unaffected,
// `devCsp` is null and the external script loads fine there). The
// replacement is byte-exact: `<script>` + the JS bytes + `</script>`,
// no added whitespace, so the hash Tauri injects is exactly
// SHA-256 of the JS file — currently
// `u0vAPhjt5YvsH4cE/tC9o/4xiy3GtVipsKx451L2NcU=` (recompute with
// sha256Base64 whenever the file changes; an earlier digest recorded
// here went stale when the file changed after its macOS probe).
//
// The inliner FAILS the build rather than silently shipping the old
// frame: a missing marker, a second script tag, a `</script>` inside
// the JS (which would break out of the inline block), or a lone CR byte
// (browsers normalize line endings when hashing — the JS must be LF)
// all throw. CRLF input is NOT an error: Windows checkouts hand the
// build CRLF bytes, so CRLF pairs are normalized to LF first and only
// a stray CR (not part of a CRLF pair) still fails the build.
//
// The digest below is SHA-256 of public/plugin-isolation.js as it
// stands now — recompute it (sha256Base64) whenever that file changes;
// Tauri hashes the shipped bytes at build time, so a stale value here
// proves nothing about the release, it only documents the bytes the
// last verification covered.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

/** The exact script tag the source template carries (dev path: external file). */
export const PLUGIN_ISOLATION_SCRIPT_TAG = '<script src="./plugin-isolation.js"></script>';

/** SHA-256 of exact bytes, base64 — the form Tauri codegen puts in the CSP. */
export function sha256Base64(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("base64");
}

/**
 * Inline the bootstrap JS into the frame HTML, byte for byte. The
 * result holds exactly one inline `<script>` whose text is the JS
 * bytes, and no external script tag.
 */
export function inlinePluginIsolation(html: string, js: string): string {
  const markers = html.split(PLUGIN_ISOLATION_SCRIPT_TAG).length - 1;
  if (markers !== 1) {
    throw new Error(
      `plugin-isolation.html must carry exactly one ${PLUGIN_ISOLATION_SCRIPT_TAG} marker (found ${markers})`,
    );
  }
  // Normalize CRLF→LF BEFORE the LF check: a Windows checkout hands the
  // build CRLF bytes, and the inlined script must be the LF bytes the
  // hash is bound to. Only a lone CR (not part of a CRLF pair) still
  // fails below — normalization must not silently swallow stray CRs.
  const lfJs = js.replace(/\r\n/g, "\n");
  if (/<\/script/i.test(lfJs)) {
    throw new Error("plugin-isolation.js must not contain </script — it would break out of the inline block");
  }
  if (/\r/.test(lfJs)) {
    throw new Error("plugin-isolation.js must be LF-only — browsers normalize CR when hashing inline scripts");
  }
  const inlined = html.replace(PLUGIN_ISOLATION_SCRIPT_TAG, `<script>${lfJs}</script>`);
  if (/<script[^>]*\bsrc=/i.test(inlined)) {
    throw new Error("inlined plugin-isolation.html must not load an external script");
  }
  return inlined;
}

// CLI: node scripts/inline-plugin-isolation.ts <html-in> <js-in> [html-out]
// Reads the template + JS, writes the inlined HTML (stdout when no out path).
if (process.argv[1]?.endsWith("inline-plugin-isolation.ts")) {
  const [htmlPath, jsPath, outPath] = process.argv.slice(2);
  if (!htmlPath || !jsPath) {
    console.error("usage: node scripts/inline-plugin-isolation.ts <html-in> <js-in> [html-out]");
    process.exit(2);
  }
  const inlined = inlinePluginIsolation(readFileSync(htmlPath, "utf8"), readFileSync(jsPath, "utf8"));
  if (outPath) writeFileSync(outPath, inlined);
  else process.stdout.write(inlined);
}
