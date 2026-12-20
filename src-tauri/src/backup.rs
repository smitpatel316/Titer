// Automatic backup (Plane seq 226, 1.8.0): Prism's automatic backup, not
// 1.7.3's autosave. Autosave saves the project IN PLACE, only for projects
// that already have a file or cloud target, never for untitled work. Backup
// keeps a SEPARATE copy — one `.hlx` snapshot per project, in Titer's data
// folder — so a crash (or a power cut, or closing without saving) leaves
// something to come back to. Prism's rules, from GraphPad FAQ 1520 and the
// Prism 11 user guide ("Automatic back up of Prism files"):
//   - written on a timer and/or when the sheet changes, and whenever the
//     project is saved, so a backup is never older than the project file;
//   - deleted when the project is saved and closed normally;
//   - on a crash the backup remains, and the next launch offers to restore
//     it; backups are kept 4 days if the original was unsaved.
// The frontend owns the triggers (timer, sheet switch, save, close) and the
// settings; this module owns the store: keys, atomic writes, the metadata
// sidecar, pruning, and the read back. One backup per project — a newer
// snapshot overwrites the old one, like Prism's one `.PZB` per file. The
// snapshot is always `.hlx`, Titer's own format, even for a project opened
// from `.prism` / `.pzfx`: the backup is Titer-internal, like `.PZB` is
// Prism-internal, and it loads back through the normal project reader.
// A backup never interrupts work: every failure here is an `Err` the
// frontend swallows silently (no prompt, no alert).
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// The backups live in Titer's data folder, beside `open-projects` and the
/// cloud cache — never next to the project file, so a backup can never be
/// mistaken for the file itself.
pub const BACKUP_DIR_NAME: &str = "backups";

/// Prism 10+: a backup is kept 4 days if the original file was unsaved.
pub const BACKUP_RETENTION_DAYS: u64 = 4;
const BACKUP_RETENTION_MS: u64 = BACKUP_RETENTION_DAYS * 24 * 60 * 60 * 1000;

/// A backup key is 16 lowercase hex chars of the identity's FNV-1a hash —
/// short, filesystem-safe, and never derived from user text, so no project
/// name (or path traversal) can ever reach the disk.
const BACKUP_KEY_LEN: usize = 16;

/// One backup, as the frontend and the MCP `titer_list_backups` tool see it.
/// `saved_at_ms` is when the snapshot was written; `source_mtime_ms` is
/// when the project file itself was last written (null for untitled and
/// cloud projects, which have no file on this disk) — the restore offer
/// only fires when the backup is newer than the file.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct BackupEntry {
    pub key: String,
    pub display_name: String,
    pub source_path: Option<String>,
    pub saved_at_ms: u64,
    pub source_mtime_ms: Option<u64>,
    pub size_bytes: u64,
}

/// What the `<key>.json` sidecar holds: enough to list and offer the backup
/// without opening the snapshot. The snapshot's bytes are the project; this
/// is only the label for it.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct BackupMeta {
    display_name: String,
    source_path: Option<String>,
    saved_at_ms: u64,
    /// Seq 764 (F4): FNV-1a checksum + length of the snapshot bytes, so a
    /// bit-flipped (still-valid-JSON) snapshot is refused on restore
    /// instead of silently restoring altered data. `None` on sidecars
    /// written before seq 764 — those restore as before (no checksum to
    /// check against), and the next backup cycle rewrites them whole.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    checksum: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    size_bytes: Option<u64>,
    /// Seq 946: the snapshot generation this sidecar commits, as a
    /// bare file name (`<key>.<saved_at_ms>-<counter>.hlx`). The
    /// sidecar write is the commit point: a crash after the new
    /// snapshot lands but before the sidecar does leaves the OLD
    /// pair whole and the new snapshot an unreferenced orphan the
    /// prune drops — the old order (overwrite snapshot, then
    /// sidecar) left a new snapshot under an old checksum, so
    /// neither generation could restore. `None` on legacy sidecars,
    /// whose snapshot is the plain `<key>.hlx`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    snapshot_file: Option<String>,
}

/// FNV-1a over the snapshot bytes, 16 lowercase hex chars (same hash as
/// `backup_key`, over bytes instead of the identity string). Not a
/// security MAC — it catches disk corruption / torn writes, which is
/// the seq 764 failure class.
pub fn snapshot_checksum(bytes: &[u8]) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for byte in bytes {
        hash ^= *byte as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{hash:016x}")
}

/// Seq 764 (F4): refuse a snapshot whose bytes no longer match the
/// sidecar's checksum/length. Legacy sidecars (no checksum) pass.
fn verify_snapshot(meta: &BackupMeta, bytes: &[u8]) -> Result<(), String> {
    if let Some(expected) = &meta.checksum {
        let actual = snapshot_checksum(bytes);
        if &actual != expected {
            return Err(format!(
                "backup snapshot is corrupt (checksum {actual} != sidecar {expected}); refusing to restore altered data — the backup files are kept for inspection"
            ));
        }
    }
    if let Some(expected_len) = meta.size_bytes {
        if bytes.len() as u64 != expected_len {
            return Err(format!(
                "backup snapshot is corrupt ({} bytes, sidecar says {expected_len}); refusing to restore — the backup files are kept for inspection",
                bytes.len()
            ));
        }
    }
    Ok(())
}

/// FNV-1a, 64-bit: deterministic across runs (unlike `DefaultHasher`), so
/// the same project identity always maps to the same backup file.
pub fn backup_key(identity: &str) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for byte in identity.as_bytes() {
        hash ^= *byte as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{hash:016x}")
}

/// Only keys this module could have produced are ever read or deleted — a
/// key with a separator or `..` in it is refused, never joined to the dir.
pub fn is_valid_key(key: &str) -> bool {
    key.len() == BACKUP_KEY_LEN && key.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}

/// True when a backup written at `saved_at_ms` is past Prism's 4-day keep.
/// A timestamp in the future (a clock that moved) is never stale.
pub fn is_stale(saved_at_ms: u64, now_ms: u64) -> bool {
    now_ms.saturating_sub(saved_at_ms) > BACKUP_RETENTION_MS
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

pub fn backups_dir(data_dir: &Path) -> PathBuf {
    data_dir.join(BACKUP_DIR_NAME)
}

/// Hold this while inspecting or updating a snapshot pair. Several windows
/// and app instances can share the same backup directory. The OS releases
/// the lock when the file handle is closed, including after a crash.
fn lock_store(dir: &Path) -> Result<fs::File, String> {
    let file = fs::OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(dir.join(".lock"))
        .map_err(|e| e.to_string())?;
    file.lock().map_err(|e| e.to_string())?;
    Ok(file)
}

fn snapshot_path(dir: &Path, key: &str) -> PathBuf {
    dir.join(format!("{key}.hlx"))
}

/// A snapshot file name this module could have produced for `key`:
/// the legacy `<key>.hlx`, or a generation `<key>.<digits>-<digits>.hlx`.
/// Anything else in a sidecar is not followed (no traversal, ever).
fn is_snapshot_name(key: &str, name: &str) -> bool {
    if name == format!("{key}.hlx") {
        return true;
    }
    let Some(gen) = name
        .strip_prefix(key)
        .and_then(|rest| rest.strip_prefix('.'))
        .and_then(|rest| rest.strip_suffix(".hlx"))
    else {
        return false;
    };
    let Some((a, b)) = gen.split_once('-') else { return false };
    !a.is_empty()
        && a.bytes().all(|c| c.is_ascii_digit())
        && !b.is_empty()
        && b.bytes().all(|c| c.is_ascii_digit())
}

/// The snapshot a sidecar commits (seq 946), or the legacy path when
/// the sidecar predates generations or names nothing valid.
fn snapshot_path_for(dir: &Path, key: &str, meta: Option<&BackupMeta>) -> PathBuf {
    if let Some(name) = meta.and_then(|m| m.snapshot_file.as_deref()) {
        if is_snapshot_name(key, name) {
            return dir.join(name);
        }
    }
    snapshot_path(dir, key)
}

/// The first generation name for `key` at `now` (from counter `gen`
/// upward) that is not already on disk (sweep 146).
fn fresh_generation_name(dir: &Path, key: &str, now: u64, mut gen: u64) -> String {
    loop {
        let name = format!("{key}.{now}-{gen}.hlx");
        if !dir.join(&name).exists() {
            return name;
        }
        gen = gen.wrapping_add(1);
    }
}

/// The key a snapshot file name belongs to, legacy or generation.
fn snapshot_key_of(name: &str) -> Option<&str> {
    let stem = name.strip_suffix(".hlx")?;
    let key = stem.split('.').next()?;
    if is_valid_key(key) && is_snapshot_name(key, name) {
        Some(key)
    } else {
        None
    }
}

/// Remove every snapshot generation of `key`, committed or orphaned
/// (sweep 146). Cleanup paths that delete only the referenced
/// generation leave crash orphans behind: prune's stale-pair delete
/// raced its own directory iteration (an orphan visited after the
/// sidecar went missing was kept as a fresh missing-sidecar snapshot),
/// and `backup_status` never pruned orphans at all.
fn remove_all_snapshots(dir: &Path, key: &str) {
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            if snapshot_key_of(&entry.file_name().to_string_lossy()) == Some(key) {
                let _ = fs::remove_file(entry.path());
            }
        }
    }
}

fn meta_path(dir: &Path, key: &str) -> PathBuf {
    dir.join(format!("{key}.json"))
}

/// The file's last-write time in milliseconds, or null when it isn't a
/// readable local file (a cloud path, or a file that moved since).
fn source_mtime_ms(source_path: Option<&str>) -> Option<u64> {
    let path = source_path?;
    let mtime = fs::metadata(path).ok()?.modified().ok()?;
    mtime.duration_since(UNIX_EPOCH).ok().map(|d| d.as_millis() as u64)
}

fn read_meta(dir: &Path, key: &str) -> Option<BackupMeta> {
    let text = fs::read_to_string(meta_path(dir, key)).ok()?;
    serde_json::from_str(&text).ok()
}

fn entry_from_meta(dir: &Path, key: &str, meta: &BackupMeta) -> BackupEntry {
    BackupEntry {
        key: key.to_string(),
        display_name: meta.display_name.clone(),
        source_path: meta.source_path.clone(),
        saved_at_ms: meta.saved_at_ms,
        source_mtime_ms: source_mtime_ms(meta.source_path.as_deref()),
        size_bytes: fs::metadata(snapshot_path_for(dir, key, Some(meta))).map(|m| m.len()).unwrap_or(0),
    }
}

/// Sweep 144: a snapshot whose length no longer matches its sidecar
/// (truncated/torn) is not offered as restorable — list/status would
/// otherwise present a backup that restore then refuses. The pair is
/// kept for inspection; only the offer is withheld. Legacy sidecars
/// (no recorded length) pass, as before.
fn snapshot_size_matches(dir: &Path, key: &str, meta: &BackupMeta) -> bool {
    match meta.size_bytes {
        // Seq 946: the committed generation, not the legacy path —
        // checking `<key>.hlx` would withhold every generation backup.
        Some(expected) => fs::metadata(snapshot_path_for(dir, key, Some(meta)))
            .map(|m| m.len() == expected)
            .unwrap_or(false),
        None => true,
    }
}

/// True when `name` is a leftover temp from this module's own `write_atomic`:
/// `<16-hex key>.hlx.tmp-<pid>-<counter>` (or the `.json` sidecar's temp) —
/// the exact shape `crate::unique_tmp_path` produces. Anything else that
/// merely contains `.tmp-` is an unrelated file and is never pruned.
fn is_managed_temp_name(name: &str) -> bool {
    let Some((base, suffix)) = name.split_once(".tmp-") else { return false };
    let Some(stem) = base.strip_suffix(".hlx").or_else(|| base.strip_suffix(".json")) else {
        return false;
    };
    // Legacy `<key>`, generation `<key>.<gen>`, or sidecar `<key>`.
    let key = stem.split('.').next().unwrap_or(stem);
    if !is_valid_key(key) || !(stem == key || is_snapshot_name(key, &format!("{stem}.hlx"))) {
        return false;
    }
    let Some((pid, counter)) = suffix.split_once('-') else { return false };
    !pid.is_empty()
        && pid.bytes().all(|b| b.is_ascii_digit())
        && !counter.is_empty()
        && counter.bytes().all(|b| b.is_ascii_digit())
}

/// Drops what can no longer be offered: snapshots older than 4 days (with
/// their sidecars), and snapshot files with no sidecar — a crash between
/// the snapshot write and the sidecar write leaves an incomplete pair, and
/// the next backup cycle rewrites it whole.
fn prune_backups(dir: &Path, now: u64) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let Some(stem) = name.strip_suffix(".json") else {
            // A snapshot with no sidecar is an incomplete write: drop it —
            // but only when its sidecar really is missing. Deleting every
            // `.hlx` here also deleted complete pairs: the snapshot a
            // `write_backup` had just written, so no backup ever survived
            // to be listed or restored.
            if let Some(key) = snapshot_key_of(&name) {
                // Seq 946: an unreferenced generation is a crash
                // between snapshot and sidecar commit — drop it, the
                // committed pair stands. A corrupt sidecar keeps
                // everything for inspection (seq 764).
                if !meta_path(dir, key).exists() {
                    // CodeRabbit #431: a missing sidecar is also the
                    // refused-restore state ("kept for inspection") —
                    // keep the snapshot inside the retention window
                    // (by mtime), prune only once it is stale.
                    let mtime_ms = entry
                        .metadata()
                        .and_then(|m| m.modified())
                        .ok()
                        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                        .map(|d| d.as_millis() as u64)
                        .unwrap_or(0);
                    if is_stale(mtime_ms, now) {
                        let _ = fs::remove_file(entry.path());
                    }
                } else if let Some(meta) = read_meta(dir, key) {
                    if snapshot_path_for(dir, key, Some(&meta)) != entry.path() {
                        let _ = fs::remove_file(entry.path());
                    }
                }
            } else if is_managed_temp_name(&name) {
                // A leftover temp from a crashed `write_atomic`: the
                // unique temp name (`<name>.tmp-<pid>-<n>`) is never
                // reused, so nothing will ever rename it into place.
                let _ = fs::remove_file(entry.path());
            }
            continue;
        };
        if !is_valid_key(stem) {
            continue;
        }
        // Seq 764 (F6): a corrupt/unreadable sidecar is NOT stale — the
        // old `unwrap_or(true)` pruned the snapshot+sidecar pair on the
        // next list, destroying the only copy. Keep both for inspection;
        // list/status simply do not offer what they cannot read.
        let Some(meta) = read_meta(dir, stem) else {
            // CodeRabbit #447: a sidecar that cannot be READ (permission,
            // transient IO) is not confirmed corrupt — keep the pair
            // however old the snapshot is, so inspection/recovery can
            // resume when access returns. Only a readable-but-unparseable
            // sidecar ages out below.
            if let Err(e) = fs::read_to_string(meta_path(dir, stem)) {
                if e.kind() != std::io::ErrorKind::NotFound {
                    continue;
                }
            }
            // Sweep 144: a corrupt sidecar with NO snapshot has no pair
            // left to keep for inspection — prune the orphan sidecar
            // instead of keeping it forever.
            // Seq 946: any generation of this key counts as the pair.
            // Sweep 146: kept for inspection is not kept forever — a
            // corrupt sidecar has no saved_at_ms to age by, so age the
            // pair by its newest snapshot's mtime, like the
            // missing-sidecar snapshot above. Past the 4-day retention
            // the pair goes; a fresh (or un-ageable) pair stays.
            let mut newest_snapshot_ms: Option<u64> = None;
            let mut has_snapshot = false;
            let mut unageable = false;
            if let Ok(entries) = fs::read_dir(dir) {
                for e in entries.flatten() {
                    if snapshot_key_of(&e.file_name().to_string_lossy()) == Some(stem) {
                        has_snapshot = true;
                        match e
                            .metadata()
                            .and_then(|m| m.modified())
                            .ok()
                            .map(|t| {
                                t.duration_since(std::time::UNIX_EPOCH)
                                    .map(|d| d.as_millis() as u64)
                                    .unwrap_or(0)
                            })
                        {
                            Some(ms) => {
                                newest_snapshot_ms =
                                    Some(newest_snapshot_ms.map_or(ms, |a| a.max(ms)));
                            }
                            None => unageable = true,
                        }
                    }
                }
            }
            if !has_snapshot {
                let _ = fs::remove_file(meta_path(dir, stem));
            } else if !unageable
                && newest_snapshot_ms.map(|ms| is_stale(ms, now)).unwrap_or(false)
            {
                remove_all_snapshots(dir, stem);
                let _ = fs::remove_file(meta_path(dir, stem));
            }
            continue;
        };
        let stale = is_stale(meta.saved_at_ms, now);
        // A sidecar with no snapshot is a crash between the snapshot delete
        // and the sidecar delete (or a hand-removed file): nothing to offer.
        let referenced = snapshot_path_for(dir, stem, Some(&meta));
        let no_snapshot = !referenced.exists();
        if stale || no_snapshot {
            // Sweep 146: every generation, not just the referenced
            // one — an orphan visited later in this same iteration
            // would otherwise be kept as a fresh missing-sidecar
            // snapshot after its sidecar was deleted here.
            remove_all_snapshots(dir, stem);
            let _ = fs::remove_file(meta_path(dir, stem));
        }
    }
}

/// Writes bytes to a temp file in the same directory and renames it over
/// the target, so a crash mid-write leaves the old file, never half of one.
/// The bytes are fsynced before the rename, so a power cut after the
/// rename never leaves the new file with unwritten/zero bytes under its
/// new name. The temp name is unique per write (pid + counter, see
/// `crate::unique_tmp_path`): two concurrent backups of one project used
/// to share a single `<name>.tmp` file and truncate each other. The
/// parent directory is synced after the rename, so the rename itself
/// survives a power cut. A leftover temp is never a snapshot name, so the
/// prune never mistakes it for an orphan — and removes it as stale.
fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let tmp = crate::unique_tmp_path(path);
    let write = || -> std::io::Result<()> {
        let mut file = fs::File::create(&tmp)?;
        std::io::Write::write_all(&mut file, bytes)?;
        file.sync_all()?;
        fs::rename(&tmp, path)?;
        Ok(())
    };
    if let Err(e) = write() {
        let _ = fs::remove_file(&tmp);
        return Err(e.to_string());
    }
    crate::sync_parent_dir(path);
    Ok(())
}

/// Writes (or overwrites) the project's backup: the snapshot first, then
/// its sidecar, each atomically. The store lock keeps other operations
/// from seeing the pair mid-write. Also prunes stale backups.
pub fn write_backup(
    data_dir: &Path,
    identity: &str,
    display_name: &str,
    source_path: Option<&str>,
    bytes: &[u8],
) -> Result<BackupEntry, String> {
    let dir = backups_dir(data_dir);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let _store = lock_store(&dir)?;
    let key = backup_key(identity);
    let now = now_ms();
    // Seq 946: write the new snapshot as a fresh generation, then
    // commit it by atomically replacing the sidecar. A crash/power
    // cut anywhere before the sidecar lands leaves the previous
    // committed pair whole; after it, the new pair is whole. The
    // superseded generation is deleted only after the commit.
    static GENERATION: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let gen = GENERATION.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    // Sweep 146: the counter restarts at 0 per process, so a relaunch
    // writing in the same millisecond as the previous committed
    // generation would reuse its name and overwrite the committed
    // snapshot before the new sidecar lands — the torn pair seq 946
    // exists to prevent. Skip any generation name already on disk.
    let snapshot_name = fresh_generation_name(&dir, &key, now, gen);
    let previous = read_meta(&dir, &key);
    let previous_path = snapshot_path_for(&dir, &key, previous.as_ref());
    write_atomic(&dir.join(&snapshot_name), bytes)?;
    let meta = BackupMeta {
        display_name: display_name.to_string(),
        source_path: source_path.map(|s| s.to_string()),
        saved_at_ms: now,
        checksum: Some(snapshot_checksum(bytes)),
        size_bytes: Some(bytes.len() as u64),
        snapshot_file: Some(snapshot_name),
    };
    let meta_bytes = serde_json::to_string(&meta).map_err(|e| e.to_string())?;
    if let Err(e) = write_atomic(&meta_path(&dir, &key), meta_bytes.as_bytes()) {
        // Sweep 146: the commit failed, so the new generation is an
        // orphan the previous pair never references. Drop it now —
        // leaving it means every retry of a persistently failing
        // sidecar write (disk full, locked sidecar) adds another
        // full-size snapshot, pruned only by a later list or a
        // successful write.
        let _ = fs::remove_file(dir.join(meta.snapshot_file.as_deref().unwrap_or_default()));
        return Err(e);
    }
    if previous_path != dir.join(meta.snapshot_file.as_deref().unwrap_or_default()) {
        let _ = fs::remove_file(&previous_path);
    }
    prune_backups(&dir, now);
    Ok(BackupEntry {
        key,
        display_name: display_name.to_string(),
        source_path: source_path.map(|s| s.to_string()),
        saved_at_ms: now,
        source_mtime_ms: source_mtime_ms(source_path),
        size_bytes: bytes.len() as u64,
    })
}

/// The backups on disk, newest first. Prunes stale and incomplete entries
/// first, so the list never offers a backup that is already gone.
pub fn list_backups(data_dir: &Path) -> Result<Vec<BackupEntry>, String> {
    let dir = backups_dir(data_dir);
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let _store = lock_store(&dir)?;
    let now = now_ms();
    prune_backups(&dir, now);
    let mut entries = Vec::new();
    let Ok(read) = fs::read_dir(&dir) else {
        return Ok(entries);
    };
    for entry in read.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let Some(stem) = name.strip_suffix(".json") else {
            continue;
        };
        if !is_valid_key(stem) {
            continue;
        }
        if let Some(meta) = read_meta(&dir, stem) {
            if snapshot_size_matches(&dir, stem, &meta) {
                entries.push(entry_from_meta(&dir, stem, &meta));
            }
        }
    }
    entries.sort_by_key(|e| std::cmp::Reverse(e.saved_at_ms));
    Ok(entries)
}

/// The backup for one project identity, if it has one and it is still
/// within the 4-day keep. A stale backup is deleted and reports as none —
/// the frontend offers only what this returns.
pub fn backup_status(data_dir: &Path, identity: &str) -> Result<Option<BackupEntry>, String> {
    let dir = backups_dir(data_dir);
    if !dir.exists() {
        return Ok(None);
    }
    let _store = lock_store(&dir)?;
    let key = backup_key(identity);
    let Some(meta) = read_meta(&dir, &key) else {
        return Ok(None);
    };
    if is_stale(meta.saved_at_ms, now_ms()) {
        // Sweep 146: orphan generations go with the stale pair —
        // status does not prune, so leaving them kept uncommitted
        // snapshots on disk past the pair's deletion.
        remove_all_snapshots(&dir, &key);
        let _ = fs::remove_file(meta_path(&dir, &key));
        return Ok(None);
    }
    // A sidecar with no snapshot offers nothing to restore: drop it
    // (and any uncommitted orphan generations with it, sweep 146).
    if !snapshot_path_for(&dir, &key, Some(&meta)).exists() {
        remove_all_snapshots(&dir, &key);
        let _ = fs::remove_file(meta_path(&dir, &key));
        return Ok(None);
    }
    // Sweep 144: a length-mismatched snapshot is corrupt; do not offer
    // it (the pair stays on disk for inspection).
    if !snapshot_size_matches(&dir, &key, &meta) {
        return Ok(None);
    }
    Ok(Some(entry_from_meta(&dir, &key, &meta)))
}

/// One backup's snapshot bytes, for restoring. Only keys this module could
/// have produced are accepted (see `is_valid_key`).
pub fn read_backup(data_dir: &Path, key: &str) -> Result<Vec<u8>, String> {
    if !is_valid_key(key) {
        return Err(format!("invalid backup key: {key}"));
    }
    let dir = backups_dir(data_dir);
    let _store = lock_store(&dir)?;
    // Seq 764 (F4/F5): verify before handing bytes to the restore path,
    // and on mismatch keep both files (never delete-then-fail) so the
    // user/support can inspect or salvage them.
    // Sweep 144: a missing/corrupt sidecar must not skip verification
    // and hand back unverified (possibly altered) bytes — that defeats
    // seq 764 for exactly the corruption it exists to catch. Legacy
    // sidecars still parse (checksum None) and restore as before.
    // Seq 946: refuse BEFORE reading — with no readable sidecar the
    // committed generation is unknown, and reading the legacy path
    // would surface a bare IO error instead of this refusal (the
    // caller keeps refused backups; it deletes unreadable ones).
    let Some(meta) = read_meta(&dir, key) else {
        return Err(
            "backup sidecar is missing or corrupt; refusing to restore unverified data \
             — the backup files are kept for inspection"
                .to_string(),
        );
    };
    let bytes = fs::read(snapshot_path_for(&dir, key, Some(&meta))).map_err(|e| e.to_string())?;
    verify_snapshot(&meta, &bytes)?;
    Ok(bytes)
}

/// Deletes a project's backup (both files). Missing is fine — closing a
/// project that never backed up deletes nothing.
pub fn delete_backup(data_dir: &Path, key: &str) -> Result<(), String> {
    if !is_valid_key(key) {
        return Err(format!("invalid backup key: {key}"));
    }
    let dir = backups_dir(data_dir);
    if !dir.exists() {
        return Ok(());
    }
    let _store = lock_store(&dir)?;
    // Every generation of this key goes, committed or orphaned.
    let mut paths = vec![meta_path(&dir, key)];
    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if snapshot_key_of(&name) == Some(key) {
                paths.push(entry.path());
            }
        }
    }
    for path in paths {
        match fs::remove_file(&path) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(e.to_string()),
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    static COUNTER: AtomicUsize = AtomicUsize::new(0);

    /// A scratch data dir per test: the tests never touch the real one.
    fn scratch_dir() -> PathBuf {
        let n = COUNTER.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("titer-backup-test-{}-{n}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("scratch dir");
        dir
    }

    fn cleanup(dir: &Path) {
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn key_is_deterministic_distinct_and_filesystem_safe() {
        let a = backup_key("file:/Research/Dose Response.hlx");
        let b = backup_key("file:/Research/Dose Response.hlx");
        let c = backup_key("file:/Research/Other.hlx");
        assert_eq!(a, b, "the same identity must map to the same key");
        assert_ne!(a, c, "different identities must map to different keys");
        assert_eq!(a.len(), 16, "a key is 16 hex chars");
        assert!(a.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase()), "a key is lowercase hex only");
        assert!(!a.contains('/') && !a.contains('\\') && !a.contains('.'), "a key holds no separator");
        assert!(is_valid_key(&a), "a produced key must validate");
    }

    #[test]
    fn key_validation_refuses_traversal_and_junk() {
        assert!(!is_valid_key(""), "an empty key is not valid");
        assert!(!is_valid_key("../etc/passwd"), "a traversal is not a key");
        assert!(!is_valid_key("a1b2c3d4e5f6g7h8"), "a non-hex char is not a key");
        assert!(!is_valid_key("A1B2C3D4E5F60718"), "uppercase hex is not a produced key");
        assert!(!is_valid_key("a1b2c3d4e5f6071"), "a short key is not valid");
        assert!(!is_valid_key("a1b2c3d4e5f6071899"), "a long key is not valid");
    }

    #[test]
    fn stale_means_older_than_four_days() {
        let now = 1_800_000_000_000u64;
        let four_days = 4 * 24 * 60 * 60 * 1000;
        assert!(!is_stale(now, now), "a backup written now is not stale");
        assert!(!is_stale(now - four_days, now), "a backup exactly 4 days old is not stale yet");
        assert!(is_stale(now - four_days - 1, now), "a backup a millisecond past 4 days is stale");
        assert!(!is_stale(now + 60_000, now), "a backup from the future is not stale");
    }

    #[test]
    fn write_list_read_delete_round_trips() {
        let data = scratch_dir();
        let dir = backups_dir(&data);
        let bytes = b"{\"project\": true}";
        let entry = write_backup(&data, "file:/Research/Dose.hlx", "Dose.hlx", Some("/Research/Dose.hlx"), bytes)
            .expect("write");
        assert_eq!(entry.display_name, "Dose.hlx");
        assert_eq!(entry.source_path.as_deref(), Some("/Research/Dose.hlx"));
        assert_eq!(entry.size_bytes, bytes.len() as u64);
        assert!(snapshot_path_for(&dir, &entry.key, read_meta(&dir, &entry.key).as_ref()).exists(), "the snapshot should be on disk");
        assert!(meta_path(&dir, &entry.key).exists(), "the sidecar should be on disk");
        // A second write overwrites the same key: still one backup.
        let entry2 = write_backup(&data, "file:/Research/Dose.hlx", "Dose.hlx", Some("/Research/Dose.hlx"), b"v2")
            .expect("rewrite");
        assert_eq!(entry2.key, entry.key, "rewriting the same project keeps its key");
        let list = list_backups(&data).expect("list");
        assert_eq!(list.len(), 1, "one project should hold one backup");
        assert_eq!(list[0].key, entry.key, "the list should hold the written backup");
        assert_eq!(read_backup(&data, &entry.key).expect("read"), b"v2", "the read should return the newest snapshot");
        // Status finds it; delete removes it; status then reports none.
        assert!(backup_status(&data, "file:/Research/Dose.hlx").expect("status").is_some(), "status should find it");
        delete_backup(&data, &entry.key).expect("delete");
        assert!(!snapshot_path_for(&dir, &entry.key, None).exists(), "delete should remove the snapshot");
        assert!(!meta_path(&dir, &entry.key).exists(), "delete should remove the sidecar");
        assert!(backup_status(&data, "file:/Research/Dose.hlx").expect("status").is_none(), "status should report none after delete");
        assert!(list_backups(&data).expect("list").is_empty(), "the list should be empty after delete");
        // Deleting again is fine — closing a project that never backed up
        // deletes nothing.
        delete_backup(&data, &entry.key).expect("re-delete");
        cleanup(&data);
    }

    #[test]
    fn read_and_delete_refuse_bad_keys() {
        let data = scratch_dir();
        assert!(read_backup(&data, "../etc/passwd").is_err(), "a traversal read must fail");
        assert!(delete_backup(&data, "").is_err(), "an empty delete must fail");
        assert!(read_backup(&data, "a1b2c3d4e5f60718").is_err(), "a well-formed but missing key must fail to read");
        cleanup(&data);
    }

    #[test]
    fn stale_backups_and_orphans_are_pruned_on_list() {
        let data = scratch_dir();
        let dir = backups_dir(&data);
        fs::create_dir_all(&dir).expect("backups dir");
        // A stale backup: a sidecar whose saved time is 5 days back.
        let stale_key = backup_key("file:/Old.hlx");
        let stale_meta = BackupMeta {
            display_name: "Old.hlx".to_string(),
            source_path: Some("/Old.hlx".to_string()),
            saved_at_ms: now_ms().saturating_sub(5 * 24 * 60 * 60 * 1000),
            checksum: None,
            size_bytes: None,
            snapshot_file: None,
        };
        fs::write(snapshot_path(&dir, &stale_key), b"old").expect("stale snapshot");
        fs::write(meta_path(&dir, &stale_key), serde_json::to_string(&stale_meta).expect("stale meta"))
            .expect("stale sidecar");
        // An orphan snapshot with no sidecar: a crash mid-write.
        let orphan_key = backup_key("file:/Orphan.hlx");
        fs::write(snapshot_path(&dir, &orphan_key), b"orphan").expect("orphan snapshot");
        // A leftover temp from a crashed write: the unique temp name is
        // never reused, so nothing will ever rename it into place.
        let stale_tmp = dir.join(format!("{}.hlx.tmp-{}-0", backup_key("file:/Crashed.hlx"), std::process::id()));
        fs::write(&stale_tmp, b"partial").expect("stale temp");
        // A fresh backup, written through the real path, survives.
        write_backup(&data, "file:/Fresh.hlx", "Fresh.hlx", None, b"fresh").expect("fresh write");
        let list = list_backups(&data).expect("list");
        assert_eq!(list.len(), 1, "only the fresh backup should survive the prune");
        assert_eq!(list[0].display_name, "Fresh.hlx");
        assert!(!snapshot_path(&dir, &stale_key).exists(), "the stale snapshot should be pruned");
        assert!(!meta_path(&dir, &stale_key).exists(), "the stale sidecar should be pruned");
        // CodeRabbit #431: a fresh orphan (missing sidecar) is kept
        // for inspection inside the retention window; past it, pruned.
        assert!(snapshot_path(&dir, &orphan_key).exists(), "fresh orphan kept for inspection");
        prune_backups(&dir, now_ms() + 5 * 24 * 60 * 60 * 1000);
        assert!(!snapshot_path(&dir, &orphan_key).exists(), "stale orphan snapshot should be pruned");
        assert!(!stale_tmp.exists(), "the leftover temp should be pruned");
        cleanup(&data);
    }

    #[test]
    fn listing_waits_for_an_in_progress_backup_pair() {
        use std::sync::mpsc;
        use std::time::Duration;

        let data = scratch_dir();
        let dir = backups_dir(&data);
        fs::create_dir_all(&dir).expect("backups dir");
        let lock = fs::OpenOptions::new().read(true).write(true).create_new(true)
            .open(dir.join(".lock")).expect("lock file");
        lock.lock().expect("writer lock");
        let key = backup_key("untitled:in-flight");
        fs::write(snapshot_path(&dir, &key), b"snapshot").expect("snapshot");

        let (ready, started) = mpsc::channel();
        let (result, finished) = mpsc::channel();
        let reader = std::thread::spawn({
            let data = data.clone();
            move || {
                ready.send(()).expect("started");
                result.send(list_backups(&data)).expect("result");
            }
        });
        started.recv().expect("reader started");
        let early_result = finished.recv_timeout(Duration::from_millis(250));
        let survived = snapshot_path(&dir, &key).exists();
        let meta = BackupMeta { display_name: "In progress".into(), source_path: None, saved_at_ms: now_ms(), checksum: None, size_bytes: None, snapshot_file: None };
        fs::write(meta_path(&dir, &key), serde_json::to_vec(&meta).expect("meta JSON")).expect("sidecar");
        drop(lock);
        reader.join().expect("reader completed");
        cleanup(&data);

        assert!(survived, "a listing must not prune a snapshot while its writer holds the lock");
        assert!(matches!(early_result, Err(mpsc::RecvTimeoutError::Timeout)), "the listing must wait for the writer");
        let entries = finished.recv().expect("reader result").expect("list");
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].key, key);
    }

    #[test]
    fn listing_does_not_delete_non_backup_projects_in_the_backup_directory() {
        let data = scratch_dir();
        let dir = backups_dir(&data);
        fs::create_dir_all(&dir).expect("backups dir");
        let ordinary_file = dir.join("manually-saved-project.hlx");
        fs::write(&ordinary_file, b"project").expect("write ordinary project");
        assert!(list_backups(&data).expect("list").is_empty());
        let survived = ordinary_file.is_file();
        cleanup(&data);
        assert!(survived);
    }

    #[test]
    fn managed_temp_name_matches_only_this_modules_temps() {
        let key = backup_key("file:/Temp.hlx");
        assert!(is_managed_temp_name(&format!("{key}.hlx.tmp-12345-0")), "a snapshot temp is managed");
        assert!(is_managed_temp_name(&format!("{key}.json.tmp-12345-7")), "a sidecar temp is managed");
        assert!(
            !is_managed_temp_name("manually-saved-project.hlx.tmp-12345-0"),
            "an ordinary .hlx temp is not managed"
        );
        assert!(
            !is_managed_temp_name("field-notes.tmp-20261207.prism"),
            "a .tmp- date in an ordinary name is not a temp"
        );
        assert!(!is_managed_temp_name("notes.tmp-3"), "a bare .tmp- suffix is not a temp");
        assert!(!is_managed_temp_name(&format!("{key}.hlx.tmp-abc-0")), "a non-numeric pid is not a temp");
        assert!(!is_managed_temp_name(&format!("{key}.hlx.tmp-12345")), "a temp with no counter is not a temp");
        assert!(!is_managed_temp_name(&format!("{key}.prism.tmp-12345-0")), "a non-backup extension is not a temp");
    }

    #[test]
    fn prune_leaves_unrelated_files_that_merely_contain_tmp() {
        let data = scratch_dir();
        let dir = backups_dir(&data);
        fs::create_dir_all(&dir).expect("backups dir");
        // Ordinary files that merely contain ".tmp-" — the old prune
        // deleted anything with that substring in its name.
        let prism_file = dir.join("field-notes.tmp-20261207.prism");
        fs::write(&prism_file, b"project").expect("write ordinary prism file");
        let plain_file = dir.join("notes.tmp-3");
        fs::write(&plain_file, b"notes").expect("write ordinary file");
        // A genuine leftover temp from this module is still pruned.
        let key = backup_key("file:/Crashed.hlx");
        let stale_tmp = dir.join(format!("{key}.hlx.tmp-{}-0", std::process::id()));
        fs::write(&stale_tmp, b"partial").expect("stale temp");
        assert!(list_backups(&data).expect("list").is_empty());
        let prism_survived = prism_file.is_file();
        let plain_survived = plain_file.is_file();
        let temp_pruned = !stale_tmp.exists();
        cleanup(&data);
        assert!(prism_survived, "pruning must not delete an ordinary .prism file that contains .tmp-");
        assert!(plain_survived, "pruning must not delete an unrelated file that contains .tmp-");
        assert!(temp_pruned, "a genuine leftover managed temp must still be pruned");
    }

    #[test]
    fn status_reports_none_for_an_unknown_project() {
        let data = scratch_dir();
        assert!(backup_status(&data, "file:/Never.hlx").expect("status").is_none(), "an unknown project has no backup");
        assert!(list_backups(&data).expect("list").is_empty(), "an empty store lists nothing");
        cleanup(&data);
    }

    #[test]
    fn bit_flipped_snapshot_is_refused_and_kept_seq764() {
        // F4: valid-JSON bit-flip (42 -> 99) must not restore altered.
        let data = scratch_dir();
        let dir = backups_dir(&data);
        let entry = write_backup(&data, "file:/Dose.hlx", "Dose.hlx", None, b"{\"cell\":42}")
            .expect("write");
        fs::write(snapshot_path_for(&dir, &entry.key, read_meta(&dir, &entry.key).as_ref()), b"{\"cell\":99}").expect("bit-flip");
        let err = read_backup(&data, &entry.key).expect_err("altered snapshot must be refused");
        assert!(err.contains("corrupt"), "refusal names corruption: {err}");
        assert!(snapshot_path_for(&dir, &entry.key, read_meta(&dir, &entry.key).as_ref()).exists(), "snapshot kept for inspection");
        assert!(meta_path(&dir, &entry.key).exists(), "sidecar kept for inspection");
        cleanup(&data);
    }

    #[test]
    fn truncated_snapshot_is_refused_seq764() {
        let data = scratch_dir();
        let dir = backups_dir(&data);
        let entry = write_backup(&data, "file:/Dose.hlx", "Dose.hlx", None, b"{\"cell\":42}")
            .expect("write");
        fs::write(snapshot_path_for(&dir, &entry.key, read_meta(&dir, &entry.key).as_ref()), b"{\"cell\":4").expect("truncate");
        assert!(read_backup(&data, &entry.key).is_err(), "length mismatch must be refused");
        cleanup(&data);
    }

    #[test]
    fn corrupt_sidecar_pair_survives_prune_seq764() {
        // F6: corrupt sidecar -> pair kept, simply not offered.
        let data = scratch_dir();
        let dir = backups_dir(&data);
        fs::create_dir_all(&dir).expect("backups dir");
        let key = backup_key("file:/Corrupt.hlx");
        fs::write(snapshot_path(&dir, &key), b"{\"cell\":42}").expect("snapshot");
        fs::write(meta_path(&dir, &key), b"{not json").expect("corrupt sidecar");
        let list = list_backups(&data).expect("list");
        assert!(list.is_empty(), "unreadable sidecar is not offered");
        assert!(snapshot_path(&dir, &key).exists(), "snapshot must survive prune");
        assert!(meta_path(&dir, &key).exists(), "sidecar must survive prune");
        cleanup(&data);
    }

    #[test]
    fn crash_between_snapshot_and_sidecar_keeps_previous_backup_seq946() {
        // Kill/power-cut mid-backup: the new generation snapshot has
        // landed but the committing sidecar has not. The previous
        // committed pair must still restore whole, and the orphan
        // generation is pruned — never a new snapshot under an old
        // checksum (the pre-seq946 torn pair).
        let data = scratch_dir();
        let dir = backups_dir(&data);
        let entry = write_backup(&data, "untitled:crash", "Untitled", None, b"v1-edits")
            .expect("first write");
        let orphan = dir.join(format!("{}.{}-999.hlx", entry.key, now_ms()));
        fs::write(&orphan, b"v2-edits-never-committed").expect("orphan generation");
        assert_eq!(
            read_backup(&data, &entry.key).expect("previous backup restores"),
            b"v1-edits",
            "the committed generation stands after a mid-write crash"
        );
        let list = list_backups(&data).expect("list");
        assert_eq!(list.len(), 1, "one backup offered");
        assert!(!orphan.exists(), "unreferenced generation pruned");
        // A completed second write commits v2 and drops v1's file.
        write_backup(&data, "untitled:crash", "Untitled", None, b"v2-edits").expect("second write");
        assert_eq!(read_backup(&data, &entry.key).expect("read v2"), b"v2-edits");
        let snapshots: Vec<_> = fs::read_dir(&dir)
            .unwrap()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().ends_with(".hlx"))
            .collect();
        assert_eq!(snapshots.len(), 1, "superseded generation deleted: {snapshots:?}");
        cleanup(&data);
    }

    #[test]
    fn legacy_sidecar_without_checksum_still_restores_seq764() {
        let data = scratch_dir();
        let dir = backups_dir(&data);
        fs::create_dir_all(&dir).expect("backups dir");
        let key = backup_key("file:/Legacy.hlx");
        fs::write(snapshot_path(&dir, &key), b"legacy").expect("snapshot");
        fs::write(
            meta_path(&dir, &key),
            format!("{{\"display_name\":\"Legacy.hlx\",\"source_path\":null,\"saved_at_ms\":{}}}", now_ms()),
        )
        .expect("legacy sidecar");
        assert_eq!(read_backup(&data, &key).expect("legacy read"), b"legacy");
        assert_eq!(list_backups(&data).expect("list").len(), 1, "legacy backup still listed");
        cleanup(&data);
    }

    #[test]
    fn corrupt_or_missing_sidecar_refuses_unverified_restore_sweep144() {
        let data = scratch_dir();
        let dir = backups_dir(&data);
        let entry = write_backup(&data, "file:/Dose.hlx", "Dose.hlx", None, b"{\"cell\":42}")
            .expect("write");
        // Seq 946: corrupt the committed generation, not the legacy path.
        let committed = snapshot_path_for(&dir, &entry.key, read_meta(&dir, &entry.key).as_ref());
        fs::write(&committed, b"{\"cell\":99}").expect("bit-flip");
        fs::write(meta_path(&dir, &entry.key), b"{not json").expect("corrupt sidecar");
        let err = read_backup(&data, &entry.key).expect_err("corrupt sidecar must not skip verification");
        assert!(err.contains("unverified"), "{err}");
        assert!(committed.exists(), "pair kept");
        fs::remove_file(meta_path(&dir, &entry.key)).expect("drop sidecar");
        assert!(read_backup(&data, &entry.key).is_err(), "missing sidecar must not skip verification");
        // CodeRabbit #431: listing (which prunes) must not delete the
        // refused snapshot inside the retention window.
        assert!(list_backups(&data).expect("list").is_empty());
        assert!(committed.exists(), "refused snapshot kept after list/prune");
        cleanup(&data);
    }

    #[test]
    fn truncated_snapshot_is_not_offered_sweep144() {
        let data = scratch_dir();
        let dir = backups_dir(&data);
        let entry = write_backup(&data, "file:/Dose.hlx", "Dose.hlx", None, b"{\"cell\":42}")
            .expect("write");
        let committed = snapshot_path_for(&dir, &entry.key, read_meta(&dir, &entry.key).as_ref());
        fs::write(&committed, b"{\"cell\":4").expect("truncate");
        assert!(list_backups(&data).expect("list").is_empty(), "truncated backup not listed");
        assert!(backup_status(&data, "file:/Dose.hlx").expect("status").is_none(), "not offered");
        assert!(committed.exists(), "pair kept for inspection");
        assert!(meta_path(&dir, &entry.key).exists(), "pair kept for inspection");
        cleanup(&data);
    }

    #[test]
    fn generation_name_never_reuses_a_committed_snapshot_sweep146() {
        // Counter reset on relaunch + same millisecond: the committed
        // generation's name must be skipped, never overwritten.
        let data = scratch_dir();
        let dir = backups_dir(&data);
        fs::create_dir_all(&dir).expect("backups dir");
        let key = backup_key("file:/Dose.hlx");
        let committed = format!("{key}.123456789-0.hlx");
        fs::write(dir.join(&committed), b"committed").expect("committed generation");
        fs::write(dir.join(format!("{key}.123456789-1.hlx")), b"orphan").expect("orphan generation");
        assert_eq!(
            fresh_generation_name(&dir, &key, 123456789, 0),
            format!("{key}.123456789-2.hlx"),
            "existing generation names are skipped"
        );
        assert_eq!(
            fs::read(dir.join(&committed)).expect("committed intact"),
            b"committed"
        );
        cleanup(&data);
    }

    #[test]
    fn corrupt_orphan_sidecar_is_pruned_sweep144() {
        let data = scratch_dir();
        let dir = backups_dir(&data);
        fs::create_dir_all(&dir).expect("backups dir");
        let key = backup_key("file:/Orphan.hlx");
        fs::write(meta_path(&dir, &key), b"{not json").expect("corrupt orphan sidecar");
        assert!(list_backups(&data).expect("list").is_empty());
        assert!(!meta_path(&dir, &key).exists(), "orphan corrupt sidecar pruned");
        cleanup(&data);
    }

    #[test]
    fn corrupt_sidecar_pair_pruned_after_retention_sweep146() {
        // Kept for inspection inside the retention window (seq 764),
        // but not forever: past 4 days by snapshot mtime the corrupt
        // pair is pruned, like a missing-sidecar snapshot.
        let data = scratch_dir();
        let dir = backups_dir(&data);
        fs::create_dir_all(&dir).expect("backups dir");
        let key = backup_key("file:/CorruptOld.hlx");
        fs::write(snapshot_path(&dir, &key), b"{\"cell\":42}").expect("snapshot");
        fs::write(meta_path(&dir, &key), b"{not json").expect("corrupt sidecar");
        prune_backups(&dir, now_ms());
        assert!(snapshot_path(&dir, &key).exists(), "fresh corrupt pair kept for inspection");
        prune_backups(&dir, now_ms() + 5 * 24 * 60 * 60 * 1000);
        assert!(!snapshot_path(&dir, &key).exists(), "stale corrupt snapshot pruned");
        assert!(!meta_path(&dir, &key).exists(), "stale corrupt sidecar pruned");
        cleanup(&data);
    }

    #[test]
    fn unreadable_sidecar_pair_kept_past_retention_cr447() {
        // CodeRabbit #447: read failure != confirmed corruption. A
        // directory where the sidecar file belongs makes read_to_string
        // fail with a non-NotFound error; the pair must survive prune
        // even past retention.
        let data = scratch_dir();
        let dir = backups_dir(&data);
        fs::create_dir_all(&dir).expect("backups dir");
        let key = backup_key("file:/Unreadable.hlx");
        fs::write(snapshot_path(&dir, &key), b"{\"cell\":42}").expect("snapshot");
        fs::create_dir_all(meta_path(&dir, &key)).expect("sidecar as directory");
        prune_backups(&dir, now_ms() + 30 * 24 * 60 * 60 * 1000);
        assert!(snapshot_path(&dir, &key).exists(), "unreadable-sidecar snapshot kept");
        cleanup(&data);
    }

    #[test]
    fn stale_status_removes_orphan_generations_sweep146() {
        let data = scratch_dir();
        let dir = backups_dir(&data);
        let entry = write_backup(&data, "file:/Stale.hlx", "Stale.hlx", None, b"v1").expect("write");
        let committed = snapshot_path_for(&dir, &entry.key, read_meta(&dir, &entry.key).as_ref());
        let orphan = dir.join(format!("{}.{}-999.hlx", entry.key, now_ms()));
        fs::write(&orphan, b"uncommitted").expect("orphan generation");
        let mut meta = read_meta(&dir, &entry.key).expect("meta");
        meta.saved_at_ms = now_ms().saturating_sub(5 * 24 * 60 * 60 * 1000);
        fs::write(meta_path(&dir, &entry.key), serde_json::to_string(&meta).expect("meta json"))
            .expect("stale sidecar");
        assert!(backup_status(&data, "file:/Stale.hlx").expect("status").is_none());
        assert!(!committed.exists(), "stale committed generation removed");
        assert!(!orphan.exists(), "orphan generation removed with the stale pair");
        assert!(!meta_path(&dir, &entry.key).exists(), "stale sidecar removed");
        cleanup(&data);
    }

    #[test]
    fn sidecar_commit_failure_removes_orphan_generation_sweep146() {
        // A sidecar path that cannot be replaced (a directory sits
        // there): the snapshot generation lands, the commit fails,
        // and no full-size orphan is left behind for the next retry
        // to pile onto.
        let data = scratch_dir();
        let dir = backups_dir(&data);
        fs::create_dir_all(&dir).expect("backups dir");
        let key = backup_key("file:/Blocked.hlx");
        fs::create_dir_all(meta_path(&dir, &key)).expect("blocking directory");
        assert!(write_backup(&data, "file:/Blocked.hlx", "Blocked.hlx", None, b"v1").is_err());
        let snapshots: Vec<_> = fs::read_dir(&dir)
            .unwrap()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().ends_with(".hlx"))
            .collect();
        assert!(snapshots.is_empty(), "no orphan generation left: {snapshots:?}");
        cleanup(&data);
    }
}
