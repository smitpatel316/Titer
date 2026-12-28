import { useState } from "react"; import { createRoot } from "react-dom/client"; import { MannWhitneyHodgesCiPanel } from "../../src/components/mann-whitney-hodges-ci-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><MannWhitneyHodgesCiPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
