// @ts-check
/**
 * CMS · Einstellungen kompakt + „Nur Dev“
 * Spec: specs/cms-einstellungen-kompakt/spec.md (F1, F2, F5, F6, F7)
 *
 * Alle /api/**-Aufrufe sind gemockt: keine Live-Daten, keine Schreibzugriffe.
 * Läuft über die vier Ansichten (mobile, ipad-mini, desktop, tablet-hoch).
 * Testumgebung = 127.0.0.1 (Hostprüfung „Test“); Live wird über einen
 * Hostnamen-Alias simuliert (siehe nur-dev-flags.spec.js).
 */
const { test, expect } = require('./_kiosk-angemeldet');
const cmsAngemeldet = require('./_cms-angemeldet');

const BASE = process.env.BASE_URL || process.env.TEST_URL || 'http://127.0.0.1:8107';
const CMS_URL = `${BASE}/cms.html`;
test.use({ serviceWorkers: 'block' });

const FEAT_IDS = [
  'feat-push', 'feat-scanner', 'feat-wp-images', 'feat-post-images', 'feat-tagesinfo-immer', 'feat-darkmode',
  'feat-hp-shop', 'feat-hp-mittag', 'feat-hp-fleisch', 'feat-hp-tagesinfo',
  'feat-k-shop', 'feat-k-mittag', 'feat-k-fleisch', 'feat-k-tagesinfo', 'feat-k-kontakt', 'feat-k-baecker',
  'feat-k-metzgerbest', 'feat-k-getraenke', 'feat-k-drax', 'feat-k-werbebilder',
];
const LIEFERANT_IDS = [
  'bkcfg-name', 'bkcfg-schluss', 'bkcfg-kdnr', 'bkcfg-tour', 'bkcfg-tour-sa', 'bkcfg-empfaenger', 'bkcfg-empfaenger-name',
  'bkcfg-baeckerei', 'bkcfg-format', 'bkcfg-druck', 'bkcfg-save',
  'mbcfg-name', 'mbcfg-schluss', 'mbcfg-kdnr', 'mbcfg-empfaenger', 'mbcfg-empfaenger-name', 'mbcfg-metzger', 'mbcfg-save',
  'gkcfg-name', 'gkcfg-kdnr', 'gkcfg-tour', 'gkcfg-empfaenger', 'gkcfg-empfaenger-name', 'gkcfg-lieferant', 'gkcfg-save',
  'dxcfg-name', 'dxcfg-kdnr', 'dxcfg-liefertag', 'dxcfg-schlusstag', 'dxcfg-schluss', 'dxcfg-empfaenger', 'dxcfg-empfaenger-name', 'dxcfg-muehle', 'dxcfg-save',
];
const KONTAKT_IDS = [
  'kontakt-name', 'kontakt-slogan', 'kontakt-adresse', 'kontakt-telefon', 'kontakt-telefon-link', 'kontakt-email', 'kontakt-reply-to',
  'kontakt-website', 'kontakt-website-url', 'kontakt-shop-url', 'kontakt-logo-url', 'kontakt-mailbox', 'kontakt-kopie-an',
];

/** Öffnet das CMS mit gemockter API; gibt die gespeicherten feature_flags zurück. */
async function oeffneEinstellungen(page, flags, opt = {}) {
  const gespeichert = [];
  await page.route('**/api/cms-config**', async (route) => {
    if (route.request().method() === 'POST') {
      const body = JSON.parse(route.request().postData() || '{}');
      if (body.name === 'feature_flags') gespeichert.push(body.wert);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) });
    }
    return route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { feature_flags: flags } }),
    });
  });
  await page.route('**/api/**', (route) => {
    if (/cms-config/.test(route.request().url())) return route.fallback();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, config: {}, data: [] }) });
  });
  await cmsAngemeldet(page);
  await page.goto(opt.url || CMS_URL, { waitUntil: 'domcontentloaded' });
  const hash = await page.evaluate(() => {
    const el = document.getElementById('cms-pw-hash');
    return el ? JSON.parse(el.textContent) : null;
  });
  test.skip(!hash, 'Diese Seite ist hier nicht ausgeliefert.');
  await page.evaluate((v) => sessionStorage.setItem('cms_auth_ok', v), hash);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('#cms-app').waitFor({ state: 'visible', timeout: 20000 });
  await page.evaluate(() => window.cmsTab('settings'));
  await page.locator('#cms-panel-settings .es-row').first().waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForFunction(() => document.querySelector('#settings-status').style.display === 'none', null, { timeout: 15000 });
  return gespeichert;
}

test.describe('F1 – Gruppen', () => {
  test('TC-F1-01: fünf Gruppen, Standard-Öffnungszustand', async ({ page }) => {
    await oeffneEinstellungen(page, {});
    const gruppen = page.locator('#cms-panel-settings details.es-grp');
    await expect(gruppen).toHaveCount(5);
    for (const [g, offen] of [['allg', true], ['hp', true], ['ki', true], ['kontakt', false], ['lief', false]]) {
      const el = page.locator(`#cms-panel-settings details[data-g="${g}"]`);
      await expect(el).toHaveJSProperty('open', offen);
    }
  });

  test('TC-F1-02: kein horizontaler Überlauf (alle Gruppen offen)', async ({ page }) => {
    await oeffneEinstellungen(page, {});
    await page.evaluate(() => document.querySelectorAll('#cms-panel-settings details').forEach((d) => { d.open = true; }));
    for (const tab of ['baecker', 'metzger', 'getraenke', 'drax']) {
      await page.locator(`[data-es-tab="${tab}"]`).click();
      const ueber = await page.evaluate(() => {
        const r = document.getElementById('cms-panel-settings');
        const b = r.getBoundingClientRect();
        const seitlich = [...r.querySelectorAll('*')].filter((e) => {
          if (e.closest('[hidden]') || !e.offsetParent) return false;
          const x = e.getBoundingClientRect();
          return x.width > 0 && (x.right > innerWidth + 1 || x.left < -1);
        }).length;
        return { doc: document.documentElement.scrollWidth - innerWidth, seitlich, breite: b.width };
      });
      expect(ueber.doc, `Seite scrollt seitlich (${tab})`).toBeLessThanOrEqual(1);
      expect(ueber.seitlich, `Element ragt heraus (${tab})`).toBe(0);
    }
  });

  test('TC-F1-03: Gruppe lässt sich ein- und ausklappen', async ({ page }) => {
    await oeffneEinstellungen(page, {});
    const kopf = page.locator('#cms-panel-settings details[data-g="allg"] > summary');
    await kopf.click();
    await expect(page.locator('#cms-panel-settings details[data-g="allg"]')).toHaveJSProperty('open', false);
    await kopf.click();
    await expect(page.locator('#cms-panel-settings details[data-g="allg"]')).toHaveJSProperty('open', true);
    const h = await kopf.evaluate((e) => e.getBoundingClientRect().height);
    expect(h).toBeGreaterThanOrEqual(44);
  });
});

test.describe('F2 – Feature-Zeilen', () => {
  test('TC-F2-01: alle 20 Eingaben vorhanden (Typ checkbox)', async ({ page }) => {
    await oeffneEinstellungen(page, {});
    for (const id of FEAT_IDS) {
      const el = page.locator('#' + id);
      await expect(el, id).toBeAttached();
      expect(await el.getAttribute('type'), id).toBe('checkbox');
    }
  });

  test('TC-F2-02: „Nur Dev“ nur bei aktivem Schalter bedienbar, Ausschalten setzt zurück', async ({ page }) => {
    await oeffneEinstellungen(page, { push: false });
    const dev = page.locator('#feat-push-dev');
    await expect(dev).toBeDisabled();
    await page.locator('#feat-push').check({ force: true });
    await expect(dev).toBeEnabled();
    await dev.check();
    await expect(dev).toBeChecked();
    await page.locator('#feat-push').uncheck({ force: true });
    await expect(dev).not.toBeChecked();
    await expect(dev).toBeDisabled();
  });

  test('TC-F2-03: Änderung markiert Zeile, Verwerfen stellt zurück', async ({ page }) => {
    await oeffneEinstellungen(page, { push: true });
    const zeile = page.locator('.es-row[data-flag="push"]');
    await expect(page.locator('#settings-save')).toBeDisabled();
    await page.locator('#feat-push').uncheck({ force: true });
    await expect(zeile).toHaveClass(/es-chg/);
    await expect(page.locator('#es-dirty')).toContainText('1 Änderung');
    await expect(page.locator('#settings-save')).toBeEnabled();
    await page.locator('#es-reset').click();
    await expect(page.locator('#feat-push')).toBeChecked();
    await expect(zeile).not.toHaveClass(/es-chg/);
    await expect(page.locator('#settings-save')).toBeDisabled();
  });

  test('TC-F2-04: Speichern sendet true/false/"dev" und behält unbekannte Schlüssel', async ({ page }) => {
    const gespeichert = await oeffneEinstellungen(page, { push: true, orders: false, eigener_schluessel: 'bleibt', kiosk_shop: false });
    await page.locator('#feat-hp-shop').check({ force: true });
    await page.locator('#feat-hp-shop-dev').check();
    await page.locator('#feat-push').uncheck({ force: true });
    await page.locator('#settings-save').click();
    await expect.poll(() => gespeichert.length, { timeout: 10000 }).toBe(1);
    const f = gespeichert[0];
    expect(f.orders).toBe('dev');
    expect(f.push).toBe(false);
    expect(f.eigener_schluessel).toBe('bleibt');
    expect(f.kiosk_shop).toBe(false);
    expect(f.kiosk_baecker).toBe(true);
    await expect(page.locator('#es-dirty')).toContainText('alles gespeichert');
  });

  test('TC-F2-05: Beschreibungstexte der bisherigen Funktionen vorhanden', async ({ page }) => {
    await oeffneEinstellungen(page, {});
    const texte = [
      'Benachrichtigungen aktivieren', 'Barcode-Scan-Button in Preisliste', 'Produktbilder neben den Gerichten',
      'Social-Media-Poster', 'nach Ladenschluss angezeigt', 'Dunkel-/Hell-Einstellung',
      'Online-Bestellungen & Shop-Links auf der Homepage', 'Jetzt bestellen', 'Fleisch-Vorbestellung',
      'TagesInfo/Social auf der Homepage', 'Online-Shop“ im Kiosk', 'Mittagstisch“ im Kiosk', 'Metzger“ im Kiosk',
      'Bäcker“ im Kiosk', 'Social“ im Kiosk', 'Kontakt“ im Kiosk',
    ];
    const alles = await page.locator('#cms-panel-settings .es-row').allInnerTexts();
    const gesamt = alles.join('\n');
    for (const t of texte) expect(gesamt, t).toContain(t);
  });
});

test.describe('F5/F6 – Kontakt und Lieferanten', () => {
  test('TC-F5-01: alle 13 Kontaktfelder und Speichern vorhanden', async ({ page }) => {
    await oeffneEinstellungen(page, {});
    for (const id of KONTAKT_IDS) await expect(page.locator('#' + id), id).toBeAttached();
    await expect(page.locator('[data-action="kontaktSave"]')).toBeAttached();
  });

  test('TC-F6-01: alle Lieferanten-Felder und Speichern vorhanden', async ({ page }) => {
    await oeffneEinstellungen(page, {});
    for (const id of LIEFERANT_IDS) await expect(page.locator('#' + id), id).toBeAttached();
    for (const a of ['bkcfgSave', 'bkcfgEchtAdresse', 'mbcfgSave', 'mbcfgEchtAdresse', 'gkcfgSave', 'gkcfgEchtAdresse', 'dxcfgSave', 'dxcfgEchtAdresse']) {
      await expect(page.locator(`[data-action="${a}"]`), a).toBeAttached();
    }
  });

  test('TC-F6-02: Reiter zeigen nur den gewählten Lieferanten, Eingaben bleiben erhalten', async ({ page }) => {
    await oeffneEinstellungen(page, {});
    await page.locator('#cms-panel-settings details[data-g="lief"] > summary').click();
    await expect(page.locator('#es-lp-baecker')).toBeVisible();
    await expect(page.locator('#es-lp-metzger')).toBeHidden();
    await page.locator('#bkcfg-name').fill('Testbäckerei');
    await page.locator('[data-es-tab="getraenke"]').click();
    await expect(page.locator('#es-lp-getraenke')).toBeVisible();
    await expect(page.locator('#es-lp-baecker')).toBeHidden();
    await expect(page.locator('[data-es-tab="getraenke"]')).toHaveAttribute('aria-selected', 'true');
    await page.locator('[data-es-tab="baecker"]').click();
    await expect(page.locator('#bkcfg-name')).toHaveValue('Testbäckerei');
  });
});

test.describe('F7 – Bedienmaße', () => {
  test('TC-F7-02: Schalter ≥ 48×28 px, Zeile ≥ 48 px, Haken-Zeile ≥ 32 px', async ({ page }) => {
    await oeffneEinstellungen(page, {});
    const m = await page.evaluate(() => {
      const sw = document.querySelector('.es-row .es-sw').getBoundingClientRect();
      const row = document.querySelector('.es-row').getBoundingClientRect();
      const dv = document.querySelector('.es-row .es-dv').getBoundingClientRect();
      return { sw: [sw.width, sw.height], row: row.height, dv: dv.height };
    });
    expect(m.sw[0]).toBeGreaterThanOrEqual(47.5);
    expect(m.sw[1]).toBeGreaterThanOrEqual(27.5);
    expect(m.row).toBeGreaterThanOrEqual(47.5);
    expect(m.dv).toBeGreaterThanOrEqual(31.5);
  });
});
