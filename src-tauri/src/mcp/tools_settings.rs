use super::*;
use rmcp::{handler::server::wrapper::Parameters, tool, tool_router, Json};
use std::time::Duration;

// Seq 964 remainder tools: the read-only AI-provider listing and the
// feedback-sharing choice (both Rust-native — the records live in the
// shell, and no key material may transit the frontend job channel),
// plus the template/gallery tools, which dispatch to the frontend
// like the preference tools in tools_graphs.rs.

#[tool_router(router = tools_settings, vis = "pub(super)")]
impl TiterMcpServer {
    /// Run one frontend job for a tool and log the call, the shape the
    /// preference tools use: resolve the project, enqueue, wait, log
    /// ids/choices only (never file contents or user text).
    async fn run_settings_job(
        &self,
        tool: &str,
        project_id: Option<String>,
        action: &str,
        job_args: serde_json::Value,
        call_args: serde_json::Value,
    ) -> Result<Json<serde_json::Value>, String> {
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(project_id.as_deref())?;
            let job = self.state.enqueue_job(&project_id, action, job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                // Sweep 170: cap like every other read — a saved-
                // script list carries every script's full text and
                // was returned unbounded, unlike titer_read_job's
                // capped payload for the same result.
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

    /// List the AI providers Titer can connect to and which one is configured (provider, its models, the selected model, whether hosted sending is allowed). Read-only and metadata only: API keys, key fingerprints and custom endpoints are never exposed, and configuring a provider stays in Settings → AI Connections.
    #[tool(
        name = "titer_list_ai_providers",
        description = "List the AI providers Titer can connect to (Ollama local, OpenAI, Anthropic, Google Gemini, Muse (Meta), OpenRouter, DeepSeek, Qwen, Kimi, GLM, custom OpenAI-compatible) and which one is configured, with its model list, selected model and hosted-sending consent. Read-only metadata only: API keys, key fingerprints and custom endpoints are never exposed over MCP, and the OS keychain is not read. Configuring a provider stays in Settings → AI Connections.",
        annotations(
            title = "List AI providers",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn list_ai_providers(
        &self,
        Parameters(_args): Parameters<GetPreferencesArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let result = app_handle_or_err(&self.state).map(|app| crate::ai::ai_provider_listing(&app));
        match result {
            Ok(out) => {
                self.state.log_call("titer_list_ai_providers", serde_json::json!({}), true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_list_ai_providers", serde_json::json!({}), false, Some(&e));
                Err(e)
            }
        }
    }

    /// Set whether feedback is shared with the Titer team. Feedback group (opt-in): the default-on settings tools can read the choice (titer_get_preferences) but never flip this consent.
    #[tool(
        name = "titer_set_feedback_sharing",
        description = "Set whether feedback sent with titer_send_feedback is also shared with the Titer team (true) or stays on this computer only (false) — the Settings → Preferences → Feedback choice. This tool is in the opt-in feedback group: enabling that group is what lets an agent change this consent.",
        annotations(
            title = "Set feedback sharing",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn set_feedback_sharing(
        &self,
        Parameters(args): Parameters<SetFeedbackSharingArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({ "sharing": args.sharing });
        let result: Result<serde_json::Value, String> = (|| {
            let app = app_handle_or_err(&self.state)?;
            let dir = self.state.ensure_dir(&app)?;
            write_feedback_consent(&dir, args.sharing)?;
            Ok(serde_json::json!({ "feedbackSharing": read_feedback_consent(&dir) }))
        })();
        match result {
            Ok(out) => {
                self.state.log_call("titer_set_feedback_sharing", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_set_feedback_sharing", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// List templates: the built-in new-project templates (the ids titer_create_project takes), the registered template folders, and the shared .pzt templates in them (open one with titer_open_project). Read-only.
    #[tool(
        name = "titer_list_templates",
        description = "List templates: the built-in new-project templates (id, name, description, table type — pass an id as titer_create_project's template), the registered template folders, and the shared .pzt templates those folders hold (open one with titer_open_project; it opens untitled). Read-only.",
        annotations(
            title = "List templates",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn list_templates(
        &self,
        Parameters(args): Parameters<GetPreferencesArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        self.run_settings_job(
            "titer_list_templates",
            args.project_id.clone(),
            "list-templates",
            serde_json::json!({}),
            serde_json::json!({ "project_id": args.project_id }),
        )
        .await
    }

    /// Register or unregister a template folder (the Welcome dialog's registry). A duplicate, the whole drive, a full registry or an unknown folder refuses by name.
    #[tool(
        name = "titer_manage_template_folders",
        description = "Register (action \"add\", optionally shared=true for a team folder) or unregister (action \"remove\") a template folder — the Welcome dialog's registry, whose .pzt files titer_list_templates then lists. A duplicate, the whole drive, a full registry (10) or removing an unregistered folder refuses by name.",
        annotations(
            title = "Manage template folders",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn manage_template_folders(
        &self,
        Parameters(args): Parameters<ManageTemplateFoldersArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({
            "project_id": args.project_id, "action": args.action, "path": args.path, "shared": args.shared,
        });
        let job_args = serde_json::json!({
            "action": args.action, "path": args.path, "shared": args.shared,
        });
        self.run_settings_job(
            "titer_manage_template_folders",
            args.project_id.clone(),
            "manage-template-folders",
            job_args,
            call_args,
        )
        .await
    }

    /// Write the current project as a template, example or method file (File ▸ Save As Template/Example/Method with the path named). Export group (opt-in): it writes a file. The project keeps its own path and dirty state.
    #[tool(
        name = "titer_save_as_template",
        description = "Write the current project as a template (kind \"template\", .pzt), example (kind \"example\", .pzt) or method (kind \"method\", .pzm) file at a local path — File → Save As Template/Example/Method with the path named instead of picked. Optional name/description/instructions show when the file is opened. The project keeps its own path and dirty state. Export group (opt-in).",
        annotations(
            title = "Save as template",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn save_as_template(
        &self,
        Parameters(args): Parameters<SaveAsTemplateArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        // The log carries kind + path, never the name/description text.
        let call_args = serde_json::json!({
            "project_id": args.project_id, "kind": args.kind, "path": args.path,
        });
        let job_args = serde_json::json!({
            "kind": args.kind, "path": args.path, "name": args.name,
            "description": args.description, "instructions": args.instructions,
        });
        self.run_settings_job(
            "titer_save_as_template",
            args.project_id.clone(),
            "save-as-template",
            job_args,
            call_args,
        )
        .await
    }

    /// List the Gallery: every graph in the project in sidebar order, with its chart type and table. Read-only.
    #[tool(
        name = "titer_list_gallery",
        description = "List the Gallery: every graph in the project in sidebar order, with its id, name, chart type and the table it belongs to. Read-only; duplicate several at once with titer_duplicate_gallery_graphs.",
        annotations(
            title = "List gallery",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn list_gallery(
        &self,
        Parameters(args): Parameters<GetPreferencesArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        self.run_settings_job(
            "titer_list_gallery",
            args.project_id.clone(),
            "list-gallery",
            serde_json::json!({}),
            serde_json::json!({ "project_id": args.project_id }),
        )
        .await
    }

    /// Duplicate several gallery graphs as one undo step (the Gallery's batch duplicate). Every id must be a gallery graph.
    #[tool(
        name = "titer_duplicate_gallery_graphs",
        description = "Duplicate several gallery graphs as one undo step (the Gallery's batch duplicate). graph_ids are gallery graph ids from titer_list_gallery; an unknown id refuses the batch before anything is duplicated. Returns each source id with its new graph and table ids.",
        annotations(
            title = "Duplicate gallery graphs",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn duplicate_gallery_graphs(
        &self,
        Parameters(args): Parameters<DuplicateGalleryGraphsArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({
            "project_id": args.project_id, "graph_ids": args.graph_ids,
        });
        let job_args = serde_json::json!({ "graph_ids": args.graph_ids });
        self.run_settings_job(
            "titer_duplicate_gallery_graphs",
            args.project_id.clone(),
            "duplicate-gallery-graphs",
            job_args,
            call_args,
        )
        .await
    }

    /// List the scripts saved in the project (the Run Script dialog's
    /// saved-scripts panel), with each script's text and its
    /// run-on-open/close hooks. Read-only.
    #[tool(
        name = "titer_list_saved_scripts",
        description = "List the scripts saved in the project (File > Run Script's saved-scripts panel): each script's id, name, text, and whether it runs automatically when the project opens (runOnOpen) or closes (runOnClose). Read-only. Save or update one with titer_save_saved_script, remove one with titer_delete_saved_script (both destructive group, opt-in), run text now with titer_run_script. Oversized answers are truncated with truncated:true.",
        annotations(
            title = "List saved scripts",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn list_saved_scripts(
        &self,
        Parameters(args): Parameters<GetPreferencesArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        self.run_settings_job(
            "titer_list_saved_scripts",
            args.project_id.clone(),
            "list-saved-scripts",
            serde_json::json!({}),
            serde_json::json!({ "project_id": args.project_id }),
        )
        .await
    }

    /// Save a script in the project, or update a saved one (by
    /// script_id, or by saving under its existing name as the dialog
    /// does). Destructive group (opt-in) + confirm: a script with a
    /// run-on-open/close hook executes automatically, and saved
    /// scripts travel with the project file. The first call (without
    /// confirm) returns needs_confirm and changes nothing.
    #[tool(
        name = "titer_save_saved_script",
        description = "Save a Prism script in the project (File > Run Script's saved-scripts panel), or update a saved one: pass script_id to update that script (a rename onto another script's name refuses), or omit it to save under name — an existing script of that name is updated in place, a new name creates one. text is the Prism script text, as titer_run_script takes. run_on_open / run_on_close make the script run automatically when the project opens or closes; omit a hook to keep its saved value (off for a new script). The change is one undo step and reaches the project file when the project is saved. Destructive group (opt-in): the first call (without confirm) returns needs_confirm with a warning and changes nothing; repeat with confirm true and the project_id from that response to save.",
        annotations(
            title = "Save saved script",
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn save_saved_script(
        &self,
        Parameters(args): Parameters<SaveSavedScriptArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        // The log carries ids, the name, hook choices and the text's
        // length, never the script text itself.
        let call_args = serde_json::json!({
            "project_id": args.project_id, "script_id": args.script_id, "name": args.name,
            "text_chars": args.text.chars().count(),
            "run_on_open": args.run_on_open, "run_on_close": args.run_on_close,
            "confirm": args.confirm,
        });
        let result: Result<serde_json::Value, String> = async {
            // Confirm binding: the confirmed repeat must name the
            // project the warning was about, never re-resolve the
            // most recently published window (it may have changed).
            if args.confirm && args.project_id.is_none() {
                return Err("Repeat with confirm: true and the project_id from the needs_confirm response, so the save lands in the project the warning named.".into());
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            if args.name.trim().is_empty() {
                return Err("“name” is empty — pass the name to save the script under.".into());
            }
            if args.text.trim().is_empty() {
                return Err("“text” is empty — pass the Prism script text to save.".into());
            }
            if !args.confirm {
                return Ok(serde_json::json!({
                    "project_id": project_id,
                    "needs_confirm": true,
                    "warning": format!(
                        "Saving the script “{}” in project {} stores it in the project file, where it travels to whoever opens the project next. If its Run on open or Run on close hook is on, the script then runs by itself when the project opens or closes, replacing project content as titer_run_script does. The change is one Undo step in Titer, but nothing is written to disk until the project is saved. Repeat with confirm: true and project_id \"{}\" to save it.",
                        args.name.trim(),
                        project_id,
                        project_id
                    ),
                }));
            }
            let job_args = serde_json::json!({
                "script_id": args.script_id, "name": args.name, "text": args.text,
                "run_on_open": args.run_on_open, "run_on_close": args.run_on_close,
            });
            let job = self.state.enqueue_job(&project_id, "save-saved-script", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The job finished without reporting a result.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "The job failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_save_saved_script", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_save_saved_script", call_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Delete one script saved in the project, by id. Destructive
    /// group (opt-in) + confirm; an unknown id refuses.
    #[tool(
        name = "titer_delete_saved_script",
        description = "Delete one script saved in the project, by script_id (see titer_list_saved_scripts) — the Run Script dialog's Delete. The change is one undo step and reaches the project file when the project is saved. Destructive group (opt-in): the first call (without confirm) returns needs_confirm with a warning and changes nothing; repeat with confirm true and the project_id from that response to delete. An unknown id refuses.",
        annotations(
            title = "Delete saved script",
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn delete_saved_script(
        &self,
        Parameters(args): Parameters<DeleteSavedScriptArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let call_args = serde_json::json!({
            "project_id": args.project_id, "script_id": args.script_id, "confirm": args.confirm,
        });
        let result: Result<serde_json::Value, String> = async {
            if args.confirm && args.project_id.is_none() {
                return Err("Repeat with confirm: true and the project_id from the needs_confirm response, so the delete lands in the project the warning named.".into());
            }
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            if args.script_id.trim().is_empty() {
                return Err("“script_id” is empty — pass a saved script's id (see titer_list_saved_scripts).".into());
            }
            if !args.confirm {
                return Ok(serde_json::json!({
                    "project_id": project_id,
                    "script_id": args.script_id,
                    "needs_confirm": true,
                    "warning": format!("Deleting this saved script removes it from project {project_id}, including any Run on open/close hook it carries. The change is one Undo step in Titer, but nothing is written to disk until the project is saved. Repeat with confirm: true and project_id \"{project_id}\" to delete it."),
                }));
            }
            let job_args = serde_json::json!({ "script_id": args.script_id });
            let job = self.state.enqueue_job(&project_id, "delete-saved-script", job_args, serde_json::json!({}))?;
            let done = self.state.await_job(&job.job_id, Duration::from_secs(30)).await?;
            if done.status == JobStatus::Done {
                done.result.ok_or_else(|| "The job finished without reporting a result.".to_string())
            } else {
                Err(done.error.unwrap_or_else(|| "The job failed.".to_string()))
            }
        }
        .await;
        match result {
            Ok(out) => {
                self.state.log_call("titer_delete_saved_script", call_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_delete_saved_script", call_args, false, Some(&e));
                Err(e)
            }
        }
    }
}
