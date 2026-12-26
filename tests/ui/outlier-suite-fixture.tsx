import { createRoot } from "react-dom/client";
import { OutlierSuitePanel } from "../../src/components/outlier-suite-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <OutlierSuitePanel initialValues={[10, 10.2, 9.8, 10.1, 9.9, 50]} />
  </main>,
);
