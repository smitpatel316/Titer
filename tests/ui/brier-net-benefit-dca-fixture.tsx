import { useState } from "react"; import { createRoot } from "react-dom/client"; import { BrierNetBenefitDcaPanel } from "../../src/components/brier-net-benefit-dca-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><BrierNetBenefitDcaPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
