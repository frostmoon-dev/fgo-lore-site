// Minimal promise wrapper around IndexedDB. Everything the user makes
// (bots, personas, chats, lore, settings) lives here, in their own browser.
const DB_NAME = "lore-archive";
const VERSION = 1;
export const STORES = ["bots", "personas", "chats", "lore", "kv"];

let dbPromise;

function open() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (db.objectStoreNames.contains(name)) continue;
        const store = db.createObjectStore(name, { keyPath: name === "kv" ? "key" : "id" });
        if (name === "chats") store.createIndex("botId", "botId");
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { dbPromise = null; reject(req.error); }; // so the next try opens it again
  });
  return dbPromise;
}

/** A write the browser refused. `full` is true when it has run out of space. */
export class StorageError extends Error {
  constructor(cause) {
    const full = cause?.name === "QuotaExceededError";
    super(full ? "This browser's storage is full, so that wasn't saved." : "The browser couldn't save that.");
    this.name = "StorageError";
    this.full = full;
    this.cause = cause;
  }
}

// Resolves once the transaction has committed, not when the request succeeds:
// a browser that is out of space can accept the request and refuse the commit.
async function write(names, run) {
  try {
    const t = (await open()).transaction(names, "readwrite");
    return await new Promise((resolve, reject) => {
      t.onabort = () => reject(t.error);
      let req;
      // Rows already queued would still be saved, so a refusal part way undoes them all.
      try { req = run(t); } catch (err) { reject(err); t.abort(); return; }
      t.oncomplete = () => resolve(req?.result);
    });
  } catch (err) { throw new StorageError(err); }
}

function done(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(store) {
  return (await open()).transaction(store, "readonly").objectStore(store);
}

const writeListeners = new Set();
export function onWrite(fn) { writeListeners.add(fn); return () => writeListeners.delete(fn); }
function notifyWrite(ev) { writeListeners.forEach((fn) => fn(ev)); }

export const db = {
  async all(store) { return done((await tx(store)).getAll()); },
  async get(store, id) { return done((await tx(store)).get(id)); },
  async put(store, value, { silent = false } = {}) {
    await write(store, (t) => t.objectStore(store).put(value));
    if (!silent) {
      const id = store === "kv" ? value?.key : value?.id;
      if (id != null) notifyWrite({ op: "put", store, id: String(id), value });
    }
    return value;
  },
  async delete(store, id, { silent = false } = {}) {
    const res = await write(store, (t) => t.objectStore(store).delete(id));
    if (!silent && id != null) notifyWrite({ op: "delete", store, id: String(id) });
    return res;
  },
  /** Several [store, value] rows in one transaction: all of them are saved, or none. */
  async putAll(rows) {
    if (!rows.length) return;
    await write([...new Set(rows.map(([store]) => store))], (t) => { for (const [store, value] of rows) t.objectStore(store).put(value); });
    for (const [store, value] of rows) {
      const id = store === "kv" ? value?.key : value?.id;
      if (id != null) notifyWrite({ op: "put", store, id: String(id), value });
    }
  },
  async clear(store) { return write(store, (t) => t.objectStore(store).clear()); },
  async byIndex(store, index, value) { return done((await tx(store)).index(index).getAll(value)); },
  async getKV(key, fallback) { return (await db.get("kv", key))?.value ?? fallback; },
  async setKV(key, value, opts) { return db.put("kv", { key, value }, opts); },
};
