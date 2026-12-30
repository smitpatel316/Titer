import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp21TotalAnalyticalErrPanel } from "../../src/components/clsi-ep21-total-analytical-err-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp21TotalAnalyticalErrPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
