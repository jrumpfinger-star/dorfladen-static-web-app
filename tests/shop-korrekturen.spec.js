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
  await page.route('**/js/env-banner.js*', async route => {
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    const source = await response.text();
    expect(source).toContain('var h=location.hostname;');
    await route.fulfill({ response, body: source.replace('var h=location.hostname;', 'var h="proud-dune-fixture";') });
  });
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
  await expect(page.locator('#env-banner')).toBeVisible();
  await page.evaluate(() => window.K.switchTab('abhol'));
  const shared = page.frameLocator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]');
  await expect(shared.locator('#staff-root-badges')).toContainText('2 zu packen');
  const bakeryButton = shared.getByRole('button', { name: 'Aufbackliste', exact: true });
  await expect(bakeryButton).toBeInViewport({ ratio: 1 });
  await expect(shared.locator('.staff-header #staff-bakery')).toBeVisible();
  expect((await bakeryButton.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await expect(shared.locator('.staff-menu')).not.toHaveAttribute('open', '');
  for (const name of ['Abholscan', 'Aktualisieren']) {
    const control = shared.getByRole('button', { name, exact: true });
    await expect(control).toBeInViewport({ ratio: 1 });
    expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  const listHeight = await shared.locator('#orders').evaluate(el => el.getBoundingClientRect().height);
  expect(listHeight / page.viewportSize().height).toBeGreaterThanOrEqual(0.5);
  expect(await shared.locator('body').evaluate(el => el.scrollWidth <= window.innerWidth)).toBe(true);
  if (page.viewportSize().width <= 640) {
    const viewport = page.viewportSize();
    await shared.getByRole('textbox', { name: 'Name oder Bestellnummer suchen' }).fill('Fixture');
    await expect(shared.locator('.search-line #scan-btn')).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(shared.locator('.header-actions #scan-btn')).toBeVisible();
    await page.setViewportSize(viewport);
    await expect(shared.locator('.search-line #scan-btn')).toBeVisible();
    await expect(shared.getByRole('textbox', { name: 'Name oder Bestellnummer suchen' })).toHaveValue('Fixture');
    expect(await shared.locator('#orders').evaluate(el => el.getBoundingClientRect().height) / viewport.height).toBeGreaterThanOrEqual(0.5);
  }
  await page.screenshot({ path: testInfo.outputPath('bestellauswahl.png') });
  await shared.locator('[data-id="A"]').click();
  await expect(shared.getByRole('button', { name: 'Bestellung annehmen', exact: true })).toBeVisible();
  await expect(shared.locator('.order-pickup-date')).toContainText('Donnerstag');
  await shared.getByRole('button', { name: 'Bestellung annehmen', exact: true }).click();
  await expect(shared.getByRole('dialog', { name: 'Bestellung annehmen', exact: true })).toContainText('gewählten Kanäle');
  expect(writes).toEqual([]);
  await shared.getByRole('button', { name: 'Abbrechen', exact: true }).click();
  await shared.getByRole('button', { name: 'Bestellauswahl', exact: true }).click();
  await bakeryButton.click();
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

test('TC-BF-36,38: Liefergründe, Gewichtsschwelle und kombinierte Fakturierung', async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date(2026, 11, 24, 10));
  const patches = [], browserMessages = [], errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const order = {
    id: 'reason-fixture', status: 1, bestellnummer: 'DL-REASON-1', kunde_name: 'Fixture',
    kunde_email: 'fixture@example.invalid', abholdatum: '2026-12-24',
    abhol_zeitslot: { period: 'vm', von: '09:00', bis: '12:00' },
    gesamtsumme: 15, schapfl_kundennummer: '10254',
    positionen: [
      { artikelnummer: '1', strichcode: '1001', bezeichnung: 'Gewichtsartikel', menge: 0.5, einheit: 'kg', einzelpreis: 20 },
      { artikelnummer: '2', strichcode: '1002', bezeichnung: 'Stückartikel', menge: 5, einheit: 'Stk', einzelpreis: 1 },
    ],
    pack_data: { items: [
      { artikelnummer: '1', gepackt: true, gepackt_menge: 500 },
      { artikelnummer: '2', gepackt: true, gepackt_menge: 5 },
    ] },
  };
  await page.route('**/api/**', async route => {
    const request = route.request(), url = new URL(request.url());
    let data = { success: true, data: [] };
    if (url.pathname === '/api/hours') data.data = hours;
    if (url.pathname === '/api/cms-config') data.data = { feature_flags: { kiosk_shop: true, kiosk_mittag: true, dark_mode: true } };
    if (url.pathname === '/api/shop-order' || url.pathname === '/api/shop-admin') {
      data = { success: true, orders: [order] };
      if (url.searchParams.get('action') === 'order') data = { success: true, order };
      if (request.method() === 'PATCH') {
        const body = request.postDataJSON();
        patches.push(body);
        if (body.pack_json) order.pack_data = body.pack_json;
        if (body.status === 6) {
          order.status = 6;
          order.positionen = [{ ...order.positionen[0], menge: 0.55, positionspreis: 11 }];
          order.gesamtsumme = 11;
          order.pack_data.finalisiert = true;
        }
        if (body.status === 5) {
          expect(body).toMatchObject({ schapfl_erfasst_bestaetigt: true, abholbereit_nach_fakturierung: true });
          order.status = 2;
          Object.assign(order.pack_data, { schapfl_erfasst_bestaetigt: true, fakturiert_um: '2026-12-24T10:00:00Z', schapfl_erfasst_bestaetigt_um: '2026-12-24T10:00:00Z' });
        }
        data = { success: true, updated: { dl_status: order.status }, notification: { status: 'accepted', persisted: true } };
      }
    }
    if (url.pathname === '/api/shop-notify') {
      if (request.method() === 'POST') browserMessages.push(request.postDataJSON());
      data = { success: true, outbox: order.status === 2 ? [{
        id: 'ready-fixture', type: 'ready', channels: { email: { status: 'accepted', attempts: 1 }, push: { status: 'skipped', attempts: 0 } },
      }] : [] };
    }
    await route.fulfill({ json: data });
  });
  const open = async () => {
    await page.goto(BASE + '/kiosk.html');
    await page.evaluate(() => window.K.switchTab('abhol'));
    const shared = page.frameLocator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]');
    await shared.locator('[data-id="reason-fixture"]').click();
    return shared;
  };
  let shared = await open();
  const weight = shared.getByLabel('Gepackte Menge Gewichtsartikel in g', { exact: true });
  const reason = shared.getByLabel('Liefergrund Gewichtsartikel', { exact: true });
  for (const [ordered, amounts] of [
    [0.5, [[451, false], [450, true], [549, false], [550, true]]],
    [1.001, [[900.9, true], [1101.1, true]]],
    [0.4999, [[449.91, true], [449.911, false], [549.89, true], [549.889, false]]],
  ]) {
    order.positionen[0].menge = ordered;
    shared = await open();
    for (const [grams, required] of amounts) {
      await weight.fill(String(grams));
      await weight.press('Tab');
      if (required) {
        await expect(reason).toBeVisible();
        await expect(reason).toHaveAttribute('required', '');
      } else await expect(reason).toBeHidden();
    }
  }
  order.positionen[0].menge = 0.5;
  shared = await open();
  await weight.fill('550');
  await weight.press('Tab');
  await shared.getByLabel('Gepackte Menge Stückartikel in Stk', { exact: true }).fill('4');
  await shared.getByLabel('Gepackte Menge Stückartikel in Stk', { exact: true }).press('Tab');
  await expect(shared.getByLabel('Liefergrund Stückartikel', { exact: true })).toHaveAttribute('required', '');
  await shared.getByLabel('Stückartikel gepackt', { exact: true }).uncheck();
  await shared.getByRole('button', { name: 'Packen abschließen – Paketiert', exact: true }).click();
  expect(patches.some(body => body.status === 6)).toBe(false);
  await reason.fill('Zuschnitt');
  await shared.getByLabel('Liefergrund Stückartikel', { exact: true }).fill('Lieferung ausgeblieben');
  await expect.poll(() => patches.some(body => body.status === 1 && body.pack_json.items[1].liefergrund === 'Lieferung ausgeblieben')).toBe(true);
  shared = await open();
  await expect(shared.getByLabel('Liefergrund Gewichtsartikel', { exact: true })).toHaveValue('Zuschnitt');
  await expect(shared.getByLabel('Liefergrund Stückartikel', { exact: true })).toHaveValue('Lieferung ausgeblieben');
  await expect(shared.getByLabel('Gepackte Menge Gewichtsartikel in g', { exact: true })).toHaveValue('550');
  await page.screenshot({ path: testInfo.outputPath('liefergruende.png') });
  await shared.getByRole('button', { name: 'Packen abschließen – Paketiert', exact: true }).click();
  await shared.getByRole('button', { name: 'Als paketiert speichern', exact: true }).click();
  await expect(shared.locator('.order-workspace:visible')).toHaveCount(0);
  shared = await open();
  await expect(shared.getByRole('button', { name: 'Fakturierung bestätigen', exact: true })).toBeVisible();
  await shared.getByRole('button', { name: 'Fakturierung bestätigen', exact: true }).click();
  await expect(shared.getByRole('dialog')).toContainText('abholbereit');
  await shared.getByRole('button', { name: 'Abbrechen', exact: true }).click();
  expect(patches.some(body => body.status === 5)).toBe(false);
  await shared.getByRole('button', { name: 'Fakturierung bestätigen', exact: true }).click();
  await shared.getByRole('button', { name: 'Ja, in Schapfl erfasst', exact: true }).click();
  await expect(shared.locator('.order-workspace:visible')).toHaveCount(0);
  shared = await open();
  await expect(shared.getByRole('button', { name: 'Abgeholt', exact: true })).toBeVisible();
  await expect(shared.getByText('1 Versandvorgang', { exact: true })).toBeVisible();
  await shared.getByText('Verlauf & Schapfl', { exact: true }).click();
  await expect(shared.locator('.schapfl-entry-proof')).toBeVisible();
  expect(patches.filter(body => body.status === 6)).toHaveLength(1);
  expect(patches.filter(body => body.status === 5)).toHaveLength(1);
  expect(browserMessages).toEqual([]);
  expect(errors).toEqual([]);
});

test('TC-BF-40: fünf kompakte Shop-Mails bleiben ohne Icons lesbar', async ({ page }, testInfo) => {
  const script = `
import importlib.util, json, sys
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path.cwd().joinpath("api")))
spec = importlib.util.spec_from_file_location("mail_preview", Path.cwd().joinpath("api", "shop-notify", "__init__.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
body = {"bestellnummer":"DL-TEST-42","kunde_name":"Fixture","abholdatum":"2026-12-28",
"abhol_zeitslot":{"period":"nm","von":"17:30","bis":"19:00"},"zahlungsart":"Lastschrift",
"iban_masked":"DE**1234","storno_grund":"Lieferung ausgeblieben","delivery_changes":["Baguette: bestellt 5 Stk → geliefert 3 Stk; Grund: Nur drei Stück verfügbar"],
"positionen":[{"bezeichnung":"Baguette","menge":3,"einheit":"Stk","positionspreis":10.5}],"gesamtsumme":10.5}
with patch.object(module, "get_contact_info", return_value={**module.CONTACT_DEFAULTS, "logo_url":"https://fixture.invalid/logo.png"}):
 print(json.dumps({kind:module.build_shop_email_html(module._render_notification({**body,"type":kind})) for kind in ("confirmation","accepted","missing_items","ready","cancelled")}))
`;
  const messages = JSON.parse(require('child_process').execFileSync('python', ['-c', script], { encoding: 'utf8' }));
  await page.route('**/*', route => route.abort());
  for (const [type, html] of Object.entries(messages)) {
    await page.setContent(html);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('body')).toContainText('DL-TEST-42');
    await expect(page.getByRole('link', { name: 'Zum Dorfladen-Shop', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
    if (type === 'confirmation') {
      await expect(page.locator('body')).toContainText('DE**1234');
      await expect(page.locator('body')).toContainText('Verderbliche Ware');
    }
    if (type === 'missing_items' || type === 'cancelled') {
      await expect(page.locator('body')).toContainText(type === 'cancelled' ? 'Lieferung ausgeblieben' : 'Nur drei Stück verfügbar');
      await page.screenshot({ path: testInfo.outputPath(`shop-mail-${type}.png`) });
    }
  }
});
