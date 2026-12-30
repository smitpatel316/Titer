import { useState } from "react"; import { createRoot } from "react-dom/client"; import { PettittChangePointRankPanel } from "../../src/components/pettitt-change-point-rank-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><PettittChangePointRankPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
