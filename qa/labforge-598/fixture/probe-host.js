// Probe host driver (Low#2): the recorded host side for probe.swift.
// Fetches the LabForge entry source and delivers it to the sandboxed
// frame exactly as isolation-view.tsx does: one titer-plugin-init on
// iframe load and again in answer to titer-plugin-ready (the frame
// ignores an identical duplicate). Commands are empty: the probe only
// proves the frame boots under CSP and mounts the entry — host.js
// renders its panel before any bridge call, and the probe observer
// completes on the #labforge-plugin mount.
(function () {
  var frame = document.getElementById("plugin");
  var sourcePromise = fetch("./host.js").then(function (r) {
    return r.text();
  });
  function postInit() {
    sourcePromise.then(function (source) {
      frame.contentWindow.postMessage(
        { type: "titer-plugin-init", pluginId: "labforge.probe", source: source, commands: [] },
        "*",
      );
    });
  }
  frame.addEventListener("load", postInit);
  window.addEventListener("message", function (event) {
    if (event.source !== frame.contentWindow) return;
    var data = event.data || {};
    if (data.type === "titer-plugin-ready") postInit();
  });
})();
