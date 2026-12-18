import { setTauriInvokeHandler } from "./tauri-internals-mock";
import { createRoot } from "react-dom/client";
import { useState } from "react";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import { launchPluginWebview } from "../../src/plugins/isolation";
import { PluginIsolationWebview } from "../../src/plugins/isolation-view";
import { usePluginHostRouter } from "../../src/plugins/plugin-host-view";
import type { PluginRecord } from "../../src/plugins/loader";

const record: PluginRecord = {
  manifest: { id: "test.csv", name: "CSV test", version: "1.0.0", apiVersion: "3.0", author: "Test", license: "MIT",
    permissions: ["import-data", "read-table"], networkHosts: ["https://test.invalid"], entry: "index.js" },
  status: "enabled", grantedPermissions: ["import-data", "read-table"], analyses: [], installedAt: new Date().toISOString(),
  source: { kind: "zip", name: "test.zip" },
};
const launched = launchPluginWebview(record, { source: "document.body.textContent = 'Ready';", isEnabled: () => true });
if ("error" in launched) throw new Error(launched.error);
const session = launched.session;
type Prompt = { message: string; title?: string; finish: (answer: string) => void };
let prompt: (value: Prompt | null) => void;
setTauriInvokeHandler((command, args) => {
  if (command === "plugin:dialog|message") return new Promise<string>(resolve => {
    prompt({ message: (args as { message: string }).message, title: (args as { title?: string; options?: { title?: string } }).title ?? (args as { options?: { title?: string } }).options?.title, finish(answer) { prompt(null); resolve(answer); } });
  });
  return Promise.resolve(undefined);
});

function Fixture() {
  const [pending, setPending] = useState<Prompt | null>(null);
  prompt = setPending;
  const store = useProjectStore();
  const host = usePluginHostRouter(record.manifest);
  const linked = Object.values(store.nodes).filter(node => node.releaseSource);
  return <>
    <button onClick={() => store.openTab()}>New tab</button>
    <button onClick={() => store.createTableWithData("column", {
      columns: ["Title", "value"], rowTitleHeader: "well", rows: [["A1", "2.123"]],
    }, "Selected plate")}>Create plate</button>
    <output>{linked.length} linked tables</output>
    {pending && <div role="dialog"><h2>{pending.title}</h2>{pending.message}
      <button onClick={() => pending.finish("Share")}>Share</button>
      <button onClick={() => pending.finish("Import")}>Import</button>
      <button onClick={() => pending.finish("Cancel")}>Cancel</button>
    </div>}
    {host && <PluginIsolationWebview session={session} host={host} />}
  </>;
}
createRoot(document.getElementById("root")!).render(<ProjectProvider><Fixture /></ProjectProvider>);
