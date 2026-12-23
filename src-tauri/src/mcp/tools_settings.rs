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
                done.result.ok_or_else(|| "The job finished without reporting a result.".to_string())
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
}
