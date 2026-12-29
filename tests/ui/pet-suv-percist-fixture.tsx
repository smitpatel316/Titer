import { useState } from "react"; import { createRoot } from "react-dom/client"; import { PetSuvPercistDialog } from "../../src/components/pet-suv-percist-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><PetSuvPercistDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
