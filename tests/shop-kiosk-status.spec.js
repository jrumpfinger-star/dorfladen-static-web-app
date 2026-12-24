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
  });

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
      if (url.includes('/api/shop-order') || url.includes('/api/shop-admin')) {
        if (request.method() === 'PATCH') {
          events.push('save');
          expect(request.postDataJSON()).toMatchObject({ status: 6, pack_json: { items: [{ teilmenge: true }] } });
          expect(request.postDataJSON()).not.toHaveProperty('schapfl_erfasst_bestaetigt');
          body = { success: true, positionen: savedPositions, gesamtsumme: 3.15 };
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
    await shared.locator('#finish-pack:visible').click();
    expect(events).toEqual([]);
    await shared.getByRole('button',{name:'Als paketiert speichern'}).click();
    await expect.poll(() => notifications.length).toBe(1);
    expect(events).toEqual(['save', 'notify']);
    expect(notifications[0]).toMatchObject({
      bestellnummer: 'DL-PARTIAL-1', type: 'missing_items',
    });
    await expect(shared.locator('.schapfl-entry-proof')).toHaveCount(0);
    await expect(shared.locator('[data-status="5"]:visible')).toHaveText('Fakturierung bestätigen');
    await page.reload();
    await page.evaluate(() => window.K.switchTab('abhol'));
    await shared.locator('.order[data-id="order-partial"]').click();
    await expect(shared.locator('[data-status="5"]:visible')).toHaveText('Fakturierung bestätigen');
    await expect(shared.locator('[data-status="2"]:visible')).toHaveCount(0);
    expect(events).toEqual(['save', 'notify']);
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
      if(url.includes('/api/cms-config'))body={success:true,data:{feature_flags:{kiosk_shop:true,kiosk_mittag:true}}};
      if(url.includes('/api/shop-order')){reads++;order.kunde_name=`Fixture ${reads}`;body={success:true,orders:[order]};}
      if(url.includes('/api/shop-admin'))body={success:true,order};
      if(url.includes('/api/shop-notify'))body={success:true,outbox:[]};
      await route.fulfill({json:body});
    });
    await page.goto(KIOSK_URL);
    await page.evaluate(()=>window.K.switchTab('abhol'));
    const shared=page.frameLocator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]');
    await shared.locator('.order[data-id="print-order"]').click();
    const frame=page.locator('iframe[title="Gemeinsame Shop-Bestellverwaltung"]');
    await expect(frame).toHaveCSS('position','fixed');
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
    await expect(popup.getByText('Schapfl-Positionscodes nicht verifiziert:',{exact:true})).toBeVisible();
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
