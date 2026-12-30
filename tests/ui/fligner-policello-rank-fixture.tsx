import { useState } from "react"; import { createRoot } from "react-dom/client"; import { FlignerPolicelloRankPanel } from "../../src/components/fligner-policello-rank-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><FlignerPolicelloRankPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
