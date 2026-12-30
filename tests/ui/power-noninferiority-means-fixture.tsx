import { useState } from "react"; import { createRoot } from "react-dom/client"; import { PowerNoninferiorityMeansPanel } from "../../src/components/power-noninferiority-means-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><PowerNoninferiorityMeansPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
