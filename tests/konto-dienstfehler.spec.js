// @ts-check
const { test, expect } = require('@playwright/test');

const BASE = process.env.TEST_URL || 'http://127.0.0.1:8099';
const DIENST = 'Der Kontodienst ist gerade nicht verf\u00fcgbar.';

async function mockApi(page, auth) {
  await page.route('**/api/**', async (route) => {
    if (/\/api\/auth-/.test(route.request().url())) return auth(route);
    return route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        success: true, data: { feature_flags: { orders: true } },
        artikel: [], kategorien: [], articles: [], orders: [],
      }),
    });
  });
}

async function shopOeffnen(page, query = '') {
  await page.goto(`${BASE}/shop.html${query}`);
  if (query) return;
  if (await page.locator('#shop-menu-btn').isVisible()) {
    await page.click('#shop-menu-btn');
    await page.click('#shop-menu-account');
  } else {
    await page.click('#shop-user-btn');
  }
  await expect(page.locator('#shop-auth-overlay')).toBeVisible();
}

for (const shop of [false, true]) {
  const titel = shop ? 'Shop' : 'Mein Konto';
  const mail = shop ? '#login-email' : '#mk-login-mail';
  const passwort = shop ? '#login-passwort' : '#mk-login-pw';
  const knopf = shop ? '#login-submit' : '#mk-login-knopf';
  const fehler = shop ? '#login-errors' : '#mk-anmelde-fehler';

  test(`TC-AUTH-F5-03/05 ${titel}: Dienstantworten und Validierung unterscheiden`, async ({ page }) => {
    let antwort = { status: 500, contentType: 'application/json', body: '' };
    await mockApi(page, (route) => route.fulfill(antwort));
    if (shop) await shopOeffnen(page);
    else await page.goto(`${BASE}/mein-konto.html`);
    await page.fill(mail, 'anna@example.com');
    await page.fill(passwort, 'geheim123');

    for (const body of ['', '<html>Serverfehler</html>', '{', 'null', '[]',
      '{"success":false,"error":"interner technischer Fehler"}']) {
      antwort = { status: ['{', 'null', '[]'].includes(body) ? 200 : 500, contentType: 'text/html', body };
      await Promise.all([
        page.waitForResponse('**/api/auth-login'),
        page.click(knopf),
      ]);
      await expect(page.locator(fehler)).toContainText(DIENST);
      await expect(page.locator(fehler)).not.toContainText('Internetverbindung');
      await expect(page.locator(knopf)).toBeEnabled();
      await expect(page.locator(passwort)).toHaveValue('geheim123');
    }

    antwort = {
      status: 401, contentType: 'application/json',
      body: JSON.stringify({ success: false, error: 'E-Mail oder Passwort stimmt nicht.' }),
    };
    await page.click(knopf);
    await expect(page.locator(fehler)).toHaveText('E-Mail oder Passwort stimmt nicht.');
  });

  test(`TC-AUTH-F5-04 ${titel}: Netzwerkabbruch bleibt wiederholbar`, async ({ page }) => {
    await mockApi(page, (route) => route.abort('failed'));
    if (shop) await shopOeffnen(page);
    else await page.goto(`${BASE}/mein-konto.html`);
    await page.fill(mail, 'anna@example.com');
    await page.fill(passwort, 'geheim123');
    await page.click(knopf);
    await expect(page.locator(fehler)).toContainText('Keine Verbindung zum Kontodienst.');
    await expect(page.locator(knopf)).toBeEnabled();
    await expect(page.locator(mail)).toHaveValue('anna@example.com');
  });
}

test('TC-AUTH-F5-03 Registrierung meldet Dienstausfall in beiden Formularen', async ({ page }) => {
  await mockApi(page, (route) => route.fulfill({ status: 500, body: '' }));
  for (const shop of [false, true]) {
    if (shop) {
      await shopOeffnen(page);
      await page.click('.shop-auth-tab[data-tab="register"]');
      await page.fill('#reg-vorname', 'Anna');
      await page.fill('#reg-nachname', 'Beispiel');
      await page.fill('#reg-email', 'anna@example.com');
      await page.fill('#reg-passwort', 'geheim123');
      await page.fill('#reg-passwort2', 'geheim123');
      await page.check('#reg-dsgvo');
      await page.check('#reg-agb');
      await page.click('#register-submit');
      await expect(page.locator('#register-errors')).toContainText(DIENST);
      await expect(page.locator('#register-submit')).toBeEnabled();
    } else {
      await page.goto(`${BASE}/mein-konto.html#neu`);
      await page.fill('#mk-vorname', 'Anna');
      await page.fill('#mk-nachname', 'Beispiel');
      await page.fill('#mk-neu-mail', 'anna@example.com');
      await page.fill('#mk-neu-pw', 'geheim123');
      await page.fill('#mk-neu-pw2', 'geheim123');
      await page.check('#mk-dsgvo');
      await page.check('#mk-agb');
      await page.click('#mk-neu-knopf');
      await expect(page.locator('#mk-neu-fehler')).toContainText(DIENST);
      await expect(page.locator('#mk-neu-knopf')).toBeEnabled();
    }
  }
});

test('TC-AUTH-F5-03 Passwort-Link und neues Passwort sind nach Serverfehler wiederholbar', async ({ page }) => {
  await mockApi(page, (route) => route.fulfill({ status: 502, body: '<html>Fehler</html>' }));
  await shopOeffnen(page);
  await page.click('#forgot-pw-link');
  await page.fill('#reset-email', 'anna@example.com');
  await page.click('#reset-request-submit');
  await expect(page.locator('#reset-req-errors')).toContainText(DIENST);
  await expect(page.locator('#reset-request-submit')).toBeEnabled();

  await shopOeffnen(page, '?reset_token=test-token&email=anna%40example.com');
  await page.fill('#reset-new-pw', 'neuespasswort123');
  await page.fill('#reset-new-pw2', 'neuespasswort123');
  await page.click('#reset-confirm-submit');
  await expect(page.locator('#reset-confirm-errors')).toContainText(DIENST);
  await expect(page.locator('#reset-confirm-submit')).toBeEnabled();
});
