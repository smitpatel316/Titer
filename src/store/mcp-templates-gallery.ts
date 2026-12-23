// Template + gallery jobs for the MCP dispatcher (seq 964 remainder,
// store-action vs dispatch recount): `titer_list_templates`,
// `titer_manage_template_folders`, `titer_save_as_template`,
// `titer_list_gallery` and `titer_duplicate_gallery_graphs`.
//
// What the recount found already covered, so no tool here: applying a
// built-in template (`titer_create_project` template param), opening
// a shared .pzt (`titer_open_project`, untitled), applying a method
// (`titer_apply_method`), and the gallery batch rename / highlight /
// resize / recolor / export / send operations, which the per-node
// tools (`titer_rename_node`, `titer_update_sheet_metadata`,
// `titer_update_graph`, the export group) already reach one graph at
// a time. Batch duplicate was the one gallery operation with no
// per-node equivalent that keeps the batch one undo step, so it gets
// a tool; batch print stays the user's File ▸ Print (the print
// settings themselves are agent-settable via `titer_set_preference`).
import type { McpJob } from "../native";
import { isNative, listTemplateFiles, readImageBytes } from "../native";
import { FIGURE_IMAGE_MAX_DATA_URL } from "../lib/figure";
import { argsOf, jobErr, need } from "./mcp-job-helpers";
import {
  addTemplateFolder,
  loadTemplateFolders,
  MAX_TEMPLATE_FOLDERS,
  removeTemplateFolder,
  saveTemplateFolders,
  sharedTemplatesForFolder,
  TEMPLATES,
  type TemplateFolder,
} from "../lib/templates";
import {
  METHOD_FILE_EXTENSION,
  TEMPLATE_FILE_EXTENSION,
  TEMPLATE_NAME_MAX,
  TEMPLATE_TEXT_MAX,
  type TemplateInfo,
  type TemplateKind,
} from "../lib/template";
import { serializeProjectFile } from "../lib/project-file";
import { galleryItems, type GalleryBatchDuplicateResult } from "../lib/gallery";
import type { DocumentState } from "./mcp-document";
import type { ExportIo } from "./mcp-export";

/** What the template/gallery jobs need from the app, injected so the
 *  node harness can drive them without a webview. */
export interface TemplateGalleryDeps {
  getState: () => DocumentState;
  exportIo?: ExportIo;
  /** List one template folder's files (default: the native call; a
   *  folder that can't be read lists nothing, as in the Welcome
   *  dialog, instead of failing the whole listing). */
  listTemplateFiles?: (path: string) => Promise<string[]>;
  /** Duplicate gallery graphs as one undo step (the store action). */
  duplicateGalleryGraphs?: (ids: string[]) => GalleryBatchDuplicateResult;
}

const folderListing = (folders: TemplateFolder[]) => ({
  folders: folders.map((folder) => ({ path: folder.path, shared: folder.shared })),
});

/** `titer_list_templates`: the built-in templates (the ids
 *  `titer_create_project` takes), the registered template folders,
 *  and the shared .pzt templates those folders hold (open one with
 *  `titer_open_project`). Read-only. */
export async function executeListTemplates(
  _job: McpJob,
  deps: TemplateGalleryDeps,
): Promise<{ result: Record<string, unknown> }> {
  const folders = loadTemplateFolders();
  const listFiles =
    deps.listTemplateFiles ?? (isNative ? listTemplateFiles : async () => [] as string[]);
  const shared = (
    await Promise.all(
      folders.map((folder) =>
        listFiles(folder.path)
          .then((files) => sharedTemplatesForFolder(folder, files, {}))
          .catch(() => []),
      ),
    )
  ).flat();
  return {
    result: {
      templates: TEMPLATES.map((template) => ({
        id: template.id,
        name: template.name,
        description: template.description,
        tableType: template.tableType,
        kind: template.kind,
      })),
      ...folderListing(folders),
      sharedTemplates: shared.map((entry) => ({
        id: entry.id,
        name: entry.name,
        ...(entry.description ? { description: entry.description } : {}),
        path: entry.path,
        folderPath: entry.folderPath,
        shared: entry.shared,
      })),
    },
  };
}

/** `titer_manage_template_folders`: register or unregister a template
 *  folder (the Welcome dialog's registry). Refusals name the reason —
 *  the registry helpers' silent no-ops (duplicate, root, full,
 *  unknown) would otherwise read as success. */
export function executeManageTemplateFolders(
  job: McpJob,
): { result: Record<string, unknown> } {
  const args = argsOf(job);
  const action = args.action;
  if (action !== "add" && action !== "remove")
    throw jobErr(job, `needs action "add" or "remove"; got ${JSON.stringify(action) ?? "nothing"}.`);
  const path = args.path;
  if (typeof path !== "string" || path.trim() === "" || path.includes("\0"))
    throw jobErr(job, "needs the template folder's path, a local folder path.");
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path.trim()))
    throw jobErr(job, "the template folder path must be a local folder, never a URL.");
  const folders = loadTemplateFolders();
  if (action === "add") {
    if (args.shared !== undefined && args.shared !== null && typeof args.shared !== "boolean")
      throw jobErr(job, "shared must be true or false when given.");
    const next = addTemplateFolder(folders, { path, shared: args.shared === true });
    if (next === folders) {
      const trimmed = path.trim().replace(/\/+$/, "");
      if (trimmed === "")
        throw jobErr(job, "the whole drive is never a template folder — name a folder inside it.");
      if (folders.length >= MAX_TEMPLATE_FOLDERS)
        throw jobErr(job, `the template folder registry is full (${MAX_TEMPLATE_FOLDERS} folders); remove one first.`);
      throw jobErr(job, `the template folder “${path}” is already registered.`);
    }
    saveTemplateFolders(next);
    if (JSON.stringify(loadTemplateFolders()) !== JSON.stringify(next))
      throw jobErr(job, "the template folder registry could not be saved — the write did not stick (storage unavailable or full).");
    return { result: folderListing(next) };
  }
  const next = removeTemplateFolder(folders, path);
  if (next.length === folders.length)
    throw jobErr(job, `the template folder “${path}” is not registered.`);
  saveTemplateFolders(next);
  if (JSON.stringify(loadTemplateFolders()) !== JSON.stringify(next))
    throw jobErr(job, "the template folder registry could not be saved — the write did not stick (storage unavailable or full).");
  return { result: folderListing(next) };
}

const TEMPLATE_KINDS: readonly TemplateKind[] = ["template", "example", "method"];

/** `titer_save_as_template`: write the current project as a template
 *  (.pzt), example (.pzt) or method (.pzm) file — File ▸ Save As
 *  Template/Example/Method with the path named instead of picked.
 *  The current project keeps its own path and dirty state. Export
 *  group (opt-in): it writes a file. */
export async function executeSaveAsTemplate(
  job: McpJob,
  deps: TemplateGalleryDeps,
): Promise<{ result: Record<string, unknown> }> {
  const args = argsOf(job);
  const kind = args.kind;
  if (typeof kind !== "string" || !(TEMPLATE_KINDS as readonly string[]).includes(kind))
    throw jobErr(job, `needs kind "template", "example" or "method"; got ${JSON.stringify(kind) ?? "nothing"}.`);
  const path = args.path;
  if (typeof path !== "string" || path.trim() === "" || path.includes("\0"))
    throw jobErr(job, "needs the path to write, a local file path.");
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path.trim()))
    throw jobErr(job, "the path must be a local file, never a URL.");
  const ext = kind === "method" ? METHOD_FILE_EXTENSION : TEMPLATE_FILE_EXTENSION;
  if (!path.toLowerCase().endsWith(`.${ext}`))
    throw jobErr(job, `a ${kind} file ends in .${ext}; “${path}” does not.`);
  const info: TemplateInfo = { kind: kind as TemplateKind };
  for (const [field, max] of [
    ["name", TEMPLATE_NAME_MAX],
    ["description", TEMPLATE_TEXT_MAX],
    ["instructions", TEMPLATE_TEXT_MAX],
  ] as const) {
    const value = args[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== "string" || value.length > max)
      throw jobErr(job, `${field} must be a string of at most ${max} characters.`);
    if (value.trim() !== "") info[field] = value.trim();
  }
  const io = need(job, deps.exportIo, "write a template file");
  const state = deps.getState();
  // Linked images (CodeRabbit #517): a template opens untitled, so a
  // relative image reference would resolve nowhere. Embed linked
  // panels into the exported copy (original project untouched), or
  // refuse by name when the bytes cannot be read — never write a
  // template whose pictures silently break.
  const nodes = { ...state.nodes };
  for (const node of Object.values(nodes)) {
    if (!node.panels?.some((panel) => panel.kind === "image" && panel.image && !panel.imageData))
      continue;
    const panels = [];
    for (const panel of node.panels) {
      if (panel.kind !== "image" || !panel.image || panel.imageData) {
        panels.push(panel);
        continue;
      }
      const ext = panel.image.path.split(".").pop()?.toLowerCase() ?? "";
      const mime = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp", svg: "image/svg+xml", tif: "image/tiff", tiff: "image/tiff" }[ext];
      let b64: string;
      try {
        if (!mime) throw new Error("unsupported image type");
        b64 = await readImageBytes(panel.image.path, {
          projectPath: state.filePath,
          approvedAbsolute: panel.image.approvedAbsolute === true,
        });
      } catch {
        throw jobErr(
          job,
          `the linked image “${panel.imageName ?? panel.image.path}” could not be embedded into the template — embed it in the project first (Figure ▸ image panel), then save the template again.`,
        );
      }
      const dataUrl = `data:${mime};base64,${b64}`;
      if (dataUrl.length > FIGURE_IMAGE_MAX_DATA_URL)
        throw jobErr(job, `the linked image “${panel.imageName ?? panel.image.path}” is too large to embed in a template.`);
      panels.push({ ...panel, imageData: dataUrl, image: undefined });
    }
    nodes[node.id] = { ...node, panels };
  }
  const text = serializeProjectFile({ ...state, nodes, template: info });
  await io.writeFile(path, new TextEncoder().encode(text));
  return { result: { path, kind, ...(info.name ? { name: info.name } : {}) } };
}

/** `titer_list_gallery`: every graph in the project, in sidebar
 *  order, with its chart type and table — the Gallery sheet's list.
 *  Read-only. */
export function executeListGallery(
  _job: McpJob,
  deps: TemplateGalleryDeps,
): { result: Record<string, unknown> } {
  const state = deps.getState();
  return { result: { items: galleryItems(state.nodes, state.rootOrder, state.childOrder) } };
}

/** `titer_duplicate_gallery_graphs`: duplicate several gallery graphs
 *  as one undo step (the Gallery's batch duplicate). Every id must be
 *  a gallery graph; an unknown id refuses the batch before anything
 *  is duplicated, rather than duplicating a subset silently. */
export function executeDuplicateGalleryGraphs(
  job: McpJob,
  deps: TemplateGalleryDeps,
): { result: Record<string, unknown> } {
  const args = argsOf(job);
  const ids = args.graph_ids;
  if (!Array.isArray(ids) || ids.length === 0 || ids.some((id) => typeof id !== "string"))
    throw jobErr(job, "needs graph_ids, a non-empty list of gallery graph ids (see titer_list_gallery).");
  if (new Set(ids).size !== ids.length)
    throw jobErr(job, "graph_ids names a graph twice; name each graph once.");
  const state = deps.getState();
  const gallery = new Set(galleryItems(state.nodes, state.rootOrder, state.childOrder).map((i) => i.id));
  for (const id of ids as string[])
    if (!gallery.has(id)) throw jobErr(job, `“${id}” is not a gallery graph in this project.`);
  const duplicate = need(job, deps.duplicateGalleryGraphs, "duplicate gallery graphs");
  const outcome = duplicate(ids as string[]);
  if ("error" in outcome) throw jobErr(job, outcome.error);
  return { result: { duplicated: outcome.duplicated, skipped: outcome.skipped } };
}
