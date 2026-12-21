import { useState } from "react";
import { createRoot } from "react-dom/client";
import { KeyboardShortcutsDialog } from "../../src/components/keyboard-shortcuts-dialog";
import "../../src/styles.css";

function Fixture() {
  const [open, setOpen] = useState(true);
  return (
    <main className="p-6">
      <button type="button" onClick={() => setOpen(true)}>
        Open shortcuts
      </button>
      <div data-testid="dialog-state">{open ? "open" : "closed"}</div>
      <KeyboardShortcutsDialog open={open} onClose={() => setOpen(false)} mac />
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
