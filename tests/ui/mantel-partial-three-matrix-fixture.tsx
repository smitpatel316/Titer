import { useState } from "react"; import { createRoot } from "react-dom/client"; import { MantelPartialThreeMatrixPanel } from "../../src/components/mantel-partial-three-matrix-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><MantelPartialThreeMatrixPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
