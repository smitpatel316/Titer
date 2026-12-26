import { createRoot } from "react-dom/client";
import { PassingBablokPanel } from "../../src/components/passing-bablok-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <PassingBablokPanel />
  </main>,
);
