const VERSION = "220";
const CACHE = "gestione-personale-v" + VERSION;

const SHELL = [
  "./index.html",
  "./styles.css",
  "./core.js",
  "./firestore-sync.js",
  "./auth.js",
  "./app.js",
  "./manifest.json",
  "./fonts/bricolage.woff2",
  "./fonts/hanken.woff2",
  "./fonts/sofia-xcond.woff2",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

self.addEventListener("message", event => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

/* I file si scaricano una volta per versione e poi si aprono dal telefono.
   Se il server ne manda ancora uno vecchio, l'installazione si ferma e si riprova dopo. */
async function install() {
  const files = await Promise.all(SHELL.map(async url => {
    const response = await fetch(url + "?v=" + VERSION, { cache: "reload" });
    if (!response.ok) throw new Error("File non disponibile: " + url);
    return [url, response];
  }));
  const text = name => files.find(f => f[0] === name)[1].clone().text();
  if (!(await text("./index.html")).includes("app.js?v=" + VERSION) ||
      !(await text("./core.js")).includes('VERSION = "v' + VERSION + '"')) {
    throw new Error("Versione non ancora completa sul server");
  }
  const cache = await caches.open(CACHE);
  await Promise.all(files.map(f => cache.put(f[0], f[1])));
  await self.skipWaiting();
}

self.addEventListener("install", event => event.waitUntil(install()));

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys =>
        Promise.all(
          keys
            .filter(key => key.startsWith("gestione-personale-") && key !== CACHE)
            .map(key => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);

  // Firebase, Firestore e altre risorse esterne: non si toccano.
  if (url.origin !== self.location.origin) return;

  const base = new URL("./", self.location.href).pathname;

  // Apertura dell'app: subito dal telefono. La versione nuova la cerca la pagina, in sottofondo.
  if (event.request.mode === "navigate") {
    if (url.pathname !== base && url.pathname !== base + "index.html") return;
    event.respondWith(
      caches.open(CACHE)
        .then(cache => cache.match("./index.html"))
        .then(hit => hit || fetch(event.request))
    );
    return;
  }

  // Un file chiesto per un'altra versione si prende sempre dalla rete.
  const v = url.searchParams.get("v");
  if (url.pathname === base + "sw.js" || (v && v !== VERSION)) return;

  event.respondWith(
    caches.open(CACHE)
      .then(cache => cache.match(event.request, { ignoreSearch: true }))
      .then(hit => hit || fetch(event.request))
  );
});
