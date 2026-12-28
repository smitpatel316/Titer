import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ShewhartPUChartPanel } from "../../src/components/shewhart-p-u-chart-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <ShewhartPUChartPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
