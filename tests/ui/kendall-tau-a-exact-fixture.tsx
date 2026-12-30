import { useState } from "react"; import { createRoot } from "react-dom/client"; import { KendallTauAExactPanel } from "../../src/components/kendall-tau-a-exact-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><KendallTauAExactPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
