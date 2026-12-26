import { createRoot } from "react-dom/client";
import { BootstrapCiPanel } from "../../src/components/bootstrap-ci-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <BootstrapCiPanel />
  </main>,
);
