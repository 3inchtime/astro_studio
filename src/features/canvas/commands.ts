import { validStoredModel } from "../promo/model/types";
import modelDocument from "../../../shared/modeling-document.v1.json";
import { invoke } from "@tauri-apps/api/core";
import { flushCanvasSaves } from "../../lib/canvas/persistence";
import { hasTauriRuntime } from "../../lib/desktop";
import type { CanvasDocument, CanvasDocumentContent, CanvasDocumentWithContent } from "../../types";

import { editBrowserDocument, getBrowserDocument, listBrowserDocuments } from "./browserDocuments";
const BROWSER_DEFAULT_PROJECT_ID = "browser-default-project";

function initialModelContent(): CanvasDocumentContent {
  const { model, ...promo } = modelDocument.promo;
  if (!validStoredModel(model)) throw new Error("Invalid initial model document");
  return structuredClone({ ...modelDocument, promo: { ...promo, model } }) as CanvasDocumentContent;
}

function defaultCanvasContent(): CanvasDocumentContent {
  return {
    version: 2,
    viewport: { x: 0, y: 0, scale: 1 },
    frame: { x: 0, y: 0, width: 1024, height: 1024, aspect: "1:1" },
    layers: [
      {
        id: "layer-1",
        name: "Sketch",
        visible: true,
        locked: false,
        objects: [],
      },
    ],
  };
}

function cloneCanvasContent(
  content: CanvasDocumentContent,
): CanvasDocumentContent {
  return JSON.parse(JSON.stringify(content)) as CanvasDocumentContent;
}

function browserCanvasProjectId(projectId?: string | null): string {
  return projectId?.trim() ? projectId : BROWSER_DEFAULT_PROJECT_ID;
}

export async function createCanvasDocument(
  projectId?: string | null,
  name?: string | null,
  modeling = false,
): Promise<CanvasDocument> {
  if (!hasTauriRuntime()) {
    const timestamp = new Date().toISOString();
    const browserProjectId = browserCanvasProjectId(projectId);
    const document: CanvasDocumentWithContent = {
      id: crypto.randomUUID(),
      project_id: browserProjectId,
      name: name?.trim() || "Untitled Canvas",
      revision: 0,
      document_path: `browser-canvas://${crypto.randomUUID()}.json`,
      preview_path: null,
      width: 1024,
      height: 1024,
      created_at: timestamp,
      updated_at: timestamp,
      deleted_at: null,
      content: modeling ? initialModelContent() : defaultCanvasContent(),
    };
    return editBrowserDocument(document.id, () => document);
  }

  return invoke("create_canvas_document", {
    projectId: projectId || null,
    name: name || null,
    ...(modeling && { modeling: true }),
  });
}

export async function duplicateDesignDocument(sourceId: string, name: string, expectedRevision: number): Promise<CanvasDocument> {
  if (hasTauriRuntime()) return invoke("duplicate_design_document", {sourceId,name,expectedRevision});
  const original = await getCanvasDocument(sourceId);
  if (original.revision !== expectedRevision || !original.content.promo) throw Error("stale");
  const id = crypto.randomUUID();
  const timestamp = new Date().toISOString();
  const content = original.content;
  content.generation_requests = [];
  for (const view of content.promo!.variants) {
    delete view.acceptedRequestId;
    delete view.acceptedImageId;
  }
  return editBrowserDocument(id, ()=>({...original,id,name,content,document_path:id,revision:0,created_at:timestamp,updated_at:timestamp}));
}

export async function listCanvasDocuments(
  projectId?: string | null,
  modelingOnly = false,
): Promise<CanvasDocument[]> {
  if (!hasTauriRuntime()) {
    const browserProjectId = browserCanvasProjectId(projectId);
    const documents = (await listBrowserDocuments())
      .filter(
        (document) =>
          document.project_id === browserProjectId &&
          document.deleted_at === null,
      )
      .sort((left, right) => right.updated_at.localeCompare(left.updated_at));
    if (!modelingOnly) return documents;
    const included = await Promise.all(documents.map(async doc => {
      if (doc.hasModel !== undefined) return doc.hasModel;
      // Older IndexedDB metadata predates the 3D picker.
      const promo = (await getBrowserDocument(doc.id))?.content.promo;
      return !!promo?.model || promo?.activeVariantId === "model-view";
    }));
    return documents.filter((_, index) => included[index]);
  }

  return invoke("list_canvas_documents", {
    ...(modelingOnly && { modelingOnly: true }),
    projectId: projectId || null,
  });
}

export async function getCanvasDocument(
  id: string,
): Promise<CanvasDocumentWithContent> {
  if (!hasTauriRuntime()) {
    const document = await getBrowserDocument(id);
    if (!document) {
      throw new Error(`Canvas document not found: ${id}`);
    }
    return {
      ...document,
      content: cloneCanvasContent(document.content),
      revision: document.revision ?? 0,
    };
  }

  return invoke("get_canvas_document", { id });
}

export async function saveCanvasDocument(
  id: string,
  content: CanvasDocumentContent,
  previewPngBase64: string | null | undefined,
  expectedRevision: number,
): Promise<CanvasDocument> {
  if (!hasTauriRuntime()) {
    return editBrowserDocument(id, current => {
      if (!current) throw new Error(`Canvas document not found: ${id}`);
      if (current.content.promo && current.content.promo.schemaVersion !== 1) throw new Error("Unsupported poster version");
      if ((current.revision ?? 0) !== expectedRevision) {
        throw { kind: "CanvasRevisionConflict", detail: { expected_revision: expectedRevision, actual_revision: current.revision ?? 0 } };
      }
      return { ...current, revision: expectedRevision+1, preview_path:previewPngBase64||current.preview_path,
        width:Math.round(content.frame.width), height:Math.round(content.frame.height),
        updated_at:new Date().toISOString(), content:cloneCanvasContent(content) };
    });
  }

  return invoke("save_canvas_document", {
    id,
    content,
    previewPngBase64: previewPngBase64 || null,
    expectedRevision,
  });
}

export async function importCanvasAsset(path: string): Promise<{ id: string; file_path: string }> {
  return invoke("import_canvas_asset", { path });
}

export async function renameCanvasDocument(
  id: string,
  name: string,
): Promise<CanvasDocument> {
  if (!hasTauriRuntime()) {
    return editBrowserDocument(id, current => {
      if (!current) throw new Error(`Canvas document not found: ${id}`);
      return {...current, name, updated_at:new Date().toISOString()};
    });
  }

  return invoke("rename_canvas_document", { id, name });
}

export async function deleteCanvasDocument(id: string): Promise<void> {
  await flushCanvasSaves();
  if (!hasTauriRuntime()) {
    const timestamp = new Date().toISOString();
    const current=await getBrowserDocument(id);
    if(current) await editBrowserDocument(id, latest=>({...latest!, deleted_at:timestamp, updated_at:timestamp}));
    return;
  }

  await invoke("delete_canvas_document", { id });
}

export async function saveCanvasExport(
  documentId: string,
  pngBase64: string,
): Promise<string> {
  if (!hasTauriRuntime()) {
    return pngBase64;
  }

  return invoke("save_canvas_export", { documentId, pngBase64 });
}

export interface CanvasGenerationStatus {
  job_id?: string | null;
  cancel_requested?: boolean;
  error_code?: string | null;
  generation_id: string | null;
  status: string;
  error: string | null;
  images: import("../../types").GeneratedImage[];
}
export async function getCanvasGenerationStatus(
  documentId: string,
  requestId: string,
): Promise<CanvasGenerationStatus | null> {
  if (!hasTauriRuntime()) return null;
  return invoke("get_canvas_generation_status", { documentId, requestId });
}
