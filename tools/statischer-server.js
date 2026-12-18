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

function proxyReadOnlyApi(req, res, requestUrl, lookupBody) {
  const method = req.method.toUpperCase();
  const login = method === 'POST' && requestUrl.pathname === '/api/cms-auth';
  const read = ['GET', 'HEAD'].includes(method) && (READONLY_GET_PATHS.has(requestUrl.pathname)
    || READONLY_GET_PREFIXES.some((prefix) => requestUrl.pathname === prefix || requestUrl.pathname.startsWith(prefix + '/')));
  if (!login && !read && !lookupBody) {
    req.resume();
    res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8', 'Allow': 'GET, HEAD' });
    res.end(JSON.stringify({ success: false, error: 'Der lokale Designer-Test ist schreibgeschuetzt.' }));
    return;
  }

  const target = new URL(requestUrl.pathname + requestUrl.search, LIVE_ORIGIN);
  const headers = Object.assign({}, req.headers);
  delete headers.host;
  delete headers.connection;
  if (lookupBody) {
    headers['content-type'] = 'application/json';
    headers['content-length'] = lookupBody.length;
    delete headers['transfer-encoding'];
  }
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
  if (lookupBody) upstream.end(lookupBody);
  else req.pipe(upstream);
}

function proxyImageLookup(req, res, requestUrl) {
  const chunks = [];
  let size = 0;
  const reject = (status, error) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ success: false, error: error }));
  };
  req.on('data', (chunk) => {
    size += chunk.length;
    if (size <= 32768) chunks.push(chunk);
  });
  req.on('error', (error) => {
    console.error('[lokaler Testserver] Bildabfrage abgebrochen:', error.code || 'unbekannt');
    if (!res.headersSent) reject(400, 'Die Bildabfrage konnte nicht gelesen werden.');
  });
  req.on('end', () => {
    if (size > 32768) return reject(413, 'Die Bildabfrage ist zu gross.');
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch (error) {
      return reject(400, 'Die Bildabfrage muss gueltiges JSON enthalten.');
    }
    // Nur der articles-Zweig der Live-API liest Bilder; derselbe Endpunkt erlaubt auch Uploads.
    const lookup = body && Object.keys(body).length === 1 && Array.isArray(body.articles)
      && body.articles.length <= 20 && body.articles.every((article) =>
        article && !Array.isArray(article) && typeof article === 'object'
        && Object.keys(article).every((key) =>
          ['artikelnummer', 'edeka_nr', 'strichcode'].includes(key) && typeof article[key] === 'string'));
    proxyReadOnlyApi(req, res, requestUrl, lookup ? Buffer.from(JSON.stringify(body)) : undefined);
  });
}

http.createServer((req, res) => {
  const requestUrl = new URL(req.url, 'http://127.0.0.1:8099');
  if (LIVE_READONLY && requestUrl.pathname.startsWith('/api/')) {
    if (req.method === 'POST' && requestUrl.pathname === '/api/werbebilder') proxyImageLookup(req, res, requestUrl);
    else proxyReadOnlyApi(req, res, requestUrl);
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
