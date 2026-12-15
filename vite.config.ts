import { cpSync, createReadStream, existsSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { extname, resolve, sep } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { inlinePluginIsolation } from "./scripts/inline-plugin-isolation.ts";

// WebR loads its R runtime (WASM + worker + virtual filesystem) at run time
// from a base URL. Serve those files at /webr/ in dev and copy them into the
// build; the rest of the package (REPL, tests, source maps) is left out.
// The vendored R package repo (plan 00) rides along the same way at
// /webr-repo/: scripts/build-webr-repo.sh builds it; a build without it
// still works, but package installs fall back to the CDN.
//
// Size (CC-m9, measured 2026-11-16): 57.0 MB / 45 packages (11 pinned +
// 34 transitive hard deps) — the whole repo ships in the DMG, so the
// manifest is the budget and tests/packages.ts pins the count and the
// total bytes. Largest install batch is mixed-effects (lme4+lmerTest) at
// 34.2 MB of .tgz, 50.0 MB once extracted into the engine's in-memory FS.
// in-memory FS (webr.ts `ensurePackages`) — bounded by this closure, and
// cleared on engine restart (`resetR`). Six pinned packages have no
// runtime caller (pROC, multcomp, mvtnorm, outliers, deming, MethComp —
// their analyses went inline); ~16 MB of the repo. Kept deliberately:
// they are the reference implementations the parity values were verified
// against, and tests/packages.ts pins their install path.
const WEBR_DIST = resolve("node_modules/webr/dist");
const WEBR_RUNTIME = ["R.js", "R.wasm", "libRblas.so", "libRlapack.so", "webr-worker.js", "vfs"];
const WEBR_REPO = resolve("webr-repo");
const MIME: Record<string, string> = {
  ".js": "text/javascript",
  ".wasm": "application/wasm",
  ".tgz": "application/gzip",
  ".gz": "application/gzip",
};

function webrRuntime(): Plugin {
  return {
    name: "webr-runtime",
    // Served as-is: Vite must not transform the worker script.
    configureServer(server) {
      server.middlewares.use("/webr", (req, res, next) => {
        const path = decodeURIComponent(req.url!.split("?")[0]);
        const file = resolve(WEBR_DIST, `.${path}`);
        if (!file.startsWith(WEBR_DIST + sep) || !statSync(file, { throwIfNoEntry: false })?.isFile()) return next();
        res.setHeader("Content-Type", MIME[extname(file)] ?? "application/octet-stream");
        createReadStream(file).pipe(res);
      });
      server.middlewares.use("/webr-repo", (req, res, next) => {
        const file = resolve(WEBR_REPO, `.${decodeURIComponent(req.url!.split("?")[0])}`);
        if (!file.startsWith(WEBR_REPO + sep) || !statSync(file, { throwIfNoEntry: false })?.isFile()) return next();
        res.setHeader("Content-Type", MIME[extname(file)] ?? "application/octet-stream");
        createReadStream(file).pipe(res);
      });
    },
    writeBundle({ dir }) {
      for (const f of WEBR_RUNTIME) cpSync(resolve(WEBR_DIST, f), resolve(dir!, "webr", f), { recursive: true });
      if (existsSync(WEBR_REPO)) cpSync(WEBR_REPO, resolve(dir!, "webr-repo"), { recursive: true });
      else
        console.warn(
          "[webr] webr-repo/ not found — run scripts/build-webr-repo.sh before building; package installs will fall back to the CDN.",
        );
    },
  };
}

// The Plugin Isolation frame (seq 598): macOS WebKit blocks the frame's
// external bootstrap — the iframe is sandboxed (allow-scripts, no
// allow-same-origin), so it has an opaque origin and script-src 'self'
// never matches tauri://localhost/plugin-isolation.js — while an inline
// bootstrap is authorized by the SHA-256 hash Tauri codegen adds to the
// frame asset's CSP. Inline the bootstrap into dist/plugin-isolation.html
// at build time, from the same public/plugin-isolation.js source the dev
// server serves: one source of truth, no hand-copied duplicate. Dev is
// unaffected (devCsp is null, the external script loads fine). The
// external file is deleted from dist so no stale copy can load instead.
function pluginIsolationInline(): Plugin {
  return {
    name: "plugin-isolation-inline",
    writeBundle({ dir }) {
      const htmlPath = resolve(dir!, "plugin-isolation.html");
      const jsPath = resolve(dir!, "plugin-isolation.js");
      const inlined = inlinePluginIsolation(readFileSync(htmlPath, "utf8"), readFileSync(jsPath, "utf8"));
      writeFileSync(htmlPath, inlined);
      rmSync(jsPath);
    },
  };
}

export default defineConfig({
  plugins: [react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss(), webrRuntime(), pluginIsolationInline()],
  clearScreen: false,
  // The native side is rebuilt by Tauri; its build output must not reload the page.
  // Project files are runtime state, not frontend source: opening one inside
  // the checkout (the E2E cold-start fixture) autosaves it in place, and
  // Tailwind's content scan otherwise answers that change with a full-reload
  // that discards the just-opened project (q77). The disposable E2E
  // profile/out dirs are runtime state for the same reason.
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**", "**/*.hlx", "**/*.pzt", "**/e2e-home-*/**", "**/e2e-out-*/**"] },
  },
  build: {
    // The oldest WebKit Helix meets: macOS 13.3's (`minimumSystemVersion` in tauri.conf.json).
    target: "safari16.4",
    chunkSizeWarningLimit: 5000,
    // The app's pages: project windows, and the hidden window running R (engine.ts).
    rolldownOptions: { input: ["index.html", "engine.html"] },
  },
});
