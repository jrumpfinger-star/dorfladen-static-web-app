// @ansichten: alle
// Inventur-Web-App (/inventur): echte Seite, simulierte Server-API.
// Es werden NIE echte Daten gelesen oder geschrieben.
const { test, expect } = require('@playwright/test');

const INV1 = '11111111-1111-1111-1111-111111111111';
const INV2 = '22222222-2222-2222-2222-222222222222';
const INV3 = '33333333-3333-3333-3333-333333333333';
const MILK = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const BREAD = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const ODD = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const TOKEN = 'test-token';

function makeBackend() {
  const articles = [
    { id: MILK, name: 'Bio-Vollmilch 3,8 % · 0900', code: '9000000000011', articleCode: '9000000000011', vk: 1.79, lastEk: 1.12, tax: 9, unit: '0', unitLabel: 'Stück', supported: true, ekSuggestion: 1.12 },
    { id: BREAD, name: 'Bauernbrot · 4500', code: '9000000000028', articleCode: '9000000000028', vk: 4.5, lastEk: 0, tax: 9, unit: '3', unitLabel: 'Gramm', supported: true, ekSuggestion: 2.82 },
    { id: ODD, name: 'Sonderartikel', code: '9000000000042', articleCode: '9000000000042', vk: 1, lastEk: 0.5, tax: 9, unit: '8', unitLabel: null, supported: false, ekSuggestion: 0.5 },
  ];
  for (let i = 0; i < 60; i++) {
    const n = String(i).padStart(2, '0');
    articles.push({ id: 'dddddddd-dddd-dddd-dddd-0000000000' + n, name: 'Regionaler Beispielartikel ' + n, code: '91' + n, articleCode: '91' + n, vk: 2.99, lastEk: 1.8, tax: 9, unit: '0', unitLabel: 'Stück', supported: true, ekSuggestion: 1.8 });
  }
  const s = {
    inventories: [
      { id: INV1, name: 'Ladeninventur', year: '2026', date: '2026-11-20T08:30:00Z', status: 'aktiv', version: 'i1' },
      { id: INV2, name: 'Lagerinventur', year: '2026', date: '2026-11-20T09:15:00Z', status: 'aktiv', version: 'i1' },
      { id: INV3, name: 'Sommerinventur', year: '2026', date: '2026-07-01', status: 'abgeschlossen', version: 'i1' },
    ],
    articles,
    positions: {},
    duplicates: new Set(),
    requests: [],
    posts: [],
    unauthorized: false,
    abortNext: false,
    applyThenAbort: false,
    progressFail: false,
    ppFail: false,
    counter: 0,
  };
  const posKey = (inv, art) => inv + '|' + art;
  s.seed = (inv, art, quantity, version = 'p1') => { s.positions[posKey(inv, art)] = { id: 'p-' + (++s.counter), quantity, ek: 1.12, version, articleId: art }; };
  s.external = (inv, art, quantity, version) => { Object.assign(s.positions[posKey(inv, art)], { quantity, version }); };
  s.pos = (inv, art) => s.positions[posKey(inv, art)];
  const pub = p => p && { id: p.id, quantity: p.quantity, ek: p.ek, version: p.version };
  const bump = v => v.replace(/\d+$/, n => String(Number(n) + 1));

  s.handle = (method, params, body) => {
    if (method === 'GET') {
      switch (params.get('action')) {
        case 'inventories': return [200, { inventories: s.inventories }];
        case 'inventory': {
          const inv = s.inventories.find(i => i.id === params.get('id'));
          const locked = Object.keys(s.positions).some(k => k.startsWith(inv.id));
          return [200, { inventory: { ...inv, nameLocked: locked } }];
        }
        case 'articles': {
          const q = (params.get('q') || '').toLowerCase();
          const after = params.get('after');
          const rows = s.articles.filter(a => a.name.toLowerCase().includes(q) && (!after || a.name > after))
            .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
          const page = rows.slice(0, 50);
          return [200, { articles: page, hasMore: rows.length > 50, after: rows.length > 50 ? page[page.length - 1].name : null }];
        }
        case 'article': {
          const a = s.articles.find(x => x.code === params.get('barcode'));
          return a ? [200, { article: a }] : [404, { error: 'article_not_found', message: 'Artikel nicht gefunden – bitte erneut scannen oder Barcode prüfen.' }];
        }
        case 'preispruefung': {
          if (s.ppFail) return [502, { error: 'load_failed', message: 'Die Daten konnten nicht geladen werden.' }];
          if (s.preispruefung) return [200, s.preispruefung()];
          const money = n => Math.round(n * 100) / 100;
          const ueber = s.articles.filter(a => a.lastEk > 0 && a.vk != null && a.lastEk > a.vk)
            .map(a => ({ id: a.id, name: a.name, warengruppe: a.warengruppe || '', ek: money(a.lastEk), vk: money(a.vk),
                         verkaufJahr: a.verkaufJahr ?? null, abweichung: Math.round((a.lastEk - a.vk) / a.vk * 100),
                         verlust: money(a.lastEk - a.vk) }));
          const fehlt = s.articles.filter(a => !a.lastEk)
            .map(a => ({ id: a.id, name: a.name, warengruppe: a.warengruppe || '', ek: null, vk: a.vk == null ? null : money(a.vk),
                         verkaufJahr: a.verkaufJahr ?? null, abweichung: null, verlust: null }));
          return [200, { sortiment: s.articles.length,
            ekUeberVk: { count: ueber.length, hasMore: false, artikel: ueber },
            ekFehlt: { count: fehlt.length, hasMore: false, artikel: fehlt } }];
        }
        case 'position': {
          const inv = params.get('inventory'), art = params.get('article');
          if (s.duplicates.has(posKey(inv, art))) return [409, { error: 'duplicate_position', message: 'Für diesen Artikel gibt es mehrere Positionen. Aus Sicherheitsgründen wird nichts geändert.' }];
          return [200, { position: pub(s.pos(inv, art)) || null }];
        }
        case 'progress': {
          const inv = s.inventories.find(i => i.id === params.get('inventory'));
          if (!inv) return [404, { error: 'inventory_not_found', message: 'Die Inventur wurde nicht gefunden.' }];
          if (s.progressFail) return [502, { error: 'load_failed', message: 'Die Daten konnten nicht geladen werden.' }];
          if (s.progress) return [200, s.progress()];
          const posEntries = Object.entries(s.positions).filter(([k]) => k.startsWith(inv.id));
          const captured = new Set(posEntries.map(([, p]) => p.articleId).filter(Boolean));
          const money = n => Math.round(n * 100) / 100;
          // EK bei Gramm-Artikeln gilt je kg: Menge g / 1000 × EK.
          const valueOf = p => {
            const a = s.articles.find(x => x.id === p.articleId);
            const raw = (p.ek || 0) * (p.quantity || 0);
            return a && a.unit === '3' ? raw / 1000 : raw;
          };
          return [200, {
            inventory: inv,
            articlesTotal: s.articles.length,
            articlesCaptured: captured.size,
            positions: posEntries.length,
            valueEk: money(posEntries.reduce((sum, [, p]) => sum + valueOf(p), 0)),
            valueEkComparison: money(posEntries.reduce((sum, [, p]) => sum + valueOf(p), 0)),
            groups: [
              { name: 'Molkerei', articlesTotal: 1, articlesCaptured: captured.has(MILK) ? 1 : 0,
                valueEk: money(posEntries.reduce((sum, [, p]) => sum + (p.articleId === MILK ? valueOf(p) : 0), 0)),
                valueEkComparison: money(posEntries.reduce((sum, [, p]) => sum + (p.articleId === MILK ? valueOf(p) : 0), 0)) },
              { name: 'Backwaren', articlesTotal: 1, articlesCaptured: captured.has(BREAD) ? 1 : 0,
                valueEk: money(posEntries.reduce((sum, [, p]) => sum + (p.articleId === BREAD ? valueOf(p) : 0), 0)),
                valueEkComparison: money(posEntries.reduce((sum, [, p]) => sum + (p.articleId === BREAD ? valueOf(p) : 0), 0)) },
            ],
            recent: posEntries.slice(-3).reverse().map(([, p]) => {
              const a = s.articles.find(x => x.id === p.articleId) || { name: 'Artikel', unit: '0' };
              return { article: a.name, quantity: p.quantity, unit: a.unit,
                value: p.ek === null ? null : money(valueOf(p)),
                comparisonValue: p.ek === null ? null : money(valueOf(p)), at: '2026-11-20T16:19:00Z' };
            }),
          }];
        }
      }
      return [400, { error: 'unknown_action', message: 'Unbekannte Anfrage.' }];
    }
    if (body.action === 'savePosition') {
      const cur = s.pos(body.inventoryId, body.articleId);
      const total = body.plus === null ? body.quantity : (body.quantity || 0) + body.plus;
      const apply = () => {
        if (cur) { cur.quantity = total; cur.version = bump(cur.version); }
        else s.positions[posKey(body.inventoryId, body.articleId)] = { id: 'p-' + (++s.counter), quantity: total, ek: 1.12, version: 'p1', articleId: body.articleId };
        return pub(s.pos(body.inventoryId, body.articleId));
      };
      if (s.applyThenAbort) { s.applyThenAbort = false; apply(); return ['abort']; }
      if (cur ? body.baseVersion !== cur.version : body.baseVersion) {
        return [409, { error: 'conflict', message: 'Die Position wurde inzwischen geändert. Es wurde nichts gespeichert.', current: pub(cur) || null }];
      }
      return [200, { position: apply() }];
    }
    if (body.action === 'saveInventory') {
      const inv = s.inventories.find(i => i.id === body.id);
      if (!inv) {
        const created = { id: 'eeeeeeee-eeee-eeee-eeee-' + String(s.inventories.length).padStart(12, '0'), name: body.name, year: body.year, date: body.date, status: body.status || null, version: 'i1' };
        s.inventories.push(created);
        return [200, { inventory: created }];
      }
      if (body.baseVersion !== inv.version) return [409, { error: 'conflict', message: 'Die Inventur wurde inzwischen geändert. Es wurde nichts gespeichert.', current: inv }];
      Object.assign(inv, { name: body.name, year: body.year, date: body.date || null, status: body.status || null, version: bump(inv.version) });
      return [200, { inventory: inv }];
    }
    return [400, { error: 'unknown_action', message: 'Unbekannte Anfrage.' }];
  };
  return s;
}

async function setup(page, { token = true, backend = makeBackend() } = {}) {
  await page.route('https://unpkg.com/**', route => route.abort());
  await page.route('**/api/cms-auth', async route => {
    const data = route.request().postDataJSON() || {};
    if (data.password === 'richtig') await route.fulfill({ status: 200, json: { token: TOKEN } });
    else await route.fulfill({ status: 401, json: { error: 'invalid password' } });
  });
  await page.route('**/api/inventur**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const body = request.method() === 'POST' ? request.postDataJSON() : null;
    backend.requests.push({ method: request.method(), params: Object.fromEntries(url.searchParams), headers: request.headers() });
    if (body) backend.posts.push(body);
    if (backend.unauthorized || request.headers()['x-cms-auth'] !== TOKEN) {
      await route.fulfill({ status: 401, json: { error: 'unauthorized', message: 'Bitte anmelden.' } });
      return;
    }
    if (body && backend.abortNext) { backend.abortNext = false; await route.abort('failed'); return; }
    const result = backend.handle(request.method(), url.searchParams, body);
    if (result[0] === 'abort') { await route.abort('failed'); return; }
    await route.fulfill({ status: result[0], json: result[1] });
  });
  if (token) await page.addInitScript(value => localStorage.setItem('cms_auth_token', value), TOKEN);
  await page.goto('/inventur');
  return backend;
}

async function choose(page, text) {
  await page.locator('#search').fill(text);
  const item = page.locator('#results .result', { hasText: text }).first();
  await expect(item).toBeVisible();
  await item.click();
  await expect(page.locator('#quantity')).toBeEnabled();
}
async function change(page, id, value) {
  await page.locator('#' + id).fill(value);
  await page.locator('#' + id).press('Tab');
}
async function goSettings(page) {
  await page.locator('#menu-open').click();
  await page.locator('#go-settings').click();
}
const saves = backend => backend.posts.filter(p => p.action === 'savePosition');

test('ohne Anmeldung zeigt die Seite nur die Anmeldung und ruft keine Daten ab', async ({ page }) => {
  const backend = await setup(page, { token: false });
  await expect(page.locator('#login-screen')).toBeVisible();
  await expect(page.locator('#capture-screen')).toBeHidden();
  await expect(page.locator('#context')).toBeHidden();
  expect(backend.requests).toEqual([]);
  await page.locator('#login-password').fill('falsch');
  await page.locator('#login-submit').click();
  await expect(page.locator('#login-error')).toContainText('Passwort stimmt nicht');
  expect(backend.requests).toEqual([]);
  await page.locator('#login-password').fill('richtig');
  await page.locator('#login-submit').click();
  await expect(page.locator('#capture-screen')).toBeVisible();
  await expect(page.locator('#inventory option')).toHaveText(['Ladeninventur', 'Lagerinventur']);
  expect(backend.requests.every(r => r.headers['x-cms-auth'] === TOKEN)).toBe(true);
});

test('abgelaufene Sitzung blendet Daten aus, erhält den Entwurf und bucht nichts nach', async ({ page }) => {
  const backend = await setup(page);
  backend.seed(INV1, MILK, 12);
  await choose(page, 'Vollmilch');
  await expect(page.locator('#quantity')).toHaveValue('12');
  await page.locator('#plus').fill('5');
  backend.unauthorized = true;
  await page.locator('#plus').press('Tab');
  await expect(page.locator('#login-screen')).toBeVisible();
  await expect(page.locator('#capture-screen')).toBeHidden();
  expect(saves(backend)).toHaveLength(1);
  backend.unauthorized = false;
  await page.locator('#login-password').fill('richtig');
  await page.locator('#login-submit').click();
  await expect(page.locator('#capture-screen')).toBeVisible();
  await expect(page.locator('#plus')).toHaveValue('5');
  expect(saves(backend)).toHaveLength(1);
  expect(backend.pos(INV1, MILK).quantity).toBe(12);
});

test('neue Position wird mit Menge gespeichert', async ({ page }) => {
  const backend = await setup(page);
  await choose(page, 'Vollmilch');
  await expect(page.locator('#ek')).toContainText('1,12');
  await expect(page.locator('#status-text')).toHaveText('Neue Position · noch nicht gespeichert');
  await change(page, 'quantity', '4');
  await expect(page.locator('#status-text')).toHaveText('Gespeichert');
  expect(saves(backend)).toEqual([{ action: 'savePosition', inventoryId: INV1, articleId: MILK, quantity: 4, plus: null, baseVersion: null }]);
});

test('Plus wird zur Basis addiert, einmal gebucht und danach geleert', async ({ page }) => {
  const backend = await setup(page);
  backend.seed(INV1, MILK, 12);
  await choose(page, 'Vollmilch');
  await expect(page.locator('#quantity')).toHaveValue('12');
  await change(page, 'plus', '5');
  await expect(page.locator('#status-text')).toHaveText('Gespeichert');
  await expect(page.locator('#quantity')).toHaveValue('17');
  await expect(page.locator('#plus')).toHaveValue('');
  expect(saves(backend)).toEqual([{ action: 'savePosition', inventoryId: INV1, articleId: MILK, quantity: 12, plus: 5, baseVersion: 'p1' }]);
  await expect(page.locator('#add')).toBeDisabled();
  expect(saves(backend)).toHaveLength(1);
});

test('ungültige Eingaben werden abgelehnt und nicht gesendet', async ({ page }) => {
  const backend = await setup(page);
  await choose(page, 'Vollmilch');
  await change(page, 'quantity', '1,5');
  await expect(page.locator('#message')).toBeVisible();
  await expect(page.locator('#message-text')).toContainText('ganze Zahl');
  await page.locator('#message-close').click();
  await expect(page.locator('#quantity')).toHaveAttribute('aria-invalid', 'true');
  await change(page, 'quantity', '2147483648');
  await expect(page.locator('#message-text')).toContainText('außerhalb');
  await page.locator('#message-close').click();
  expect(saves(backend)).toHaveLength(0);
});

test('Eingabetaste speichert Menge oder Plus und schließt die Eingabe', async ({ page }) => {
  const backend = await setup(page);
  await choose(page, 'Vollmilch');
  await page.locator('#quantity').fill('7');
  await page.locator('#quantity').press('Enter');
  await expect(page.locator('#status-text')).toHaveText('Gespeichert');
  expect(saves(backend)).toEqual([{ action: 'savePosition', inventoryId: INV1, articleId: MILK, quantity: 7, plus: null, baseVersion: null }]);
  expect(await page.evaluate(() => document.activeElement.id)).not.toBe('quantity');
  await page.locator('#plus').fill('3');
  await page.locator('#plus').press('Enter');
  await expect(page.locator('#quantity')).toHaveValue('10');
  expect(saves(backend)).toHaveLength(2);
  expect(saves(backend)[1]).toMatchObject({ quantity: 7, plus: 3, baseVersion: 'p1' });
  await page.locator('#quantity').focus();
  await page.locator('#quantity').press('Enter');
  expect(saves(backend)).toHaveLength(2);
  expect(await page.evaluate(() => document.activeElement.id)).not.toBe('quantity');
});

test('Bei geöffneter Tastatur bleibt der Artikel sichtbar', async ({ page }) => {
  await setup(page);
  await choose(page, 'Vollmilch');
  await page.setViewportSize({ width: 375, height: 340 });
  // Nach dem Verkleinern bleibt die (im Breitbildmodus dauerhafte) Trefferliste
  // als Überlagerung stehen; auf einem echten Telefon passiert das nicht.
  await page.evaluate(() => { document.getElementById('results').hidden = true; });
  await page.locator('#quantity').focus();
  await expect(page.locator('#app')).toHaveClass(/keyboard/);
  await expect(page.locator('#article-name')).toBeVisible();
  const m = await page.evaluate(() => {
    const box = id => { const r = document.getElementById(id).getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; };
    return { name: box('article-name'), quantity: box('quantity'), save: box('save'), status: box('status'), ih: innerHeight,
      scrollHeight: document.documentElement.scrollHeight };
  });
  for (const part of ['name', 'quantity', 'save', 'status']) {
    expect(m[part].top, part).toBeGreaterThanOrEqual(0);
    expect(m[part].bottom, part).toBeLessThanOrEqual(m.ih);
  }
  expect(m.name.bottom).toBeLessThanOrEqual(m.quantity.top);
  await expect(page.locator('#article-name')).toContainText('Vollmilch');
  // Nach Eingabe und Eingabetaste: gespeichert, Tastaturansicht endet, volle Ansicht kehrt zurück.
  await page.locator('#quantity').fill('5');
  await page.locator('#quantity').press('Enter');
  await expect(page.locator('#status-text')).toHaveText('Gespeichert');
  await expect(page.locator('#app')).not.toHaveClass(/keyboard/);
  expect(await page.evaluate(() => document.activeElement.id)).not.toMatch(/^(quantity|plus)$/);
  await expect(page.locator('#search')).toBeVisible();
  await expect(page.locator('#context')).toBeVisible();
  await expect(page.locator('#ek')).toBeVisible();
});

test('Menge liegt über EK/VK: Preise stehen unten als Info', async ({ page }) => {
  await setup(page);
  await choose(page, 'Vollmilch');
  const m = await page.evaluate(() => {
    const box = id => { const r = document.getElementById(id).getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; };
    return {
      quantity: box('quantity'), save: box('save'), ek: box('ek'), vk: box('vk'),
      scan: box('scan-open'), ih: innerHeight,
    };
  });
  expect(m.quantity.bottom).toBeLessThanOrEqual(m.save.top);
  expect(m.save.bottom).toBeLessThanOrEqual(m.ek.top + 1);
  expect(m.ek.bottom).toBeLessThanOrEqual(m.scan.top + 1);
  // Auf dem Handy ohne Seitenscrollen: der Warenwert-Info-Block bleibt erreichbar
  if (m.ih < 700) expect(m.ek.bottom).toBeLessThanOrEqual(m.ih + 1);
});

test('Bei geöffneter Tastatur bleibt die Suche sichtbar und das Eingabefeld oben', async ({ page }) => {
  await setup(page);
  await choose(page, 'Vollmilch');
  await page.setViewportSize({ width: 375, height: 340 });
  await page.evaluate(() => { document.getElementById('results').hidden = true; });
  await page.locator('#quantity').focus();
  await expect(page.locator('#app')).toHaveClass(/keyboard/);
  await expect(page.locator('#search')).toBeVisible();
  await expect(page.locator('#ek')).toBeVisible();
  const m = await page.evaluate(() => {
    const q = document.getElementById('quantity').getBoundingClientRect();
    return { qBottom: q.bottom, ih: innerHeight };
  });
  expect(m.qBottom).toBeLessThanOrEqual(m.ih - 60);
});

test('Speichern über die Schaltfläche beendet die Tastaturansicht ebenfalls', async ({ page }) => {
  await setup(page);
  await choose(page, 'Vollmilch');
  await page.setViewportSize({ width: 375, height: 340 });
  await page.evaluate(() => { document.getElementById('results').hidden = true; });
  await page.locator('#quantity').click();
  await expect(page.locator('#app')).toHaveClass(/keyboard/);
  await page.locator('#quantity').fill('6');
  await page.locator('#save').click();
  await expect(page.locator('#status-text')).toHaveText('Gespeichert');
  await expect(page.locator('#app')).not.toHaveClass(/keyboard/);
  await expect(page.locator('#search')).toBeVisible();
});

test('Speichern steht unter Menge, Hinzufügen unter Plus; Knöpfe sind nur bei Änderung aktiv', async ({ page }) => {
  await setup(page);
  await choose(page, 'Vollmilch');
  await expect(page.locator('#save')).toBeDisabled();
  await expect(page.locator('#add')).toBeDisabled();
  const m = await page.evaluate(() => {
    const r = id => document.getElementById(id).getBoundingClientRect();
    const q = r('quantity'), p = r('plus'), s = r('save'), a = r('add');
    return { q, p, s, a, iw: innerWidth };
  });
  expect(Math.abs(m.s.left - m.q.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(m.s.width - m.q.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(m.a.left - m.p.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(m.a.width - m.p.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(m.s.top - m.a.top)).toBeLessThanOrEqual(1);
  expect(m.s.top).toBeGreaterThanOrEqual(m.q.bottom);
  expect(Math.abs(m.q.top - m.p.top)).toBeLessThanOrEqual(1);
  expect(m.a.right).toBeLessThanOrEqual(m.iw);
  await page.locator('#quantity').fill('3');
  await expect(page.locator('#save')).toBeEnabled();
  await expect(page.locator('#add')).toBeDisabled();
  await page.locator('#quantity').fill('');
  await page.locator('#plus').fill('2');
  await expect(page.locator('#save')).toBeDisabled();
  await expect(page.locator('#add')).toBeEnabled();
});

for (const theme of ['light', 'dark']) {
  test(`Hinzufügen ist während der Plus-Eingabe aktiv und hervorgehoben (${theme})`, async ({ page }) => {
    const backend = await setup(page);
    backend.seed(INV1, MILK, 12);
    await choose(page, 'Vollmilch');
    await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
    const add = page.locator('#add');
    const plus = page.locator('#plus');
    const disabledBackground = await add.evaluate(el => getComputedStyle(el).backgroundColor);
    const primaryBackground = await page.locator('#login-submit').evaluate(el => getComputedStyle(el).backgroundColor);
    await expect(add).toBeDisabled();
    await plus.pressSequentially('5');
    await expect(plus).toBeFocused();
    await expect(add).toBeEnabled();
    await expect(add).toHaveCSS('background-color', primaryBackground);
    expect(saves(backend)).toHaveLength(0);
    await plus.fill('');
    await expect(add).toBeDisabled();
    await expect(add).toHaveCSS('background-color', disabledBackground);
    await plus.fill('5');
    await add.click();
    await expect(page.locator('#quantity')).toHaveValue('17');
    await expect(plus).toHaveValue('');
    await expect(add).toBeDisabled();
    await expect(add).toHaveCSS('background-color', disabledBackground);
    expect(saves(backend)).toHaveLength(1);
  });
}

test('Konflikt: aktueller Stand und Entwurf getrennt, Plus wird nicht automatisch neu gebucht', async ({ page }) => {
  const backend = await setup(page);
  backend.seed(INV1, MILK, 12);
  await choose(page, 'Vollmilch');
  backend.external(INV1, MILK, 20, 'p2');
  await change(page, 'plus', '5');
  await expect(page.locator('#conflict')).toBeVisible();
  await expect(page.locator('#conflict-current')).toHaveText('Menge 20');
  await expect(page.locator('#conflict-draft')).toHaveText('Menge 12 · Plus 5');
  await page.locator('#conflict-keep').click();
  await expect(page.locator('#quantity')).toHaveValue('12');
  await expect(page.locator('#plus')).toHaveValue('');
  expect(saves(backend)).toHaveLength(1);
  expect(backend.pos(INV1, MILK).quantity).toBe(20);
  await page.locator('#save').click();
  await expect(page.locator('#status-text')).toHaveText('Gespeichert');
  expect(saves(backend)[1]).toMatchObject({ quantity: 12, plus: null, baseVersion: 'p2' });
  expect(backend.pos(INV1, MILK).quantity).toBe(12);
});

test('Konflikt: Übernahme des aktuellen Stands bucht nichts', async ({ page }) => {
  const backend = await setup(page);
  backend.seed(INV1, MILK, 12);
  await choose(page, 'Vollmilch');
  backend.external(INV1, MILK, 20, 'p2');
  await change(page, 'quantity', '13');
  await page.locator('#conflict-take').click();
  await expect(page.locator('#quantity')).toHaveValue('20');
  expect(saves(backend)).toHaveLength(1);
  expect(backend.pos(INV1, MILK).quantity).toBe(20);
});

test('unklarer Ausgang: kein automatisches Neusenden, Stand wird zuerst geprüft', async ({ page }) => {
  const backend = await setup(page);
  backend.seed(INV1, MILK, 12);
  await choose(page, 'Vollmilch');
  backend.abortNext = true;
  await change(page, 'plus', '5');
  await expect(page.locator('#conflict')).toBeVisible();
  await expect(page.locator('#conflict-title')).toHaveText('Speicherstand unklar');
  expect(saves(backend)).toHaveLength(1);
  await page.locator('#conflict-take').click();
  await expect(page.locator('#conflict')).toBeHidden();
  await expect(page.locator('#status-text')).toContainText('Nicht gespeichert');
  await expect(page.locator('#plus')).toHaveValue('5');
  expect(saves(backend)).toHaveLength(1);
  await page.locator('#add').click();
  await expect(page.locator('#status-text')).toHaveText('Gespeichert');
  expect(backend.pos(INV1, MILK).quantity).toBe(17);
});

test('unklarer Ausgang nach tatsächlicher Speicherung wird nicht doppelt gebucht', async ({ page }) => {
  const backend = await setup(page);
  backend.seed(INV1, MILK, 12);
  await choose(page, 'Vollmilch');
  backend.applyThenAbort = true;
  await change(page, 'plus', '5');
  await expect(page.locator('#conflict-title')).toHaveText('Speicherstand unklar');
  await page.locator('#conflict-take').click();
  await expect(page.locator('#conflict-title')).toHaveText('Stand geprüft');
  await expect(page.locator('#conflict-current')).toHaveText('Menge 17');
  await page.locator('#conflict-take').click();
  await expect(page.locator('#quantity')).toHaveValue('17');
  expect(saves(backend)).toHaveLength(1);
  expect(backend.pos(INV1, MILK).quantity).toBe(17);
});

test('doppelte Position blockiert die Erfassung mit verständlicher Meldung', async ({ page }) => {
  const backend = await setup(page);
  backend.duplicates.add(INV1 + '|' + MILK);
  await page.locator('#search').fill('Vollmilch');
  await page.locator('#results .result', { hasText: 'Vollmilch' }).first().click();
  await expect(page.locator('#message')).toBeVisible();
  await expect(page.locator('#message-text')).toContainText('mehrere Positionen');
  await page.locator('#message-close').click();
  await expect(page.locator('#quantity')).toBeDisabled();
  await expect(page.locator('#save')).toBeDisabled();
  expect(saves(backend)).toHaveLength(0);
});

test('Inventurwechsel lädt die Menge der Zielinventur', async ({ page }) => {
  const backend = await setup(page);
  backend.seed(INV1, MILK, 12);
  backend.seed(INV2, MILK, 30);
  await choose(page, 'Vollmilch');
  await expect(page.locator('#quantity')).toHaveValue('12');
  await page.locator('#inventory').selectOption(INV2);
  await expect(page.locator('#quantity')).toHaveValue('30');
  expect(backend.requests.filter(r => r.params.action === 'position').map(r => r.params.inventory)).toEqual([INV1, INV2]);
});

test('unbekannter Barcode zeigt Warnung und erlaubt keine Speicherung für den vorigen Artikel', async ({ page }) => {
  const backend = await setup(page);
  await choose(page, 'Vollmilch');
  await page.locator('#search').fill('9999999999999');
  await page.locator('#search').press('Enter');
  await expect(page.locator('#message-text')).toContainText('Artikel nicht gefunden');
  await page.locator('#message-close').click();
  await expect(page.locator('#article-name')).toHaveText('Welchen Artikel zählst du?');
  await expect(page.locator('#quantity')).toBeDisabled();
  expect(saves(backend)).toHaveLength(0);
});

test('nicht unterstützte Mengenerfassung sperrt die Felder', async ({ page }) => {
  await setup(page);
  await page.locator('#search').fill('Sonderartikel');
  await page.locator('#results .result', { hasText: 'Sonderartikel' }).first().click();
  await expect(page.locator('#message-text')).toContainText('nicht unterstützt');
  await page.locator('#message-close').click();
  await expect(page.locator('#quantity')).toBeDisabled();
});

test('Trefferliste scrollt intern und lädt weitere Treffer nach', async ({ page }) => {
  await setup(page);
  await page.locator('#search').focus();
  await expect(page.locator('#results .result').first()).toBeVisible();
  expect(await page.locator('#results .result').count()).toBe(50);
  const scrolls = await page.locator('#results').evaluate(el => el.scrollHeight > el.clientHeight);
  expect(scrolls).toBe(true);
  await page.locator('#results .more-results').scrollIntoViewIfNeeded();
  await page.locator('#results .more-results').click();
  await expect(page.locator('#results .result')).toHaveCount(63);
  const page1 = await page.evaluate(() => ({ h: document.documentElement.scrollHeight, w: innerHeight }));
  expect(page1.h).toBeLessThanOrEqual(page1.w + 1);
});

test('Erfassung braucht kein Seitenscrollen und nichts läuft seitlich über', async ({ page }) => {
  const backend = await setup(page);
  backend.seed(INV1, MILK, 12);
  await choose(page, 'Vollmilch');
  const m = await page.evaluate(() => {
    const doc = document.documentElement, q = document.getElementById('quantity').getBoundingClientRect(),
      s = document.getElementById('save').getBoundingClientRect();
    return { sh: doc.scrollHeight, ih: innerHeight, sw: doc.scrollWidth, iw: innerWidth,
      quantityVisible: q.top >= 0 && q.bottom <= innerHeight, saveVisible: s.top >= 0 && s.bottom <= innerHeight,
      saveHeight: s.height, quantityHeight: q.height };
  });
  expect(m.sh).toBeLessThanOrEqual(m.ih + 1);
  expect(m.sw).toBeLessThanOrEqual(m.iw);
  expect(m.quantityVisible && m.saveVisible).toBe(true);
  expect(m.quantityHeight).toBeGreaterThanOrEqual(44);
});

test('Menü: Schließen passt vollständig in den rechts ausgerichteten Button', async ({ page }) => {
  await setup(page);
  await page.locator('#menu-open').click();
  await expect(page.locator('#menu')).toBeVisible();
  const m = await page.evaluate(() => {
    const menu = document.getElementById('menu');
    const button = document.getElementById('menu-close');
    const close = button.getBoundingClientRect();
    const title = document.getElementById('menu-title').getBoundingClientRect();
    const entry = document.getElementById('go-capture').getBoundingClientRect();
    return {
      buttonWidth: button.clientWidth, textWidth: button.scrollWidth,
      close, title, entry, menuWidth: menu.clientWidth, menuScrollWidth: menu.scrollWidth,
    };
  });
  expect(m.textWidth).toBeLessThanOrEqual(m.buttonWidth);
  expect(m.close.width).toBeGreaterThanOrEqual(44);
  expect(Math.abs(m.close.right - m.entry.right)).toBeLessThanOrEqual(1);
  expect(m.title.right).toBeLessThanOrEqual(m.close.left - 8);
  expect(Math.abs((m.close.top + m.close.bottom) / 2 - (m.title.top + m.title.bottom) / 2)).toBeLessThanOrEqual(1);
  expect(m.menuScrollWidth).toBeLessThanOrEqual(m.menuWidth);
  await page.locator('#menu-close').click();
  await expect(page.locator('#menu')).toBeHidden();
  await expect(page.locator('#menu-open')).toBeFocused();
});

test('Settings: Name nach erster Position gesperrt, andere Felder bleiben bearbeitbar', async ({ page }) => {
  const backend = await setup(page);
  backend.seed(INV1, MILK, 12);
  await goSettings(page);
  await page.locator('.inventory-row', { hasText: 'Ladeninventur' }).click();
  await expect(page.locator('#inventory-name')).toBeDisabled();
  await expect(page.locator('#name-lock-note')).toBeVisible();
  await page.locator('#inventory-year').fill('2027');
  await page.locator('#inventory-save').click();
  await expect(page.locator('#editor-status')).toHaveText('Gespeichert');
  expect(backend.posts.find(p => p.action === 'saveInventory')).toEqual({
    action: 'saveInventory', id: INV1, name: 'Ladeninventur', year: '2027', date: '2026-11-20', status: 'aktiv', baseVersion: 'i1' });
});

test('Settings: Inventur ohne Positionen umbenennen und neue Inventur anlegen', async ({ page }) => {
  const backend = await setup(page);
  await goSettings(page);
  await page.locator('.inventory-row', { hasText: 'Lagerinventur' }).click();
  await expect(page.locator('#inventory-name')).toBeEnabled();
  await page.locator('#inventory-name').fill('Lager 2026');
  await page.locator('#inventory-status').selectOption('abgeschlossen');
  await page.locator('#inventory-save').click();
  await expect(page.locator('.inventory-row', { hasText: 'Lager 2026' })).toBeVisible();
  await page.locator('#new-inventory').click();
  await expect(page.locator('#inventory-save')).toBeDisabled();
  await page.locator('#inventory-name').fill('Neue Inventur');
  await page.locator('#inventory-status').selectOption('geplant');
  await page.locator('#inventory-save').click();
  await expect(page.locator('.inventory-row', { hasText: 'Neue Inventur' })).toBeVisible();
  const posts = backend.posts.filter(p => p.action === 'saveInventory');
  expect(posts[0]).toMatchObject({ id: INV2, name: 'Lager 2026', status: 'abgeschlossen', baseVersion: 'i1' });
  expect(posts[1]).toMatchObject({ id: null, name: 'Neue Inventur', status: 'geplant' });
});

test('Settings: veraltete Inventur zeigt Konflikt und behält den Entwurf', async ({ page }) => {
  const backend = await setup(page);
  await goSettings(page);
  await page.locator('.inventory-row', { hasText: 'Lagerinventur' }).click();
  await expect(page.locator('#inventory-name')).toBeEnabled();
  backend.inventories.find(i => i.id === INV2).version = 'i2';
  await page.locator('#inventory-year').fill('2030');
  await page.locator('#inventory-save').click();
  await expect(page.locator('#message-text')).toContainText('inzwischen geändert');
  await page.locator('#message-close').click();
  await expect(page.locator('#inventory-year')).toHaveValue('2030');
});

test('Kiosk- und CMS-Kopfzeilen verlinken die Inventur', async () => {
  const fs = require('fs');
  const path = require('path');
  const read = rel => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
  for (const file of ['static-site/kiosk-klassisch.html', 'static-site/kiosk.html', 'static-site/kiosk-neu.html',
    'static-site/cms-klassisch.html', 'static-site/cms.html', 'static-site/cms-neu.html',
    'tools/build-kiosk-neu.js', 'tools/build-cms-neu.js']) {
    expect(read(file), file).toContain('href="/inventur"');
  }
});

// ---------- Kamera ----------
const cameraStub = () => {
  window.__camera = { stopped: 0, queue: [], opened: 0 };
  class FakeDetector {
    static async getSupportedFormats() { return ['ean_13', 'code_128']; }
    async detect() { const value = window.__camera.queue.shift(); return value ? [{ rawValue: value }] : []; }
  }
  window.BarcodeDetector = FakeDetector;
  navigator.mediaDevices.getUserMedia = async () => {
    window.__camera.opened++;
    const canvas = document.createElement('canvas');
    canvas.width = 320; canvas.height = 240;
    canvas.getContext('2d').fillRect(0, 0, 40, 40);
    const stream = canvas.captureStream();
    stream.getTracks().forEach(track => { const stop = track.stop.bind(track); track.stop = () => { window.__camera.stopped++; stop(); }; });
    return stream;
  };
};

test('Kamera automatisch: erkannter Barcode wählt den Artikel, einmal, und gibt die Kamera frei', async ({ page }) => {
  await page.addInitScript(cameraStub);
  const backend = await setup(page);
  await page.evaluate(() => window.__camera.queue.push('9000000000011', '9000000000011'));
  await page.locator('#scan-open').click();
  await expect(page.locator('#article-name')).toContainText('Vollmilch');
  await expect(page.locator('#scanner')).toBeHidden();
  expect(await page.evaluate(() => window.__camera.stopped)).toBeGreaterThan(0);
  expect(backend.requests.filter(r => r.params.action === 'article')).toHaveLength(1);
  expect(saves(backend)).toHaveLength(0);
});

test('Kamera manuell: erst der Knopf löst den Scan aus', async ({ page }) => {
  await page.addInitScript(cameraStub);
  const backend = await setup(page);
  await page.locator('#manual-scan').check();
  await page.evaluate(() => window.__camera.queue.push('9000000000028'));
  await page.locator('#scan-open').click();
  await expect(page.locator('#scan-confirm')).toBeVisible();
  await page.waitForTimeout(900);
  await expect(page.locator('#scanner')).toBeVisible();
  expect(backend.requests.filter(r => r.params.action === 'article')).toHaveLength(0);
  await page.locator('#scan-confirm').click();
  await expect(page.locator('#article-name')).toContainText('Bauernbrot');
  await expect(page.locator('#unit')).toHaveText('Gramm');
});

test('Kamerabereich ist groß genug und der Dialog passt in den Bildschirm', async ({ page }) => {
  await page.addInitScript(cameraStub);
  await setup(page);
  await page.locator('#manual-scan').check();
  await page.locator('#scan-open').click();
  await expect(page.locator('#camera')).toBeVisible();
  const m = await page.evaluate(() => {
    const camera = document.getElementById('camera').getBoundingClientRect();
    const dialog = document.getElementById('scanner').getBoundingClientRect();
    const confirm = document.getElementById('scan-confirm').getBoundingClientRect();
    return { cw: camera.width, ch: camera.height, dTop: dialog.top, dBottom: dialog.bottom, dLeft: dialog.left, dRight: dialog.right,
      cBottom: confirm.bottom, iw: innerWidth, ih: innerHeight };
  });
  expect(m.cw).toBeGreaterThanOrEqual(300);
  expect(m.ch).toBeGreaterThanOrEqual(300);
  expect(m.dTop).toBeGreaterThanOrEqual(0);
  expect(m.dBottom).toBeLessThanOrEqual(m.ih);
  expect(m.dLeft).toBeGreaterThanOrEqual(0);
  expect(m.dRight).toBeLessThanOrEqual(m.iw);
  expect(m.cBottom).toBeLessThanOrEqual(m.ih);
});

test('Kamera verweigert: verständliche Meldung, Suche bleibt nutzbar', async ({ page }) => {
  await page.addInitScript(() => {
    window.BarcodeDetector = class { static async getSupportedFormats() { return ['ean_13']; } async detect() { return []; } };
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('verweigert', 'NotAllowedError'); };
  });
  await setup(page);
  await page.locator('#scan-open').click();
  await expect(page.locator('#scanner-hint')).toContainText('Kamerazugriff');
  await page.locator('#scanner-close').click();
  await choose(page, 'Vollmilch');
});

for (const angle of [0, 90, 270]) {
test(`Kamera ohne eingebaute Erkennung: Leser erkennt einen EAN-13-Strichcode in Lage ${angle}°`, async ({ page }) => {
  await page.addInitScript(rotation => {
    delete window.BarcodeDetector;
    const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
    const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
    const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
    const P = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
    const digits = '4006381333931'.split('').map(Number);
    let bits = '101';
    for (let i = 1; i <= 6; i++) bits += (P[digits[0]][i - 1] === 'L' ? L : G)[digits[i]];
    bits += '01010';
    for (let i = 7; i <= 12; i++) bits += R[digits[i]];
    bits += '101';
    window.__camera = { stopped: 0, queue: [], opened: 0 };
    navigator.mediaDevices.getUserMedia = async () => {
      window.__camera.opened++;
      const canvas = document.createElement('canvas');
      canvas.width = 640; canvas.height = 480;
      const ctx = canvas.getContext('2d');
      const draw = tick => {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 640, 480);
        ctx.translate(320, 240); ctx.rotate(rotation * Math.PI / 180);
        ctx.fillStyle = '#000';
        const module = 4, left = -95 * module / 2;
        [...bits].forEach((bit, index) => { if (bit === '1') ctx.fillRect(left + index * module, -100, module, 200); });
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = tick % 2 ? '#fefefe' : '#fff'; ctx.fillRect(0, 0, 2, 2);
      };
      let tick = 0; draw(tick);
      const timer = setInterval(() => draw(++tick), 100);
      const stream = canvas.captureStream(10);
      stream.getTracks().forEach(track => { const stop = track.stop.bind(track); track.stop = () => { window.__camera.stopped++; clearInterval(timer); stop(); }; });
      return stream;
    };
  }, angle);
  const backend = makeBackend();
  backend.articles.push({ id: 'ffffffff-ffff-ffff-ffff-ffffffffffff', name: 'Strichcode-Testartikel', code: '4006381333931', articleCode: '4006381333931', vk: 1, lastEk: 0.5, tax: 9, unit: '0', unitLabel: 'Stück', supported: true, ekSuggestion: 0.5 });
  await setup(page, { backend });
  expect(await page.evaluate(() => typeof window.BarcodeDetector)).toBe('undefined');
  await page.locator('#scan-open').click();
  await expect(page.locator('#article-name')).toContainText('Strichcode-Testartikel', { timeout: 15000 });
  expect(await page.evaluate(() => Boolean(window.ZXing))).toBe(true);
  expect(await page.evaluate(() => window.__camera.stopped)).toBeGreaterThan(0);
  expect(saves(backend)).toHaveLength(0);
});
}

test('Kamera nicht unterstützt: Hinweis statt Fehler', async ({ page }) => {
  await page.addInitScript(() => { delete window.BarcodeDetector; });
  await page.addInitScript(() => { Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true }); });
  await setup(page);
  await page.locator('#scan-open').click();
  await expect(page.locator('#scanner-hint')).toContainText('Kamera hier nicht benutzen');
});

// ---------- Fortschritt ----------
async function goProgress(page) {
  await page.locator('#progress-open').click();
  await expect(page.locator('#progress-screen')).toBeVisible();
}

test('Fortschritt zeigt Zähler, Warenwert und Warengruppen', async ({ page }) => {
  const backend = await setup(page);
  backend.seed(INV1, MILK, 12);
  backend.seed(INV1, BREAD, 800);
  await goProgress(page);
  await expect(page.locator('#pg-positions')).toHaveText('2');
  await expect(page.locator('#pg-captured')).toHaveText('2');
  await expect(page.locator('#pg-total')).toHaveText('63');
  await expect(page.locator('#pg-share')).toHaveText('3 %');
  await expect(page.locator('#pg-value')).toContainText('14,34');
  await expect(page.locator('#pg-legend-done')).toContainText('2 Artikel erfasst');
  await expect(page.locator('#pg-legend-open')).toContainText('61 Artikel offen');
  await expect(page.locator('#progress-ring-arc')).toHaveAttribute('stroke-dasharray', /^3 /);
  await expect(page.locator('#pg-value-comparison')).toContainText('14,34');
  await expect(page.locator('#group-list .group').first()).toContainText('Molkerei');
  await expect(page.locator('#group-list .group').nth(1)).toContainText('Backwaren');
  await expect(page.locator('#group-list .group').first()).toContainText('Power-BI-Vergleich');
  await expect(page.locator('#recent-list .row').first()).toContainText('Bauernbrot');
  await expect(page.locator('#recent-list .row').first()).toContainText('0,90');
  await expect(page.locator('#recent-list .row').first()).toContainText('Gespeicherter EK');
  await expect(page.locator('#recent-list .row').first()).toContainText('Power-BI-Vergleich');
  await expect(page.locator('#recent-list .row').nth(1)).toContainText('Bio-Vollmilch');
});

test('Fortschritt vergleicht gespeicherten EK und Power-BI-Bewertung', async ({ page }) => {
  const backend = await setup(page);
  backend.progress = () => ({
    inventory: backend.inventories[0],
    articlesTotal: 1, articlesCaptured: 1, positions: 1,
    valueEk: 934.8, valueEkComparison: 34.4,
    groups: [{
      name: 'Säfte, Getränke alkoholfrei', articlesTotal: 1, articlesCaptured: 1,
      valueEk: 934.8, valueEkComparison: 34.4,
    }],
    recent: [{
      article: 'Red Bull', quantity: 41, unit: '0',
      value: 934.8, comparisonValue: 34.4, at: '2026-12-31T16:00:00Z',
    }],
  });
  await goProgress(page);
  await expect(page.locator('#pg-value')).toContainText('934,80');
  await expect(page.locator('#pg-value-comparison')).toContainText('34,40');
  const groupRow = page.locator('#group-list .group').first();
  await expect(groupRow).toContainText('Gespeicherter EK: 934,80');
  await expect(groupRow).toContainText('Power-BI-Vergleich: 34,40');
  const recentRow = page.locator('#recent-list .row').first();
  await expect(recentRow).toContainText('Gespeicherter EK: 934,80');
  await expect(recentRow).toContainText('Power-BI-Vergleich: 34,40');
  const noHorizontalOverflow = await page.evaluate(() =>
    document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  expect(noHorizontalOverflow).toBe(true);
});

for (const active of [0, 1]) {
  test(`Fortschritt: ${active} aktive Artikel, Altbestandswerte bleiben sichtbar`, async ({ page }) => {
    const backend = await setup(page);
    backend.progress = () => ({
      inventory: backend.inventories[0],
      articlesTotal: active, articlesCaptured: active, positions: 2, valueEk: 23,
      groups: [
        { name: 'Molkerei', articlesTotal: 0, articlesCaptured: 0, valueEk: 15 },
        { name: 'Backwaren', articlesTotal: active, articlesCaptured: active, valueEk: 8 },
      ],
      recent: [
        { article: 'Milch ohne aktuellen Verkauf', quantity: 10, unit: '0', value: 15, at: '2026-12-30T16:00:00Z' },
        { article: 'Brot', quantity: 4, unit: '3', value: 8, at: '2026-12-30T15:00:00Z' },
      ],
    });
    await goProgress(page);
    await expect(page.locator('#pg-total')).toHaveText(String(active));
    await expect(page.locator('#pg-total').locator('..')).toContainText('Verkauf in den letzten 6 Monaten');
    await expect(page.locator('#pg-captured')).toHaveText(String(active));
    await expect(page.locator('#pg-share')).toHaveText(active ? '100 %' : '—');
    await expect(page.locator('#progress-ring-arc')).toHaveAttribute('stroke-dasharray', active ? '100 0' : '0 100');
    await expect(page.locator('#pg-positions')).toHaveText('2');
    await expect(page.locator('#pg-value')).toContainText('23,00');
    await expect(page.locator('#group-list .group', { hasText: 'Molkerei' })).toContainText('0 / 0 Artikel');
    await expect(page.locator('#group-list .group', { hasText: 'Molkerei' })).toContainText('15,00');
    await expect(page.locator('#recent-list .row').first()).toContainText('Milch ohne aktuellen Verkauf');
    await expect(page.locator('#recent-list .row').first()).toContainText('10 Stück');
  });
}

test('Fortschritt zeigt die Menge nur bei Einzelpositionen', async ({ page }) => {
  const backend = await setup(page);
  backend.seed(INV1, MILK, 1112);
  await goProgress(page);
  await expect(page.locator('#recent-list .row').first()).toContainText('1.112');
  // Warengruppenzeilen zeigen Artikelzahl und Warenwert, keine Mengen
  const groupRow = page.locator('#group-list .group').first();
  await expect(groupRow).not.toContainText('Stück');
  await expect(groupRow).not.toContainText('g ');
});

test('Fortschritt lädt nach und zeigt bei Fehler eine Meldung', async ({ page }) => {
  const backend = await setup(page);
  backend.progressFail = true;
  await goProgress(page);
  await expect(page.locator('#progress-note')).toContainText('nicht geladen');
  await expect(page.locator('#progress-tiles')).toBeHidden();
  backend.progressFail = false;
  await page.locator('#progress-back').click();
  await goProgress(page);
  await expect(page.locator('#progress-tiles')).toBeVisible();
});

test('Fortschritt ohne Inventurwahl bleibt geschlossen', async ({ page }) => {
  const backend = await setup(page, { token: false });
  await page.locator('#login-password').fill('richtig');
  await page.locator('#login-submit').click();
  await expect(page.locator('#capture-screen')).toBeVisible();
  backend.inventories = backend.inventories.filter(i => i.status !== 'aktiv');
  await page.reload();
  await expect(page.locator('#inventory')).toBeDisabled();
  await expect(page.locator('#progress-open')).toBeHidden();
});

test('Zurück aus dem Fortschritt zeigt wieder die Erfassung', async ({ page }) => {
  const backend = await setup(page);
  await goProgress(page);
  await page.locator('#progress-back').click();
  await expect(page.locator('#capture-screen')).toBeVisible();
  await expect(page.locator('#progress-screen')).toBeHidden();
  await expect(page.locator('#progress-open')).toBeVisible();
  await expect(page.locator('#context')).toBeVisible();
});

test('Browser-Zurück (Android) kehrt aus dem Fortschritt zur Erfassung zurück', async ({ page }) => {
  const backend = await setup(page);
  await goProgress(page);
  await expect(page.locator('#progress-screen')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#capture-screen')).toBeVisible();
  await expect(page.locator('#progress-screen')).toBeHidden();
  await expect(page.locator('#inventory')).toBeVisible();
});

// ---------- Preisprüfung ----------
async function goPreispruefung(page) {
  await page.locator('#menu-open').click();
  await page.locator('#go-pp').click();
  await expect(page.locator('#pp-screen')).toBeVisible();
}

test('Preisprüfung zeigt Zähler, Badges und auffällige Artikel', async ({ page }) => {
  const backend = await setup(page);
  await goPreispruefung(page);
  await expect(page.locator('#pp-note')).toContainText('Stand vom');
  await expect(page.locator('#pp-fehlt-count')).toHaveText('1');
  await expect(page.locator('#pp-ueber-count')).toHaveText('0');
  await expect(page.locator('#pp-badge-fehlt')).toContainText('1 · EK fehlt');
  await expect(page.locator('#pp-badge-ueber')).toBeHidden();
  const rows = page.locator('#pp-liste .pp-zeile');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Bauernbrot');
  await expect(rows.first()).toContainText('EK = 0 € / fehlt');
  await expect(rows.first()).toContainText('Verk./Jahr');
  // EK über VK: eigener Fall über den Mock überschrieben
  backend.preispruefung = () => ({ sortiment: 63,
    ekUeberVk: { count: 1, hasMore: false, artikel: [
      { id: ODD, name: 'Pastrami geschnitten 100 g', warengruppe: 'Fleisch und Wurstwaren',
        ek: 8.9, vk: 7.99, verkaufJahr: 212, abweichung: 11, verlust: 0.91 }] },
    ekFehlt: { count: 1, hasMore: false, artikel: [
      { id: BREAD, name: 'Bauernbrot · 4500', warengruppe: 'Backwaren',
        ek: null, vk: 4.5, verkaufJahr: null, abweichung: null, verlust: null }] } });
  await page.locator('#pp-back').click();
  await goPreispruefung(page);
  await expect(page.locator('#pp-ueber-count')).toHaveText('1');
  await expect(page.locator('#pp-badge-ueber')).toContainText('1 · EK über VK');
  await expect(page.locator('#pp-liste .pp-zeile').first()).toContainText('Pastrami');
  await expect(page.locator('#pp-liste .pp-zeile').first()).toContainText('+11 %');
  await expect(page.locator('#pp-liste .pp-zeile').first()).toContainText('Verlust 0,91');
  await expect(page.locator('#pp-liste .pp-zeile').nth(1)).toContainText('EK = 0 € / fehlt');
});

test('Preisprüfung filtert Beschreibung, Artikelnummer und Problem gemeinsam', async ({ page }) => {
  const backend = await setup(page);
  backend.preispruefung = () => ({ sortiment: 2,
    ekUeberVk: { count: 1, hasMore: true, artikel: [
      { id: ODD, nummer: '4711', name: 'Pastrami geschnitten', warengruppe: 'Fleisch',
        ek: 8.9, vk: 7.99, verkaufJahr: 212, abweichung: 11, verlust: 0.91 }] },
    ekFehlt: { count: 1, hasMore: false, artikel: [
      { id: BREAD, nummer: '4500', name: 'Bauernbrot', warengruppe: 'Backwaren',
        ek: null, vk: 4.5, verkaufJahr: null, abweichung: null, verlust: null }] } });
  await goPreispruefung(page);
  const rows = page.locator('#pp-liste .pp-zeile');
  await expect(rows).toHaveCount(2);
  await expect(page.locator('#pp-treffer')).toContainText('max. 500');
  await page.locator('#pp-suche').fill('PASTRAMI');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Art.-Nr. 4711');
  await page.locator('#pp-suche').fill('4500');
  await expect(rows.first()).toContainText('Bauernbrot');
  await page.locator('#pp-problem').selectOption('ekUeberVk');
  await expect(rows).toHaveCount(0);
  await expect(page.locator('#pp-leer')).toContainText('Filtern');
  await expect(page.locator('#pp-fehlt-count')).toHaveText('1');
  await page.locator('#pp-suche').fill('');
  await expect(rows.first()).toContainText('Pastrami');
  await page.locator('#pp-problem').selectOption('ekFehlt');
  await expect(rows.first()).toContainText('Bauernbrot');
  await page.locator('#pp-problem').selectOption('alle');
  await expect(rows).toHaveCount(2);
});

test('Preisprüfung hat breite mobile Beschreibung und erreicht letzte Zeile beim Scrollen', async ({ page }) => {
  const backend = await setup(page);
  backend.preispruefung = () => ({ sortiment: 40,
    ekUeberVk: { count: 40, hasMore: false, artikel: Array.from({ length: 40 }, (_, i) => ({
      id: String(i), nummer: '4711' + i,
      name: 'Pastrami geschnitten aus regionaler Herstellung 100 g',
      warengruppe: 'Fleisch und Wurstwaren', ek: 8.9, vk: 7.99,
      verkaufJahr: 212, abweichung: 11, verlust: 0.91 })) },
    ekFehlt: { count: 0, hasMore: false, artikel: [] } });
  await goPreispruefung(page);
  await expect(page.locator('#pp-liste .pp-zeile')).toHaveCount(40);
  const geometry = await page.locator('#pp-liste .pp-zeile').first().evaluate(row => {
    const name = row.querySelector('strong').getBoundingClientRect();
    const values = row.querySelector('.pp-werte').getBoundingClientRect();
    return { nameWidth: name.width, rowWidth: row.clientWidth,
      nameBottom: name.bottom, valuesTop: values.top,
      overflow: document.documentElement.scrollWidth > innerWidth,
      height: row.getBoundingClientRect().height };
  });
  expect(geometry.overflow).toBe(false);
  if (page.viewportSize().width < 600) {
    expect(geometry.nameWidth).toBeGreaterThan(geometry.rowWidth * 0.9);
    expect(geometry.valuesTop).toBeGreaterThanOrEqual(geometry.nameBottom);
    expect(geometry.height).toBeLessThan(145);
  }
  await page.locator('#pp-screen').hover();
  await page.mouse.wheel(0, 10000);
  await expect(page.locator('#pp-liste .pp-zeile').last()).toBeInViewport();
  const scroll = await page.locator('#pp-screen').evaluate(el => ({
    top: el.scrollTop, nested: document.getElementById('pp-liste').scrollTop,
  }));
  expect(scroll.top).toBeGreaterThan(0);
  expect(scroll.nested).toBe(0);
});

test('Preisprüfung ohne Auffälligkeiten zeigt Hinweis', async ({ page }) => {
  const backend = await setup(page);
  backend.preispruefung = () => ({ sortiment: 63,
    ekUeberVk: { count: 0, hasMore: false, artikel: [] },
    ekFehlt: { count: 0, hasMore: false, artikel: [] } });
  await goPreispruefung(page);
  await expect(page.locator('#pp-leer')).toBeVisible();
  await expect(page.locator('#pp-liste .pp-zeile')).toHaveCount(0);
});

test('Preisprüfungsfehler zeigt Meldung und Zurück kehrt zur Erfassung', async ({ page }) => {
  const backend = await setup(page);
  backend.ppFail = true;
  await goPreispruefung(page);
  await expect(page.locator('#pp-note')).toContainText('nicht geladen');
  backend.ppFail = false;
  await page.locator('#pp-back').click();
  await expect(page.locator('#capture-screen')).toBeVisible();
  await expect(page.locator('#pp-screen')).toBeHidden();
  await expect(page.locator('#inventory')).toBeVisible();
});

test('Preisprüfung ohne Inventurwahl ist über die Kopfzeile erreichbar', async ({ page }) => {
  const backend = await setup(page);
  await page.locator('#pp-open').click();
  await expect(page.locator('#pp-screen')).toBeVisible();
  await expect(page.locator('#pp-note')).toContainText('Stand vom');
});

test('Browser-Zurück (Android) schließt den Scanner-Dialog', async ({ page }) => {
  const backend = await setup(page);
  await page.locator('#scan-open').click();
  await expect(page.locator('#scanner')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#scanner')).toBeHidden();
  await expect(page.locator('#capture-screen')).toBeVisible();
});

test('Browser-Zurück (Android) schließt das Menü und den Konflikt-Dialog', async ({ page }) => {
  const backend = await setup(page);
  await page.locator('#menu-open').click();
  await expect(page.locator('#menu')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#menu')).toBeHidden();
  backend.seed(INV1, MILK, 12);
  await choose(page, 'Vollmilch');
  await page.locator('#plus').fill('5');
  backend.external(INV1, MILK, 20, 'p2');
  await page.locator('#plus').press('Tab');
  await expect(page.locator('#conflict')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#conflict')).toBeHidden();
  await expect(page.locator('#capture-screen')).toBeVisible();
});

test('Rück-Knopf im Header kehrt zur vorherigen Seite zurück', async ({ page }) => {
  const backend = await setup(page);
  await expect(page.locator('#exit-inventur')).toBeVisible();
  await page.goto('/cms.html', { waitUntil: 'domcontentloaded' });
  await page.goto('/inventur', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#exit-inventur')).toBeVisible();
  await page.locator('#exit-inventur').click();
  await expect(page).toHaveURL(/cms/);
});

test('Rück-Knopf ohne Verlauf öffnet die CMS-Seite', async ({ page }) => {
  const backend = await setup(page);
  await expect(page.locator('#exit-inventur')).toBeVisible();
  await page.locator('#exit-inventur').click();
  await expect(page).toHaveURL(/cms/);
});
