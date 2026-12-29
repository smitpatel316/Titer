import { useState } from "react"; import { createRoot } from "react-dom/client"; import { Cha2ds2VascDialog } from "../../src/components/cha2ds2-vasc-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><Cha2ds2VascDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
