// @ansichten: desktop
const { test: base, expect } = require('@playwright/test');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { Readable, Writable } = require('stream');
const vm = require('vm');

const test = base.extend({
  liveProxy: async ({}, use) => {
    const calls = [];
    let server;
    const filename = path.join(__dirname, '..', 'tools', 'statischer-server.js');
    vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
      __dirname: path.dirname(filename), URL, Buffer,
      process: { argv: ['node', filename, '--cms-live-readonly'], env: {} },
      console: { log() {}, error: console.error },
      require(name) {
        if (name === 'http') return {
          createServer(handler) {
            server = http.createServer(handler);
            return { listen: () => server.listen(0, '127.0.0.1') };
          },
        };
        if (name === 'https') return {
          request(url, options, respond) {
            const chunks = [];
            const upstream = new Writable({
              write(chunk, encoding, done) { chunks.push(chunk); done(); },
              final(done) {
                calls.push({ url: String(url), ...options, body: Buffer.concat(chunks).toString('utf8') });
                const response = Readable.from(['[]']);
                response.statusCode = 200;
                response.headers = { 'content-type': 'application/json' };
                respond(response);
                done();
              },
            });
            upstream.setTimeout = () => upstream;
            return upstream;
          },
        };
        return require(name);
      },
    }, { filename });
    if (!server.listening) await new Promise((resolve) => server.once('listening', resolve));
    try {
      await use({ origin: 'http://127.0.0.1:' + server.address().port, calls });
    } finally {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  },
});

test('TC-R14-01: Live-Bildabfrage per POST ist lesend erlaubt', async ({ request, liveProxy }) => {
  const body = { articles: [{ artikelnummer: '4711', edeka_nr: '', strichcode: '4000000000001' }] };
  const response = await request.post(liveProxy.origin + '/api/werbebilder?sharepoint=1', { data: body });
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual([]);
  expect(liveProxy.calls).toHaveLength(1);
  expect(liveProxy.calls[0].method).toBe('POST');
  expect(liveProxy.calls[0].url).toBe('https://kind-pebble-072605b03.7.azurestaticapps.net/api/werbebilder?sharepoint=1');
  expect(JSON.parse(liveProxy.calls[0].body)).toEqual(body);
  expect(Number(liveProxy.calls[0].headers['content-length'])).toBe(Buffer.byteLength(liveProxy.calls[0].body));
});

test('TC-R14-01: Bild-Uploads und Angebots-Schreibzugriffe bleiben gesperrt', async ({ request, liveProxy }) => {
  const uploads = [
    { dl_artikelnummer: '4711', dl_bild_base64: 'data:image/png;base64,AAAA' },
    { articles: [], dl_artikelnummer: '4711' },
    { articles: [{ dl_bild_base64: 'data:image/png;base64,AAAA' }] },
    { articles: '4711' },
    { articles: Array.from({ length: 21 }, () => ({ artikelnummer: '4711' })) },
  ];
  for (const data of uploads) {
    const response = await request.post(liveProxy.origin + '/api/werbebilder?sharepoint=1', { data });
    expect(response.status()).toBe(405);
    expect((await response.json()).error).toContain('schreibgeschuetzt');
  }
  for (const [method, endpoint] of [
    ['POST', '/api/angebote?action=save'],
    ['POST', '/api/angebote?action=delete'],
    ['POST', '/api/angebote-verwaltung'],
    ['DELETE', '/api/werbebilder?id=4711'],
    ['PATCH', '/api/angebote-verwaltung/4711'],
  ]) {
    expect((await request.fetch(liveProxy.origin + endpoint, { method, data: {} })).status()).toBe(405);
  }
  expect(liveProxy.calls).toHaveLength(0);
});

test('TC-R14-01: Ungueltige oder uebergrosse Bildabfragen werden nicht weitergeleitet', async ({ request, liveProxy }) => {
  const invalid = await request.post(liveProxy.origin + '/api/werbebilder', {
    headers: { 'content-type': 'application/json' }, data: Buffer.from('{'),
  });
  expect(invalid.status()).toBe(400);
  expect((await invalid.json()).error).toContain('JSON');
  const oversized = await request.post(liveProxy.origin + '/api/werbebilder', {
    data: { articles: [{ artikelnummer: '1'.repeat(32768) }] },
  });
  expect(oversized.status()).toBe(413);
  expect((await oversized.json()).error).toContain('gross');
  expect(liveProxy.calls).toHaveLength(0);
});

test('TC-R14-01: Bestehende Live-Leseabfragen und Anmeldung bleiben erlaubt', async ({ request, liveProxy }) => {
  expect((await request.get(liveProxy.origin + '/api/angebote')).status()).toBe(200);
  expect((await request.post(liveProxy.origin + '/api/cms-auth', { data: { password: 'test' } })).status()).toBe(200);
  expect(liveProxy.calls.map((call) => call.method)).toEqual(['GET', 'POST']);
});
