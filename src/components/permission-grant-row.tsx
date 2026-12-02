// One permission row in the Marketplace review step (2.0.17, L2).
//
// The review step used to label each permission with its raw id
// ("read-table"). The registry already carries a human-readable line
// for every id (PERMISSION_DESCRIPTIONS in src/plugins/manifest.ts),
// so the row shows that label first and keeps the raw id only as
// small muted detail underneath — the id is still visible for anyone
// matching it against a manifest, but it is never the label itself.
// Labels only: granting still works on the raw ids, unchanged.

import { Checkbox } from "../ui/controls";
import { PERMISSION_DESCRIPTIONS, type PluginPermission } from "../plugins/manifest";

export function PermissionGrantRow({
  permission,
  granted,
  onToggle,
}: {
  permission: PluginPermission;
  granted: boolean;
  onToggle: (permission: PluginPermission) => void;
}) {
  return (
    <label className="flex items-start gap-2 text-regular text-primary">
      <Checkbox checked={granted} onChange={() => onToggle(permission)} />
      <span className="flex flex-col">
        <span>{PERMISSION_DESCRIPTIONS[permission]}</span>
        <span className="text-small text-secondary">{permission}</span>
      </span>
    </label>
  );
}
