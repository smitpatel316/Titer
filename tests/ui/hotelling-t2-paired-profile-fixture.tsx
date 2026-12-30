import { useState } from "react"; import { createRoot } from "react-dom/client"; import { HotellingT2PairedProfilePanel } from "../../src/components/hotelling-t2-paired-profile-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><HotellingT2PairedProfilePanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
