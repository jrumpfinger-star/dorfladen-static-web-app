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
      } else if (url.includes('/api/hours')) {
        body = { success: true, data: Array.from({ length: 7 }, (_, day) => ({
          wochentag: 101000 + day, geschlossen: day === 6, vormittag_von: '06:30', vormittag_bis: '14:00',
        })) };
      } else if (url.includes('/api/shop-order') || url.includes('/api/shop-admin')) {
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
            pack_data: { schapfl_erfasst_bestaetigt: true, schapfl_erfasst_bestaetigt_um: '2026-12-24T18:30:00+00:00' },
          }],
        };
        if (url.includes('action=order&')) body = { success: true, order: body.orders[0] };
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });

    await page.goto(CMS_URL);
    if (page.viewportSize().width <= 600) await page.locator('#cmsneu-menue-btn').click();
    await page.locator('#cms-tab-orders').click();
    await expect(page.locator('#cms-orders-filter option[value="5"]')).toHaveText('Fakturiert');
    const shared = page.frameLocator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]');
    await shared.locator('#status-band button[data-value="5"]').click();
    const row = shared.locator('.order[data-id="test-invoiced"]');
    await expect(row).toContainText('Fakturiert');
    await row.click();
    const frame = page.locator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]');
    await expect(frame).toHaveCSS('position', 'fixed');
    const workHeight = await shared.locator('.order-workspace:visible .order-work').evaluate(el => el.getBoundingClientRect().height);
    expect(workHeight / page.viewportSize().height).toBeGreaterThanOrEqual(0.5);
    await expect(shared.locator('[data-status="2"]:visible')).toBeVisible();
    await expect(shared.locator('[data-status="2"]:visible')).toBeInViewport({ ratio: 1 });
    await shared.locator('.order-workspace:visible summary').filter({ hasText: 'Verlauf & Schapfl' }).click();
    await expect(shared.locator('.schapfl-entry-proof:visible')).toContainText('24.12.2026');
    await shared.getByRole('button', { name: 'Bestellauswahl', exact: true }).click();
    await expect(frame).toHaveCSS('position', 'static');
    await expect(shared.locator('#status-band button[data-value="5"]')).toHaveAttribute('aria-pressed', 'true');
  });
});
