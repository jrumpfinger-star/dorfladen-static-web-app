// @layout
const { test, expect } = require('@playwright/test');
const cmsAngemeldet = require('./_cms-angemeldet');

const BASE = process.env.TEST_URL || 'https://kind-pebble-072605b03-15.westeurope.7.azurestaticapps.net';
const CMS_URL = /localhost|127\.0\.0\.1/.test(BASE) ? `${BASE}/cms.html` : `${BASE}/cms`;

test.describe('CMS Shop-Statusfolge', () => {
  test.use({ serviceWorkers: 'block' });

  test('Fakturiert bietet Abholbereit als nächsten Schritt an', async ({ page }) => {
    await cmsAngemeldet(page);
    await page.route('**/api/**', async route => {
      const url = route.request().url();
      let body = { success: true, data: [], orders: [] };
      if (url.includes('/api/cms-auth')) {
        body = { authenticated: route.request().headers()['x-cms-auth'] === 'test-cms-session' };
      } else if (url.includes('/api/cms-config')) {
        body = { success: true, data: { feature_flags: { orders: true } } };
      } else if (url.includes('/api/shop-order')) {
        body = {
          success: true,
          orders: [{
            id: 'test-invoiced',
            bestellnummer: 'DL-TEST-1',
            kunde_name: 'Testkunde',
            kunde_email: 'test@example.invalid',
            status: 5,
            status_text: 'Fakturiert',
            bestelldatum: new Date().toISOString(),
            abholdatum: new Date().toISOString().slice(0, 10),
            gesamtsumme: 3,
            positionen: [],
          }],
        };
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });

    await page.goto(CMS_URL);
    if (page.viewportSize().width <= 600) await page.locator('#cmsneu-menue-btn').click();
    await page.locator('#cms-tab-orders').click();
    await expect(page.locator('#cms-orders-filter option[value="5"]')).toHaveText('Fakturiert');
    await page.locator('#cms-orders-filter').selectOption('5');
    const row = page.locator('#cms-orders-list tr').filter({ hasText: 'DL-TEST-1' }).first();
    await expect(row).toContainText('Fakturiert');
    await expect(row.getByRole('button', { name: /Abholbereit/ })).toBeVisible();
  });
});
