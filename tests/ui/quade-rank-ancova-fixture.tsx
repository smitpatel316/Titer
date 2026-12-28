import { useState } from "react"; import { createRoot } from "react-dom/client"; import { QuadeRankAncovaPanel } from "../../src/components/quade-rank-ancova-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><QuadeRankAncovaPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
