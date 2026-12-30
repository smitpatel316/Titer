import { useState } from "react"; import { createRoot } from "react-dom/client"; import { SpearmanFootruleRankPanel } from "../../src/components/spearman-footrule-rank-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><SpearmanFootruleRankPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
