import { createRoot } from "react-dom/client";
import { PreferencesDialog } from "../../src/components/preferences-dialog";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

function SettingsEntryPoints() {
  const { openSelector } = useProjectStore();

  return (
    <>
      <button type="button" onClick={() => openSelector({ kind: "preferences" })}>Preferences</button>
      <button type="button" onClick={() => openSelector({ kind: "preferences", section: "print" })}>Page Setup</button>
      <PreferencesDialog />
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <SettingsEntryPoints />
  </ProjectProvider>,
);
