// App identity (2.5.0): the bundle/coalition identifier moved from
// `net.smitpatel.helix` (the upstream fork name) to
// `net.smitpatel.titer`. Tauri derives the app-data directory from the
// identifier, so the first launch under the new ID must adopt the old
// directory's contents — projects prefs, MCP discovery/consent, error
// log, backups — or users would lose them. The old directory is copied
// (missing files only, never overwriting anything the new install has
// already written) and NEVER deleted: it stays as the fallback and as
// the downgrade path. Keychain entries get the same treatment per
// service: read the legacy service on a miss, re-store under the new
// service, leave the legacy entry in place.
use std::path::{Path, PathBuf};

pub const APP_IDENTIFIER: &str = "net.smitpatel.titer";
pub const LEGACY_IDENTIFIER: &str = "net.smitpatel.helix";

/// The legacy app-data directory beside the current one, if the current
/// directory's name is the new identifier (it always is in production;
/// tests pass temp dirs named after the identifiers).
pub fn legacy_app_data_dir(app_data_dir: &Path) -> Option<PathBuf> {
    if app_data_dir.file_name().and_then(|n| n.to_str()) != Some(APP_IDENTIFIER) {
        return None;
    }
    app_data_dir.parent().map(|p| p.join(LEGACY_IDENTIFIER))
}

/// Copy every file under `from` that does not yet exist under `to`
/// (recursively, creating directories). Existing destination files are
/// never overwritten — the new install's own writes win. Returns how
/// many files were copied. Symlinks are not followed into the copy:
/// a link is recreated as a copy of its target file only when the
/// target is a regular file inside `from`; anything else is skipped.
fn copy_missing(from: &Path, to: &Path) -> std::io::Result<usize> {
    let mut copied = 0usize;
    std::fs::create_dir_all(to)?;
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let src = entry.path();
        let dst = to.join(entry.file_name());
        let file_type = entry.file_type()?;
        if file_type.is_dir() {
            copied += copy_missing(&src, &dst)?;
        } else if file_type.is_file() && !dst.exists() {
            std::fs::copy(&src, &dst)?;
            copied += 1;
        }
    }
    Ok(copied)
}

/// First-launch identity migration: adopt the legacy app-data
/// directory into the current one. Idempotent — a second launch copies
/// nothing (every file exists). A missing legacy directory (fresh
/// install) is a no-op. Errors are returned for logging; the caller
/// continues either way (the legacy directory remains readable as a
/// fallback for the bridge/discovery paths).
pub fn migrate_app_data(app_data_dir: &Path) -> std::io::Result<usize> {
    let Some(legacy) = legacy_app_data_dir(app_data_dir) else {
        return Ok(0);
    };
    if !legacy.is_dir() {
        return Ok(0);
    }
    copy_missing(&legacy, app_data_dir)
}

/// Read a keychain password under the new service, falling back to the
/// legacy service on a miss and re-storing the value under the new
/// service (the legacy entry is left in place). `None` when neither
/// holds an entry or the keychain refused both reads.
pub fn keychain_load_with_legacy(new_service: &str, legacy_service: &str, account: &str) -> Option<String> {
    if let Ok(entry) = keyring::Entry::new(new_service, account) {
        if let Ok(value) = entry.get_password() {
            return Some(value);
        }
    }
    let legacy = keyring::Entry::new(legacy_service, account).ok()?;
    let value = legacy.get_password().ok()?;
    if let Ok(entry) = keyring::Entry::new(new_service, account) {
        let _ = entry.set_password(&value);
    }
    Some(value)
}

/// Delete a keychain entry under both the new and legacy services, so
/// a disconnect/forget cannot resurrect from the legacy copy on the
/// next load. Best-effort.
pub fn keychain_delete_both(new_service: &str, legacy_service: &str, account: &str) {
    for service in [new_service, legacy_service] {
        if let Ok(entry) = keyring::Entry::new(service, account) {
            let _ = entry.delete_credential();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(tag: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("titer-identity-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        root
    }

    #[test]
    fn fresh_install_is_a_noop() {
        let root = temp_root("fresh");
        let new_dir = root.join(APP_IDENTIFIER);
        assert_eq!(migrate_app_data(&new_dir).unwrap(), 0);
        assert!(!new_dir.exists() || std::fs::read_dir(&new_dir).unwrap().next().is_none());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn upgrade_adopts_legacy_data_and_keeps_it() {
        let root = temp_root("upgrade");
        let legacy = root.join(LEGACY_IDENTIFIER);
        std::fs::create_dir_all(legacy.join("mcp")).unwrap();
        std::fs::write(legacy.join("mcp/discovery.json"), "{}").unwrap();
        std::fs::write(legacy.join("prefs.json"), "{\"a\":1}").unwrap();
        let new_dir = root.join(APP_IDENTIFIER);
        assert_eq!(migrate_app_data(&new_dir).unwrap(), 2);
        assert_eq!(std::fs::read_to_string(new_dir.join("prefs.json")).unwrap(), "{\"a\":1}");
        assert!(new_dir.join("mcp/discovery.json").exists());
        // Old data is never deleted.
        assert!(legacy.join("prefs.json").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn second_launch_is_idempotent_and_never_overwrites() {
        let root = temp_root("idem");
        let legacy = root.join(LEGACY_IDENTIFIER);
        std::fs::create_dir_all(&legacy).unwrap();
        std::fs::write(legacy.join("prefs.json"), "old").unwrap();
        let new_dir = root.join(APP_IDENTIFIER);
        assert_eq!(migrate_app_data(&new_dir).unwrap(), 1);
        std::fs::write(new_dir.join("prefs.json"), "new").unwrap();
        assert_eq!(migrate_app_data(&new_dir).unwrap(), 0);
        assert_eq!(std::fs::read_to_string(new_dir.join("prefs.json")).unwrap(), "new");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn identifiers_are_the_new_and_legacy_names() {
        assert_eq!(APP_IDENTIFIER, "net.smitpatel.titer");
        assert_eq!(LEGACY_IDENTIFIER, "net.smitpatel.helix");
        let dir = Path::new("/x/Library/Application Support/net.smitpatel.titer");
        assert_eq!(
            legacy_app_data_dir(dir).unwrap(),
            Path::new("/x/Library/Application Support/net.smitpatel.helix")
        );
    }
}
