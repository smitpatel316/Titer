// Plane24 Lane C fixture (Low#64 behavioural half): mounts the REAL
// production `PluginIsolationWebview` component (src/plugins/isolation-view.tsx)
// with a real session from `launchPluginWebview` (src/plugins/isolation.ts),
// so the iframe, the bundled frame script (public/plugin-isolation.html),
// the host `message` listener's source check, and `interceptPluginCall`
// all execute production code. The only test double is the host handler:
// it records every call that survives the guard, so the spec can prove
// (1) a stranger-source postMessage never reaches it and (2) the own
// frame's init executes the entry exactly once. Synthetic data only.
import * as React from "react";
import { createRoot } from "react-dom/client";
import { PluginIsolationWebview } from "../../src/plugins/isolation-view";
import {
  launchPluginWebview,
  type PluginHostHandler,
} from "../../src/plugins/isolation";
import type { PluginRecord } from "../../src/plugins/loader";
import "../../src/styles.css";

const PLUGIN_ID = "plane24-probe";

// The synthetic plugin entry: one granted call, made from inside the
// sandboxed frame through the real `window.titer` bridge the frame
// script builds from the init catalogue.
const ENTRY_SOURCE = `window.titer.readTable({ from: "entry" });`;

const record: PluginRecord = {
  manifest: {
    id: PLUGIN_ID,
    name: "Plane24 Probe",
    version: "0.0.1",
    apiVersion: "1",
    author: "plane24-lane-c",
    license: "MIT",
    permissions: ["read-table"],
    entry: "index.js",
  },
  analyses: [],
  status: "enabled",
  installedAt: "2026-12-17T00:00:00.000Z",
  grantedPermissions: ["read-table"],
  source: { kind: "folder", name: "plane24-probe" },
};

type RecordedCall = { command: string; args: unknown };

function Fixture() {
  const [calls, setCalls] = React.useState<RecordedCall[]>([]);
  const launched = React.useMemo(
    () => launchPluginWebview(record, { source: ENTRY_SOURCE, isEnabled: () => true }),
    [],
  );
  const host = React.useCallback<PluginHostHandler>(async (command, args) => {
    setCalls((prev) => [...prev, { command, args }]);
    return { ok: true };
  }, []);
  if ("error" in launched) {
    return <p role="alert">launch failed: {launched.error}</p>;
  }
  return (
    <>
      <output hidden data-testid="plane24-host-calls">
        {JSON.stringify(calls)}
      </output>
      <div style={{ height: 300 }}>
        <PluginIsolationWebview session={launched.session} host={host} />
      </div>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
