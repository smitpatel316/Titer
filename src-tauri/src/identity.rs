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
use crate::diag::diag_eprintln;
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

/// Marker written into the new app-data directory once a migration
/// walk completes without errors (sweep 131 Med #4): later launches
/// skip the walk entirely instead of re-walking the legacy tree on
/// every startup. A walk that hit per-file errors writes no marker,
/// so the next launch retries the files that failed.
const MIGRATION_DONE_MARKER: &str = ".identity-migration-done";

/// Copy one file atomically (sweep 131 Med #4): copy to a temp file
/// in the destination directory, then rename over the destination.
/// A crash mid-copy leaves only the temp file — never a truncated
/// destination that the missing-only rule would then preserve
/// forever as if it were the migrated file.
fn copy_file_atomic(src: &Path, dst: &Path) -> std::io::Result<()> {
    let dir = dst.parent().unwrap_or_else(|| Path::new("."));
    let tmp = dir.join(format!(".identity-migration-{}-{:?}.tmp", std::process::id(), std::thread::current().id()));
    let result = std::fs::copy(src, &tmp).and_then(|_| std::fs::rename(&tmp, dst));
    if result.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    result
}

/// Whether `dst` already exists, counting a dangling symlink as
/// existing (its presence is a destination the migration must not
/// silently replace).
fn destination_exists(dst: &Path) -> bool {
    std::fs::symlink_metadata(dst).is_ok()
}

/// Copy every file under `from` that does not yet exist under `to`
/// (recursively, creating directories). Existing destination files are
/// never overwritten — the new install's own writes win. Returns how
/// many files were copied.
///
/// Sweep 131 Med #4 hardening:
/// - Each file copies atomically (temp + rename, `copy_file_atomic`).
/// - A per-file error no longer aborts the whole walk: the remaining
///   files still migrate, and the first error is returned at the end
///   (so the caller logs it and no done-marker is written).
/// - Symlinks: a link to a regular file INSIDE `from` is recreated as
///   a copy of its target; a link pointing outside `from`, to a
///   directory, or dangling is skipped (logged), never followed out
///   of the legacy tree.
fn copy_missing(from: &Path, to: &Path) -> std::io::Result<usize> {
    copy_missing_inner(from, to, from)
}

fn copy_missing_inner(from: &Path, to: &Path, root: &Path) -> std::io::Result<usize> {
    let mut copied = 0usize;
    let mut first_error: Option<std::io::Error> = None;
    let note_error = |e: std::io::Error, first: &mut Option<std::io::Error>| {
        if first.is_none() {
            *first = Some(e);
        }
    };
    std::fs::create_dir_all(to)?;
    let entries = std::fs::read_dir(from)?;
    for entry in entries {
        let entry = match entry {
            Ok(entry) => entry,
            Err(e) => {
                note_error(e, &mut first_error);
                continue;
            }
        };
        let src = entry.path();
        let dst = to.join(entry.file_name());
        let file_type = match entry.file_type() {
            Ok(file_type) => file_type,
            Err(e) => {
                note_error(e, &mut first_error);
                continue;
            }
        };
        if file_type.is_dir() {
            if std::fs::symlink_metadata(&dst).map(|m| m.file_type().is_symlink()).unwrap_or(false)
                && !dst.is_dir()
            {
                // A dangling (or file-pointing) symlink where the
                // directory must land (sweep 132): an existing
                // destination the migration never replaces, exactly
                // as in the symlink-src branch — skip it instead of
                // erroring every launch and blocking the done-marker
                // forever on a state retrying cannot change. A
                // symlink TO a directory still walks through it.
                continue;
            }
            match copy_missing_inner(&src, &dst, root) {
                Ok(n) => copied += n,
                Err(e) => note_error(e, &mut first_error),
            }
        } else if file_type.is_symlink() {
            if destination_exists(&dst) {
                continue;
            }
            // Follow only a link whose canonical target is a regular
            // file inside the legacy root.
            let target = std::fs::canonicalize(&src)
                .ok()
                .filter(|t| t.is_file() && std::fs::canonicalize(root).map(|r| t.starts_with(&r)).unwrap_or(false));
            match target {
                Some(target) => match copy_file_atomic(&target, &dst) {
                    Ok(()) => copied += 1,
                    Err(e) => note_error(e, &mut first_error),
                },
                None => {
                    diag_eprintln!(
                        "titer: identity migration skipping symlink {} (target outside the legacy directory or not a file)",
                        src.display()
                    );
                }
            }
        } else if file_type.is_file() {
            if std::fs::symlink_metadata(&dst).map(|m| m.file_type().is_symlink()).unwrap_or(false) {
                // A symlink at the destination — dangling included
                // (sweep 132) — is an existing destination the
                // migration never replaces (the symlink-src branch
                // skips it silently); erroring here failed the walk
                // on every launch and blocked the done-marker
                // forever. A real directory/other non-file below
                // still errors and retries.
                continue;
            }
            if destination_exists(&dst) && !dst.is_file() {
                // A directory (or other non-file) where the file must
                // land: report it, write no marker, retry next launch.
                note_error(
                    std::io::Error::new(std::io::ErrorKind::AlreadyExists, format!("{} exists and is not a file", dst.display())),
                    &mut first_error,
                );
            } else if !destination_exists(&dst) {
                match copy_file_atomic(&src, &dst) {
                    Ok(()) => copied += 1,
                    Err(e) => note_error(e, &mut first_error),
                }
            }
        }
    }
    match first_error {
        Some(e) => Err(e),
        None => Ok(copied),
    }
}

/// First-launch identity migration: adopt the legacy app-data
/// directory into the current one. Idempotent — a second launch copies
/// nothing (every file exists, and the done-marker short-circuits the
/// walk). A missing legacy directory (fresh install) is a no-op and
/// writes no marker, so a legacy directory appearing later still
/// migrates. Errors are returned for logging; the caller continues
/// either way (the legacy directory remains readable as a fallback
/// for the bridge/discovery paths), and no marker is written, so the
/// next launch retries.
pub fn migrate_app_data(app_data_dir: &Path) -> std::io::Result<usize> {
    let Some(legacy) = legacy_app_data_dir(app_data_dir) else {
        return Ok(0);
    };
    if !legacy.is_dir() {
        return Ok(0);
    }
    if app_data_dir.join(MIGRATION_DONE_MARKER).is_file() {
        return Ok(0);
    }
    let copied = copy_missing(&legacy, app_data_dir)?;
    // Best-effort marker: failing to write it only costs a re-walk
    // next launch (which copies nothing), never a failed migration.
    let marker = app_data_dir.join(MIGRATION_DONE_MARKER);
    if let Err(e) = std::fs::write(&marker, b"") {
        diag_eprintln!("titer: identity migration done-marker write failed ({}): {e}", marker.display());
    }
    Ok(copied)
}

/// Whether a failed read of the NEW service may fall back to the
/// legacy service (sweep 131 Med #3): only a genuine miss
/// (`NoEntry`). Any other error — keychain locked, access refused,
/// platform failure — must propagate: falling back would read the
/// stale legacy secret and re-store it over a fresh secret the new
/// service already holds but momentarily refused to return.
fn legacy_fallback_allowed(error: &keyring::Error) -> bool {
    matches!(error, keyring::Error::NoEntry)
}

/// Read a keychain password under the new service, falling back to the
/// legacy service only on a genuine miss (`NoEntry`) and re-storing
/// the value under the new service (the legacy entry is left in
/// place). `Ok(None)` when neither service holds an entry. Every
/// other keychain error propagates as `Err` so callers can tell "no
/// saved secret" from "the keychain refused" — and so a refused read
/// can never overwrite a fresh secret with the legacy one.
pub fn keychain_load_with_legacy(
    new_service: &str,
    legacy_service: &str,
    account: &str,
) -> Result<Option<String>, keyring::Error> {
    let entry = keyring::Entry::new(new_service, account)?;
    match entry.get_password() {
        Ok(value) => return Ok(Some(value)),
        Err(e) if legacy_fallback_allowed(&e) => {}
        Err(e) => return Err(e),
    }
    let legacy = keyring::Entry::new(legacy_service, account)?;
    match legacy.get_password() {
        Ok(value) => {
            // Re-store under the new service; a failed re-store keeps
            // the legacy copy as the fallback for the next load.
            let _ = entry.set_password(&value);
            Ok(Some(value))
        }
        Err(e) if legacy_fallback_allowed(&e) => Ok(None),
        Err(e) => Err(e),
    }
}

/// Fold one service's delete outcome into the first real failure
/// (sweep 133 Med): `NoEntry` is success — the entry is already
/// gone — while every other error (locked keychain, access refused)
/// is kept, so a caller reporting "deleted" can be checked.
fn fold_keychain_delete(
    first_error: Option<keyring::Error>,
    outcome: Result<(), keyring::Error>,
) -> Option<keyring::Error> {
    match outcome {
        Ok(()) | Err(keyring::Error::NoEntry) => first_error,
        Err(e) => first_error.or(Some(e)),
    }
}

/// Delete a keychain entry under both the new and legacy services, so
/// a disconnect/forget cannot resurrect from the legacy copy on the
/// next load. Both services are always attempted; the first real
/// failure (anything but `NoEntry`) propagates (sweep 133 Med: the
/// old best-effort form swallowed a refused delete, so a secure
/// delete could report success while the secret stayed put).
pub fn keychain_delete_both(
    new_service: &str,
    legacy_service: &str,
    account: &str,
) -> Result<(), keyring::Error> {
    let mut first_error = None;
    for service in [new_service, legacy_service] {
        let outcome =
            keyring::Entry::new(service, account).and_then(|entry| entry.delete_credential());
        first_error = fold_keychain_delete(first_error, outcome);
    }
    match first_error {
        Some(e) => Err(e),
        None => Ok(()),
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
    #[test]
    fn done_marker_skips_the_rewalk() {
        let root = temp_root("marker");
        let legacy = root.join(LEGACY_IDENTIFIER);
        std::fs::create_dir_all(&legacy).unwrap();
        std::fs::write(legacy.join("prefs.json"), "old").unwrap();
        let new_dir = root.join(APP_IDENTIFIER);
        assert_eq!(migrate_app_data(&new_dir).unwrap(), 1);
        assert!(new_dir.join(MIGRATION_DONE_MARKER).is_file(), "marker written after a clean walk");
        // A file appearing in the legacy tree after migration is not
        // adopted by a re-walk.
        std::fs::write(legacy.join("late.json"), "late").unwrap();
        assert_eq!(migrate_app_data(&new_dir).unwrap(), 0);
        assert!(!new_dir.join("late.json").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn per_file_error_continues_and_writes_no_marker() {
        let root = temp_root("per-file");
        let legacy = root.join(LEGACY_IDENTIFIER);
        std::fs::create_dir_all(&legacy).unwrap();
        std::fs::write(legacy.join("good.json"), "good").unwrap();
        std::fs::write(legacy.join("blocked.json"), "blocked").unwrap();
        let new_dir = root.join(APP_IDENTIFIER);
        // A directory where blocked.json must land makes its rename fail.
        std::fs::create_dir_all(new_dir.join("blocked.json")).unwrap();
        assert!(migrate_app_data(&new_dir).is_err(), "the failed file is reported");
        assert_eq!(
            std::fs::read_to_string(new_dir.join("good.json")).unwrap(),
            "good",
            "the other file still migrated"
        );
        assert!(!new_dir.join(MIGRATION_DONE_MARKER).exists(), "no marker: next launch retries");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[cfg(unix)]
    #[test]
    fn symlink_inside_legacy_copies_outside_skips() {
        let root = temp_root("symlink");
        let legacy = root.join(LEGACY_IDENTIFIER);
        std::fs::create_dir_all(&legacy).unwrap();
        std::fs::write(legacy.join("real.json"), "real").unwrap();
        std::os::unix::fs::symlink(legacy.join("real.json"), legacy.join("link.json")).unwrap();
        let outside = root.join("outside.json");
        std::fs::write(&outside, "outside").unwrap();
        std::os::unix::fs::symlink(&outside, legacy.join("escape.json")).unwrap();
        let new_dir = root.join(APP_IDENTIFIER);
        migrate_app_data(&new_dir).unwrap();
        assert_eq!(std::fs::read_to_string(new_dir.join("link.json")).unwrap(), "real");
        assert!(!new_dir.join("escape.json").exists(), "outside symlink must not be followed");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[cfg(unix)]
    #[test]
    fn dangling_symlink_destination_is_skipped_and_marker_written() {
        // Sweep 132 Low: a dangling symlink at the destination made
        // the regular-file branch error on every launch — marker
        // never written, legacy tree re-walked forever — for a
        // destination the migration had already decided never to
        // replace. It is skipped silently (symlink untouched, other
        // files migrate, marker written); a real directory at the
        // destination still errors with no marker (pinned above).
        let root = temp_root("dangling-dst");
        let legacy = root.join(LEGACY_IDENTIFIER);
        std::fs::create_dir_all(legacy.join("mcp")).unwrap();
        std::fs::write(legacy.join("prefs.json"), "old").unwrap();
        std::fs::write(legacy.join("mcp/discovery.json"), "{}").unwrap();
        std::fs::write(legacy.join("good.json"), "good").unwrap();
        let new_dir = root.join(APP_IDENTIFIER);
        std::fs::create_dir_all(&new_dir).unwrap();
        std::os::unix::fs::symlink(root.join("nowhere.json"), new_dir.join("prefs.json")).unwrap();
        std::os::unix::fs::symlink(root.join("nowhere-dir"), new_dir.join("mcp")).unwrap();
        assert_eq!(migrate_app_data(&new_dir).unwrap(), 1, "only the unobstructed file migrates");
        assert!(
            std::fs::symlink_metadata(new_dir.join("prefs.json")).unwrap().file_type().is_symlink(),
            "the dangling symlink destination is untouched"
        );
        assert_eq!(std::fs::read_to_string(new_dir.join("good.json")).unwrap(), "good");
        assert!(new_dir.join(MIGRATION_DONE_MARKER).is_file(), "marker written: no eternal re-walk");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn keychain_delete_fold_treats_only_no_entry_as_gone() {
        // Sweep 133 Med: a refused delete must survive the fold so
        // keychain_delete_both can propagate it; NoEntry (already
        // gone) and Ok must not mask an earlier refusal, and the
        // first refusal is the one kept.
        assert!(fold_keychain_delete(None, Ok(())).is_none());
        assert!(fold_keychain_delete(None, Err(keyring::Error::NoEntry)).is_none());
        let refused =
            || keyring::Error::Invalid("service".to_string(), "refused".to_string());
        assert!(fold_keychain_delete(None, Err(refused())).is_some());
        assert!(
            fold_keychain_delete(Some(refused()), Err(keyring::Error::NoEntry)).is_some(),
            "a later NoEntry never clears an earlier refusal"
        );
        assert!(
            fold_keychain_delete(Some(refused()), Ok(())).is_some(),
            "a later success on the other service never clears a refusal"
        );
    }

    #[test]
    fn legacy_fallback_only_on_no_entry() {
        assert!(legacy_fallback_allowed(&keyring::Error::NoEntry));
        assert!(!legacy_fallback_allowed(&keyring::Error::Invalid("service".to_string(), "bad".to_string())));
    }
}
