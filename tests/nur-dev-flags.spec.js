// @ts-check
/**
 * „Nur Dev“-Funktionen: Normalisierung und Wirkung je Umgebung
 * Spec: specs/cms-einstellungen-kompakt/spec.md (F3, F4)
 *
 * Testumgebung = 127.0.0.1, Live wird über einen simulierten Hostnamen geprüft.
 * Alle /api/**-Aufrufe sind gemockt (keine Live-Daten).
 */
const { test, expect } = require('./_kiosk-angemeldet');
const cmsAngemeldet = require('./_cms-angemeldet');
const fs = require('fs');
const path = require('path');

const PORT = (process.env.TEST_URL || 'http://127.0.0.1:8107').match(/:(\d+)/)?.[1] || '8107';
const LIVE_HOST = 'kind-pebble-072605b03.7.azurestaticapps.net';
const TEST_HOST = 'proud-dune-05a8bb803.7.azurestaticapps.net';
const THEME_JS = fs.readFileSync(path.join(__dirname, '..', 'static-site', 'js', 'theme.js'), 'utf8');

test.use({ serviceWorkers: 'block' });
test.use({ launchOptions: { args: [`--host-resolver-rules=MAP ${LIVE_HOST} 127.0.0.1, MAP ${TEST_HOST} 127.0.0.1`] } });

const url = (host, p) => `http://${host}:${PORT}${p}`;

async function mockApi(page, flags) {
  await page.route('**/api/**', (route) => {
    const u = route.request().url();
    if (/cms-auth/.test(u)) return route.fallback();
    if (/cms-config/.test(u) && route.request().method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { feature_flags: flags } }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [], orders: [], config: {} }) });
  });
}

test.describe('F3 – dlFlagOn', () => {
  test('TC-F3-01: Normalisierung auf Test- und Live-Host', async ({ page }) => {
    for (const [host, erwartet] of [[TEST_HOST, true], [LIVE_HOST, false]]) {
      await mockApi(page, {});
      await page.goto(url(host, '/index.html'), { waitUntil: 'commit' });
      await page.waitForFunction(() => typeof window.dlFlagOn === 'function', null, { timeout: 15000 });
      const r = await page.evaluate(() => ({
        t: window.dlFlagOn({ a: true }, 'a', false),
        f: window.dlFlagOn({ a: false }, 'a', true),
        d: window.dlFlagOn({ a: 'dev' }, 'a', false),
        fehlt: window.dlFlagOn({}, 'a', true),
        fehltAus: window.dlFlagOn({}, 'a', false),
        keine: window.dlFlagOn(undefined, 'a', true),
      }));
      expect(r.t).toBe(true);
      expect(r.f).toBe(false);
      expect(r.d).toBe(erwartet);
      expect(r.fehlt).toBe(true);
      expect(r.fehltAus).toBe(false);
      expect(r.keine).toBe(true);
      await page.unroute('**/api/**');
    }
  });
});

test.describe('F3 – Wirkung', () => {
  const flags = { orders: 'dev', kiosk_shop: 'dev', mittagstisch: true, kiosk_kontakt: 'dev' };

  for (const value of [true, false, 'dev']) {
    test(`TC-F3-05: Shop-Freigabe ${value} steuert Links und beide Seiten`, async ({ page }) => {
      for (const host of [TEST_HOST, LIVE_HOST]) {
        const enabled = value === true || (value === 'dev' && host === TEST_HOST);
        await mockApi(page, { orders: value });
        await page.goto(url(host, '/index.html'), { waitUntil: 'domcontentloaded' });
        await page.evaluate(() => window._dlFlagsReady);
        const links = await page.locator('.feature-orders-link').evaluateAll((els) => els
          .filter((e) => e.matches('a[href="/shop"],a[href="/shop-admin"]') || e.querySelector('a[href="/shop"],a[href="/shop-admin"]'))
          .map((e) => getComputedStyle(e).display !== 'none'));
        expect(links).toHaveLength(4);
        expect(links.every((visible) => visible === enabled)).toBe(true);
        for (const path of ['/shop.html', '/shop-admin.html']) {
          await page.goto(url(host, path), { waitUntil: 'domcontentloaded' });
          await expect(page.locator('html')).toHaveCSS('visibility', 'visible');
          if (enabled) {
            await expect(page.locator(path === '/shop.html' ? '.shop-header' : '.top').first()).toBeAttached();
            await expect(page.locator('body')).not.toContainText('Dieser Bereich ist noch nicht freigeschaltet.');
          } else {
            await expect(page.locator('body')).toContainText('Dieser Bereich ist noch nicht freigeschaltet.');
          }
        }
        await page.unroute('**/api/**');
      }
    });
  }

  test('TC-F3-05: Fehler beim Laden der Shop-Freigabe wird angezeigt', async ({ page }) => {
    await mockApi(page, {});
    await page.route('**/api/cms-config', (route) => route.fulfill({ status: 503, body: '{}' }));
    await page.goto(url(LIVE_HOST, '/shop.html'), { waitUntil: 'domcontentloaded' });
    await expect(page.locator('body')).toContainText('Die Shop-Freigabe konnte nicht geladen werden.');
    await expect(page.locator('.shop-header')).toHaveCount(0);
  });

  test('TC-F3-02: Startseite – Shop-Links nur auf Test sichtbar', async ({ page }) => {
    for (const [host, sichtbar] of [[TEST_HOST, true], [LIVE_HOST, false]]) {
      await mockApi(page, flags);
      await page.goto(url(host, '/index.html'), { waitUntil: 'commit' });
      await page.waitForFunction(() => document.querySelectorAll('.feature-orders-link').length > 0, null, { timeout: 15000 });
      await page.waitForTimeout(2500);
      const shop = await page.$$eval('.feature-orders-link', (els) => els
        .filter((e) => (e.matches('a') ? e : e.querySelector('a'))?.getAttribute('href') === '/shop' || (e.matches('a') ? e : e.querySelector('a'))?.getAttribute('href') === '/shop-admin')
        .map((e) => getComputedStyle(e).display !== 'none'));
      expect(shop.length).toBeGreaterThan(0);
      expect(shop.every((v) => v === sichtbar), host).toBe(true);
      await page.unroute('**/api/**');
    }
  });

  test('TC-F3-03: Kiosk – Reiter „Abholung“ nur auf Test sichtbar', async ({ page }) => {
    for (const [host, sichtbar] of [[TEST_HOST, true], [LIVE_HOST, false]]) {
      await mockApi(page, flags);
      await cmsAngemeldet(page);
      await page.goto(url(host, '/kiosk.html'), { waitUntil: 'commit' });
      await page.locator('.k-tab[data-tab="abhol"]').waitFor({ state: 'attached', timeout: 20000 });
      await page.waitForTimeout(3000);
      const an = await page.$eval('.k-tab[data-tab="abhol"]', (e) => getComputedStyle(e).display !== 'none');
      expect(an, host).toBe(sichtbar);
      await page.unroute('**/api/**');
      await page.unroute('**/api/cms-auth');
    }
  });

  test('TC-F3-03b: Shop-Seiten zeigen auf Live nur einen Hinweis', async ({ page }) => {
    await mockApi(page, flags);
    await page.route('**/unpkg.com/**', (r) => r.abort());
    await page.goto(url(LIVE_HOST, '/shop.html'), { waitUntil: 'commit' });
    await expect(page.locator('body')).toContainText('noch nicht freigeschaltet', { timeout: 10000 });
  });
});

test.describe('F3 – Live-CMS', () => {
  test('TC-F3-04: Dev-Zeilen sind in der Live-CMS verborgen und werden beim Speichern bewahrt', async ({ page }) => {
    const gespeichert = [];
    await page.route('**/api/**', (route) => {
      const u = route.request().url();
      if (/cms-auth/.test(u)) return route.fallback();
      if (/cms-config/.test(u)) {
        if (route.request().method() === 'POST') {
          const b = JSON.parse(route.request().postData() || '{}');
          if (b.name === 'feature_flags') gespeichert.push(b.wert);
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) });
        }
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { feature_flags: { push: true, orders: 'dev', kiosk_shop: 'dev' } } }) });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [], config: {} }) });
    });
    await cmsAngemeldet(page);
    await page.goto(url(LIVE_HOST, '/cms.html'), { waitUntil: 'domcontentloaded' });
    const hash = await page.evaluate(() => JSON.parse(document.getElementById('cms-pw-hash').textContent));
    await page.evaluate((v) => sessionStorage.setItem('cms_auth_ok', v), hash);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#cms-app').waitFor({ state: 'visible', timeout: 20000 });
    await page.evaluate(() => window.cmsTab('settings'));
    await page.locator('.es-row[data-flag="push"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForFunction(() => document.querySelector('#settings-status').style.display === 'none');
    await expect(page.locator('.es-row[data-flag="orders"]')).toBeHidden();
    await expect(page.locator('.es-row[data-flag="kiosk_shop"]')).toBeHidden();
    await expect(page.locator('.es-dv').first()).toBeHidden();
    await expect(page.locator('#es-hint-dev')).toBeHidden();
    // Eine andere Änderung speichern: Dev-Werte bleiben unverändert erhalten.
    await page.locator('#feat-push').uncheck({ force: true });
    await page.locator('#settings-save').click();
    await expect.poll(() => gespeichert.length, { timeout: 10000 }).toBe(1);
    expect(gespeichert[0].orders).toBe('dev');
    expect(gespeichert[0].kiosk_shop).toBe('dev');
    expect(gespeichert[0].push).toBe(false);
  });
});

test.describe('F4 – Format', () => {
  test('TC-F4-01: bestehendes true/false-Objekt gibt dieselben Schalterstellungen wie bisher', async ({ page }) => {
    const alt = {
      push: true, scanner: false, orders: true, mittagstisch: true, wp_images: false, post_images: true, tagesinfo_immer: false,
      dark_mode: false, fleisch_home: false, tagesinfo_home: true, kiosk_shop: true, kiosk_mittag: true, kiosk_metzger: true,
      kiosk_social: true, kiosk_kontakt: true, kiosk_baecker: true,
    };
    await mockApi(page, alt);
    await cmsAngemeldet(page);
    await page.goto(url(TEST_HOST, '/cms.html'), { waitUntil: 'domcontentloaded' });
    const hash = await page.evaluate(() => JSON.parse(document.getElementById('cms-pw-hash').textContent));
    await page.evaluate((v) => sessionStorage.setItem('cms_auth_ok', v), hash);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#cms-app').waitFor({ state: 'visible', timeout: 20000 });
    await page.evaluate(() => window.cmsTab('settings'));
    await page.locator('.es-row[data-flag="push"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForFunction(() => document.querySelector('#settings-status').style.display === 'none');
    const ist = await page.$$eval('.es-row', (rows) => Object.fromEntries(rows.map((r) => [r.dataset.flag, document.getElementById(r.dataset.input).checked])));
    const erwartet = {
      push: true, scanner: false, wp_images: false, post_images: true, tagesinfo_immer: false, dark_mode: false,
      orders: true, mittagstisch: true, fleisch_home: false, tagesinfo_home: true,
      kiosk_shop: true, kiosk_mittag: true, kiosk_metzger: true, kiosk_social: true, kiosk_kontakt: true, kiosk_baecker: true,
      // Neue Reiter ohne gespeicherten Wert: an
      kiosk_metzgerbest: true, kiosk_getraenke: true, kiosk_drax: true, kiosk_werbebilder: true,
    };
    expect(ist).toEqual(erwartet);
    // Es gibt keine „Nur Dev“-Markierung, solange nichts so gespeichert wurde.
    expect(await page.$$eval('.es-dev:checked', (e) => e.length)).toBe(0);
  });
});
