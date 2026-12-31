const CACHE_NAME = "degoog-v__APP_VERSION__";
const STORE_NAME = "__STORE_NAME__";
const CAUGHT_SEARCH_KEY = "__CAUGHT_SEARCH_KEY__";
const CAUGHT_SEARCH_TTL_MS = 60000;
const STORAGE_PATIENCE_MS = 1000;
const SEARCH_PATH = new URL("search", self.registration.scope).pathname;

const _openDB = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open("__DB_NAME__", Number("__DB_VERSION__"));
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("idb open blocked"));
  });

const _keepSearch = (db, search) =>
  new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    let id = null;
    tx.oncomplete = () => resolve(id);
    tx.onabort = () => reject(tx.error);
    const post = store.get("__POST_METHOD_KEY__");
    post.onsuccess = () => {
      if (post.result !== true) return;
      const now = Date.now();
      id = `${now}-${crypto.randomUUID()}`;
      store.delete(
        IDBKeyRange.bound(CAUGHT_SEARCH_KEY, `${CAUGHT_SEARCH_KEY}${now - CAUGHT_SEARCH_TTL_MS}`),
      );
      store.put(search, `${CAUGHT_SEARCH_KEY}${id}`);
    };
  });

const _catchSearch = async (search) => {
  const db = await _openDB();
  try {
    return await _keepSearch(db, search);
  } finally {
    db.close();
  }
};

const _runOutOfPatience = () =>
  new Promise((_, reject) => {
    setTimeout(() => reject(new Error("storage took too long")), STORAGE_PATIENCE_MS);
  });

const _openSearch = async (request, url) => {
  try {
    const id = await Promise.race([_catchSearch(url.search), _runOutOfPatience()]);
    if (id) return Response.redirect(`${url.origin}${SEARCH_PATH}__CAUGHT_SEARCH_HASH__${id}`, 302);
  } catch (err) {
    console.warn("[sw] could not keep the search out of the address", err);
  }
  return fetch(request);
};

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  const sameOrigin = url.origin === self.location.origin;
  const isSearchPage =
    event.request.method === "GET" &&
    event.request.mode === "navigate" &&
    url.pathname === SEARCH_PATH &&
    url.searchParams.has("q");
  if (sameOrigin && isSearchPage) {
    event.respondWith(_openSearch(event.request, url));
    return;
  }
  const isPublicAsset =
    event.request.method === "GET" && url.pathname.startsWith("/public/");
  const isManifest = url.pathname.endsWith(".webmanifest");
  if (!sameOrigin || !isPublicAsset || isManifest) return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (!res || res.status !== 200 || res.type !== "basic") return res;
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        return res;
      })
      .catch(() => caches.match(event.request).then((r) => r || new Response("", { status: 503 })))
  );
});
