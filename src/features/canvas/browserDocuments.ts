import type { CanvasDocument, CanvasDocumentWithContent } from "../../types";

const legacyKey = "astro-studio.browser.canvas-documents.v1";

function legacyDocuments(): CanvasDocumentWithContent[] {
  const data = localStorage.getItem(legacyKey);
  if (!data) return [];
  try {
    const parsed: unknown = JSON.parse(data);
    return Array.isArray(parsed)
      ? parsed.filter((doc) => doc && typeof doc.id === "string" && doc.content)
      : [];
  } catch {
    return [];
  }
}

type DocumentMetadata = CanvasDocument & { hasModel?: boolean };

function metadata(doc: CanvasDocumentWithContent): DocumentMetadata {
  const { content: _content, ...rest } = doc;
  const promo = doc.content.promo;
  return { ...rest, hasModel: !!promo?.model || promo?.activeVariantId === "model-view" };
}

let opening: Promise<IDBDatabase> | undefined;

/** Real camera captures and cutouts exceed the localStorage quota. Keep metadata
 * separate so listing canvases does not deserialize every saved model and photo. */
function openDocuments() {
  if (!opening)
    opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("astro-studio.browser.canvas", 1);
      request.onupgradeneeded = () => {
        const docs = request.result.createObjectStore("documents", {
          keyPath: "id",
        });
        const meta = request.result.createObjectStore("metadata", {
          keyPath: "id",
        });
        for (const doc of legacyDocuments()) {
          docs.put(doc);
          meta.put(metadata(doc));
        }
      };
      request.onerror = () => {
        opening = undefined;
        reject(request.error);
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          opening = undefined;
        };
        resolve(db);
      };
    });
  return opening;
}

export async function listBrowserDocuments(): Promise<DocumentMetadata[]> {
  if (typeof indexedDB === "undefined") return legacyDocuments().map(metadata);
  const db = await openDocuments();
  return new Promise((resolve, reject) => {
    const request = db.transaction("metadata").objectStore("metadata").getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function getBrowserDocument(
  id: string,
): Promise<CanvasDocumentWithContent | undefined> {
  if (typeof indexedDB === "undefined")
    return legacyDocuments().find((d) => d.id === id);
  const db = await openDocuments();
  return new Promise((resolve, reject) => {
    const request = db
      .transaction("documents")
      .objectStore("documents")
      .get(id);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function editBrowserDocument(
  id: string,
  edit: (current?: CanvasDocumentWithContent) => CanvasDocumentWithContent,
): Promise<CanvasDocument> {
  if (typeof indexedDB === "undefined") {
    const docs = legacyDocuments();
    const next = edit(docs.find((d) => d.id === id));
    localStorage.setItem(
      legacyKey,
      JSON.stringify([next, ...docs.filter((d) => d.id !== id)]),
    );
    return metadata(next);
  }
  const db = await openDocuments();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["documents", "metadata"], "readwrite");
    const store = tx.objectStore("documents");
    let saved: CanvasDocument;
    let failure: unknown;
    const request = store.get(id);
    request.onsuccess = () => {
      try {
        const next = edit(request.result);
        saved = metadata(next);
        store.put(next);
        tx.objectStore("metadata").put(saved);
      } catch (error) {
        failure = error;
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve(saved);
    tx.onabort = () =>
      reject(failure ?? tx.error ?? new Error("Canvas transaction aborted"));
    tx.onerror = () => reject(failure ?? tx.error);
  });
}
