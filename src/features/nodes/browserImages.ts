const prefix = "astro-node-image:";
let opening: Promise<IDBDatabase> | undefined;

function openImages(): Promise<IDBDatabase> {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open("astro-studio.browser.node-images", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("images");
      request.onerror = () => { opening = undefined; reject(request.error); };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); opening = undefined; };
        resolve(db);
      };
    });
  }
  return opening;
}

export function isNodeImageKey(path: string) {
  return path.startsWith(prefix);
}

export async function persistNodeImage(path: string): Promise<string> {
  if (!path.startsWith("data:image/")) return path;
  const db = await openImages();
  const key = prefix + crypto.randomUUID();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("images", "readwrite");
    tx.objectStore("images").add(path, key);
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
  return key;
}

export async function resolveNodeImage(path: string): Promise<string> {
  if (!isNodeImageKey(path)) return path;
  const db = await openImages();
  return new Promise((resolve, reject) => {
    const read = db.transaction("images").objectStore("images").get(path);
    read.onsuccess = () => typeof read.result === "string" ? resolve(read.result) : reject(new Error("missingImage"));
    read.onerror = () => reject(read.error);
  });
}
