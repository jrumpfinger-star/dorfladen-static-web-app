const { test, expect } = require('./_kiosk-angemeldet');

/**
 * Listenaktionen im Personalbereich
 * Spec: specs/shop-bestellabwicklung/spec.md (TC-BF-41..44)
 * Alle API-Aufrufe sind abgefangen; es entsteht keine echte Bestellung.
 */
const BASE = process.env.TEST_URL || 'http://127.0.0.1:8099';
const KIOSK_URL = /localhost|127\.0\.0\.1/.test(BASE) ? `${BASE}/kiosk.html` : `${BASE}/kiosk`;

function day(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function order(id, name, status, extra = {}) {
  const packed = status === 2 || status === 3 || status === 5 || status === 6;
  return {
    id, kunde_name: name, kunde_email: `${id}@example.invalid`, bestellnummer: `DL-${id}`, status,
    bestelldatum: new Date().toISOString(), abholdatum: day(0), abhol_zeitslot: { period: 'vm', von: '08:00', bis: '23:00' },
    gesamtsumme: 3, positionen_count: 1,
    positionen: [{ artikelnummer: 'A-1', strichcode: '1001', bezeichnung: 'Testbrot', menge: 1, einheit: 'Stk', einzelpreis: 3, positionspreis: 3 }],
    pack_data: packed ? { finalisiert: true, items: [{ artikelnummer: 'A-1', strichcode: '1001', gepackt: true, gepackt_menge: 1 }] } : null,
    ...extra,
  };
}

async function openList(page, orders, options = {}) {
  const patches = [];
  await page.route('**/api/hours', (route) => route.fulfill({ json: { success: true, data: Array.from({ length: 7 }, (_, d) => ({
    name: 'Dorfladen', wochentag: 101000 + d, geschlossen: false,
    vormittag_von: '06:30', vormittag_bis: '13:00', nachmittag_von: '14:00', nachmittag_bis: '19:00',
  })) } }));
  await page.route('**/api/**', async (route) => {
    const request = route.request(), url = request.url();
    if (url.includes('/api/hours')) return route.fallback();
    let body = { success: true, data: [], orders: [] };
    if (url.includes('/api/cms-auth')) body = { authenticated: true, token: 'test-cms-session' };
    else if (url.includes('/api/cms-config')) body = { success: true, data: { feature_flags: { orders: true, kiosk_shop: true, kiosk_mittag: true } } };
    else if (url.includes('/api/shop-notify')) body = { success: true, outbox: [] };
    else if (url.includes('/api/shop-order') || url.includes('/api/shop-admin')) {
      if (request.method() === 'PATCH') {
        const data = request.postDataJSON();
        patches.push(data);
        if (options.delay) await new Promise((resolve) => setTimeout(resolve, options.delay));
        if (options.fail && options.fail.includes(data.id)) {
          return route.fulfill({ status: 503, json: { success: false, error: 'Fixture-Fehler' } });
        }
        const target = orders.find((entry) => entry.id === data.id);
        if (target) target.status = data.status;
        body = { success: true, updated: { dl_status: data.status }, notification: { status: 'accepted', persisted: true } };
      } else if (url.includes('action=order&')) {
        body = { success: true, order: orders.find((entry) => entry.id === new URL(url).searchParams.get('id')) };
      } else body = { success: true, orders };
    }
    await route.fulfill({ json: body });
  });
  if (options.standalone) await page.goto(`${BASE}/shop-admin.html`);
  else {
    await page.goto(KIOSK_URL);
    await page.evaluate(() => window.K.switchTab('abhol'));
  }
  const shared = options.standalone ? page.locator('body') : page.frameLocator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]');
  await expect(shared.locator('.order[data-id]').first()).toBeVisible();
  return { shared, patches };
}

test.describe('Listenaktionen im Personalbereich', () => {
  test.use({ serviceWorkers: 'block' });
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('cms_auth_token', 'test-cms-session'));
  });

  test('TC-BF-42: „Abgeholt“ speichert direkt auf der Karte, ohne Dialog', async ({ page }, testInfo) => {
    const orders = [
      order('direct', 'Direkt Kunde', 2),
      order('double', 'Doppel Kunde', 2),
      order('legacy', 'Alt Kunde', 2, { pack_data: null }),
      order('broken', 'Fehler Kunde', 2),
    ];
    const { shared, patches } = await openList(page, orders, { delay: 400, fail: ['broken'] });
    const direct = shared.getByRole('button', { name: 'Abgeholt – Direkt Kunde', exact: true });
    await expect(direct).toHaveText('Abgeholt');
    await expect(shared.getByRole('button', { name: /^Abholen/ })).toHaveCount(0);
    expect((await direct.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: testInfo.outputPath('abgeholt-karte.png') });

    await direct.click();
    await expect.poll(() => patches.filter((entry) => entry.id === 'direct')).toEqual([{ id: 'direct', status: 3 }]);
    await expect(shared.locator('.order-workspace:visible')).toHaveCount(0);
    await expect(shared.locator('.order[data-id="direct"]')).toHaveCount(0);
    await expect(page.locator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]')).not.toHaveCSS('position', 'fixed');

    // Doppelter Klick während des Speicherns löst nur einen Aufruf aus.
    const double = shared.getByRole('button', { name: 'Abgeholt – Doppel Kunde', exact: true });
    await double.click();
    await double.click({ force: true, timeout: 500 }).catch(() => {});
    await expect(shared.locator('.order[data-id="double"]')).toHaveCount(0);
    expect(patches.filter((entry) => entry.id === 'double')).toHaveLength(1);

    // Fehler: Status bleibt, Aktion wieder bedienbar, kein Dialog.
    const broken = shared.getByRole('button', { name: 'Abgeholt – Fehler Kunde', exact: true });
    await broken.click();
    await expect(shared.locator('#toast')).toContainText('konnte nicht gespeichert werden');
    await expect(broken).toBeEnabled();
    await expect(shared.locator('.order[data-id="broken"]')).toBeVisible();
    await expect(shared.locator('.order-workspace:visible')).toHaveCount(0);

    // Unvollständige Packdaten öffnen den Dialog mit der Rückfrage.
    await shared.getByRole('button', { name: 'Abgeholt – Alt Kunde', exact: true }).click();
    await expect(shared.locator('.order-workspace:visible')).toBeVisible();
    expect(patches.some((entry) => entry.id === 'legacy')).toBe(false);
    await shared.locator('[data-status="3"]:visible').click();
    await expect(shared.getByRole('dialog')).toContainText('Noch nicht alles gepackt');
    await shared.getByRole('button', { name: 'Abbrechen', exact: true }).click();
    expect(patches.some((entry) => entry.id === 'legacy')).toBe(false);
  });

  test('TC-BF-41: Dialog schließt nach erfolgreicher Statusaktion und bleibt bei Fehlern offen', async ({ page }) => {
    const orders = [order('accept', 'Annahme Kunde', 0), order('fail', 'Fehler Kunde', 0)];
    const { shared, patches } = await openList(page, orders, { fail: ['fail'] });

    await shared.locator('.order[data-id="fail"]').click();
    await expect(shared.locator('.order-workspace:visible')).toBeVisible();
    await shared.locator('.order-workspace:visible').getByRole('button', { name: 'Bestellung annehmen', exact: true }).click();
    await shared.getByRole('dialog').getByRole('button', { name: 'Bestellung annehmen', exact: true }).click();
    await expect(shared.locator('#toast')).toContainText('nicht vollständig abgeschlossen');
    await expect(shared.locator('.order-workspace:visible')).toBeVisible();
    await shared.locator('.order-workspace:visible .order-back').click();
    await expect(shared.locator('.order-workspace:visible')).toHaveCount(0);

    await shared.locator('.order[data-id="accept"]').click();
    await shared.locator('.order-workspace:visible').getByRole('button', { name: 'Bestellung annehmen', exact: true }).click();
    await shared.getByRole('dialog').getByRole('button', { name: 'Bestellung annehmen', exact: true }).click();
    await expect.poll(() => patches.filter((entry) => entry.id === 'accept')).toEqual([{ id: 'accept', status: 1 }]);
    await expect(shared.locator('.order-workspace:visible')).toHaveCount(0);
    await expect(shared.locator('.order[data-id="accept"]')).toContainText('In Bearbeitung');
    await expect(page.locator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]')).not.toHaveCSS('position', 'fixed');
  });

  test('TC-BF-41: Bestellansicht schließt nur wenn der Beipackzettel geöffnet wurde', async ({ page }) => {
    const orders = [order('print', 'Druck Kunde', 6, { schapfl_kundennummer: '000001' })];
    const { shared } = await openList(page, orders, { standalone: true });

    await shared.locator('.order[data-id="print"]').click();
    await expect(shared.locator('.order-workspace:visible')).toBeVisible();
    await page.evaluate(() => {
      window.__originalWindowOpen = window.open;
      window.open = () => null;
    });
    await shared.locator('#print-slip-detail').click();
    await expect(shared.locator('#toast')).toContainText('Pop-ups');
    await expect(shared.locator('.order-workspace:visible')).toBeVisible();

    await page.evaluate(() => { window.open = window.__originalWindowOpen; });
    const popupPromise = page.waitForEvent('popup');
    await shared.locator('#print-slip-detail').click();
    const popup = await popupPromise;
    await expect(popup.locator('body')).toContainText('Beipackzettel');
    await expect(shared.locator('.order-workspace:visible')).toHaveCount(0);
    await popup.close();
  });

  test('TC-BF-41: Statusaktion schließt auch die Desktop-Zweispaltenansicht', async ({ page }) => {
    const orders = [order('desktop-close', 'Desktop Kunde', 0)];
    const { shared, patches } = await openList(page, orders, { standalone: true });

    await shared.locator('.order[data-id="desktop-close"]').click();
    await shared.locator('.order-workspace:visible').getByRole('button', { name: 'Bestellung annehmen', exact: true }).click();
    await shared.getByRole('dialog').getByRole('button', { name: 'Bestellung annehmen', exact: true }).click();
    await expect.poll(() => patches.filter((entry) => entry.id === 'desktop-close')).toEqual([{ id: 'desktop-close', status: 1 }]);
    await expect(shared.locator('.order-workspace:visible')).toHaveCount(0);
  });

  test('TC-BF-44: Stornogrund-Dialog zeigt bestellte Artikel mit Menge und Einheit', async ({ page }) => {
    const orders = [order('cancel-items', 'Storno Kunde', 6)];
    const { shared } = await openList(page, orders);

    await shared.locator('.order[data-id="cancel-items"]').click();
    await shared.locator('.order-workspace:visible [data-status="4"]').click();
    const cancelDialog = shared.locator('#storno-opts').locator('..');
    await expect(cancelDialog).toContainText('Testbrot');
    await expect(cancelDialog).toContainText('1 Stk');
    await expect(cancelDialog).toContainText('Stornierungsgrund');
  });

  test('TC-BF-43: Abgeholte Bestellungen eines Tages lassen sich anzeigen', async ({ page }, testInfo) => {
    const orders = [
      order('open', 'Offen Kunde', 2),
      order('picked-a', 'Anna Abgeholt', 3),
      order('picked-b', 'Bernd Abgeholt', 3, { abhol_zeitslot: { period: 'nm', von: '14:30', bis: '15:00' } }),
      order('picked-old', 'Alt Abgeholt', 3, { abholdatum: day(-1) }),
      order('picked-next', 'Morgen Abgeholt', 3, { abholdatum: day(1) }),
      order('cancelled', 'Storno Kunde', 4),
    ];
    const { shared } = await openList(page, orders);
    const chip = shared.locator('#status-band button[data-value="3"]');
    await expect(chip).toContainText('Abgeholt');
    await expect(chip.locator('.count')).toHaveText('2');
    await expect(shared.locator('#status-band button[data-value="open"] .count')).toHaveText('1');
    await expect(shared.locator('#day-band button[data-value="today"] .count')).toHaveText('1');
    await expect(shared.locator('.order[data-id="picked-a"]')).toHaveCount(0);

    await chip.click();
    await expect(shared.locator('.order[data-id]')).toHaveCount(2);
    await expect(shared.locator('.order[data-id="picked-a"]')).toContainText('Abgeholt');
    await expect(shared.locator('.order[data-id="picked-a"] .order-action button')).toHaveText('Ansehen');
    await expect(shared.locator('.order[data-id="open"]')).toHaveCount(0);
    await expect(shared.locator('.order[data-id="picked-old"]')).toHaveCount(0);
    await expect(shared.locator('#staff-selection')).toContainText('Abgeholt');
    await page.screenshot({ path: testInfo.outputPath('abgeholt-ansicht.png') });

    await shared.locator('#period-band button[data-value="nm"]').click();
    await expect(shared.locator('.order[data-id]')).toHaveCount(1);
    await expect(shared.locator('.order[data-id="picked-b"]')).toBeVisible();
    await shared.locator('#period-band button[data-value="all"]').click();
    await shared.getByRole('textbox', { name: 'Name oder Bestellnummer suchen' }).fill('Anna');
    await expect(shared.locator('.order[data-id]')).toHaveCount(1);
    await shared.getByRole('textbox', { name: 'Name oder Bestellnummer suchen' }).fill('');

    await shared.locator('#day-band button[data-value="all"]').click();
    await expect(shared.locator('.order[data-id]')).toHaveCount(4);
    await shared.locator('#day-band button[data-value="overdue"]').click();
    await expect(shared.locator('.order[data-id]')).toHaveCount(0);
    await shared.locator('#day-band button[data-value="today"]').click();

    await shared.locator('#status-band button[data-value="open"]').click();
    await expect(shared.locator('.order[data-id]')).toHaveCount(1);
    await shared.locator('#staff-history').click();
    await expect(shared.locator('#status-band button[data-value="3"]')).toBeVisible();
    await shared.locator('#status-band button[data-value="4"]').click();
    await expect(shared.locator('.order[data-id="cancelled"]')).toBeVisible();
  });
});
