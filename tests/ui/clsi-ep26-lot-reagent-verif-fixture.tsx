import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp26LotReagentVerifPanel } from "../../src/components/clsi-ep26-lot-reagent-verif-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp26LotReagentVerifPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
