// ===== SERVICE WORKER: el "ayudante" que vive en el celular =====
// Guarda una copia de los archivos del panel. Si no hay internet,
// el panel igual abre (aunque para guardar cambios sí necesita internet).
//
// Regla: "primero internet, si falla, la copia" (network-first).
// Así la dueña SIEMPRE ve la versión más nueva cuando tiene señal.

const CAJON = "panel-v64";   // si cambias esto, se borra la copia vieja

const ARCHIVOS = [
  "panel.html",
  "css/estilos.css",
  "css/panel.css",
  "css/menu.css",
  "js/config.js",
  "js/iconos.js",
  "js/promos.js",
  "js/armar.js",
  "js/menu.js",
  "js/comprobante.js",
  "js/panel.js",
  "img/icono-192.png",
];

// 1. Al instalarse: guarda la copia inicial
self.addEventListener("install", (evento) => {
  evento.waitUntil(caches.open(CAJON).then((cajon) => cajon.addAll(ARCHIVOS)));
  self.skipWaiting();
});

// 2. Al activarse: bota los cajones viejos
self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches.keys().then((nombres) =>
      Promise.all(nombres.filter((n) => n !== CAJON).map((n) => caches.delete(n)))
    )
  );
  self.clients.claim();
});

// 3. Cada vez que la página pide algo
self.addEventListener("fetch", (evento) => {
  const pedido = evento.request;
  // Solo archivos de NUESTRA web y solo lecturas (GET).
  // Los productos (Apps Script) y las fotos (Cloudinary) pasan de largo.
  if (pedido.method !== "GET" || new URL(pedido.url).origin !== location.origin) return;

  evento.respondWith(
    fetch(pedido)
      .then((respuesta) => {
        // (panel.html?pedido=... no se guarda: sería una copia por cada pedido)
        if (!new URL(pedido.url).searchParams.has("pedido")) {
          const copia = respuesta.clone();
          caches.open(CAJON).then((cajon) => cajon.put(pedido, copia));
        }
        return respuesta;
      })
      .catch(() => caches.match(pedido).then((c) => c || caches.match(pedido, { ignoreSearch: true })))
  );
});
