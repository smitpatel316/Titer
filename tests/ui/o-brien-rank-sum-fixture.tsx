import { useState } from "react"; import { createRoot } from "react-dom/client"; import { OBrienRankSumPanel } from "../../src/components/o-brien-rank-sum-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><OBrienRankSumPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
