use super::*;
use rmcp::{handler::server::wrapper::Parameters, tool, tool_router, Json};
use std::time::Duration;

// Sweep 173 B1 (lane 2) tools: the reproducibility libraries wired to
// agents — provenance manifest, RO-Crate archive export, project diff
// + selective merge, and the script dry-run preview. The frontend
// jobs live in src/store/mcp-repro.ts; the File-menu twins are Export
// RO-Crate Archive… / Export Provenance Manifest… / Compare with
// Project File… and the Run Script dialog's Preview button.
//
// Safety split: provenance + preview are read-only (default-on read
// group; a preview runs on a clone, executes no effects and reads no
// files). The RO-Crate export writes a file (export group, opt-in).
// The diff reads another project file from disk (project group,
// opt-in, like open/merge). Applying a selective merge can delete
// sheets (destructive group, opt-in, confirm-first below).

impl TiterMcpServer {
    /// Run one frontend job for a reproducibility tool and log the
    /// call: resolve the project, enqueue, wait, cap the payload,
    /// log ids/paths/counts only (never script text or cell values).
    async fn run_repro_job(
        &self,
        tool: &str,
        project_id: Option<String>,
        action: &str,
        job_args: serde_json::Value,
        call_args: serde_json::Value,
        timeout: Duration,
    ) -> Result<Json<serde_json::Value>, String> {
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(project_id.as_deref())?;
            let job = self.state.enqueue_job(&project_id, action, job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, timeout).await?;
            if done.status == JobStatus::Done {
                let mut out = done.result.ok_or_else(|| "The job finished without reporting a result.".to_string())?;
                cap_tool_payload(&mut out);
                Ok(out)
            } else {
                Err(done.error.unwrap_or_else(|| "The job failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call(tool, call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call(tool, call_args, false, Some(&e));
                Err(e)
            }
        }
    }

}

#[tool_router(router = tools_repro, vis = "pub(super)")]
impl TiterMcpServer {
    /// Read the project's provenance manifest: Titer/R/webR/package
    /// versions, per-table SHA-256 digests, excluded-cell counts and
    /// analysis parameters. Read-only.
    #[tool(
        name = "titer_read_provenance",
        description = "Read the project's provenance manifest: Titer version, pinned R/webR/package versions, a SHA-256 per table over its full data (columns, rows, groups, exclusions, formulas), excluded-cell counts, and each analysis's type and parameters. Read-only. This is the same document File > Export Provenance Manifest writes and titer_export_ro_crate bundles as provenance.json. Oversized answers are truncated with truncated:true.",
        annotations(
            title = "Read provenance manifest",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn read_provenance(
        &self,
        Parameters(args): Parameters<GetPreferencesArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        self.run_repro_job(
            "titer_read_provenance",
            args.project_id.clone(),
            "read-provenance",
            serde_json::json!({}),
            serde_json::json!({ "project_id": args.project_id }),
            Duration::from_secs(30),
        )
        .await
    }

    /// Export a FAIR RO-Crate 1.1 archive (.zip): project.hlx,
    /// provenance.json, report.md, one canonical CSV per table, and
    /// ro-crate-metadata.json with a SHA-256 per bundled file.
    /// Export group (opt-in): it writes a file.
    #[tool(
        name = "titer_export_ro_crate",
        description = "Export a FAIR RO-Crate 1.1 reproducible archive (.zip): the project (project.hlx), its provenance manifest (provenance.json), a Markdown report, one canonical CSV per table, and ro-crate-metadata.json carrying a SHA-256 checksum for every bundled file — File > Export RO-Crate Archive. path omitted = beside the project file, else <Documents>/Titer Exports (a taken name gets \" (2)\", …; an explicit path is overwritten). title/description are recorded in the archive metadata. Returns the written path, the bundled file list and the byte count. Export group (opt-in).",
        annotations(
            title = "Export RO-Crate archive",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn export_ro_crate(
        &self,
        Parameters(args): Parameters<ExportRoCrateArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({
            "project_id": args.project_id, "path": args.path, "title": args.title,
        });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            let path = match &args.path {
                Some(p) if !p.trim().is_empty() => ensure_export_extension(p, "zip"),
                _ => self.default_export_path(&project_id, "", "Titer RO-Crate", "zip")?.to_string_lossy().into_owned(),
            };
            let job_args = serde_json::json!({
                "path": path, "title": args.title, "description": args.description,
            });
            // 120 s, like the other exports: hashing every table of a
            // large project is the slow part.
            let job = self.state.enqueue_job(&project_id, "export-ro-crate", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(120)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The export finished without reporting a result.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "The export failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_export_ro_crate", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_export_ro_crate", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Diff this project against another .hlx file, sheet by sheet
    /// and cell by cell. Read-only, but it reads a file from disk
    /// (project group, opt-in).
    #[tool(
        name = "titer_diff_project",
        description = "Compare this project with another Titer project file (.hlx only — a Prism import mints fresh sheet ids, so it cannot diff sheet by sheet; use titer_merge_project to append its sheets): added/removed/modified/unchanged counts, each changed sheet with its cell changes, column changes and changed keys, a Markdown summary, and whether sheet order changed. Read-only; nothing is applied. Feed chosen sheet ids to titer_apply_selective_merge. The path must be a local file, never a URL. Project group (opt-in): it reads a file from disk. Oversized answers are truncated with truncated:true.",
        annotations(
            title = "Diff against project file",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn diff_project(
        &self,
        Parameters(args): Parameters<DiffProjectArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "project_id": args.project_id, "path": args.path });
        if let Err(e) = check_hlx_path(&args.path) {
            self.state.log_call("titer_diff_project", call_args, false, Some(&e));
            return Err(e);
        }
        self.run_repro_job(
            "titer_diff_project",
            args.project_id.clone(),
            "diff-project",
            serde_json::json!({ "path": args.path }),
            call_args,
            Duration::from_secs(60),
        )
        .await
    }

    /// Apply per-sheet accept/reject decisions from a diff, as one
    /// undo step. Destructive group (opt-in) + confirm: accepting a
    /// removed sheet deletes it here.
    #[tool(
        name = "titer_apply_selective_merge",
        description = "Apply chosen changes from another .hlx file (File > Compare with Project File): decisions maps sheet ids from titer_diff_project to \"accept\" or \"reject\"; sheets not named are rejected, and a decision naming a sheet the fresh diff does not list refuses as stale. Accepting an added/modified sheet takes the other file's version; accepting a removed sheet deletes it from this project. One undo step; sheets whose parent was not taken move to the top level and are named in reparented_ids. Destructive group (opt-in): the first call (without confirm) returns needs_confirm with a warning and changes nothing; repeat with confirm true and the project_id from that response to apply.",
        annotations(
            title = "Apply selective merge",
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn apply_selective_merge(
        &self,
        Parameters(args): Parameters<ApplySelectiveMergeArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        // The log carries the path, decision counts and the confirm
        // flag, never sheet contents.
        let accepted = args.decisions.values().filter(|v| v.as_str() == "accept").count();
        let call_args = serde_json::json!({
            "project_id": args.project_id, "path": args.path,
            "decisions": args.decisions.len(), "accepted": accepted,
            "confirm": args.confirm,
        });
        let result: Result<serde_json::Value, String> = async {
            // Confirm binding: the confirmed repeat must name the
            // project the warning was about, never re-resolve the
            // most recently published window.
            if args.confirm && args.project_id.is_none() {
                return Err("Repeat with confirm: true and the project_id from the needs_confirm response, so the merge lands in the project the warning named.".into());
            }
            check_hlx_path(&args.path)?;
            for (id, value) in &args.decisions {
                if value != "accept" && value != "reject" {
                    return Err(format!(
                        "Decision for sheet “{id}” must be \"accept\" or \"reject\", not “{value}”."
                    ));
                }
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            if !args.confirm {
                return Ok(serde_json::json!({
                    "project_id": project_id,
                    "needs_confirm": true,
                    "warning": format!(
                        "Applying {accepted} accepted change(s) from “{}” to project {} replaces the accepted sheets with the other file's versions and deletes any accepted removed sheets. The change is one Undo step in Titer, but nothing is written to disk until the project is saved. Repeat with confirm: true and project_id \"{}\" to apply it.",
                        args.path, project_id, project_id
                    ),
                }));
            }
            let job_args = serde_json::json!({ "path": args.path, "decisions": args.decisions });
            let job = self.state.enqueue_job(&project_id, "apply-selective-merge", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(60)).await?;
            if done.status == JobStatus::Done {
                done.result
                    .ok_or_else(|| "The merge finished without reporting a result.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "The merge failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_apply_selective_merge", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_apply_selective_merge", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Dry-run a Prism script: what it would create, modify and
    /// delete, and the effects it would pending — nothing applied,
    /// no effect executed, no file read. Destructive group (opt-in):
    /// it still executes the script engine on a copy.
    #[tool(
        name = "titer_preview_script",
        description = "Dry-run a Prism script against this project without applying anything (the Run Script dialog's Preview): reports the sheets it would create, modify (with the changes) and delete, the pending effects (exports, saves, print — reported, never executed), the script log, and a Markdown summary. files supplies Import contents inline (name -> text); the preview never reads the disk. A script that stops reports ok:false with the error line instead of failing the call. Nothing is applied, but the preview still executes the script engine on a copy, so it lives in the destructive group (opt-in) with the other script tools: preview first, then titer_run_script to apply. Script text is capped at 256K characters and supplied Import contents at 1M characters in total. Oversized answers are truncated with truncated:true.",
        annotations(
            title = "Preview script (dry run)",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn preview_script(
        &self,
        Parameters(args): Parameters<PreviewScriptArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        // The log carries the script's length and the supplied file
        // names, never the script text itself.
        let call_args = serde_json::json!({
            "project_id": args.project_id,
            "script_chars": args.script.chars().count(),
            "files": args.files.as_ref().map(|f| f.keys().collect::<Vec<_>>()),
        });
        // Sweep 175 C3: cap the dry-run input — a preview executes
        // the script engine, so an unbounded script/files payload is
        // an unbounded compute/memory ask from the client.
        const PREVIEW_SCRIPT_MAX_CHARS: usize = 256 * 1024;
        const PREVIEW_FILES_MAX_CHARS: usize = 1024 * 1024;
        let files_chars: usize = args
            .files
            .as_ref()
            .map(|f| f.values().map(|v| v.chars().count()).sum())
            .unwrap_or(0);
        if args.script.chars().count() > PREVIEW_SCRIPT_MAX_CHARS
            || files_chars > PREVIEW_FILES_MAX_CHARS
        {
            let e = format!(
                "script preview input is too large (script {} chars, files {} chars; limits {} and {}) — split the script or trim the Import contents.",
                args.script.chars().count(),
                files_chars,
                PREVIEW_SCRIPT_MAX_CHARS,
                PREVIEW_FILES_MAX_CHARS
            );
            self.state.log_call("titer_preview_script", call_args, false, Some(&e));
            return Err(e);
        }
        if args.script.trim().is_empty() {
            let e = "“script” is empty — pass the Prism script text to preview.".to_string();
            self.state.log_call("titer_preview_script", call_args, false, Some(&e));
            return Err(e);
        }
        self.run_repro_job(
            "titer_preview_script",
            args.project_id.clone(),
            "preview-script",
            serde_json::json!({ "script": args.script, "files": args.files }),
            call_args,
            Duration::from_secs(30),
        )
        .await
    }
}

/// A diff/merge target must be a local `.hlx` file that exists —
/// checked before enqueueing so a bad path fails plainly, like the
/// merge tool's own gate.
fn check_hlx_path(path: &str) -> Result<(), String> {
    let lower = path.trim().to_lowercase();
    if !lower.ends_with(".hlx") {
        return Err(format!(
            "“{path}” is not a .hlx project file — diff and selective merge compare Titer projects (.hlx) sheet by sheet; use titer_merge_project to append a Prism file's sheets."
        ));
    }
    if !std::path::Path::new(path).is_file() {
        return Err(format!("No file at “{path}” — check the path and ask again."));
    }
    Ok(())
}
