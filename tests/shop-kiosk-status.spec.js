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

  test('Packabschluss meldet Teilmengen erst nach dem Speichern mit den Serverwerten', async ({ page }) => {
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
      if (url.includes('/api/cms-config')) body = { success: true, data: { feature_flags: { kiosk_shop: true, kiosk_mittag: true } } };
      if (url.includes('/api/shop-order')) {
        if (request.method() === 'PATCH') {
          events.push('save');
          expect(request.postDataJSON()).toMatchObject({ status: 5, pack_json: { items: [{ teilmenge: true }] } });
          body = { success: true, positionen: savedPositions, gesamtsumme: 3.15 };
          Object.assign(order, { status: 5, positionen: savedPositions, gesamtsumme: 3.15 });
        } else body = url.includes('mode=pack') ? { success: true, order } : { success: true, orders: [order] };
      }
      if (url.includes('/api/shop-notify')) {
        events.push('notify');
        notifications.push(request.postDataJSON());
        body = { success: true, email_sent: true };
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });
    await page.goto(KIOSK_URL);
    await page.evaluate(() => window.K.switchTab('abhol'));
    await expect(page.locator('#soc-order-partial')).toBeAttached();
    await page.evaluate(() => window.K.openPackModal('order-partial'));
    await expect(page.locator('[data-pk-idx="0"]')).toBeChecked();
    await expect(page.locator('[data-pk-qty="0"]')).toHaveValue('1');
    await page.locator('#pk-finish-btn').click();
    await expect(page.locator('#dl-confirm-ok')).toHaveText('Ja, Lieferschein fakturiert');
    await page.locator('#dl-confirm-ok').click();
    await expect.poll(() => notifications.length).toBe(1);
    expect(events).toEqual(['save', 'notify']);
    expect(notifications[0]).toMatchObject({
      bestellnummer: 'DL-PARTIAL-1', type: 'missing_items', missing_items: ['Testbrot (Teilmenge)'],
      positionen: savedPositions, gesamtsumme: 3.15,
    });
  });

  test('Fakturiert bietet Abholbereit als nächsten Schritt an', async ({ page }) => {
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
      if (url.includes('/api/cms-config')) {
        body = { success: true, data: { feature_flags: { kiosk_shop: true, kiosk_mittag: true } } };
      } else if (url.includes('/api/shop-order')) {
        body = { success: true, orders: [order] };
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });

    await page.goto(KIOSK_URL);
    await page.waitForTimeout(1000);
    await page.evaluate(() => window.K.switchTab('abhol'));
    await expect(page.locator('#panel-abhol')).toHaveClass(/active/);
    const card = page.locator('#soc-test-invoiced');
    await expect(card).toContainText('Fakturiert');
    await page.locator('#abhol-orders .k-slot-header').click();
    await card.locator('.k-order-hdr').click();
    await expect(card.locator('button[title="Abholbereit setzen"]')).toBeVisible();
  });
});
