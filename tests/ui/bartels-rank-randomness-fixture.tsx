import { useState } from "react"; import { createRoot } from "react-dom/client"; import { BartelsRankRandomnessPanel } from "../../src/components/bartels-rank-randomness-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><BartelsRankRandomnessPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
