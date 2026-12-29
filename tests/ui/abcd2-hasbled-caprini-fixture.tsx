import { useState } from "react"; import { createRoot } from "react-dom/client"; import { Abcd2HasBledCapriniDialog } from "../../src/components/abcd2-hasbled-caprini-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><Abcd2HasBledCapriniDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
