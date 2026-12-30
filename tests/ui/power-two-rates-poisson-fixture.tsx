import { useState } from "react"; import { createRoot } from "react-dom/client"; import { PowerTwoRatesPoissonPanel } from "../../src/components/power-two-rates-poisson-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><PowerTwoRatesPoissonPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
