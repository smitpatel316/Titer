import { useState } from "react"; import { createRoot } from "react-dom/client"; import { AbbeVonNeumannRatioPanel } from "../../src/components/abbe-von-neumann-ratio-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><AbbeVonNeumannRatioPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
