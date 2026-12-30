import { useState } from "react"; import { createRoot } from "react-dom/client"; import { TheophyllinePkInfusionDialog } from "../../src/components/theophylline-pk-infusion-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><TheophyllinePkInfusionDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
