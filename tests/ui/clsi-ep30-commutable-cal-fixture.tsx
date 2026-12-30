import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp30CommutableCalPanel } from "../../src/components/clsi-ep30-commutable-cal-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp30CommutableCalPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
