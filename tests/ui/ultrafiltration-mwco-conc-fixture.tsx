import { useState } from "react"; import { createRoot } from "react-dom/client"; import { UltrafiltrationMwcoConcDialog } from "../../src/components/ultrafiltration-mwco-conc-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><UltrafiltrationMwcoConcDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
