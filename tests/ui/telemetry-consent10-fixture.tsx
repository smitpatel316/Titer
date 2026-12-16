// Telemetry consent fixture (Round 10 Lane D): mounts the real consent
// panel (Preferences ▸ Privacy surface) and the real first-run ask dialog
// so the spec can drive both by keyboard/pointer against the real
// localStorage consent store. The Tauri mock goes first (see
// forms-settings-fixture.tsx): the panel's module graph touches the
// native bridge at import time.
import "./tauri-internals-mock";
import { createRoot } from "react-dom/client";
import { TelemetryConsentDialog } from "../../src/components/telemetry-consent-dialog";
import { TelemetryConsentPanel } from "../../src/components/telemetry-consent-panel";
import "../../src/styles.css";

function Fixture() {
  return (
    <main style={{ padding: "1rem", maxWidth: "40rem" }}>
      <h1>Privacy</h1>
      <TelemetryConsentPanel />
      <TelemetryConsentDialog />
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
