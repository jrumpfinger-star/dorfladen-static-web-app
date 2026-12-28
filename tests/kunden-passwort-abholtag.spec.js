const { test, expect } = require('@playwright/test');

/**
 * Kunden: Passwort anzeigen und prominenter Abholtermin
 * Spec: specs/kunden-passwort-abholtag/spec.md (TC-PW-01..04, TC-AT-01..05)
 * Alle API-Aufrufe sind abgefangen; es entsteht weder Konto noch Bestellung.
 */
const BASE = process.env.TEST_URL || 'http://127.0.0.1:8099';
const articles = [
  { artikelnummer: 'S-01', bezeichnung: 'Bauernbrot', warengruppe: 'Backwaren', vk: 4.1, menge: '500 g', einheit: 'Stück', popularity: 95 },
  { artikelnummer: 'S-03', bezeichnung: 'Vollmilch', warengruppe: 'Molkerei', vk: 1.4, menge: '1 l', einheit: 'Stück', popularity: 85 },
];

async function mockApi(page, hours = []) {
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    let body = { success: true };
    if (path === '/api/shop-articles') body = { success: true, categories: ['Backwaren', 'Molkerei'], articles, bestsellers: articles };
    else if (path === '/api/hours') body = { success: true, data: hours };
    else if (path === '/api/cms-config') body = { success: true, data: { feature_flags: { orders: true, mittagstisch: true } } };
    else if (path === '/api/werbebilder') body = { success: true, images: {} };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
}

/** Prüft Schalter, Zustand, Namen, Geometrie und Tastatur eines Passwortfeldes. */
async function pruefeSchalter(page, selector) {
  const input = page.locator(selector);
  const toggle = input.locator('xpath=following-sibling::button[contains(@class,"dl-pw-toggle")]');
  await expect(toggle).toBeVisible();
  await expect(input).toHaveAttribute('type', 'password');
  await input.fill('Geheim-123');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(toggle).toHaveAccessibleName('Passwort anzeigen');
  const box = await toggle.boundingBox();
  const field = await input.boundingBox();
  const view = page.viewportSize();
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.x).toBeGreaterThanOrEqual(field.x);
  expect(box.x + box.width).toBeLessThanOrEqual(field.x + field.width + 1);
  expect(Math.abs((box.y + box.height / 2) - (field.y + field.height / 2))).toBeLessThanOrEqual(5);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await toggle.click();
  await expect(input).toHaveAttribute('type', 'text');
  await expect(input).toHaveValue('Geheim-123');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(toggle).toHaveAccessibleName('Passwort verbergen');
  await toggle.click();
  await expect(input).toHaveAttribute('type', 'password');
  await expect(input).toHaveValue('Geheim-123');
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(input).toHaveAttribute('type', 'text');
  await page.keyboard.press('Space');
  await expect(input).toHaveAttribute('type', 'password');
  await input.fill('');
}

async function nurSchalterVorhanden(page, selectors) {
  for (const selector of selectors) {
    await expect(page.locator(selector).locator('xpath=following-sibling::button[contains(@class,"dl-pw-toggle")]')).toHaveCount(1);
  }
}

test.describe('Passwort anzeigen (Kundenseiten)', () => {
  test('TC-PW-01,04: Shop-Anmeldung, Registrierung und Zurücksetzen', async ({ page }) => {
    await mockApi(page);
    await page.goto(`${BASE}/shop.html`);
    await page.locator('.shop-card').first().waitFor();
    await page.locator('#shop-user-btn').click();
    await expect(page.locator('#shop-auth-overlay')).toBeVisible();
    await expect(page.locator('.shop-pw-toggle')).toHaveCount(0);
    await pruefeSchalter(page, '#login-passwort');
    await page.locator('.shop-auth-tab[data-tab="register"]').click();
    await pruefeSchalter(page, '#reg-passwort');
    await pruefeSchalter(page, '#reg-passwort2');
    await nurSchalterVorhanden(page, ['#reset-new-pw', '#reset-new-pw2']);
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme });
      await expect(page.locator('#reg-passwort ~ .dl-pw-toggle')).toBeVisible();
    }
  });

  test('TC-PW-02,04: Konto-Anmeldung, Konto anlegen und Passwort ändern', async ({ page }) => {
    await mockApi(page);
    await page.goto(`${BASE}/mein-konto.html`);
    await expect(page.locator('#mk-anmelden')).toBeVisible();
    await pruefeSchalter(page, '#mk-login-pw');
    await page.locator('#mk-zu-konto').click();
    await expect(page.locator('#mk-neu')).toBeVisible();
    await pruefeSchalter(page, '#mk-neu-pw');
    await pruefeSchalter(page, '#mk-neu-pw2');
    await nurSchalterVorhanden(page, ['#pf-email-pw', '#pf-akt-pw', '#pf-neu-pw', '#pf-neu-pw2']);
    // Bestehender Code, der den Typ zurücksetzt, hält den Schalter synchron.
    await page.evaluate(() => { document.getElementById('pf-neu-pw').type = 'text'; });
    await expect(page.locator('#pf-neu-pw ~ .dl-pw-toggle')).toHaveAttribute('aria-pressed', 'true');
    await page.evaluate(() => { document.getElementById('pf-neu-pw').type = 'password'; });
    await expect(page.locator('#pf-neu-pw ~ .dl-pw-toggle')).toHaveAttribute('aria-pressed', 'false');
  });

  test('TC-PW-03,04: Mittagstisch-Anmeldung', async ({ page }, testInfo) => {
    await mockApi(page);
    await page.goto(`${BASE}/mittagstisch-bestellen.html`);
    await page.evaluate(() => window.oeffneLoginModal());
    await expect(page.locator('#login-modal')).toBeVisible();
    await pruefeSchalter(page, '#login-pw');
    await page.locator('#login-pw').fill('Geheim-123');
    await page.locator('#login-pw ~ .dl-pw-toggle').click();
    await page.screenshot({ path: testInfo.outputPath('mittagstisch-login.png') });
    await expect(page.locator('#login-knopf')).toBeEnabled();
  });

  test('Personal-Anmeldungen bleiben unverändert', async ({ page }) => {
    await mockApi(page);
    await page.goto(`${BASE}/kiosk.html`);
    await expect(page.locator('.dl-pw')).toHaveCount(0);
  });
});

function kontrast(a, b) {
  const luminanz = ([r, g, bl]) => {
    const kanal = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * kanal(r) + 0.7152 * kanal(g) + 0.0722 * kanal(bl);
  };
  const [hell, dunkel] = [luminanz(a), luminanz(b)].sort((x, y) => y - x);
  return (hell + 0.05) / (dunkel + 0.05);
}

const OEFFNUNGSZEITEN = Array.from({ length: 7 }, (_, day) => ({
  name: 'Dorfladen', wochentag: 101000 + day, geschlossen: day === 6,
  vormittag_von: '06:30', vormittag_bis: '14:00', nachmittag_von: '16:30', nachmittag_bis: '19:00',
}));

async function openShop(page, hours = OEFFNUNGSZEITEN) {
  await page.clock.setFixedTime(new Date(2026, 11, 28, 20, 0));
  await mockApi(page, hours);
  await page.goto(`${BASE}/shop.html`);
  await page.locator('.shop-card').first().waitFor();
}

test.describe('Abholtermin im Shop-Kopf', () => {
  test('TC-AT-01,02,04: Chip ist prominent und bleibt vollständig sichtbar', async ({ page }, testInfo) => {
    await openShop(page);
    const narrow = page.viewportSize().width <= 520;
    const label = page.locator('#shop-slot-dd-label');
    const tag = page.locator('#shop-slot-dd-tag');
    await expect(label).toHaveText(narrow ? /^Di\., 29\.12\. · \d{2}:\d{2}$/ : /^Dienstag, 29\.12\. · \d{2}:\d{2}$/);
    await expect(page.locator('.shop-slot-top')).toHaveText('Abholung am');
    if (narrow) await expect(tag).toBeHidden();
    else await expect(tag).toHaveText('Morgen');
    const werte = await page.evaluate(() => {
      const css = (selector, property) => getComputedStyle(document.querySelector(selector))[property];
      const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
      const rgb = (text) => text.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
      return {
        mainSize: parseFloat(css('#shop-slot-dd-label', 'fontSize')), mainWeight: Number(css('#shop-slot-dd-label', 'fontWeight')),
        topSize: parseFloat(css('.shop-slot-top', 'fontSize')),
        mainColor: rgb(css('#shop-slot-dd-label', 'color')), topColor: rgb(css('.shop-slot-top', 'color')),
        background: rgb(css('#shop-slot-dd-btn', 'backgroundColor')),
        border: parseFloat(css('#shop-slot-dd-btn', 'borderTopWidth')),
        slot: rect('#shop-slot-dd-btn'), header: rect('.shop-header'), width: window.innerWidth,
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        clipped: (() => { const el = document.querySelector('#shop-slot-dd-label'); return el.scrollWidth > el.clientWidth + 1; })(),
        buttons: ['#shop-user-btn', '#shop-menu-btn'].map((selector) => { const r = rect(selector); return { left: r.left, right: r.right, width: r.width }; }),
        slotTitle: document.querySelector('#shop-slot-dd-btn').getAttribute('aria-label'),
      };
    });
    expect(werte.mainSize).toBeGreaterThanOrEqual(narrow ? 15 : 17);
    expect(werte.mainWeight).toBeGreaterThanOrEqual(700);
    expect(werte.topSize).toBeGreaterThanOrEqual(narrow ? 10 : 11);
    expect(werte.border).toBeGreaterThanOrEqual(2);
    expect(kontrast(werte.mainColor, werte.background)).toBeGreaterThanOrEqual(4.5);
    expect(werte.overflow).toBe(false);
    expect(werte.clipped).toBe(false);
    expect(werte.slot.left).toBeGreaterThanOrEqual(0);
    expect(werte.slot.right).toBeLessThanOrEqual(werte.width);
    expect(werte.buttons[0].width).toBeGreaterThan(0);
    for (const button of werte.buttons) expect(button.right).toBeLessThanOrEqual(werte.width);
    expect(werte.slotTitle).toBe('Abholtermin wählen');
    await page.screenshot({ path: testInfo.outputPath('abholtermin-hell.png'), clip: { x: 0, y: 0, width: page.viewportSize().width, height: 160 } });
    // Auswahl ändert Label und Marke wie bisher.
    await page.locator('#shop-slot-dd-btn').click();
    const items = page.locator('[data-slot-sel]');
    expect(await items.count()).toBeGreaterThan(1);
    const letzter = items.last();
    await letzter.click();
    await expect(label).not.toHaveText(/29\.12\./);
    await expect(tag).toBeHidden();
    await expect(page.locator('#shop-slot-dd-list')).toBeHidden();
  });

  test('TC-AT-04: Dunkelmodus bleibt lesbar', async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await openShop(page);
    await page.evaluate(() => { document.documentElement.setAttribute('data-theme', 'dark'); });
    const narrow = page.viewportSize().width <= 520;
    const werte = await page.evaluate(() => {
      const css = (selector, property) => getComputedStyle(document.querySelector(selector))[property];
      const rgb = (text) => text.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
      return {
        main: rgb(css('#shop-slot-dd-label', 'color')), top: rgb(css('.shop-slot-top', 'color')),
        bg: rgb(css('#shop-slot-dd-btn', 'backgroundColor')), badgeBg: rgb(css('.shop-slot-badge', 'backgroundColor')),
        badgeFg: rgb(css('.shop-slot-badge', 'color')),
        tagBg: rgb(css('#shop-slot-dd-tag', 'backgroundColor')), tagFg: rgb(css('#shop-slot-dd-tag', 'color')),
      };
    });
    expect(kontrast(werte.main, werte.bg)).toBeGreaterThanOrEqual(4.5);
    expect(kontrast(werte.top, werte.bg)).toBeGreaterThanOrEqual(4.5);
    expect(kontrast(werte.badgeFg, werte.badgeBg)).toBeGreaterThanOrEqual(3);
    if (!narrow) expect(kontrast(werte.tagFg, werte.tagBg)).toBeGreaterThanOrEqual(4.5);
    await page.screenshot({ path: testInfo.outputPath('abholtermin-dunkel.png'), clip: { x: 0, y: 0, width: page.viewportSize().width, height: 160 } });
  });
});
