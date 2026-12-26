import { createRoot } from "react-dom/client";
import { EffectSizePanel } from "../../src/components/effect-size-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <EffectSizePanel />
  </main>,
);
