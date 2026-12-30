import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp31VerificationPanel } from "../../src/components/clsi-ep31-verification-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp31VerificationPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
