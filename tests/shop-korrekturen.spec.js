const { test, expect } = require('./_kiosk-angemeldet');
const calendar = require('../static-site/js/shop-calendar.js');
const filters = require('../static-site/js/shop-order-filters.js');
const BASE = process.env.TEST_URL || 'http://127.0.0.1:8099';
const hours = Array.from({ length: 7 }, (_, day) => ({
  name: 'Dorfladen', wochentag: 101000 + day, geschlossen: day === 6,
  vormittag_von: '06:30', vormittag_bis: '13:00',
  nachmittag_von: day === 5 ? '' : '14:00', nachmittag_bis: day === 5 ? '' : '19:00',
}));

test('TC-BF-29,30: echte Schichten, Ausnahmen und Tageswechsel @ohne-layout', () => {
  const now = new Date(2026, 11, 24, 10);
  const cal = { hours: calendar.parseHours(hours), offset: 1 };
  const orders = [
    { status: 0, abholdatum: '2026-12-24', abhol_zeitslot: { period: 'vm', von: '09:00', bis: '12:00' } },
    { status: 1, abholdatum: '2026-12-25', abhol_zeitslot: { period: 'nm' } },
    { status: 0, abholdatum: '2026-12-27', abhol_zeitslot: { period: 'vm' } },
    { status: 6, abholdatum: '2026-12-24' },
  ];
  expect(filters.counts(orders, now, cal).pack).toBe(1);
  expect(filters.shifts(orders, now, cal).find(s => s.day === '2026-12-25')).toMatchObject({ exception: true, current: false });
  expect(filters.shifts(orders, now, cal).find(s => s.day === '2026-12-27')).toMatchObject({ exception: true });
  expect(filters.shifts([], new Date(2026, 11, 27), cal).some(s => s.day === '2026-12-27')).toBe(false);
  expect(filters.shifts([], new Date(2026, 11, 19), cal).some(s => s.day === '2026-12-19' && s.period === 'nm')).toBe(false);
  expect(filters.counts(orders, new Date(2026, 11, 25, 0, 1), cal).pack).toBe(1);
  for (const date of ['2026-04-03', '2026-04-06', '2026-05-14', '2026-05-25', '2026-06-04', '2026-12-25']) expect(calendar.holiday(new Date(date + 'T12:00:00'))).toBe(true);
  expect(() => calendar.parseHours([])).toThrow('geladen');
  expect(() => calendar.parseHours([hours[0], hours[0]])).toThrow('eindeutig');
  expect(() => calendar.parseHours([{ ...hours[0], vormittag_bis: '' }])).toThrow('unvollständig');
  expect(() => calendar.parseHours([{ ...hours[0], wochentag: 'unbekannt' }])).toThrow('eindeutig');
});

test('TC-BF-34: Aufbacksummen erhalten Bestellmengen, Einheiten und unklare Altartikel @ohne-layout', () => {
  const make = (number, status, quantity, unit = 'Stk') => ({ bestellnummer: number, status, abholdatum: '2026-12-24',
    abhol_zeitslot: { period: 'vm' }, positionen: [{ artikelnummer: '4711', strichcode: '80001', bezeichnung: 'Brot', menge: quantity, einheit: unit }] });
  const orders = [make('A', 0, 2), make('B', 1, 3), make('C', 6, 99), make('D', 1, 0.5, 'kg')];
  orders[1].pack_data = { items: [{ gepackt_menge: 1 }] };
  const catalog = [{ artikelnummer: '4711', strichcode: '80001', warengruppe: 'Backwaren' }];
  const result = filters.bakery(orders, '2026-12-24', 'vm', catalog);
  expect(result.rows).toEqual([
    { code: '4711', name: 'Brot', quantity: 5, unit: 'Stk', orders: ['A', 'B'] },
    { code: '4711', name: 'Brot', quantity: 0.5, unit: 'kg', orders: ['D'] },
  ]);
  expect(result.unclear).toEqual([]);
  expect(filters.bakery(orders, '2026-12-24', 'vm', []).unclear).toHaveLength(3);
  expect(filters.bakery(orders, '2026-12-24', 'nm', catalog).rows).toHaveLength(0);
});

test('TC-BF-28,34: Aufbackliste öffnet schreibfrei als Popup und druckt die Schicht', async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date(2026, 11, 24, 10));
  const writes = [], errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const make = (id, status, quantity, day = '24', period = 'vm') => ({
    id, status, bestellnummer: 'DL-' + id, kunde_name: 'Fixture ' + id, kunde_email: 'fixture@example.invalid',
    abholdatum: '2026-12-' + day, bestelldatum: '2026-12-20', gesamtsumme: 3, abhol_zeitslot: { period, von: '09:00', bis: '12:00' },
    positionen: [{ artikelnummer: '4711', strichcode: '80001', bezeichnung: 'Testbrot', menge: quantity, einheit: 'Stk', einzelpreis: 2 }],
  });
  const orders = [make('A', 0, 2), make('B', 1, 3), make('C', 6, 99), make('D', 0, 7, '25')];
  orders[0].positionen.push(...Array.from({ length: 12 }, (_, index) => ({
    artikelnummer: '900' + index, strichcode: '900' + index, bezeichnung: 'Weitere Backware ' + index,
    warengruppe: 'Backwaren', menge: 1, einheit: 'Stk', einzelpreis: 2,
  })));
  await page.route('**/api/**', async route => {
    const request = route.request(), url = new URL(request.url());
    if (request.method() !== 'GET') writes.push(url.href);
    let data = { success: true, data: [] };
    if (url.pathname === '/api/hours') data.data = hours;
    if (url.pathname === '/api/cms-config') data.data = { feature_flags: { kiosk_shop: true, kiosk_mittag: true, dark_mode: true } };
    if (url.pathname === '/api/shop-order') data = { success: true, orders };
    if (url.pathname === '/api/shop-admin') {
      data = { success: true, orders };
      if (url.searchParams.get('action') === 'order') data = { success: true, order: orders.find(o => o.id === url.searchParams.get('id')) };
      if (url.searchParams.get('action') === 'bakery-catalog') data = { success: true, articles: [{ artikelnummer: '4711', strichcode: '80001', warengruppe: 'Backwaren' }] };
    }
    if (url.pathname === '/api/shop-notify') data = { success: true, outbox: [] };
    await route.fulfill({ json: data });
  });
  await page.goto(BASE + '/kiosk.html');
  await page.evaluate(() => window.K.switchTab('abhol'));
  const shared = page.frameLocator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]');
  await expect(shared.locator('#staff-root-badges')).toContainText('2 zu packen');
  await shared.locator('[data-id="A"]').click();
  await expect(shared.getByRole('button', { name: 'Bestellung annehmen', exact: true })).toBeVisible();
  await expect(shared.locator('.order-pickup-date')).toContainText('Donnerstag');
  await shared.getByRole('button', { name: 'Bestellung annehmen', exact: true }).click();
  await expect(shared.getByRole('dialog', { name: 'Bestellung annehmen', exact: true })).toContainText('gewählten Kanäle');
  expect(writes).toEqual([]);
  await shared.getByRole('button', { name: 'Abbrechen', exact: true }).click();
  await shared.getByRole('button', { name: 'Bestellauswahl', exact: true }).click();
  await shared.getByLabel('Weitere Aktionen', { exact: true }).click();
  await shared.locator('#staff-bakery').click();
  const dialog = shared.locator('dialog.bakery-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.locator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]')).toHaveCSS('position', 'fixed');
  await expect(dialog.locator('tbody')).toContainText('5 Stk');
  await expect(dialog.locator('tbody')).toContainText('DL-A, DL-B');
  await expect(dialog.locator('tbody')).not.toContainText('DL-C');
  const size = await dialog.boundingBox();
  expect(size.width).toBeLessThanOrEqual(page.viewportSize().width);
  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: theme });
    await expect(shared.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(dialog.getByLabel('Abholschicht')).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole('button', { name: 'Aufbackliste drucken' })).toBeInViewport({ ratio: 1 });
    const work = await dialog.locator('.bakery-content').boundingBox();
    expect(work.height / page.viewportSize().height).toBeGreaterThanOrEqual(0.5);
    for (const button of await dialog.getByRole('button').all()) expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: testInfo.outputPath(`aufbackliste-${theme}.png`) });
  }
  const popupPromise = page.waitForEvent('popup');
  await dialog.getByRole('button', { name: 'Aufbackliste drucken' }).click();
  const popup = await popupPromise;
  await expect(popup.locator('tbody')).toContainText('5 Stk');
  await expect(popup.locator('body')).not.toContainText('DL-D');
  await popup.close();
  await dialog.getByLabel('Abholschicht').selectOption('2026-12-25_vm');
  await expect(dialog.locator('tbody')).toContainText('7 Stk');
  await expect(dialog.locator('h3')).toContainText('Ausnahme');
  await dialog.getByRole('button', { name: 'Schließen' }).click();
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});
