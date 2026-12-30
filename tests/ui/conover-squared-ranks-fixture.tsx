import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ConoverSquaredRanksPanel } from "../../src/components/conover-squared-ranks-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ConoverSquaredRanksPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
