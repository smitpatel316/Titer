import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp15VerificationPanel } from "../../src/components/clsi-ep15-verification-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp15VerificationPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
