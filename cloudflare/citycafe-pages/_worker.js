// City Cafe Musik (Cloudflare Pages citycafe.pages.dev): zeigt die Gast-Fernbedienung unter eigener Adresse (Betreiber 20.12.2026).
// Holt die Dateien von GitHub Pages; nur die Musik-Seite und was sie braucht, alles andere 404.
const QUELLE = 'https://motte025.github.io/City-cafe';
const ERLAUBT = new Set([
  '/yt-fernbedienung.html', '/yt-fernbedienung-net.js', '/yt-warteschlange.js',
  '/dj-fernbedienung-config.js', '/dj-fernbedienung-net.js', '/musik.webmanifest',
  '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/musik-chef.webmanifest', '/yt_playlists.json', '/nightlife.json',
]);

export default {
  async fetch(anfrage) {
    const url = new URL(anfrage.url);
    if (anfrage.method !== 'GET' && anfrage.method !== 'HEAD') return new Response('Nicht erlaubt', { status: 405 });
    let pfad = url.pathname;
    if (pfad === '/' || pfad === '') pfad = '/yt-fernbedienung.html';
    if (!ERLAUBT.has(pfad) && !/^\/werbung\/[A-Za-z0-9._-]+\.(jpg|png|webp)$/.test(pfad)) {
      return new Response('Nicht gefunden', { status: 404 });
    }
    const antwort = await fetch(QUELLE + pfad + url.search, { cf: { cacheTtl: 60, cacheEverything: true } });
    const kopf = new Headers(antwort.headers);
    kopf.set('X-Robots-Tag', 'noindex');
    kopf.delete('x-github-request-id');
    kopf.delete('x-fastly-request-id');
    kopf.set('Cache-Control', 'public, max-age=60');
    return new Response(antwort.body, { status: antwort.status, headers: kopf });
  },
};
