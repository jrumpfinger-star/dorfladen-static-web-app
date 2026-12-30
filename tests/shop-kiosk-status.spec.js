// @layout
const { test, expect } = require('./_kiosk-angemeldet');

const BASE = process.env.TEST_URL || 'https://kind-pebble-072605b03-15.westeurope.7.azurestaticapps.net';
const KIOSK_URL = /localhost|127\.0\.0\.1/.test(BASE) ? `${BASE}/kiosk.html` : `${BASE}/kiosk`;

function today() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
    + '-' + String(d.getDate()).padStart(2, '0');
}

test.describe('Kiosk Shop-Statusfolge', () => {
  test.use({ serviceWorkers: 'block' });
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('cms_auth_token','test-cms-session'));
    await page.route('**/api/hours', route => route.fulfill({ json: { success: true, data: Array.from({ length: 7 }, (_, day) => ({
      name: 'Dorfladen', wochentag: 101000 + day, geschlossen: day === 6,
      vormittag_von: '06:30', vormittag_bis: '13:00', nachmittag_von: '14:00', nachmittag_bis: '19:00',
    })) } }));
  });

  test('TC-BF-23..26: Schicht-Mockup filtert direkt, hält Menü-Badges unabhängig und druckt nur die Auswahl', async ({ page }, testInfo) => {
    await page.clock.setFixedTime(new Date(2026, 11, 24, 10, 15));
    const writes = [], errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const fixtures = [
      ['1042', 'Anna Muster', '24', 'vm', '09:00', '09:30', 1],
      ['1045', 'Martin Beispiel', '24', 'vm', '10:00', '10:30', 0],
      ['1046', 'Eva Musterfrau', '24', 'vm', '11:00', '11:30', 6],
      ['1048', 'Robert Beispiel', '24', 'nm', '14:30', '15:00', 1],
      ['1050', 'Lena Muster', '24', 'nm', '15:00', '15:30', 5],
      ['1051', 'Paul Beispiel', '24', 'nm', '16:00', '16:30', 2],
      ['1054', 'Clara Muster', '25', 'vm', '10:00', '10:30', 0],
      ['1055', 'Tobias Beispiel', '25', 'nm', '15:30', '16:00', 0],
      ['1056', 'Mia Muster', '25', '', '', '', 1],
      ['1039', 'Nora Muster', '24', 'vm', '08:30', '09:00', 3],
      ['1028', 'David Beispiel', '20', 'nm', '15:00', '15:30', 4],
      ['1008', 'Jana Muster', '06', 'vm', '10:00', '10:30', 3],
    ].map(([id, name, day, period, von, bis, status]) => ({
      id, kunde_name: name, status, bestellnummer: `DL-2026-${id}`, kunde_email: `${id}@example.invalid`,
      abholdatum: `2026-12-${day}`, bestelldatum: '2026-12-01T10:00:00Z', abhol_zeitslot: { period, von, bis },
      gesamtsumme: 24.5, positionen_count: 1, anmerkungen: id === '1042' ? 'Brot bitte schneiden.' : '',
      positionen: [{ artikelnummer: '4711', bezeichnung: 'Testbrot', menge: 1, einheit: 'Stk', einzelpreis: 24.5, positionspreis: 24.5 }],
    }));
    await page.route('**/api/**', async route => {
      const request = route.request(), url = request.url();
      if (url.includes('/api/hours')) return route.fallback();
      if (request.method() !== 'GET') writes.push(url);
      let body = { success: true, data: [], orders: [] };
      if (url.includes('/api/cms-config')) body = { success: true, data: { feature_flags: { kiosk_shop: true, kiosk_mittag: true, dark_mode: true } } };
      if (url.includes('/api/shop-order') || url.includes('/api/shop-admin')) {
        body = url.includes('action=order&') ? { success: true, order: fixtures.find(order => order.id === new URL(url).searchParams.get('id')) } : { success: true, orders: fixtures };
      }
      await route.fulfill({ json: body });
    });
    await page.goto(KIOSK_URL);
    await page.evaluate(() => window.K.switchTab('abhol'));
    const shared = page.frameLocator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]');
    const rows = shared.locator('.order[data-id]');
    await expect(rows).toHaveCount(6);
    await expect(shared.locator('#staff-root-badges')).toHaveText('3 aktuell offen3 zu packen');
    await expect(page.locator('#badges-abhol .menu-badge').first()).toHaveText('3');
    await expect(page.locator('#badges-abhol .badge-overdue')).toHaveText('1');
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme });
      await expect(shared.locator('html')).toHaveAttribute('data-theme', theme);
      const geometry = await shared.locator('#orders').evaluate(element => ({
        height: element.getBoundingClientRect().height,
        width: element.getBoundingClientRect().width,
        gridTemplateColumns: getComputedStyle(element).gridTemplateColumns,
        columns: getComputedStyle(element).gridTemplateColumns.split(' ').length,
        overflow: document.body.scrollWidth > innerWidth + 1,
        shortButtons: [...document.querySelectorAll('.staff-shell button')].filter(button => button.getClientRects().length && button.getBoundingClientRect().height < 43.9).length,
      }));
      expect(geometry.height / page.viewportSize().height).toBeGreaterThanOrEqual(0.5);
      expect(geometry.columns, JSON.stringify(geometry)).toBe(testInfo.project.name === 'desktop' ? 3 : testInfo.project.name === 'mobile' ? 1 : 2);
      expect(geometry.overflow).toBe(false);
      expect(geometry.shortButtons).toBe(0);
      await page.screenshot({ path: testInfo.outputPath(`schicht-umgesetzt-${theme}.png`) });
    }
    await shared.getByLabel('Weitere Aktionen', { exact: true }).click();
    await shared.locator('#staff-theme').click();
    await expect(page.getByRole('dialog')).toContainText('Darstellung folgt');
    await page.getByRole('button', { name: 'Verstanden', exact: true }).click();
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(shared.locator('html')).toHaveAttribute('data-theme', 'light');
    await shared.locator('#status-band button[data-value="6"]').click();
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText('Eva Musterfrau');
    await shared.locator('#search').fill('nichtvorhanden');
    await expect(rows).toHaveCount(0);
    await expect(shared.locator('#staff-root-badges')).toHaveText('3 aktuell offen3 zu packen');
    await expect(shared.locator('#day-band button[data-value="today"] .count')).toHaveText('6');
    await shared.locator('#search').fill('');
    await shared.locator('#status-band button[data-value="open"]').click();
    await shared.locator('#day-band button[data-value="tomorrow"]').click();
    await expect(rows).toHaveCount(3);
    await shared.locator('#period-band button[data-value="unset"]').click();
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText('Mia Muster');
    await shared.locator('#search').fill('Mia');
    if (page.viewportSize().width <= 900) await shared.locator('#staff-nav-root').click();
    await shared.getByRole('button', { name: 'Heute Vormittag: 3 offen, 2 zu packen', exact: true }).click();
    await expect(rows).toHaveCount(3);
    await expect(shared.locator('#search')).toHaveValue('');
    await shared.locator('#staff-history').click();
    await expect(rows).toHaveCount(2);
    await shared.locator('#day-band button[data-value="30"]').click();
    await expect(rows).toHaveCount(3);
    await shared.locator('#status-band button[data-value="4"]').click();
    await shared.locator('#search').fill('David');
    await expect(rows).toHaveCount(1);
    await shared.locator('#staff-history').click();
    await expect(rows).toHaveCount(3);
    await expect(shared.locator('#period-band button[data-value="vm"]')).toHaveAttribute('aria-pressed', 'true');
    await shared.locator('#staff-history').click();
    await expect(shared.locator('#search')).toHaveValue('David');
    await expect(rows).toHaveCount(1);
    await shared.locator('#staff-history').click();
    await shared.locator('#day-band button[data-value="tomorrow"]').click();
    await shared.locator('#period-band button[data-value="all"]').click();
    await shared.getByLabel('Weitere Aktionen', { exact: true }).click();
    const downloadPromise = page.waitForEvent('download');
    await shared.locator('#export-csv').click();
    const download = await downloadPromise;
    const csv = require('fs').readFileSync(await download.path(), 'utf8');
    expect(csv).toContain('Clara Muster');
    expect(csv).toContain('Tobias Beispiel');
    expect(csv).toContain('Mia Muster');
    expect(csv).not.toContain('Anna Muster');
    await shared.getByLabel('Weitere Aktionen', { exact: true }).click();
    const popupPromise = page.waitForEvent('popup');
    await shared.locator('#staff-print').click();
    const popup = await popupPromise;
    await expect(popup.locator('h2')).toHaveCount(3);
    await expect(popup.locator('body')).toContainText('Clara Muster');
    await expect(popup.locator('body')).not.toContainText('Anna Muster');
    await expect(popup.locator('td')).toContainText(['', 'Testbrot', '1', 'Stk', '24,50 €', '', 'Testbrot', '1', 'Stk', '24,50 €', '', 'Testbrot', '1', 'Stk', '24,50 €']);
    await popup.close();
    await shared.getByLabel('Weitere Aktionen', { exact: true }).click();
    await shared.locator('#staff-groups').click();
    const group = shared.locator('[data-order-group]').first();
    await expect(group).toBeVisible();
    await group.focus(); await page.keyboard.press('Space');
    await expect(group).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Space');
    await expect(group).toHaveAttribute('aria-expanded', 'true');
    await shared.getByLabel('Weitere Aktionen', { exact: true }).click();
    await shared.locator('#staff-host-menu').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Hilfe', exact: true }).click();
    await expect(page.locator('#modal-help')).toBeVisible();
    await expect(page.locator('#modal-help')).toHaveCSS('z-index', '10020');
    await page.locator('#modal-help .k-modal-close').click();
    await shared.getByLabel('Weitere Aktionen', { exact: true }).click();
    await shared.locator('#staff-host-menu').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Mittagstisch', exact: true }).click();
    await expect(page.locator('#panel-mittag')).toHaveClass(/active/);
    await expect(page.locator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]')).not.toBeVisible();
    expect(writes).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('TC-BF-23,24,26: fehlgeschlagene Aktualisierung erhält Auswahl und Sammelansicht, Null-Badges verschwinden nach Wiederholung', async ({ page }) => {
    let failed = false, completed = false;
    await page.clock.setFixedTime(new Date(2026, 11, 24, 10, 15));
    const orders = [
      { id: 'today', kunde_name: 'Heute Beispiel', abholdatum: '2026-12-24', abhol_zeitslot: { period: 'vm', von: '09:00', bis: '12:00' } },
      { id: 'tomorrow', kunde_name: 'Morgen Beispiel', abholdatum: '2026-12-25', abhol_zeitslot: { period: 'nm', von: '16:00', bis: '19:00' } },
    ].map(order => ({ ...order, status: 0, gesamtsumme: 2, positionen: [{ bezeichnung: 'Testbrot', menge: 1, einheit: 'Stk', einzelpreis: 2 }] }));
    await page.route('**/api/**', async route => {
      const url = route.request().url();
      if (url.includes('/api/hours')) return route.fallback();
      let body = { success: true, data: [], orders: [] };
      if (url.includes('/api/cms-config')) body = { success: true, data: { feature_flags: { kiosk_shop: true, kiosk_mittag: true } } };
      if (url.includes('/api/shop-order')) {
        body = failed ? { success: false } : { success: true, orders: orders.map((order, index) => ({ ...order, status: completed ? index === 0 ? 3 : 6 : 0 })) };
      }
      await route.fulfill({ json: body });
    });
    await page.goto(KIOSK_URL);
    await page.evaluate(() => window.K.switchTab('abhol'));
    const shared = page.frameLocator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]');
    await expect(shared.locator('#staff-root-badges .menu-badge')).toHaveCount(2);
    await shared.locator('#day-band button[data-value="tomorrow"]').click();
    await shared.locator('#search').fill('Morgen');
    await shared.getByLabel('Weitere Aktionen', { exact: true }).click();
    await shared.locator('#staff-expand').click();
    await expect(shared.locator('.expand-body')).toBeVisible();
    failed = true;
    await shared.getByRole('button', { name: 'Aktualisieren', exact: true }).click();
    await expect(shared.getByRole('alert')).toContainText('möglicherweise veraltet');
    await expect(shared.locator('#search')).toHaveValue('Morgen');
    await expect(shared.locator('.expand-body')).toBeVisible();
    failed = false; completed = true;
    await shared.getByRole('button', { name: 'Aktualisieren', exact: true }).click();
    await expect(shared.getByRole('alert')).not.toBeVisible();
    await expect(shared.locator('#staff-root-badges .menu-badge')).toHaveCount(0);
    await expect(shared.locator('#day-band button[data-value="tomorrow"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(shared.locator('#search')).toHaveValue('Morgen');
    await expect(shared.locator('.order[data-id]')).toHaveCount(1);
    await expect(shared.locator('.order[data-id]')).toContainText('Paketiert');
    await expect(shared.locator('.expand-body')).toBeVisible();
  });

  test('TC-BF-22: Lieferantennummern erscheinen als Code128 mit separater Packmenge', async ({ page }, testInfo) => {
    const writes = [], externalBarcodeRequests = [];
    const order = {
      id: 'supplier-print', status: 1, bestellnummer: 'DL-SUPPLIER-1', kunde_name: 'Barcode Fixture',
      schapfl_kundennummer: '00012345', abholdatum: today(), bestelldatum: new Date().toISOString(),
      gesamtsumme: 40,
      positionen: [
        { artikelnummer: 'EDEKA-999999', strichcode: '254711', bezeichnung: 'Stückartikel', menge: 3, einheit: 'Stk', einzelpreis: 4 },
        { artikelnummer: 'EDEKA-888888', strichcode: '284711', bezeichnung: 'Gewichtsartikel', menge: 2, einheit: 'kg', gewichtsware: true, einzelpreis: 10 },
        { artikelnummer: 'Ungepackt', strichcode: 'Nicht zugeordnet', bezeichnung: 'Nicht verfügbar', menge: 1, einheit: 'Stk', einzelpreis: 8 },
        { artikelnummer: '76', bezeichnung: 'Kurze Artikelnummer 76', menge: 1, einheit: 'Stk', einzelpreis: 1 },
        { artikelnummer: '508', bezeichnung: 'Kurze Artikelnummer 508', menge: 6, einheit: 'Stk', einzelpreis: 0.1 },
      ],
      pack_data: { items: [
        { artikelnummer: 'EDEKA-999999', gepackt: true, gepackt_menge: 2, gepackt_menge_einheit: 'Stk' },
        { artikelnummer: 'EDEKA-888888', gepackt: true, gepackt_menge: 1000, gepackt_menge_einheit: 'g' },
        { artikelnummer: 'Ungepackt', gepackt: false, gepackt_menge: 0, gepackt_menge_einheit: 'Stk' },
        { artikelnummer: '76', gepackt: true, gepackt_menge: 1, gepackt_menge_einheit: 'Stk' },
        { artikelnummer: '508', gepackt: true, gepackt_menge: 6, gepackt_menge_einheit: 'Stk' },
      ] },
    };
    await page.route('https://bwipjs-api.metafloor.com/**', route => {
      externalBarcodeRequests.push(route.request().url());
      return route.abort();
    });
    await page.route('**/api/**', async route => {
      const request = route.request(), url = request.url();
      if (url.includes('/api/hours')) return route.fallback();
      if (request.method() !== 'GET') writes.push({ url, method: request.method() });
      let body = { success: true, data: [], orders: [] };
      if (url.includes('/api/cms-config')) body = { success: true, data: { feature_flags: { kiosk_shop: true, kiosk_mittag: true } } };
      if (url.includes('/api/shop-order') || url.includes('/api/shop-admin')) {
        body = url.includes('action=order&') ? { success: true, order } : { success: true, orders: [order] };
      }
      if (url.includes('/api/shop-notify')) body = { success: true, outbox: [] };
      await route.fulfill({ json: body });
    });
    await page.goto(KIOSK_URL);
    await page.evaluate(() => window.K.switchTab('abhol'));
    const shared = page.frameLocator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]');
    await shared.locator('[data-id="supplier-print"]').click();
    await expect(shared.locator('.order-customer-barcode svg[data-schapfl-code]')).toHaveAttribute('data-schapfl-code', '00012345');
    const workspaceHeight = await shared.locator('.order-workspace:visible .order-work').evaluate(el => el.getBoundingClientRect().height);
    expect(workspaceHeight / page.viewportSize().height).toBeGreaterThanOrEqual(0.5);
    await expect(shared.locator('.order-footer:visible').getByRole('button', { name: 'Packen abschließen – Paketiert' })).toBeInViewport({ ratio: 1 });
    await expect(shared.locator('.order-footer:visible').getByRole('button', { name: 'Beipackzettel', exact: true })).toBeInViewport({ ratio: 1 });
    await expect(shared.locator('.item-barcode svg[data-article-code]')).toHaveCount(2);
    await expect(shared.locator('.item-barcode svg').nth(0)).toHaveAttribute('data-article-code', '254711');
    await expect(shared.locator('.item-barcode svg').nth(1)).toHaveAttribute('data-article-code', '284711');
    await expect(shared.locator('[data-barcode-index="3"]')).toContainText('Artikelstrichcode fehlt');
    await expect(shared.locator('[data-barcode-index="4"]')).toContainText('Artikelstrichcode fehlt');
    for (const selector of ['.order-customer-barcode svg[data-schapfl-code]', '.item-barcode svg[data-article-code]']) {
      const geometry = await shared.locator(selector).first().evaluate(svg => {
        const rects = [...svg.querySelectorAll('g rect')].filter(rect => Number(rect.getAttribute('height')) >= 64);
        const bounds = svg.getBoundingClientRect();
        return { height: Math.min(...rects.map(rect => rect.getBoundingClientRect().height)),
          module: Math.min(...rects.map(rect => rect.getBoundingClientRect().width)),
          left: Math.min(...rects.map(rect => rect.getBoundingClientRect().left)) - bounds.left,
          right: bounds.right - Math.max(...rects.map(rect => rect.getBoundingClientRect().right)) };
      });
      expect(geometry.height).toBeGreaterThanOrEqual(64);
      expect(geometry.module).toBeGreaterThanOrEqual(2);
      expect(geometry.left).toBeGreaterThanOrEqual(20);
      expect(geometry.right).toBeGreaterThanOrEqual(20);
    }
    const stacked = page.viewportSize().width < 600;
    const rowLayout = await shared.locator('.order-workspace:visible [data-item-row="0"]').evaluate(row => {
      const box = element => element.getBoundingClientRect();
      return {
        row: box(row), name: box(row.querySelector('.item-description')), qty: box(row.querySelector('.pack-qty')),
        svg: box(row.querySelector('.item-barcode svg')), enlarge: box(row.querySelector('.scan-enlarge')),
        overflow: row.scrollWidth > row.clientWidth + 1,
      };
    });
    expect(rowLayout.overflow).toBe(false);
    if (stacked) {
      expect(rowLayout.svg.top).toBeGreaterThanOrEqual(rowLayout.name.bottom - 1);
    } else {
      // Barcode steht neben dem Artikelnamen in derselben Zeile, nicht in einer eigenen.
      expect(rowLayout.svg.left).toBeGreaterThanOrEqual(rowLayout.name.right - 1);
      expect(rowLayout.svg.top).toBeLessThan(rowLayout.qty.bottom);
      expect(rowLayout.svg.bottom).toBeGreaterThan(rowLayout.qty.top);
      expect(Math.max(rowLayout.enlarge.bottom, rowLayout.svg.bottom) - Math.min(rowLayout.name.top, rowLayout.svg.top)).toBeLessThanOrEqual(rowLayout.svg.height + 40);
      expect(rowLayout.enlarge.top).toBeGreaterThanOrEqual(rowLayout.name.bottom - 1);
      expect(rowLayout.enlarge.height).toBeGreaterThanOrEqual(32);
    }
    await page.screenshot({ path: testInfo.outputPath('packliste-barcode.png') });
    await shared.getByRole('button', { name: 'Kundenbarcode vergrößern' }).click();
    await expect(shared.locator('dialog.scan-dialog svg')).toHaveAttribute('data-schapfl-code', '00012345');
    await shared.locator('dialog.scan-dialog').getByRole('button', { name: 'Schließen' }).click();
    await shared.getByRole('button', { name: 'Artikelbarcode vergrößern' }).first().click();
    await expect(shared.locator('dialog.scan-dialog svg')).toHaveAttribute('data-article-code', '254711');
    await shared.locator('dialog.scan-dialog').getByRole('button', { name: 'Schließen' }).click();
    await expect(shared.locator('[data-barcode-index="2"]')).toBeHidden();
    // Isolate printing from the existing change-triggered draft autosave.
    await shared.locator('[data-qty-index="0"]:visible').evaluate(el => { el.value = '3'; });
    await shared.locator('[data-qty-index="1"]:visible').evaluate(el => { el.value = '599'; });
    const popupPromise = page.waitForEvent('popup');
    await shared.getByRole('button', { name: 'Beipackzettel', exact: true }).click();
    const popup = await popupPromise;
    await expect(popup.locator('.position-barcode svg[data-supplier-code]')).toHaveCount(4);
    await expect(popup.locator('.position-barcode svg').nth(0)).toHaveAttribute('data-supplier-code', 'EDEKA-999999');
    await expect(popup.locator('.position-barcode svg').nth(1)).toHaveAttribute('data-supplier-code', 'EDEKA-888888');
    await expect(popup.locator('.position-barcode svg').nth(2)).toHaveAttribute('data-supplier-code', '76');
    await expect(popup.locator('.position-barcode svg').nth(3)).toHaveAttribute('data-supplier-code', '508');
    await expect(popup.locator('[data-schapfl-code]')).toHaveCount(1);
    await expect(popup.locator('.barcode-box').first()).toContainText('00012345');
    await expect(popup.locator('tbody')).toContainText('599 g');
    await expect(popup.locator('tbody')).toContainText('EDEKA-999999');
    await expect(popup.locator('tbody')).toContainText('Lieferantennummer: EDEKA-888888');
    await expect(popup.locator('tr.notpacked .position-barcode')).toHaveCount(0);
    await expect(popup.locator('.total')).toHaveText('Gesamtbetrag: 19,59 €');
    await expect(popup.getByRole('button', { name: 'Beipackzettel drucken' })).toBeEnabled();
    await expect(popup.locator('body')).toContainText('Lieferantennummer als Code128 – Schapfl-Scanprüfung ausstehend');
    await expect(popup.locator('.footer')).toContainText('keine Rechnung oder SEPA-Vorabinformation');
    await expect(popup.locator('img')).toHaveCount(0);
    await popup.close();
    await expect(shared.locator('[data-qty-index="1"]:visible')).toHaveValue('599');
    expect(writes).toEqual([]);
    expect(externalBarcodeRequests).toEqual([]);
    expect(order.status).toBe(1);
    expect(order.pack_data.items[1].gepackt_menge).toBe(1000);
  });

  test('TC-BF-22: fehlende Zuordnung, fehlende Packmenge und gebrochene Stückzahl sperren den Ausdruck sichtbar', async ({ page }) => {
    const writes = [];
    const order = {
      id: 'supplier-errors', status: 1, bestellnummer: 'DL-SUPPLIER-ERROR', kunde_name: 'Fehler Fixture',
      abholdatum: today(), bestelldatum: new Date().toISOString(), gesamtsumme: 25,
      positionen: [
        { artikelnummer: '', strichcode: '4006381333931', bezeichnung: 'Ohne Lieferantennummer', menge: 2, einheit: 'Stk', einzelpreis: 5 },
        { artikelnummer: 'Gewicht', strichcode: '284711', bezeichnung: 'Ohne Packmenge', menge: 1, einheit: 'kg', gewichtsware: true, einzelpreis: 10 },
        { artikelnummer: 'P-3', strichcode: '254711', bezeichnung: 'Gebrochene Stückzahl', menge: 2, einheit: 'Stk', einzelpreis: 2.5 },
      ],
      pack_data: { items: [
        { artikelnummer: '4006381333931', gepackt: true, gepackt_menge: 2, gepackt_menge_einheit: 'Stk' },
        { artikelnummer: 'Gewicht', gepackt: true, gepackt_menge_einheit: 'g' },
        { artikelnummer: 'P-3', gepackt: true, gepackt_menge: 2, gepackt_menge_einheit: 'Stk' },
      ] },
    };
    await page.route('**/api/**', async route => {
      const url = route.request().url();
      if (url.includes('/api/hours')) return route.fallback();
      if (route.request().method() !== 'GET') writes.push(url);
      let body = { success: true, data: [], orders: [] };
      if (url.includes('/api/cms-config')) body = { success: true, data: { feature_flags: { kiosk_shop: true, kiosk_mittag: true } } };
      if (url.includes('/api/shop-order') || url.includes('/api/shop-admin')) body = url.includes('action=order&') ? { success: true, order } : { success: true, orders: [order] };
      if (url.includes('/api/shop-notify')) body = { success: true, outbox: [] };
      await route.fulfill({ json: body });
    });
    await page.goto(KIOSK_URL);
    await page.evaluate(() => window.K.switchTab('abhol'));
    const shared = page.frameLocator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]');
    await shared.locator('[data-id="supplier-errors"]').click();
    await expect(shared.locator('.order-customer-barcode-error')).toContainText('Schapfl-Kundennummer fehlt.');
    await shared.locator('[data-qty-index="1"]:visible').evaluate(el => el.remove());
    await shared.locator('[data-qty-index="2"]:visible').evaluate(el => { el.value = '1.5'; });
    const popupPromise = page.waitForEvent('popup');
    await shared.getByRole('button', { name: 'Beipackzettel', exact: true }).click();
    const popup = await popupPromise;
    await expect(popup.locator('[data-schapfl-code]')).toHaveCount(0);
    await expect(popup.locator('.position-barcode svg[data-supplier-code]')).toHaveCount(2);
    await expect(popup.locator('tbody')).toContainText('Die Lieferantennummer fehlt oder ist ungültig.');
    await expect(popup.locator('tbody')).toContainText('Packmenge fehlt oder ist ungültig');
    await expect(popup.locator('tbody')).toContainText('Die gepackte Stückzahl muss ganzzahlig sein');
    await expect(popup.locator('.total')).toContainText('nicht berechenbar');
    await expect(popup.getByRole('alert')).toContainText('Nicht druckfertig');
    await expect(popup.getByRole('button', { name: 'Beipackzettel drucken' })).toBeDisabled();
    await popup.close();
    expect(writes).toEqual([]);
    expect(order.status).toBe(1);
  });

  test('Packabschluss nutzt die gespeicherte Outbox statt einer zweiten Browsernachricht', async ({ page }) => {
    const events = [], notifications = [];
    const savedPositions = [{ artikelnummer: 'A-1', bezeichnung: 'Testbrot', menge: 1, einzelpreis: 3.15, positionspreis: 3.15 }];
    const order = {
      id: 'order-partial', status: 1, bestellnummer: 'DL-PARTIAL-1', kunde_name: 'Testkunde',
      kunde_email: 'test@example.invalid', abholdatum: today(), bestelldatum: new Date().toISOString(),
      gesamtsumme: 6, positionen: [{ artikelnummer: 'A-1', strichcode: '1001', bezeichnung: 'Testbrot', menge: 2, einzelpreis: 3, einheit: 'Stk' }],
      pack_data: { items: [{ artikelnummer: 'A-1', gepackt: true, gepackt_menge: 1 }] },
    };
    await page.route('https://bwipjs-api.metafloor.com/**', (route) => route.abort());
    await page.route('**/api/**', async (route) => {
      const request = route.request(), url = request.url();
      let body = { success: true, data: [], orders: [] };
      if (url.includes('/api/hours')) return route.fallback();
      if (url.includes('/api/cms-config')) body = { success: true, data: { feature_flags: { kiosk_shop: true, kiosk_mittag: true } } };
      if (url.includes('/api/shop-order') || url.includes('/api/shop-admin')) {
        if (request.method() === 'PATCH') {
          events.push('save');
          expect(request.postDataJSON()).toMatchObject({ status: 6, pack_json: { items: [{ teilmenge: true }] } });
          expect(request.postDataJSON()).not.toHaveProperty('schapfl_erfasst_bestaetigt');
          body = { success: true, positionen: savedPositions, gesamtsumme: 3.15, notification: { status: 'accepted', persisted: true } };
          Object.assign(order, { status: 6, positionen: savedPositions, gesamtsumme: 3.15,
            pack_data: { ...order.pack_data, finalisiert: true, paketiert_um: '2026-12-24T18:30:00+00:00' } });
        } else body = url.includes('mode=pack') || url.includes('action=order&') ? { success: true, order } : { success: true, orders: [order] };
      }
      if (url.includes('/api/shop-notify')) {
        if(request.method()==='POST'){
          events.push('notify');
          notifications.push(request.postDataJSON());
          body = { success: true, email_sent: true };
        }else body={success:true,outbox:[]};
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });
    await page.goto(KIOSK_URL);
    await page.evaluate(() => window.K.switchTab('abhol'));
    const shared = page.frameLocator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]');
    await shared.locator('.order[data-id="order-partial"]').click();
    await expect(shared.locator('[data-pack-index="0"]:visible')).toBeChecked();
    await expect(shared.locator('[data-qty-index="0"]:visible')).toHaveValue('1');
    await shared.getByLabel('Liefergrund Testbrot', { exact: true }).fill('Nur ein Brot verfügbar');
    await shared.locator('#finish-pack:visible').click();
    expect(events).toEqual([]);
    await shared.getByRole('button',{name:'Als paketiert speichern'}).click();
    await expect.poll(() => events.length).toBe(1);
    expect(events).toEqual(['save']);
    expect(notifications).toEqual([]);
    await expect(shared.locator('.order-workspace:visible')).toHaveCount(0);
    await shared.locator('.order[data-id="order-partial"]').click();
    await expect(shared.locator('.schapfl-entry-proof')).toHaveCount(0);
    await expect(shared.locator('[data-status="5"]:visible')).toHaveText('Fakturierung bestätigen');
    await page.reload();
    await page.evaluate(() => window.K.switchTab('abhol'));
    await shared.locator('.order[data-id="order-partial"]').click();
    await expect(shared.locator('[data-status="5"]:visible')).toHaveText('Fakturierung bestätigen');
    await expect(shared.locator('[data-status="2"]:visible')).toHaveCount(0);
    expect(events).toEqual(['save']);
  });

  test('Fakturiert bietet Abholbereit als nächsten Schritt an', async ({ page }) => {
    const statuses=[],browserNotifications=[];
    let recovered=false;
    const order = {
      id: 'test-invoiced',
      bestellnummer: 'DL-TEST-1',
      kunde_name: 'Testkunde',
      kunde_email: 'test@example.invalid',
      status: 5,
      status_text: 'Fakturiert',
      bestelldatum: new Date().toISOString(),
      abholdatum: today(),
      abhol_zeitslot: { period: 'vm', von: '08:00', bis: '12:00' },
      gesamtsumme: 3,
      positionen: [{
        artikelnummer: 'A-1',
        strichcode: '1001',
        bezeichnung: 'Testbrot',
        menge: 1,
        einheit: 'Stk',
        einzelpreis: 3,
        positionspreis: 3,
      }],
      pack_data: { items: [{ artikelnummer: 'A-1', strichcode: '1001', gepackt: true }] },
    };

    await page.route('**/api/**', async route => {
      const url = route.request().url();
      let body = { success: true, orders: [], data: [] };
      if (url.includes('/api/hours')) return route.fallback();
      if (url.includes('/api/cms-config')) {
        body = { success: true, data: { feature_flags: { kiosk_shop: true, kiosk_mittag: true } } };
      } else if (url.includes('/api/shop-order') || url.includes('/api/shop-admin')) {
        if(route.request().method()==='PATCH'){
          order.status=route.request().postDataJSON().status;statuses.push(order.status);
          body={success:true,...(order.status===2?{notification:{status:'unavailable',persisted:null}}:{})};
        }else body = url.includes('action=order&') ? { success: true, order } : { success: true, orders: [order] };
      }else if(url.includes('/api/shop-notify')){
        if(route.request().method()==='POST'){browserNotifications.push(route.request().postDataJSON());recovered=true;}
        body={success:true,outbox:recovered?[{id:'recovered-ready',type:'ready',channels:{email:{status:'accepted',attempts:1},push:{status:'skipped',attempts:1}},retryable:false}]:[]};
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });

    await page.goto(KIOSK_URL);
    await page.evaluate(() => window.K.switchTab('abhol'));
    await expect(page.locator('#panel-abhol')).toHaveClass(/active/);
    const shared = page.frameLocator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]');
    const card = shared.locator('.order[data-id="test-invoiced"]');
    await expect(card).toContainText('Fakturiert');
    await card.click();
    await expect(shared.locator('[data-status="2"]:visible')).toBeVisible();
    await shared.locator('[data-status="2"]:visible').click();
    await expect(shared.locator('.order-workspace:visible')).toHaveCount(0);
    await expect(card).toContainText('Abholbereit');
    await card.click();
    await expect(shared.locator('[data-status="3"]:visible')).toBeVisible();
    expect(browserNotifications).toEqual([]);
    await shared.locator('.order-workspace:visible summary').filter({ hasText: 'Benachrichtigungen' }).click();
    await shared.getByRole('button',{name:'Fehlenden Versandvorgang prüfen und anlegen'}).click();
    await expect(shared.getByRole('dialog')).toContainText('doppelte Nachricht');
    await shared.getByRole('button',{name:'Abbrechen',exact:true}).click();
    expect(browserNotifications).toEqual([]);
    await shared.getByRole('button',{name:'Fehlenden Versandvorgang prüfen und anlegen'}).click();
    await shared.getByRole('button',{name:'Bewusst anlegen und senden',exact:true}).click();
    await expect(shared.locator('.notification-outbox:visible')).toContainText('Vom Versanddienst angenommen');
    await shared.locator('[data-status="3"]:visible').click();
    await expect.poll(()=>statuses).toEqual([2,3]);
    expect(browserNotifications).toEqual([{bestellnummer:'DL-TEST-1',type:'ready'}]);
  });

  test('Elternaktualisierung erhält den Packentwurf und Fokus; der lokale Beleg enthält die echte Kundenkarte und aktuelle Grammmenge', async ({page})=>{
    let reads=0;
    const order={id:'print-order',status:1,bestellnummer:'DL-PRINT-1',kunde_name:'Fixture 1',
      schapfl_kundennummer:'00012345',abholdatum:today(),bestelldatum:new Date().toISOString(),gesamtsumme:20,
      positionen:[{artikelnummer:'A-1',strichcode:'0401234567890',bezeichnung:'Testgewicht',menge:2,einheit:'kg',einzelpreis:10,gewichtsware:true}],
      pack_data:{items:[{artikelnummer:'A-1',gepackt:true,gepackt_menge:1000,gepackt_menge_einheit:'g'}]}};
    await page.route('**/api/**',async route=>{
      const url=route.request().url();
      let body={success:true,data:[],orders:[]};
      if (url.includes('/api/hours')) return route.fallback();
      if(url.includes('/api/cms-config'))body={success:true,data:{feature_flags:{kiosk_shop:true,kiosk_mittag:true}}};
      if(url.includes('/api/shop-order')){reads++;order.kunde_name=`Fixture ${reads}`;body={success:true,orders:[order]};}
      if(url.includes('/api/shop-admin'))body={success:true,order};
      if(url.includes('/api/shop-notify'))body={success:true,outbox:[]};
      await route.fulfill({json:body});
    });
    await page.goto(KIOSK_URL);
    await page.evaluate(()=>window.K.switchTab('abhol'));
    const shared=page.frameLocator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]');
    await shared.getByLabel('Weitere Aktionen',{exact:true}).click();
    await shared.locator('#staff-groups').click();
    await shared.locator('.order[data-id="print-order"]').click();
    const frame=page.locator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]');
    await expect(frame).toHaveCSS('position','fixed');
    await expect(page.locator('.k-tab').first()).toBeVisible();
    const workHeight=await shared.locator('.order-workspace:visible .order-work').evaluate(el=>el.getBoundingClientRect().height);
    expect(workHeight/page.viewportSize().height).toBeGreaterThanOrEqual(0.5);
    await expect(shared.getByRole('button',{name:'Beipackzettel',exact:true})).toBeInViewport({ratio:1});
    const qty=shared.locator('[data-qty-index="0"]:visible');
    await qty.fill('750');
    await qty.focus();
    const next=reads+1;
    await page.evaluate(()=>window.K.switchTab('abhol'));
    await expect(shared.locator('.order[data-id="print-order"]')).toContainText(`Fixture ${next}`);
    await expect(qty).toHaveValue('750');
    await expect(qty).toBeFocused();
    await page.evaluate(()=>window.K.collapseAllShopCards());
    await expect(qty).not.toBeVisible();
    await page.evaluate(()=>window.K.expandAllShopCards());
    await expect(qty).toBeVisible();
    await expect(qty).toHaveValue('750');
    const group=shared.locator('[data-order-group]').first();
    await group.focus();
    await page.keyboard.press('Space');
    await expect(group).toHaveAttribute('aria-expanded','false');
    await expect(qty).not.toBeVisible();
    await page.keyboard.press('Space');
    await expect(qty).toBeVisible();
    const popupPromise=page.waitForEvent('popup');
    await shared.getByRole('button',{name:'Beipackzettel',exact:true}).click();
    const popup=await popupPromise;
    await expect(popup.locator('.barcode-box').first()).toContainText('00012345');
    await expect(popup.locator('tbody')).toContainText('750 g');
    await expect(popup.locator('tbody')).toContainText('0401234567890');
    await expect(popup.locator('tbody')).toContainText('A-1');
    await expect(popup.locator('.total')).toHaveText('Gesamtbetrag: 7,50 €');
    await expect(popup.locator('.footer')).toContainText('keine Rechnung oder SEPA-Vorabinformation');
    await expect(popup.locator('.footer')).not.toContainText('wird per SEPA-Lastschrift eingezogen');
    await expect(popup.locator('body')).toContainText('Lieferantennummer als Code128 – Schapfl-Scanprüfung ausstehend');
    await expect(popup.getByRole('button',{name:'Beipackzettel drucken'})).toBeEnabled();
    await expect(popup.locator('img')).toHaveCount(0);
    await popup.close();
    await shared.getByRole('button',{name:'Bestellauswahl',exact:true}).click();
    await expect(frame).toHaveCSS('position','static');
  });

  test('Persistierter unklarer Versand bleibt nach Reload sichtbar und verlangt bestätigten versionsgebundenen Neuversand', async ({ page },testInfo) => {
    const retries=[];
    const order={id:'persisted-order',status:5,bestellnummer:'DL-PERSIST-1',kunde_name:'Fixture',
      abholdatum:today(),bestelldatum:new Date().toISOString(),gesamtsumme:3,
      positionen:[{artikelnummer:'A-1',bezeichnung:'Testbrot',menge:1,einheit:'Stk',einzelpreis:3,positionspreis:3}],
      pack_data:{items:[{artikelnummer:'A-1',gepackt:true,gepackt_menge:1,gepackt_menge_einheit:'Stk'}]}};
    await page.route('**/api/**',async route=>{
      const request=route.request(),url=request.url();
      let body={success:true,data:[],orders:[]};
      if (url.includes('/api/hours')) return route.fallback();
      if(url.includes('/api/cms-config'))body={success:true,data:{feature_flags:{kiosk_shop:true,kiosk_mittag:true,orders:false}}};
      if(url.includes('/api/shop-order')||url.includes('/api/shop-admin'))body=url.includes('action=order&')?{success:true,order}:{success:true,orders:[order]};
      if(url.includes('/api/shop-notify')){
        if(request.method()==='POST'){retries.push(request.postDataJSON());body={success:true};}
        else body={success:true,outbox:[{id:'durable-outbox',type:'ready',version:'W/"9"',
          channels:{email:{status:retries.length?'accepted':'unknown',attempts:retries.length+1},push:{status:'accepted',attempts:1}},
          retryable:!retries.length,requires_unknown_confirmation:true}]};
      }
      await route.fulfill({json:body});
    });
    await page.goto(KIOSK_URL);
    await page.evaluate(()=>window.K.switchTab('abhol'));
    const shared=page.frameLocator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]');
    await shared.locator('.order[data-id="persisted-order"]').click();
    const outbox=shared.locator('.notification-outbox:visible');
    await expect(outbox).toContainText('Ausgang unbekannt');
    const sizes=await page.locator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]').evaluate(el=>({width:el.getBoundingClientRect().width,available:el.parentElement.getBoundingClientRect().width}));
    expect(sizes.width).toBeGreaterThanOrEqual(sizes.available-2);
    await page.reload();
    await page.evaluate(()=>window.K.switchTab('abhol'));
    await shared.locator('.order[data-id="persisted-order"]').click();
    await expect(outbox).toContainText('Push: Vom Versanddienst angenommen · Versuche: 1');
    for(const theme of ['light','dark']){
      await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
      await expect.poll(()=>shared.locator('html').getAttribute('data-theme')).toBe(theme);
      expect(await shared.locator('body').evaluate(el=>el.scrollWidth>window.innerWidth+1)).toBe(false);
      await page.screenshot({path:testInfo.outputPath(`gemeinsame-bestellungen-${theme}.png`)});
    }
    await outbox.getByRole('button',{name:'Fehlgeschlagenen Versand erneut versuchen'}).click();
    await expect(shared.getByRole('dialog')).toContainText('doppelte Nachricht');
    expect(retries).toHaveLength(0);
    await page.keyboard.press('Escape');
    await expect(shared.getByRole('dialog')).toHaveCount(0);
    await expect(outbox.getByRole('button',{name:'Fehlgeschlagenen Versand erneut versuchen'})).toBeFocused();
    expect(retries).toHaveLength(0);
    await outbox.getByRole('button',{name:'Fehlgeschlagenen Versand erneut versuchen'}).click();
    await shared.getByRole('button',{name:'Erneut senden',exact:true}).click();
    await expect(outbox).toContainText('E-Mail: Vom Versanddienst angenommen · Versuche: 2');
    expect(retries).toEqual([{action:'retry',id:'durable-outbox',version:'W/"9"',confirm_unknown:true}]);
    await expect(outbox.getByRole('button')).toHaveCount(0);
  });
});
