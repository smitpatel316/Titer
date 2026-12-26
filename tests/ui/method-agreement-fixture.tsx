import { createRoot } from "react-dom/client";
import { MethodAgreementPanel } from "../../src/components/method-agreement-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <MethodAgreementPanel
      initialReference={[10, 20, 30, 40, 50]}
      initialCandidate={[10, 20, 30, 40, 50]}
    />
  </main>,
);
