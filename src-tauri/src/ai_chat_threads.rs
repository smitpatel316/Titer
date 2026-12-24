// Per-thread AI Chat history, persisted next to hosted-connection.json.
//
// One file, `ai-chat-threads.json`, in the app-data dir: the whole
// thread list for every project + provider. The frontend session is
// the store of record; this file is the durable copy. Writes are
// atomic (temp file + rename, via `ai::write_private_record`), so a
// kill mid-write never leaves a torn record. Reads are lenient: a
// malformed thread entry is dropped, a malformed file reads as no
// history — storage must never break chat.
//
// Caps keep the file bounded: 50 threads, 200 messages per thread
// (the most recent messages survive a trim).

use crate::ai::write_private_record;
use crate::diag::diag_eprintln;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

const THREADS_FILE: &str = "ai-chat-threads.json";
/// The most threads kept, newest first.
const MAX_THREADS: usize = 50;
/// The most messages kept per thread (the newest survive a trim).
const MAX_MESSAGES_PER_THREAD: usize = 200;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredThread {
    pub id: String,
    pub project_key: String,
    pub provider: String,
    #[serde(default)]
    pub title: String,
    /// The model the thread's latest reply used, if any. Kept so the
    /// file round-trips the frontend shape; the session re-stamps it
    /// from the selected model on every save.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    #[serde(default)]
    pub created_at: u64,
    pub updated_at: u64,
    #[serde(default)]
    pub messages: Vec<StoredChatMessage>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredChatMessage {
    pub id: String,
    pub role: String,
    #[serde(default)]
    pub content: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stopped: Option<bool>,
    /// The turn's failure (seq 752), persisted so a reload still
    /// shows the error entry instead of a vanished turn. Absent on
    /// threads stored before the field existed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool_calls: Option<Vec<StoredToolCall>>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredToolCall {
    pub id: String,
    pub name: String,
    pub summary: String,
    pub status: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub result_summary: Option<String>,
}

/// List this project + provider's threads, newest first. Empty when
/// no file is stored, it is malformed, or the app-data dir cannot be
/// resolved — a storage failure reads as "no history".
#[tauri::command]
pub fn ai_chat_list_threads(app: AppHandle, project_key: String, provider: String) -> Vec<StoredThread> {
    let Some(path) = threads_path(&app) else {
        return Vec::new();
    };
    read_threads_from(&path)
        .into_iter()
        .filter(|thread| thread.project_key == project_key && thread.provider == provider)
        .collect()
}

/// Save (upsert) one thread. `false` when the write failed — the
/// caller keeps the in-memory thread working.
#[tauri::command]
pub fn ai_chat_save_thread(app: AppHandle, thread: StoredThread) -> bool {
    let Some(path) = threads_path(&app) else {
        diag_eprintln!("ai chat threads: could not resolve the app-data dir; thread not persisted");
        return false;
    };
    let mut threads = read_threads_from(&path);
    upsert_thread(&mut threads, thread);
    save_threads_to(&path, &threads)
}

/// Delete one thread by id. `false` when the write failed; `true`
/// even when the id was not stored (nothing to delete is not a
/// failure).
#[tauri::command]
pub fn ai_chat_delete_thread(app: AppHandle, id: String) -> bool {
    let Some(path) = threads_path(&app) else {
        diag_eprintln!("ai chat threads: could not resolve the app-data dir; thread not deleted");
        return false;
    };
    let mut threads = read_threads_from(&path);
    threads.retain(|thread| thread.id != id);
    save_threads_to(&path, &threads)
}

fn threads_path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|dir| dir.join(THREADS_FILE))
}

/// Read every stored thread, newest first. A malformed file reads as
/// empty; a malformed entry is dropped and the rest kept. Pure over
/// the path, so the round-trip is testable without an app handle.
fn read_threads_from(path: &Path) -> Vec<StoredThread> {
    let Ok(raw) = std::fs::read_to_string(path) else {
        return Vec::new();
    };
    let Ok(values) = serde_json::from_str::<Vec<serde_json::Value>>(&raw) else {
        diag_eprintln!("ai chat threads: stored file {path:?} is malformed; ignoring it");
        return Vec::new();
    };
    let mut threads: Vec<StoredThread> = values
        .into_iter()
        .filter_map(|value| serde_json::from_value(value).ok())
        .filter(|thread: &StoredThread| !thread.id.is_empty())
        .map(|mut thread| {
            thread.messages = trim_messages(thread.messages);
            thread
        })
        .collect();
    threads.sort_by_key(|t| std::cmp::Reverse(t.updated_at));
    threads.truncate(MAX_THREADS);
    threads
}

/// Insert or replace `thread` (by id), newest first, capped. Pure, so
/// the merge rule is testable without an app handle.
fn upsert_thread(threads: &mut Vec<StoredThread>, thread: StoredThread) {
    let mut thread = thread;
    thread.messages = trim_messages(thread.messages);
    if thread.id.is_empty() {
        return;
    }
    threads.retain(|stored| stored.id != thread.id);
    threads.push(thread);
    threads.sort_by_key(|t| std::cmp::Reverse(t.updated_at));
    threads.truncate(MAX_THREADS);
}

/// Keep the newest messages: the live tail of the conversation is
/// what the next send needs.
fn trim_messages(messages: Vec<StoredChatMessage>) -> Vec<StoredChatMessage> {
    if messages.len() <= MAX_MESSAGES_PER_THREAD {
        return messages;
    }
    messages[messages.len() - MAX_MESSAGES_PER_THREAD..].to_vec()
}

/// Write the whole thread list to disk (atomic: temp file + rename).
/// The list is normalized first — newest first, capped, messages
/// trimmed — so the file never exceeds the caps even when the caller
/// hands in an untrimmed list. Best-effort: `false` when the write
/// failed, so callers can keep the in-memory thread working — but the
/// failure is logged, never swallowed silently. Pure over the path, so
/// the round-trip is testable without an app handle.
fn save_threads_to(path: &Path, threads: &[StoredThread]) -> bool {
    if let Some(parent) = path.parent() {
        if let Err(err) = std::fs::create_dir_all(parent) {
            diag_eprintln!("ai chat threads: could not create {}: {err}", parent.display());
            return false;
        }
    }
    let mut normalized: Vec<StoredThread> = threads
        .iter()
        .map(|thread| {
            let mut thread = thread.clone();
            thread.messages = trim_messages(thread.messages);
            thread
        })
        .collect();
    normalized.sort_by_key(|t| std::cmp::Reverse(t.updated_at));
    normalized.truncate(MAX_THREADS);
    let encoded = serde_json::to_string(&normalized).unwrap_or_default();
    match write_private_record(path, encoded.as_bytes()) {
        Ok(()) => true,
        Err(err) => {
            diag_eprintln!("ai chat threads: could not write {path:?}: {err}");
            false
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static COUNTER: AtomicU64 = AtomicU64::new(0);

    /// A fresh temp path per test, so parallel tests never share a file.
    fn temp_path() -> PathBuf {
        let n = COUNTER.fetch_add(1, Ordering::SeqCst);
        std::env::temp_dir().join(format!("titer-ai-chat-threads-test-{n}-{}.json", std::process::id()))
    }

    fn thread(id: &str, updated_at: u64, messages: usize) -> StoredThread {
        StoredThread {
            id: id.to_string(),
            project_key: "project-a".to_string(),
            provider: "openai".to_string(),
            title: format!("Thread {id}"),
            model: Some("llama3.2:latest".to_string()),
            created_at: updated_at,
            updated_at,
            messages: (0..messages)
                .map(|n| StoredChatMessage {
                    id: format!("msg-{n}"),
                    role: "user".to_string(),
                    content: format!("hello {n}"),
                    model: None,
                    stopped: None,
                    error: None,
                    tool_calls: None,
                })
                .collect(),
        }
    }

    #[test]
    fn threads_round_trip() {
        let path = temp_path();
        let threads = vec![thread("t1", 100, 2), thread("t2", 200, 1)];
        assert!(save_threads_to(&path, &threads));
        let read = read_threads_from(&path);
        // Newest first.
        assert_eq!(read.len(), 2);
        assert_eq!(read[0].id, "t2");
        assert_eq!(read[1], threads[0]);
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn message_error_round_trips_and_old_files_still_read() {
        // Seq 752: a failed turn's error entry persists with the
        // thread; a thread stored before the field existed reads
        // with no error instead of being dropped as malformed.
        let path = temp_path();
        let mut failed = thread("t-failed", 100, 1);
        failed.messages[0].error = Some("The provider stopped responding. Try again.".to_string());
        assert!(save_threads_to(&path, &[failed.clone()]));
        let read = read_threads_from(&path);
        assert_eq!(read[0].messages[0].error, failed.messages[0].error);
        std::fs::write(
            &path,
            r#"[{"id":"old","projectKey":"project-a","provider":"openai","title":"Old","updatedAt":10,"messages":[{"id":"msg-0","role":"assistant","content":"hi"}]}]"#,
        )
        .unwrap();
        let read = read_threads_from(&path);
        assert_eq!(read.len(), 1);
        assert_eq!(read[0].messages[0].error, None);
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn upsert_replaces_by_id() {
        let mut threads = vec![thread("t1", 100, 1)];
        upsert_thread(&mut threads, thread("t1", 300, 2));
        assert_eq!(threads.len(), 1);
        assert_eq!(threads[0].updated_at, 300);
        assert_eq!(threads[0].messages.len(), 2);
    }

    #[test]
    fn malformed_file_reads_as_empty() {
        let path = temp_path();
        std::fs::write(&path, "{ not json").unwrap();
        assert!(read_threads_from(&path).is_empty());
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn malformed_entry_is_dropped_and_the_rest_kept() {
        let path = temp_path();
        // One entry is missing its id; the other two are fine.
        std::fs::write(
            &path,
            r#"[{"id":"good-1","projectKey":"project-a","provider":"openai","title":"Good","updatedAt":10,"messages":[]},{"projectKey":"project-a","provider":"openai","title":"Bad","updatedAt":20,"messages":[]},{"id":"good-2","projectKey":"project-a","provider":"openai","title":"Good 2","updatedAt":30,"messages":[]}]"#,
        )
        .unwrap();
        let read = read_threads_from(&path);
        assert_eq!(read.iter().map(|thread| thread.id.as_str()).collect::<Vec<_>>(), ["good-2", "good-1"]);
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn caps_keep_the_newest_threads_and_messages() {
        let path = temp_path();
        let mut threads: Vec<StoredThread> = (0..(MAX_THREADS + 10))
            .map(|n| thread(&format!("t{n}"), n as u64, MAX_MESSAGES_PER_THREAD + 50))
            .collect();
        // A thread with more than the cap keeps its newest messages.
        assert_eq!(threads[0].messages.len(), MAX_MESSAGES_PER_THREAD + 50);
        upsert_thread(&mut threads, thread("t-new", 10_000, 1));
        assert_eq!(threads.len(), MAX_THREADS);
        assert_eq!(threads[0].id, "t-new");
        assert_eq!(threads[0].messages.len(), 1);
        // The oldest threads fell off.
        assert!(save_threads_to(&path, &threads));
        let read = read_threads_from(&path);
        assert_eq!(read.len(), MAX_THREADS);
        // The newest kept thread's messages were trimmed to the newest
        // 200 on the round-trip.
        let kept = read.iter().find(|thread| thread.id == format!("t{}", MAX_THREADS + 9)).unwrap();
        assert_eq!(kept.messages.len(), MAX_MESSAGES_PER_THREAD);
        assert_eq!(kept.messages[0].id, format!("msg-{}", 50));
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn delete_removes_by_id() {
        let path = temp_path();
        let threads = vec![thread("t1", 100, 1), thread("t2", 200, 1)];
        assert!(save_threads_to(&path, &threads));
        let mut stored = read_threads_from(&path);
        stored.retain(|thread| thread.id != "t1");
        assert!(save_threads_to(&path, &stored));
        let read = read_threads_from(&path);
        assert_eq!(read.len(), 1);
        assert_eq!(read[0].id, "t2");
        let _ = std::fs::remove_file(&path);
    }
}
