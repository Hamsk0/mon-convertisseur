/* =========================================================================
   Mon Convertisseur — service worker
   Met en cache les fichiers de l'appli pour qu'elle s'ouvre sans réseau.
   Les taux, eux, sont gardés dans localStorage par app.js.

   Stratégie « cache d'abord, puis mise à jour en arrière-plan » :
   l'appli s'ouvre instantanément depuis le cache, et la nouvelle version
   des fichiers est téléchargée en silence pour le lancement suivant.

   Pour forcer une mise à jour immédiate de tous les téléphones,
   augmentez simplement VERSION (v1 -> v2…).
   ========================================================================= */

const VERSION = 'v3';
const NOM_CACHE = 'mon-convertisseur-' + VERSION;

// Chemins RELATIFS : fonctionne sous https://pseudo.github.io/mon-convertisseur/
const FICHIERS_APPLI = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
];

// Installation : on met tous les fichiers de l'appli en cache.
self.addEventListener('install', (evenement) => {
  evenement.waitUntil(
    caches.open(NOM_CACHE)
      .then((cache) => cache.addAll(
        // « reload » : ignore le cache du navigateur pour avoir les fichiers à jour
        FICHIERS_APPLI.map((f) => new Request(f, { cache: 'reload' }))
      ))
      .then(() => self.skipWaiting())
  );
});

// Activation : on supprime les caches des anciennes versions.
self.addEventListener('activate', (evenement) => {
  evenement.waitUntil(
    caches.keys()
      .then((noms) => Promise.all(
        noms
          .filter((nom) => nom.startsWith('mon-convertisseur-') && nom !== NOM_CACHE)
          .map((nom) => caches.delete(nom))
      ))
      .then(() => self.clients.claim())
  );
});

// Requêtes : seuls les fichiers de l'appli passent par le cache.
// Les appels aux API de taux (autres sites) vont directement sur le réseau.
self.addEventListener('fetch', (evenement) => {
  const requete = evenement.request;
  if (requete.method !== 'GET') return;
  if (new URL(requete.url).origin !== self.location.origin) return;

  evenement.respondWith((async () => {
    const cache = await caches.open(NOM_CACHE);

    let enCache = await cache.match(requete, { ignoreSearch: true });
    if (!enCache && requete.mode === 'navigate') {
      enCache = await cache.match('./index.html');
    }

    // Téléchargement de la version à jour (en arrière-plan si on a le cache).
    const depuisReseau = fetch(requete)
      .then((reponse) => {
        if (reponse && reponse.ok) cache.put(requete, reponse.clone());
        return reponse;
      })
      .catch(() => null);

    if (enCache) {
      evenement.waitUntil(depuisReseau);
      return enCache;
    }
    const reponse = await depuisReseau;
    return reponse || new Response('Hors ligne', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  })());
});
