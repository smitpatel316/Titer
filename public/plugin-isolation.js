// Plugin Isolation frame script — marketplace M5 (seq 437), R2 rework (seq 475),
// inline bootstrap (seq 598).
//
// The bootstrap source for public/plugin-isolation.html. The Vite plugin
// `pluginIsolationInline` (vite.config.ts) inlines this file into the
// frame HTML at build time, byte for byte — the released frame holds no
// external script, and the inline bytes are authorized by the SHA-256
// hash Tauri codegen adds to the frame asset's CSP (see the HTML file's
// comment). In dev the file is served as-is (devCsp is null).
//
// A failed entry is reported, not swallowed: if the delivered source
// throws, the frame posts `titer-plugin-error` with the (truncated)
// error message so the host can show a visible error + Retry instead
// of a blank panel. A missing ready is the host's timeout (see
// isolation-view.tsx) — this script posts `titer-plugin-ready` on load
// and never otherwise stays silent about its own failure.
//
// Protocol with the host (src/plugins/isolation-view.tsx):
//   frame -> host  { type: "titer-plugin-ready" }            on script load
//   host  -> frame { type: "titer-plugin-init", pluginId, source, commands }
//   frame -> host  { type: "titer-plugin-call", pluginId, command, args, id }
//   host  -> frame { type: "titer-plugin-result", pluginId, id, ok, result, error, errorKind }
//     errorKind is "capability-denied" when the host denied the call
//     (2.0.17 L1) — the rejection below is then named
//     CapabilityDeniedError, so the plugin can tell a denied permission
//     from a down server instead of taking its "could not reach" branch.
//
// The frame only ever talks to its parent (window.parent), and the host
// only ever talks to the frame element's contentWindow — the same trust
// model as the old inline bridge. The plugin's entry source is executed
// with new Function, in global scope: it can see window.titer (built from
// the init catalogue) but cannot reach this script's locals (pending,
// pluginId). An empty source (analysis-only plugins ship no entry file)
// is a no-op.
//
// A duplicate init is ignored — the host posts init both on the iframe's
// load event and in answer to titer-plugin-ready, so whichever lands
// first wins and the second is a no-op. But a CHANGED init is NOT
// ignored (BUG-REPORT #11 remainder): when the host replaces the session
// for the same pluginId with a new entry source, the frame rebuilds
// window.titer and executes the new source. (The host also remounts the
// iframe on a session replacement via pluginWebviewFrameKey, so a
// changed init normally arrives in a fresh frame; re-init here is the
// backstop for a source change that arrives without a remount, and it
// can never double-execute an unchanged source.)
(function () {
  var pluginId = null;
  var initialized = false;
  var lastInitKey = null;
  var nextId = 0;
  var pending = {};

  function initKey(data) {
    var commands = Array.isArray(data.commands) ? data.commands.join(",") : "";
    return data.pluginId + "\n" + (data.source || "") + "\n" + commands;
  }

  function call(command, args) {
    return new Promise(function (resolve, reject) {
      var id = ++nextId;
      pending[id] = { resolve: resolve, reject: reject };
      window.parent.postMessage(
        { type: "titer-plugin-call", pluginId: pluginId, command: command, args: args || null, id: id },
        "*",
      );
    });
  }

  function init(data) {
    var key = initKey(data);
    // Identical re-delivery (load + ready both post init): a no-op, so
    // the entry source never executes twice for one session.
    if (initialized && key === lastInitKey) return;
    // A new plugin taking over this frame: in-flight calls from the old
    // plugin must never resolve into the new one.
    if (initialized && data.pluginId !== pluginId) {
      for (var id in pending) {
        if (Object.prototype.hasOwnProperty.call(pending, id)) {
          pending[id].reject(new Error("Plugin re-initialised."));
        }
      }
      pending = {};
    }
    initialized = true;
    lastInitKey = key;
    pluginId = data.pluginId;
    var titer = { call: call };
    var commands = Array.isArray(data.commands) ? data.commands : [];
    for (var i = 0; i < commands.length; i++) {
      (function (command) {
        // Method name is the command without its "titer." prefix.
        var name = command.slice("titer.".length);
        // Never let a catalogue entry become a prototype mutation.
        if (name === "__proto__" || name === "constructor" || name === "prototype") return;
        titer[name] = function (args) {
          return call(command, args);
        };
      })(commands[i]);
    }
    window.titer = titer;
    // Runs in global scope: the entry sees window.titer and nothing of
    // this closure. 'unsafe-eval' in the release CSP allows new Function.
    // A throwing entry is reported to the host (truncated message only —
    // never the entry source) so the panel shows an error + Retry
    // instead of sitting blank; the host remounts the frame to retry.
    try {
      new Function(data.source || "")();
    } catch (err) {
      var message = err && err.message ? String(err.message) : String(err);
      window.parent.postMessage({ type: "titer-plugin-error", pluginId: pluginId, error: message.slice(0, 200) }, "*");
    }
  }

  window.addEventListener("message", function (event) {
    if (event.source !== window.parent) return;
    var data = event.data || {};
    if (data.type === "titer-plugin-init") {
      init(data);
      return;
    }
    if (data.type !== "titer-plugin-result" || data.pluginId !== pluginId) return;
    var p = pending[data.id];
    if (!p) return;
    delete pending[data.id];
    if (data.ok) p.resolve(data.result);
    else {
      var err = new Error(data.error || "Plugin call failed.");
      // A capability denial is never a network failure: the host tags
      // it, so the plugin sees a named denial instead of a bare message
      // it would take for a down server.
      if (data.errorKind === "capability-denied") err.name = "CapabilityDeniedError";
      p.reject(err);
    }
  });

  window.parent.postMessage({ type: "titer-plugin-ready" }, "*");
})();
