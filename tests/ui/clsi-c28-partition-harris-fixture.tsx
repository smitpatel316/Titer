import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiC28PartitionHarrisPanel } from "../../src/components/clsi-c28-partition-harris-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiC28PartitionHarrisPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
