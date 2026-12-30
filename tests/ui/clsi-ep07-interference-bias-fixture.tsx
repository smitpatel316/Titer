import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp07InterferenceBiasPanel } from "../../src/components/clsi-ep07-interference-bias-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp07InterferenceBiasPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
