(() => {
  const { document } = globalThis;
  const add = (parent, tag, text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  };
  add(document.head, "style", "body{color-scheme:light dark;font:14px/1.5 system-ui;margin:18px;color:CanvasText;background:Canvas;overflow-wrap:anywhere}button{font:inherit;padding:5px 12px}h2{font-size:17px}li{font-variant-numeric:tabular-nums}");
  const refresh = add(document.body, "button", "Inspect selected sample");
  const result = add(document.body, "section", "");
  result.setAttribute("aria-live", "polite");
  refresh.onclick = async () => {
    refresh.disabled = true;
    result.replaceChildren();
    try {
      const { eventCount, channels } = await globalThis.titer.flowSummary({});
      add(result, "h2", eventCount.toLocaleString() + " recorded events · " + channels.length + " channels");
      const names = channels.map(s => s.trim());
      const unique = new Set(names);
      if (!eventCount) add(result, "p", "No events are recorded.");
      if (!names.length || unique.has("")) add(result, "p", "Missing channel labels.");
      if (unique.size < names.length) add(result, "p", "Duplicate channel labels. Check the source file.");
      const list = add(result, "ol", "");
      for (const name of names) add(list, "li", name || "Unnamed");
      add(result, "p", "Metadata only. Inspect again after changing samples.");
    } catch {
      add(result, "p", "Select a flow sample and check the extension’s summary permission.");
    } finally {
      refresh.disabled = false;
    }
  };
  globalThis.addEventListener("message", event => {
    if (event.source === globalThis.parent && event.data?.type === "titer-selection-changed") refresh.click();
  });
  refresh.click();
})();
