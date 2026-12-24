/**
 * Shop-Admin Tests – Playwright
 *
 * Testet die shop-admin.html Features gegen die Live-Umgebung:
 *   - Haupt-Tabs (Online-Shop / Mittagstisch)
 *   - Mittagstisch: Day-Tabs, Filter, Card-Design, Dish-Summary
 *   - Online-Shop: Dashboard, Bestellliste, Status-Änderung
 *   - Allgemeine UI (Toast, Scan, etc.)
 *
 * Ausführen gegen Live:
 *   TEST_URL=https://witty-island-064f9d903.7.azurestaticapps.net npx playwright test tests/shop-admin.spec.js
 *
 * Ausführen lokal:
 *   npx playwright test tests/shop-admin.spec.js
 */

const { test, expect } = require('@playwright/test');
const cmsAngemeldet = require('./_cms-angemeldet');

const BASE = process.env.TEST_URL || 'https://witty-island-064f9d903.7.azurestaticapps.net';
const ADMIN_URL = `${BASE}/shop-admin.html`;
const schapfl = require('../static-site/js/shop-schapfl-barcode');
const shiftFilters = require('../static-site/js/shop-order-filters');

test.describe('Schichtfilter', () => {
  test('TC-BF-23,24: tatsächliche Fenster, fehlende Zuordnung, offene Altaufträge und Paketiert bleiben korrekt', () => {
    const now = new Date(2026, 11, 24, 10, 15);
    const rows = [
      { id: 'new', status: 0, abholdatum: '2026-12-24', abhol_zeitslot: { period: 'vm', von: '09:00', bis: '12:00' } },
      { id: 'packed', status: 6, abholdatum: '2026-12-24', abhol_zeitslot: { period: 'vm', von: '09:00', bis: '12:00' } },
      { id: 'invoiced', status: 5, abholdatum: '2026-12-24', abhol_zeitslot: { period: 'vm', von: '09:00', bis: '12:00' } },
      { id: 'ready', status: 2, abholdatum: '2026-12-24', abhol_zeitslot: { period: 'nm', von: '16:00', bis: '19:00' } },
      { id: 'unset', status: 1, abholdatum: '2026-12-24' },
      { id: 'old', status: 1, abholdatum: '2026-12-23' },
      { id: 'done', status: 3, abholdatum: '2026-12-24' },
    ];
    const state = { day: 'today', period: 'all', status: 'open', range: '7', history: false, query: '' };
    expect(shiftFilters.filter(rows, state, now).map(order => order.id)).toEqual(['new', 'packed', 'invoiced', 'ready', 'unset']);
    expect(shiftFilters.filter(rows, { ...state, period: 'vm' }, now).map(order => order.id)).toEqual(['new', 'packed', 'invoiced']);
    expect(shiftFilters.filter(rows, { ...state, period: 'unset' }, now).map(order => order.id)).toEqual(['unset']);
    expect(shiftFilters.filter(rows, { ...state, day: 'overdue' }, now).map(order => order.id)).toEqual(['old']);
    expect(shiftFilters.counts(rows, now)).toMatchObject({ current: 3, pack: 3, overdue: 1 });
    expect(shiftFilters.counts(rows, new Date(2026, 11, 24, 17))).toMatchObject({ current: 1, pack: 3, overdue: 4 });
    expect(shiftFilters.counts(rows, new Date(2026, 11, 25, 10))).toMatchObject({ current: 0, pack: 3 });
    expect(shiftFilters.counts(rows, new Date(2026, 11, 24, 14))).toMatchObject({ current: 0 });
    expect(shiftFilters.shifts(rows, now).find(shift => shift.period === 'unset' && shift.day === '2026-12-24').current).toBe(false);
  });
});

test.describe('GS1-Schapfl-Positionscodes', () => {
  test('TC-BF-20: offizielle Nutzwert- und vollständige Referenzvektoren', () => {
    expect(schapfl.valueCheckDigit('14685')).toBe('6');
    expect(schapfl.valueCheckDigit('00000')).toBe('0');
    expect(schapfl.eanCheckDigit('400638133393')).toBe('1');
    const vectors = [
      ['25', '3456', '00003', '2534563000033'],
      ['25', '4711', '00003', '2547113000032'],
      ['28', '4712', '12500', '2847124125008'],
      ['28', '4711', '00599', '2847119005995'],
    ];
    for (const [prefix, article, value, expected] of vectors) {
      const code = schapfl.encode(prefix, article, value);
      expect(code).toBe(expected);
      expect(code.slice(0, 2)).toBe(prefix);
      expect(code.slice(2, 6)).toBe(article);
      expect(code.slice(7, 12)).toBe(value);
      expect([...code].reverse().reduce((sum, digit, index) =>
        sum + Number(digit) * (index % 2 ? 3 : 1), 0) % 10).toBe(0);
    }
  });

  test('TC-BF-21: vorhandene Zuordnung, Einheiten, führende Nullen und Alternativpräfixe', () => {
    expect(schapfl.forPosition({ strichcode: '254711', artikelnummer: '9999994711' }, 3, 'Stk'))
      .toBe('2547113000032');
    expect(schapfl.forPosition({ strichcode: '2547119' }, '3.000', 'Stück')).toBe('2547113000032');
    expect(schapfl.forPosition({ strichcode: '284712' }, '12,500', 'kg')).toBe('2847124125008');
    expect(schapfl.forPosition({ strichcode: '284712' }, 12500, 'g')).toBe('2847124125008');
    expect(schapfl.forPosition({ strichcode: '2847119005995' }, '599', 'g')).toBe('2847119005995');
    for (const [prefix, unit, quantity, payload] of [
      ['26', 'Stk', '99999', '99999'], ['29', 'kg', '99.999', '99999'],
      ['29', 'l', '0.001', '00001'], ['28', 'm', '1.234', '01234'],
    ]) {
      const code = schapfl.forPosition({ strichcode: prefix + '0007' }, quantity, unit);
      expect(code.slice(0, 6)).toBe(prefix + '0007');
      expect(code.slice(7, 12)).toBe(payload);
    }
  });

  test('TC-BF-21: keine abgeleiteten Katalognummern, ungültigen Quellcodes oder falschen Präfixe', () => {
    for (const position of [
      { artikelnummer: '254711' }, { strichcode: '' }, { strichcode: 254711 },
      { strichcode: '4711' }, { strichcode: '4006381333931' },
      { strichcode: '214711' }, { strichcode: '274711' }, { strichcode: '244711' },
      { strichcode: '224711' }, { strichcode: '234711' },
      { strichcode: '2547113000039' }, { strichcode: '2547119000036' },
      { strichcode: '0254711' }, { strichcode: '25471199' },
    ]) {
      expect(() => schapfl.forPosition(position, 3, 'Stk')).toThrow();
    }
    expect(() => schapfl.forPosition({ strichcode: '254711' }, 750, 'g')).toThrow(/Einheit/);
    expect(() => schapfl.forPosition({ strichcode: '284711' }, 3, 'Stk')).toThrow(/Einheit/);
  });

  test('TC-BF-21: Packmengen werden weder ersetzt noch gerundet oder begrenzt', () => {
    for (const quantity of [undefined, null, true, '', ' ', '1x', '1e3', NaN, Infinity, -1, 0,
      '0.000', 100000, 1.5, '2.00001']) {
      expect(() => schapfl.forPosition({ strichcode: '254711' }, quantity, 'Stk')).toThrow();
    }
    for (const [quantity, unit] of [['0.0001', 'kg'], ['100', 'kg'], ['1.5', 'g'],
      ['0', 'g'], ['-1', 'g'], ['100000', 'g'], [undefined, 'g']]) {
      expect(() => schapfl.forPosition({ strichcode: '284711' }, quantity, unit)).toThrow();
    }
    expect(() => schapfl.valueCheckDigit('1234')).toThrow();
    expect(() => schapfl.eanCheckDigit('12345')).toThrow();
    expect(() => schapfl.encode('24', '4711', '00003')).toThrow();
    expect(() => schapfl.encode('25', '12345', '00003')).toThrow();
  });
});

// ════════════════════════════════════════════════════
//  Grundlagen
// ════════════════════════════════════════════════════

test.describe('Shop-Admin – Grundlagen', () => {

  test('Seite lädt ohne JS-Fehler', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto(ADMIN_URL);
    await page.waitForTimeout(3000);
    const criticalErrors = errors.filter(e =>
      !e.includes('fetch') && !e.includes('NetworkError') && !e.includes('Failed to fetch')
    );
    expect(criticalErrors).toHaveLength(0);
  });

  test('Toast-Funktion existiert', async ({ page }) => {
    await page.goto(ADMIN_URL);
    // toast is defined inside a closure, so check page source
    const content = await page.content();
    expect(content).toContain('function toast(');
  });

  test('Header-Toolbar: Links vorhanden (Freigabe, CMS, Shop, Kiosk)', async ({ page }) => {
    await page.goto(ADMIN_URL);
    await page.waitForTimeout(2000);
    const content = await page.content();
    expect(content).toContain('href="/shop-freigabe"');
    expect(content).toContain('href="/cms"');
    expect(content).toContain('href="/shop"');
    expect(content).toContain('href="/kiosk"');
  });

  test('Abholscan-Button vorhanden', async ({ page }) => {
    await page.goto(ADMIN_URL);
    await expect(page.locator('#scan-btn')).toBeAttached();
  });
  test('Aktualisieren-Button vorhanden', async ({ page }) => {
    await page.goto(ADMIN_URL);
    await expect(page.locator('#refresh-btn')).toBeAttached();
  });
});

// ════════════════════════════════════════════════════
//  Haupt-Tabs (Online-Shop / Mittagstisch)
// ════════════════════════════════════════════════════

test.describe('Shop-Admin – Haupt-Tabs', () => {

  test('AK-DT-01: Zwei Haupt-Tabs vorhanden', async ({ page }) => {
    await page.goto(ADMIN_URL);
    const tabs = page.locator('.admin-tab');
    await expect(tabs).toHaveCount(2);
  });

  test('AK-DT-02: Online-Shop-Tab ist Standard-aktiv', async ({ page }) => {
    await page.goto(ADMIN_URL);
    const shopTab = page.locator('.admin-tab[data-admin-tab="shop"]');
    await expect(shopTab).toHaveClass(/active/);
    const mittagTab = page.locator('.admin-tab[data-admin-tab="mittag"]');
    await expect(mittagTab).not.toHaveClass(/active/);
  });

  test('AK-DT-03: Tab-Text enthält Online-Shop und Mittagstisch', async ({ page }) => {
    await page.goto(ADMIN_URL);
    const tabs = page.locator('.admin-tab');
    const texts = await tabs.allTextContents();
    expect(texts.join(' ')).toContain('Online-Shop');
    expect(texts.join(' ')).toContain('Mittagstisch');
  });

  test('AK-DT-04: Tab-Wechsel zu Mittagstisch zeigt Panel', async ({ page }) => {
    await page.goto(ADMIN_URL);
    // Mittagstisch panel should be hidden initially
    const mittagPanel = page.locator('#panel-mittag');
    await expect(mittagPanel).not.toBeVisible();
    // Click Mittagstisch tab
    await page.locator('.admin-tab[data-admin-tab="mittag"]').click();
    await expect(mittagPanel).toBeVisible();
    // Shop panel should be hidden
    const shopPanel = page.locator('#panel-shop');
    await expect(shopPanel).not.toBeVisible();
    // Mittagstisch tab should now be active
    await expect(page.locator('.admin-tab[data-admin-tab="mittag"]')).toHaveClass(/active/);
  });

  test('AK-DT-05: Tab-Wechsel zurück zu Online-Shop', async ({ page }) => {
    await page.goto(ADMIN_URL);
    await page.locator('.admin-tab[data-admin-tab="mittag"]').click();
    await page.locator('.admin-tab[data-admin-tab="shop"]').click();
    await expect(page.locator('#panel-shop')).toBeVisible();
    await expect(page.locator('#panel-mittag')).not.toBeVisible();
  });

  test('AK-DT-06: Badges auf Tabs vorhanden', async ({ page }) => {
    await page.goto(ADMIN_URL);
    await expect(page.locator('#badge-shop')).toBeAttached();
    await expect(page.locator('#badge-mittag')).toBeAttached();
  });
});

// ════════════════════════════════════════════════════
//  Online-Shop Panel
// ════════════════════════════════════════════════════

test.describe('Shop-Admin – Online-Shop Panel', () => {

  test('OS-01: Stats-Leiste vorhanden (Offen, Bereit, Anzahl)', async ({ page }) => {
    await page.goto(ADMIN_URL);
    await page.waitForTimeout(3000);
    await expect(page.locator('#stat-open')).toBeAttached();
    await expect(page.locator('#stat-ready')).toBeAttached();
    await expect(page.locator('#stat-count')).toBeAttached();
  });

  test('OS-02: Suchfeld und Statusfilter vorhanden', async ({ page }) => {
    await page.goto(ADMIN_URL);
    await expect(page.locator('#search')).toBeAttached();
    await expect(page.locator('#status-filter')).toBeAttached();
  });

  test('OS-03: Dashboard lädt Bestellungen', async ({ page }) => {
    await page.goto(ADMIN_URL);
    await page.waitForTimeout(3000);
    // Orders are rendered as .order elements inside #orders container
    const ordersEl = page.locator('#orders');
    await expect(ordersEl).toBeAttached();
    const content = await ordersEl.textContent();
    // Container should have content (orders or loading message)
    expect(content.length).toBeGreaterThan(0);
  });

  test('OS-04: Stornieren-Dialog verwendet Gründe-Auswahl', async ({ page }) => {
    await page.goto(ADMIN_URL);
    const scriptContent = await page.content();
    expect(scriptContent).toContain('stornoReasons');
    expect(scriptContent).toContain('Stornierungsgrund');
  });

  test('OS-05: updateOrder-Funktion existiert', async ({ page }) => {
    await page.goto(ADMIN_URL);
    // updateOrder is in a closure, check page source
    const content = await page.content();
    expect(content).toContain('function updateOrder(');
  });

  test('OS-06: Historie-Button vorhanden', async ({ page }) => {
    await page.goto(ADMIN_URL);
    await expect(page.locator('#show-history')).toBeAttached();
  });

  test('OS-07: Fakturiert hat eigenen Statusfilter und Abholbereit-Folgeaktion', async ({ page }) => {
    await cmsAngemeldet(page);
    await page.route('**/api/cms-config', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { feature_flags: { orders: true } } }),
      });
    });
    await page.route('**/api/shop-admin*', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify((() => { const result = {
          success: true,
          orders: [{
            id: 'order-invoiced',
            status: 5,
            status_text: 'Fakturiert',
            bestellnummer: 'DL-TEST-1',
            kunde_name: 'Testkunde',
            kunde_email: 'test@example.invalid',
            bestelldatum: '2025-01-01T10:00:00Z',
            abholdatum: '2025-01-02',
            positionen: [],
            gesamtsumme: 0,
          }],
          summary: { count: 1, open: 1, ready: 0, summe: 0 },
          status_labels: { 0: 'Neu', 1: 'In Bearbeitung', 2: 'Abholbereit', 3: 'Abgeholt', 4: 'Storniert', 5: 'Fakturiert' },
        }; if(route.request().url().includes('action=order&')) return {success:true,order:result.orders[0]}; return result; })()),
      });
    });
    await page.goto(ADMIN_URL);
    await expect(page.locator('#status-filter option[value="5"]')).toHaveText('Fakturiert');
    await page.locator('.order[data-id="order-invoiced"]').click();
    await expect(page.locator('.order-workspace:visible')).toContainText('Fakturiert');
    await expect(page.locator('.order-workspace:visible button[data-status="2"]')).toContainText('Abholbereit setzen');
    await expect(page.locator('.schapfl-entry-proof')).toHaveCount(0);
  });

  test('Paketiert trennt Packen und Fakturieren; Mockup hält Arbeitsliste und Fuß bedienbar', async ({ page }, testInfo) => {
    await cmsAngemeldet(page);
    const writes = [];
    const positions = Array.from({ length: 18 }, (_, i) => ({
      artikelnummer: `A-${i}`, strichcode: `800${i}`, bezeichnung: `Testartikel ${i + 1}`,
      menge: 2, einheit: 'Stk', einzelpreis: 3, positionspreis: 6,
    }));
    const order = {
      id: 'packed-workspace', status: 1, bestellnummer: 'DL-WORK-1', kunde_name: 'Testkunde',
      kunde_email: 'fixture@example.invalid', abholdatum: '2099-12-30',
      bestelldatum: '2026-12-24T10:00:00Z', anmerkungen: 'Brot bitte nicht schneiden.',
      gesamtsumme: 108, positionen: positions,
      pack_data: { items: positions.map(p => ({ ...p, gepackt: true, gepackt_menge: 2 })) },
    };
    await page.route('**/api/**', async route => {
      const request = route.request(), url = new URL(request.url());
      let body = { success: true, data: [], orders: [] };
      if (url.pathname === '/api/cms-auth') body = { authenticated: true };
      if (url.pathname === '/api/cms-config') body = { success: true, data: { feature_flags: { orders: true } } };
      if (url.pathname === '/api/shop-admin') {
        if (request.method() === 'PATCH') {
          const change = request.postDataJSON();
          writes.push(change);
          if (change.status === 6) {
            expect(change).not.toHaveProperty('schapfl_erfasst_bestaetigt');
            order.pack_data = { ...change.pack_json, finalisiert: true, paketiert_um: '2026-12-24T18:00:00Z' };
          } else {
            expect(change).toMatchObject({ status: 5, schapfl_erfasst_bestaetigt: true });
            expect(change).not.toHaveProperty('pack_json');
            order.pack_data = { ...order.pack_data, schapfl_erfasst_bestaetigt: true, schapfl_erfasst_bestaetigt_um: '2026-12-24T18:30:00Z' };
          }
          order.status = change.status;
          body = { success: true, notification: { status: 'accepted', persisted: true } };
        } else body = url.searchParams.get('action') === 'order'
          ? { success: true, order } : { success: true, orders: [order], summary: { count: 1, open: 1 } };
      }
      if (url.pathname === '/api/shop-notify') body = { success: true, outbox: order.status === 1 ? [] : [{
        id: 'failed-delivery', type: 'missing_items', channels: {
          email: { status: 'failed', attempts: 1, error: 'Testfehler' },
          push: { status: 'accepted', attempts: 1 },
        }, retryable: false,
      }] };
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    });
    await page.goto(ADMIN_URL);
    await page.evaluate(() => {
      if (document.getElementById('env-banner')) return;
      const banner = document.createElement('div');
      banner.id = 'env-banner';
      banner.textContent = 'TESTUMGEBUNG';
      banner.style.cssText = 'position:fixed;inset:0 0 auto;height:28px;background:#78350f;color:white;z-index:99999;text-align:center';
      document.body.prepend(banner);
      document.body.style.paddingTop = '28px';
    });
    await page.locator('.order[data-id="packed-workspace"]').click();
    const workspace = page.locator('.order-workspace:visible');
    await expect(workspace.locator('.order-customer-note')).toHaveText('Kundenhinweis: Brot bitte nicht schneiden.');
    await expect(workspace.locator('#pack-summe')).toHaveText('Gepackt: 108,00\u00a0€');
    for (const theme of ['light', 'dark']) {
      await page.locator('html').evaluate((html, value) => html.setAttribute('data-theme', value), theme);
      await expect(workspace.locator('#finish-pack')).toBeInViewport({ ratio: 1 });
      await expect(workspace.locator('#print-slip-detail')).toBeInViewport({ ratio: 1 });
      const geometry = await workspace.evaluate(el => ({
        work: el.querySelector('.order-work').getBoundingClientRect().height,
        height: innerHeight, overflow: document.documentElement.scrollWidth - innerWidth,
        innerOverflow: el.scrollWidth - el.clientWidth,
      }));
      expect(geometry.overflow).toBeLessThanOrEqual(1);
      expect(geometry.innerOverflow).toBeLessThanOrEqual(1);
      expect(geometry.work / geometry.height, 'sichtbare Arbeitsfläche im Fenster').toBeGreaterThanOrEqual(0.5);
      const contrast = await workspace.locator('#finish-pack').evaluate(el => {
        function luminance(color) {
          const rgb = color.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => {
            v /= 255;
            return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
          });
          return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
        }
        const style = getComputedStyle(el), a = luminance(style.color), b = luminance(style.backgroundColor);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      });
      expect(contrast, 'Textkontrast der Hauptaktion').toBeGreaterThanOrEqual(4.5);
      const footer = workspace.locator('.order-footer');
      const before = await footer.boundingBox();
      await workspace.locator('.order-work').evaluate(el => { el.scrollTop = el.scrollHeight; });
      await expect(workspace.locator('#finish-pack')).toBeInViewport({ ratio: 1 });
      expect((await footer.boundingBox()).y).toBeCloseTo(before.y);
      await workspace.locator('.order-work').evaluate(el => { el.scrollTop = 0; });
      await page.screenshot({ path: testInfo.outputPath(`personal-${theme}.png`) });
    }
    const customer = workspace.locator('summary').filter({ hasText: 'Kunde & Bestellung' });
    await customer.focus();
    await page.keyboard.press('Space');
    await expect(workspace.locator('.order-data')).toContainText('fixture@example.invalid');
    await expect(workspace.locator('.order-data')).toBeVisible();
    await page.keyboard.press('Space');
    await workspace.locator('summary').filter({ hasText: 'Anmerkung bearbeiten' }).click();
    const note = workspace.locator('#note');
    await note.fill('Packhinweis im Entwurf');
    const viewport = page.viewportSize();
    await page.setViewportSize(viewport.width > 1100 ? { width: 375, height: 667 } : { width: 1280, height: 800 });
    await expect(note).toHaveValue('Packhinweis im Entwurf');
    await expect(note).toBeFocused();
    await expect(page.locator('.order-workspace')).toHaveCount(1);
    await page.setViewportSize(viewport);
    await expect(note).toHaveValue('Packhinweis im Entwurf');
    await expect(note).toBeFocused();
    expect(writes).toEqual([]);
    await workspace.locator('#finish-pack').click();
    await expect(page.locator('.cd-ok')).toHaveText('Als paketiert speichern');
    await page.locator('.cd-ok').click();
    await expect(workspace.locator('[data-status="5"]')).toBeVisible();
    await expect(workspace.locator('[data-status="2"]')).toHaveCount(0);
    await expect(workspace.locator('.notification-outbox')).toContainText('Testfehler');
    await expect(workspace.locator('.notification-outbox')).toBeVisible();
    await workspace.locator('[data-status="5"]').click();
    expect(writes.map(x => x.status)).toEqual([6]);
    await page.locator('.cd-cancel').click();
    expect(writes.map(x => x.status)).toEqual([6]);
    await workspace.locator('[data-status="5"]').click();
    await page.getByRole('button', { name: 'Ja, in Schapfl erfasst', exact: true }).click();
    await expect(workspace.locator('[data-status="2"]')).toBeVisible();
    expect(writes.map(x => x.status)).toEqual([6, 5]);
    await page.reload();
    await expect(workspace.locator('[data-status="2"]')).toBeVisible();
    await workspace.locator('summary').filter({ hasText: 'Verlauf & Schapfl' }).click();
    await expect(workspace.locator('.st-label')).toHaveText(['Neu', 'In Bearbeitung', 'Paketiert', 'Fakturiert', 'Abholbereit', 'Abgeholt']);
    await expect(workspace.locator('.schapfl-entry-proof')).toContainText('Schapfl-Erfassung vom Personal bestätigt');
  });

  for (const saveFails of [false, true]) {
    test(`Packabschluss mit Teilmenge: ${saveFails ? 'Speicherfehler sendet keine Nachricht' : 'Serverwerte und bewusster Versand-Retry'}`, async ({ page }) => {
      await cmsAngemeldet(page);
      const events = [];
      const notifications = [];
      const savedPositions = [{ artikelnummer: 'A-1', bezeichnung: 'Testbrot', menge: 1, einzelpreis: 3.15, positionspreis: 3.15 }];
      const order = {
        id: 'order-partial', status: 1, bestellnummer: 'DL-PARTIAL-1', kunde_name: 'Testkunde',
        kunde_email: 'test@example.invalid', abholdatum: '2099-12-30', bestelldatum: '2026-12-24T10:00:00Z',
        gesamtsumme: 6, positionen: [{ artikelnummer: 'A-1', strichcode: '1001', bezeichnung: 'Testbrot', menge: 2, einzelpreis: 3, einheit: 'Stk' }],
        pack_data: { items: [{ artikelnummer: 'A-1', gepackt: true, gepackt_menge: 1 }] },
      };
      await page.route('**/api/**', async (route) => {
        const request = route.request(), url = request.url();
        let body = { success: true, data: [], orders: [] }, status = 200;
        if (url.includes('/api/cms-auth')) body = { authenticated: request.headers()['x-cms-auth'] === 'test-cms-session' };
        if (url.includes('/api/cms-config')) body = { success: true, data: { feature_flags: { orders: true } } };
        if (url.includes('/api/shop-admin')) {
          if (request.method() === 'PATCH') {
            events.push('save');
            expect(request.postDataJSON()).toMatchObject({ status: 6, pack_json: { items: [{ teilmenge: true }] } });
            expect(request.postDataJSON()).not.toHaveProperty('schapfl_erfasst_bestaetigt');
            status = saveFails ? 409 : 200;
            body = saveFails ? { success: false, error: 'Parallel geändert' } : { success: true, positionen: savedPositions, gesamtsumme: 3.15 };
            if (!saveFails) Object.assign(order, { status: 6, positionen: savedPositions, gesamtsumme: 3.15 });
          } else body = url.includes('action=order&') ? {success:true,order} : { success: true, orders: [order], summary: { count: 1, open: 1 } };
        }
        if (url.includes('/api/shop-notify')) {
          if(request.method()==='POST'){
            events.push('notify');
            notifications.push(request.postDataJSON());
            body = { success: true, notification: {status: notifications.length > 1 ? 'accepted' : 'partial_failure'} };
          } else body = {success:true,outbox:notifications.length ? [{
            id:'outbox-fixture',type:'missing_items',version:'W/"7"',
            channels:{email:{status:notifications.length>1?'accepted':'failed',attempts:notifications.length},push:{status:'accepted',attempts:1}},
            retryable:notifications.length===1,requires_unknown_confirmation:false,
          }] : []};
        }
        await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      });
      await page.goto(ADMIN_URL);
      await page.locator('.order[data-id="order-partial"]').click();
      const detail = page.locator('.order-expand:visible, #detail:visible');
      await detail.locator('#finish-pack').click();
      await expect(page.locator('.cd-ok')).toHaveText('Als paketiert speichern');
      await page.locator('.cd-ok').click();
      if (saveFails) {
        await expect(page.locator('#toast')).toContainText('Die Änderung konnte nicht vollständig abgeschlossen werden');
        expect(events).toEqual(['save']);
        await expect(detail.locator('#finish-pack')).toBeVisible();
      } else {
        await detail.getByRole('button',{name:'Fehlgeschlagenen Versand erneut versuchen'}).click();
        await expect(page.locator('#dl-confirm-ok')).toHaveText('Erneut senden');
        expect(events).toEqual(['save', 'notify']);
        expect(notifications[0]).toEqual({bestellnummer:'DL-PARTIAL-1',type:'missing_items'});
        await page.locator('#dl-confirm-ok').click();
        await expect.poll(() => notifications.length).toBe(2);
        expect(events).toEqual(['save', 'notify', 'notify']);
        expect(notifications[1]).toEqual({action:'retry',id:'outbox-fixture',version:'W/"7"',confirm_unknown:false});
      }
    });
  }
});

// ════════════════════════════════════════════════════
//  Mittagstisch – Day Tabs
// ════════════════════════════════════════════════════

test.describe('Shop-Admin Mittagstisch – Day Tabs', () => {

  test.beforeEach(async ({ page }) => {
    await page.goto(ADMIN_URL);
    await page.locator('.admin-tab[data-admin-tab="mittag"]').click();
    await page.waitForTimeout(2000);
  });

  test('AK-MT-01: 5 Day-Tab-Buttons vorhanden', async ({ page }) => {
    await page.waitForSelector('#mt-day-tabs button');
    const dayButtons = page.locator('#mt-day-tabs button');
    const count = await dayButtons.count();
    expect(count).toBe(5);
  });

  test('AK-MT-01b: Samstag wird in Day-Tab-Logik unterstützt', async ({ page }) => {
    const scriptContent = await page.content();
    expect(scriptContent).toContain('d.getDay() <= 6');
  });

  test('AK-MT-01c: Heute-Tab oder erster Tab ist aktiv', async ({ page }) => {
    await page.waitForSelector('#mt-day-tabs button');
    // An einem Werktag: "Heute" aktiv, am Wochenende: erster Werktag aktiv
    const buttons = page.locator('#mt-day-tabs button');
    const count = await buttons.count();
    expect(count).toBeGreaterThan(0);
    // Mindestens ein Button muss aktives Styling haben (grüner Hintergrund)
    const allStyles = [];
    for (let i = 0; i < count; i++) {
      const style = await buttons.nth(i).getAttribute('style') || '';
      allStyles.push(style);
    }
    const hasActive = allStyles.some(s => s.includes('var(--green)'));
    expect(hasActive).toBe(true);
  });

  test('AK-MT-02: Tab-Wechsel lädt Bestellungen', async ({ page }) => {
    await page.waitForSelector('#mt-day-tabs button');
    const secondTab = page.locator('#mt-day-tabs button').nth(1);
    await secondTab.click();
    await page.waitForTimeout(2000);
    // mt-orders should have content (either orders or "Keine")
    const orderContent = await page.locator('#mt-orders').textContent();
    expect(orderContent.length).toBeGreaterThan(0);
  });
});

// ════════════════════════════════════════════════════
//  AK-MD: Mittagstisch Redesign – Filter & Cards
// ════════════════════════════════════════════════════

test.describe('Shop-Admin Mittagstisch – Filter-Buttons (AK-MD-01/02)', () => {

  test.beforeEach(async ({ page }) => {
    await page.goto(ADMIN_URL);
    await page.locator('.admin-tab[data-admin-tab="mittag"]').click();
    await page.waitForTimeout(2000);
  });

  test('AK-MD-01: Filter-Bar vorhanden', async ({ page }) => {
    const filterBar = page.locator('#mt-filter-bar');
    await expect(filterBar).toBeAttached();
  });

  test('AK-MD-01b: Filter-Buttons existieren (Alle, Offen, Abgeholt, Storniert)', async ({ page }) => {
    await page.waitForSelector('.mt-filter-btn', { timeout: 5000 }).catch(() => {});
    const buttons = page.locator('.mt-filter-btn');
    const count = await buttons.count();
    if (count === 0) {
      test.skip(true, 'Keine Bestellungen – Filter-Buttons werden nicht gerendert');
      return;
    }
    expect(count).toBeGreaterThanOrEqual(4);
    const texts = await buttons.allTextContents();
    const joined = texts.join(' ');
    expect(joined).toContain('Alle');
    expect(joined).toContain('Offen');
  });

  test('AK-MD-02: Default-Filter ist "Offen"', async ({ page }) => {
    await page.waitForSelector('.mt-filter-btn', { timeout: 5000 }).catch(() => {});
    const activeFilter = page.locator('.mt-filter-btn.active');
    const count = await activeFilter.count();
    if (count === 0) {
      test.skip(true, 'Keine Filter-Buttons vorhanden');
      return;
    }
    const text = await activeFilter.textContent();
    expect(text).toContain('Offen');
  });

  test('AK-MD-01c: Filter-Klick wechselt aktiven Button', async ({ page }) => {
    await page.waitForSelector('.mt-filter-btn', { timeout: 5000 }).catch(() => {});
    const alleBtn = page.locator('.mt-filter-btn', { hasText: 'Alle' });
    if (await alleBtn.count() === 0) {
      test.skip(true, 'Keine Filter-Buttons vorhanden');
      return;
    }
    await alleBtn.click();
    await expect(alleBtn).toHaveClass(/active/);
  });
});

test.describe('Shop-Admin Mittagstisch – Card-Design (AK-MD-03)', () => {

  test.beforeEach(async ({ page }) => {
    await page.goto(ADMIN_URL);
    await page.locator('.admin-tab[data-admin-tab="mittag"]').click();
    await page.waitForTimeout(2000);
  });

  test('AK-MD-03: Orders als Karten statt Tabelle', async ({ page }) => {
    // If there are orders, they should be cards not table rows
    const cards = page.locator('.mt-card');
    const tables = page.locator('#mt-orders table');
    const cardCount = await cards.count();
    const tableCount = await tables.count();
    if (cardCount === 0 && tableCount === 0) {
      test.skip(true, 'Keine Bestellungen vorhanden');
      return;
    }
    expect(cardCount).toBeGreaterThan(0);
    expect(tableCount).toBe(0);
  });

  test('AK-MD-03b: Karte hat Menge, Gericht, Kunde', async ({ page }) => {
    const card = page.locator('.mt-card').first();
    if (await card.count() === 0) {
      test.skip(true, 'Keine Bestellungen vorhanden');
      return;
    }
    await expect(card.locator('.mt-card-qty')).toBeAttached();
    await expect(card.locator('.mt-card-dish')).toBeAttached();
    await expect(card.locator('.mt-card-customer')).toBeAttached();
  });

  test('AK-MD-05: Aktions-Buttons haben ausreichende Größe', async ({ page }) => {
    const actionBtn = page.locator('.mt-card-actions .btn').first();
    if (await actionBtn.count() === 0) {
      test.skip(true, 'Keine Aktions-Buttons vorhanden');
      return;
    }
    const box = await actionBtn.boundingBox();
    // Buttons should be reasonably tall for touch targets
    expect(box.height).toBeGreaterThanOrEqual(30);
    expect(box.width).toBeGreaterThanOrEqual(40);
  });

  test('AK-MD-06: Anmerkungen sichtbar (gelber Hintergrund)', async ({ page }) => {
    const note = page.locator('.mt-card-note').first();
    if (await note.count() === 0) {
      test.skip(true, 'Keine Bestellungen mit Anmerkungen');
      return;
    }
    await expect(note).toBeVisible();
  });
});

test.describe('Shop-Admin Mittagstisch – Gerichtzusammenfassung (AK-MD-04)', () => {

  test('AK-MD-04: Dish-Summary Container vorhanden', async ({ page }) => {
    await page.goto(ADMIN_URL);
    await page.locator('.admin-tab[data-admin-tab="mittag"]').click();
    await page.waitForTimeout(2000);
    const summary = page.locator('#mt-dish-summary');
    await expect(summary).toBeAttached();
  });
});

// ════════════════════════════════════════════════════
//  Mittagstisch – Status-Änderung
// ════════════════════════════════════════════════════

test.describe('Shop-Admin Mittagstisch – Status-Änderung', () => {

  test('AK-MT-API-01: mtSetStatus sendet PATCH mit ID in URL', async ({ page }) => {
    await page.goto(ADMIN_URL);
    const scriptContent = await page.content();
    expect(scriptContent).toContain("fetch('/api/lunch-order/'+encodeURIComponent(id)");
  });

  test('AK-MT-API-02: Fehlerbehandlung nutzt toast() statt alert()', async ({ page }) => {
    await page.goto(ADMIN_URL);
    const scriptContent = await page.content();
    const mtSetStatusMatch = scriptContent.match(/function mtSetStatus[\s\S]*?^}/m);
    if (mtSetStatusMatch) {
      expect(mtSetStatusMatch[0]).not.toContain('alert(');
      expect(mtSetStatusMatch[0]).toContain('toast(');
    }
  });

  test('AK-MT-API-03: Statusänderung via API-Interception', async ({ page }) => {
    const patchCalls = [];
    await page.route('**/api/lunch-order/**', (route) => {
      if (route.request().method() === 'PATCH') {
        patchCalls.push(route.request().url());
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true }),
        });
      } else {
        route.continue();
      }
    });

    await page.goto(ADMIN_URL);
    await page.locator('.admin-tab[data-admin-tab="mittag"]').click();
    await page.waitForTimeout(3000);

    const statusBtn = page.locator('[onclick*="mtSetStatus"]').first();
    if (await statusBtn.count() === 0) {
      test.skip(true, 'Keine Mittagstisch-Bestellungen vorhanden');
      return;
    }
    await statusBtn.click();
    await page.waitForTimeout(500);

    expect(patchCalls.length).toBeGreaterThan(0);
    expect(patchCalls[0]).toMatch(/\/api\/lunch-order\/[a-f0-9-]+/i);
  });
});

// ════════════════════════════════════════════════════
//  Mittagstisch – Neue Bestellung
// ════════════════════════════════════════════════════

test.describe('Shop-Admin Mittagstisch – Neue Bestellung', () => {

  test.beforeEach(async ({ page }) => {
    await page.goto(ADMIN_URL);
    await page.locator('.admin-tab[data-admin-tab="mittag"]').click();
    await page.waitForTimeout(2000);
  });

  test('AK-MT-NB-01: Formular öffnet mit Button', async ({ page }) => {
    const newBtn = page.locator('text=Neue Bestellung');
    await expect(newBtn).toBeVisible();
    await newBtn.click();
    await expect(page.locator('#mt-new-form')).toBeVisible();
  });

  test('AK-MT-NB-02: Formular hat Name, Telefon, Gericht, Menge', async ({ page }) => {
    await page.locator('text=Neue Bestellung').click();
    await expect(page.locator('#mt-new-name')).toBeVisible();
    await expect(page.locator('#mt-new-tel')).toBeVisible();
    await expect(page.locator('#mt-new-gericht')).toBeVisible();
    await expect(page.locator('#mt-new-menge')).toBeVisible();
  });

  test('AK-MT-NB-03: Gericht-Dropdown hat Optionen', async ({ page }) => {
    await page.locator('text=Neue Bestellung').click();
    await page.waitForTimeout(1000);
    const options = page.locator('#mt-new-gericht option');
    const count = await options.count();
    // Should have at least 1 option (or "Kein Gericht" placeholder)
    expect(count).toBeGreaterThanOrEqual(1);
  });
});
