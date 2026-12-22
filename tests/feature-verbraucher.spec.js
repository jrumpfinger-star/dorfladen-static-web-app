// @ts-check
const { test, expect } = require('./_kiosk-angemeldet');
const path = require('path');

const PORT = new URL(process.env.TEST_URL || 'http://127.0.0.1:8118').port;
const LIVE = 'kind-pebble-072605b03.7.azurestaticapps.net';
const DEV = 'proud-dune-05a8bb803.7.azurestaticapps.net';
const KEYS = {
  push: true, scanner: true, wp_images: false, post_images: true,
  tagesinfo_immer: false, dark_mode: false, orders: false, mittagstisch: false,
  fleisch_home: false, tagesinfo_home: false, kiosk_shop: false, kiosk_mittag: false,
  kiosk_metzger: false, kiosk_social: false, kiosk_kontakt: false,
  kiosk_baecker: true, kiosk_metzgerbest: true, kiosk_getraenke: true,
  kiosk_drax: true, kiosk_werbebilder: true,
};
const TABS = {
  abhol: 'kiosk_shop', mittag: 'kiosk_mittag', metzger: 'kiosk_metzger',
  social: 'kiosk_social', kontakt: 'kiosk_kontakt', baecker: 'kiosk_baecker',
  metzgerbest: 'kiosk_metzgerbest', getraenke: 'kiosk_getraenke',
  drax: 'kiosk_drax', werbebilder: 'kiosk_werbebilder',
};
const at = (host, p) => `http://${host}:${PORT}${p}`;
test.use({
  serviceWorkers: 'block',
  launchOptions: { args: [`--host-resolver-rules=MAP ${LIVE} 127.0.0.1, MAP ${DEV} 127.0.0.1`] },
});

async function mocks(page, flags) {
  await page.route('**/unpkg.com/**', (route) => route.abort());
  await page.route('**/api/**', (route) => {
    if (route.request().url().includes('cms-auth')) return route.fallback();
    const config = route.request().url().includes('cms-config');
    return route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify(config
        ? { success: true, data: { feature_flags: flags } }
        : { success: true, data: [], items: [], posts: [], config: {} }),
    });
  });
}

for (const value of [true, false, 'dev']) {
  test(`TC-F3-06: alle 20 Schlüssel und zehn Kiosk-Reiter: ${value}`, async ({ page }) => {
    const flags = Object.fromEntries(Object.keys(KEYS).map((key) => [key, value]));
    await mocks(page, flags);
    for (const host of [DEV, LIVE]) {
      const enabled = value === true || (value === 'dev' && host === DEV);
      for (const file of ['kiosk.html', 'kiosk-neu.html', 'kiosk-klassisch.html']) {
        await page.goto(at(host, '/' + file), { waitUntil: 'domcontentloaded' });
        await page.evaluate(() => window.dlFeatureFlagsReady);
        await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('k-tab-flags') || '{}'))).toEqual(flags);
        const tabs = file === 'kiosk-klassisch.html'
          ? Object.fromEntries(Object.entries(TABS).filter(([tab]) => !['drax', 'werbebilder'].includes(tab)))
          : TABS;
        const actual = await page.evaluate(({ tabs, keys }) => ({
          normalized: Object.fromEntries(Object.entries(keys).map(([key, fallback]) => [key, window.dlFlagOn(window._dlFeatureFlags, key, fallback)])),
          tabs: Object.fromEntries(Object.keys(tabs).map((tab) => [tab,
            getComputedStyle(document.querySelector(`.k-tab[data-tab="${tab}"]`)).display !== 'none'])),
        }), { tabs, keys: KEYS });
        expect(Object.values(actual.normalized).every((v) => v === enabled), `${host}/${file}: flags`).toBe(true);
        expect(Object.values(actual.tabs).every((v) => v === enabled), `${host}/${file}: tabs`).toBe(true);
      }
    }
  });
}

test('TC-F3-06: fehlende Werte behalten alle bisherigen Standardwerte', async ({ page }) => {
  await mocks(page, {});
  await page.goto(at(DEV, '/kiosk.html'), { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.dlFeatureFlagsReady);
  const actual = await page.evaluate((keys) => Object.fromEntries(
    Object.entries(keys).map(([key, fallback]) => [key, window.dlFlagOn(window._dlFeatureFlags, key, fallback)]),
  ), KEYS);
  expect(actual).toEqual(KEYS);
  for (const [tab, key] of Object.entries(TABS)) {
    await expect.poll(() => page.locator(`.k-tab[data-tab="${tab}"]`).evaluate((el) => getComputedStyle(el).display !== 'none')).toBe(KEYS[key]);
  }
});

for (const value of [true, false, 'dev']) {
  test(`TC-F3-06: Unterseite ohne app.js übernimmt Push/Scanner/Social/Dark Mode: ${value}`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await mocks(page, { push: value, scanner: value, post_images: value, dark_mode: value });
    await page.route('**/js/*.js', (route) => route.fulfill({
      path: path.join(__dirname, '..', 'static-site', 'js', path.basename(new URL(route.request().url()).pathname)),
      contentType: 'application/javascript',
    }));
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'userAgent', { value: 'iPhone' });
    });
    await page.route('**/feature-probe.html', (route) => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html><head><script src="/js/theme.js"></script></head><body>'
        + '<button id="mob-pl-barcode-btn">Scan</button><button class="so-barcode-btn">Scan</button>'
        + '<button id="mob-push-toggle" style="display:none">Push</button>'
        + '<input id="soc-post-titel"><input id="soc-post-text"><canvas id="soc-post-canvas"></canvas>'
        + '<input type="checkbox" class="soc-post-wp" checked value="meal" data-name="Testgericht"'
        + ' data-img="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j7l8AAAAASUVORK5CYII=">'
        + '<script src="/js/pwa.js"></script><script src="/js/social.js"></script>'
        + '<script src="/js/social-poster.js"></script></body></html>',
    }));
    for (const host of [DEV, LIVE]) {
      const enabled = value === true || (value === 'dev' && host === DEV);
      await page.goto(at(host, '/feature-probe.html'), { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => window.dlFeatureFlagsReady);
      await expect.poll(() => page.evaluate(() => window._dlFeatScanner), { message: errors.join('; ') }).toBe(enabled);
      await expect(page.locator('#mob-push-toggle')).toHaveCSS('display', enabled ? 'inline-block' : 'none');
      await expect(page.locator('.so-barcode-btn')).toHaveCSS('display', enabled ? 'inline-block' : 'none');
      await expect(page.locator('html')).toHaveAttribute('data-theme', enabled ? 'dark' : 'light');
      const socialImages = await page.evaluate(() => window.dlFlagOn(window._socialModule.getFeatureFlags(), 'post_images', true));
      expect(socialImages).toBe(enabled);
      await page.evaluate(() => window.socialGenPreview());
      expect(await page.evaluate(() => !!window._socLoadedImgs.meal)).toBe(enabled);
    }
  });
}

for (const value of [true, false, 'dev']) {
  test(`TC-F3-06: Homepage-Verbraucher und Kontakt: ${value}`, async ({ page }) => {
    const flags = Object.fromEntries(Object.keys(KEYS).map((key) => [key, value]));
    flags.tagesinfo_immer = true;
    await mocks(page, flags);
    await page.route('**/api/wochenplan', (route) => route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: [{ id: 'meal', gericht: 'Testgericht', wochentag: 101001, preis: 5 }] }),
    }));
    await page.route('**/api/tagespost', (route) => route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ success: true, post: { titel: 'Testpost', items: [{ id: 'item', name: 'Testartikel', preis: '2', kategorie: 'Sonstiges' }] } }),
    }));
    await page.route('**/api/hours', (route) => route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: Array.from({ length: 7 }, (_, i) => ({ wochentag: 101000 + i, geschlossen: true })) }),
    }));
    for (const host of [DEV, LIVE]) {
      const enabled = value === true || (value === 'dev' && host === DEV);
      await page.goto(at(host, '/index.html'), { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => window._dlFlagsReady);
      await expect(page.locator('#wp-body')).toContainText('Testgericht');
      await expect.poll(() => page.locator('#wp-body .wp-img-cell').count()).toBe(enabled ? 1 : 0);
      await expect.poll(() => page.evaluate(() => window._featureMittagstisch)).toBe(enabled);
      const mobile = await page.evaluate(() => matchMedia('(max-width:768px)').matches);
      for (const selector of ['#wp-vorbestell', mobile ? '#mob-action-meat' : '#fleisch-aktion', mobile ? '#mob-action-tp' : '#promo-tp-link']) {
        await expect.poll(() => page.locator(selector).evaluate((el) => getComputedStyle(el).display !== 'none'),
          { message: `${host} ${selector}` }).toBe(enabled);
      }
      if (enabled) await expect(page.locator('#hp-chat-float')).toBeAttached();
      else await expect(page.locator('#hp-chat-float')).toHaveCount(0);
    }
  });
}

for (const value of [true, false, 'dev']) {
  test(`TC-F3-06: TagesInfo-Zeitüberschreibung unabhängig von Homepage-Freigabe: ${value}`, async ({ page }) => {
    await mocks(page, { tagesinfo_home: true, tagesinfo_immer: value });
    await page.route('**/api/tagespost', (route) => route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ success: true, post: { titel: 'Testpost', items: [{ id: 'item', name: 'Testartikel', kategorie: 'Sonstiges' }] } }),
    }));
    await page.route('**/api/hours', (route) => route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: Array.from({ length: 7 }, (_, i) => ({ wochentag: 101000 + i, geschlossen: true })) }),
    }));
    for (const host of [DEV, LIVE]) {
      const enabled = value === true || (value === 'dev' && host === DEV);
      await page.goto(at(host, '/index.html'), { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => window._dlFlagsReady);
      await expect.poll(() => page.locator('#promo-tp-link').evaluate((el) => el.style.display !== 'none')).toBe(enabled);
    }
  });
}
