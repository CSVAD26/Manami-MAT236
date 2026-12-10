const storeName = "gardens";

function openGallery() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("covert-garden-gallery", 2);
    request.onupgradeneeded = ({ oldVersion }) => {
      const store = oldVersion === 0
        ? request.result.createObjectStore(storeName, { keyPath: "id", autoIncrement: true })
        : request.transaction.objectStore(storeName);
      store.createIndex("fingerprint", "fingerprint", { unique: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function galleryRequest(mode, action) {
  const database = await openGallery();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(storeName, mode);
      const request = action(transaction.objectStore(storeName));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export async function saveGarden(image) {
  const digest = await crypto.subtle.digest("SHA-256", await image.arrayBuffer());
  const fingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  try {
    await galleryRequest("readwrite", (store) => store.add({ image, savedAt: Date.now(), fingerprint }));
    return true;
  } catch (error) {
    if (error?.name === "ConstraintError") return false;
    throw error;
  }
}

export async function listGardens() {
  const gardens = await galleryRequest("readonly", (store) => store.getAll());
  return gardens.sort((first, second) => second.savedAt - first.savedAt || second.id - first.id);
}
