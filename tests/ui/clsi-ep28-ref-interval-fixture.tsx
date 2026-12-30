import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp28RefIntervalPanel } from "../../src/components/clsi-ep28-ref-interval-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp28RefIntervalPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
