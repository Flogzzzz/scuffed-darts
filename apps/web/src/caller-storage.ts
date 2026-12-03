let database: Promise<IDBDatabase> | undefined;
export type CallerProfile = { id: string; name: string };
export const defaultCallerProfile: CallerProfile = { id: "default", name: "Standard" };

function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("scuffed-darts-caller", 2);
    request.onupgradeneeded = (event) => {
      if (event.oldVersion === 0) request.result.createObjectStore("clips");
      const profiles = request.result.createObjectStore("profiles", { keyPath: "id" });
      profiles.createIndex("name", "normalizedName", { unique: true });
      profiles.add({ ...defaultCallerProfile, normalizedName: "standard" });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        database = undefined;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    database = undefined;
    throw error;
  });
  return database;
}

async function access<T>(storeName: "clips" | "profiles", mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const request = run(transaction.objectStore(storeName));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error ?? request.error ?? new Error("Caller-Speicher nicht verfügbar."));
  });
}

function storageKey(profileId: string, key: string) {
  // Standard keeps the original keys so existing recordings remain available.
  return profileId === defaultCallerProfile.id ? key : [profileId, key];
}

export const loadCallerClip = (profileId: string, key: string): Promise<Blob | undefined> =>
  access("clips", "readonly", (store) => store.get(storageKey(profileId, key)));

export async function callerClipKeys(profileId: string) {
  const keys = await access("clips", "readonly", (store) => store.getAllKeys());
  return keys.flatMap((key) => {
    if (profileId === defaultCallerProfile.id) return typeof key === "string" ? [key] : [];
    return Array.isArray(key) && key[0] === profileId && typeof key[1] === "string" ? [key[1]] : [];
  });
}

export const saveCallerClip = (profileId: string, key: string, clip: Blob) =>
  access("clips", "readwrite", (store) => store.put(clip, storageKey(profileId, key)));
export const deleteCallerClip = (profileId: string, key: string) =>
  access("clips", "readwrite", (store) => store.delete(storageKey(profileId, key)));
export const listCallerProfiles = (): Promise<CallerProfile[]> =>
  access("profiles", "readonly", (store) => store.getAll());

export async function createCallerProfile(value: string): Promise<CallerProfile> {
  const name = value.trim();
  if (!name) throw new Error("Gib dem Caller-Profil einen Namen.");
  const profile = { id: crypto.randomUUID(), name };
  try {
    await access("profiles", "readwrite", (store) => store.add({ ...profile, normalizedName: name.toLowerCase() }));
  } catch (error) {
    if (error instanceof DOMException && error.name === "ConstraintError") {
      throw new Error("Ein Caller-Profil mit diesem Namen existiert bereits.");
    }
    throw error;
  }
  return profile;
}
