// IndexedDB 持久化。一个 store:
//   meta: 单条的东西。key 'deck' = 一副白板的整包字节（引擎 save() 交出来的 Uint8Array，引擎 load() 读回去）；
//         key 'viewport' = {tx,ty,scale,gridMode}（上次看到哪）。
//
// 阅后即焚 = deleteDeck() 把那包字节删掉。没有 trash，没有版本。
//
// 这是全屏外壳自己的本机存储；白板引擎不知道它。
//
// 库的第 2 版（2026-12-10，白板工单第 3 件）：改成存整包字节。第 1 版逐笔存的那个 'strokes' store
// 不读、不转换，升级时直接删掉（user 12-10：「不带。死了就死了。」）——设备上第 1 版留下的那张草稿到此为止。

const DB_NAME = "scratchpad";
const DB_VERSION = 2;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (db.objectStoreNames.contains("strokes")) db.deleteObjectStore("strokes");
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta");
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(storeNames: string | string[], mode: IDBTransactionMode = "readonly"): Promise<IDBTransaction> {
  return openDb().then((db) => db.transaction(storeNames, mode));
}

// 存着的那包字节；没存过 = null。
export async function loadDeck(): Promise<Uint8Array | null> {
  const v = await getMeta("deck");
  return v instanceof Uint8Array ? v : null;
}

export function saveDeck(bytes: Uint8Array): Promise<void> {
  return setMeta("deck", bytes);
}

// 烧掉：只删那包字节；上次的视图位置、网格留着。
export async function deleteDeck(): Promise<void> {
  const t = await tx("meta", "readwrite");
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.objectStore("meta").delete("deck");
  });
}

export async function getMeta(key: string): Promise<any> {
  const t = await tx("meta", "readonly");
  return new Promise((resolve, reject) => {
    const req = t.objectStore("meta").get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  const t = await tx("meta", "readwrite");
  return new Promise((resolve, reject) => {
    const req = t.objectStore("meta").put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

// debounce 工具。返回的函数带两个口：flush = 有在等的就现在做；cancel = 有在等的就不做了。
export interface Debounced<A extends unknown[]> {
  (...args: A): void;
  flush(): void;
  cancel(): void;
}
export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number): Debounced<A> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: A | null = null;
  const run = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    const a = pending;
    pending = null;
    if (a) fn(...a);
  };
  const d = ((...args: A) => {
    if (timer) clearTimeout(timer);
    pending = args;
    timer = setTimeout(run, ms);
  }) as Debounced<A>;
  d.flush = run;
  d.cancel = () => { if (timer) clearTimeout(timer); timer = null; pending = null; };
  return d;
}
