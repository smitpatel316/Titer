import { useState } from "react"; import { createRoot } from "react-dom/client"; import { SteelDwassAllPairsPanel } from "../../src/components/steel-dwass-all-pairs-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><SteelDwassAllPairsPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
