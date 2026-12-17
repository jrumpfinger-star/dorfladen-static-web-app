// Kleiner statischer Server fuer die Playwright-Laeufe gegen static-site/.
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'static-site');
const PORT = Number(process.env.PORT) || 8099;
const LIVE_ORIGIN = 'https://kind-pebble-072605b03.7.azurestaticapps.net';
const LIVE_READONLY = process.argv.includes('--cms-live-readonly');
const READONLY_GET_PATHS = new Set([
  '/api/cms-auth',
  '/api/cms-config',
  '/api/logo',
  '/api/preisliste',
  '/api/angebote',
  '/api/wochenplan',
  '/api/hours',
  '/api/news',
  '/api/gallery',
  '/api/social-katalog',
  '/api/werbebilder',
  '/api/roterpunkt',
]);
const READONLY_GET_PREFIXES = ['/api/angebote-verwaltung', '/api/angebote-bilder', '/api/angebote-flyer'];
const TYP = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };

function proxyReadOnlyApi(req, res, requestUrl) {
  const method = req.method.toUpperCase();
  const login = method === 'POST' && requestUrl.pathname === '/api/cms-auth';
  const read = ['GET', 'HEAD'].includes(method) && (READONLY_GET_PATHS.has(requestUrl.pathname)
    || READONLY_GET_PREFIXES.some((prefix) => requestUrl.pathname === prefix || requestUrl.pathname.startsWith(prefix + '/')));
  if (!login && !read) {
    req.resume();
    res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8', 'Allow': 'GET, HEAD' });
    res.end(JSON.stringify({ success: false, error: 'Der lokale Designer-Test ist schreibgeschuetzt.' }));
    return;
  }

  const target = new URL(requestUrl.pathname + requestUrl.search, LIVE_ORIGIN);
  const headers = Object.assign({}, req.headers);
  delete headers.host;
  delete headers.connection;
  const upstream = https.request(target, { method: method, headers: headers }, (response) => {
    res.writeHead(response.statusCode || 502, response.headers);
    response.pipe(res);
  });
  upstream.setTimeout(15000, () => upstream.destroy(new Error('timeout')));
  upstream.on('error', (error) => {
    console.error('[lokaler Testserver] API-Proxyfehler:', error.code || 'unbekannt');
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ success: false, error: 'Die Live-API ist lokal nicht erreichbar.' }));
    }
  });
  req.pipe(upstream);
}

http.createServer((req, res) => {
  const requestUrl = new URL(req.url, 'http://127.0.0.1:8099');
  if (LIVE_READONLY && requestUrl.pathname.startsWith('/api/')) {
    proxyReadOnlyApi(req, res, requestUrl);
    return;
  }
  let rel = decodeURIComponent(requestUrl.pathname);
  if (rel === '/') rel = '/index.html';
  let datei = path.join(ROOT, rel);
  if (!fs.existsSync(datei) && fs.existsSync(datei + '.html')) datei += '.html';
  if (!fs.existsSync(datei) || fs.statSync(datei).isDirectory()) {
    res.writeHead(404); res.end('nicht gefunden'); return;
  }
  const typ = TYP[path.extname(datei)] || 'text/html; charset=utf-8';
  res.writeHead(200, { 'Content-Type': typ });
  fs.createReadStream(datei).pipe(res);
}).listen(PORT, '127.0.0.1', () => {
  console.log('Server laeuft auf http://127.0.0.1:' + PORT
    + (LIVE_READONLY ? ' (Live-Lesen aktiv; Schreibzugriffe gesperrt)' : ''));
});
