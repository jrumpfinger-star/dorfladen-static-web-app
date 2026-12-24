const { test, expect } = require('@playwright/test');
const { PW_HASH } = require('./_kiosk-angemeldet');

const BASE = process.env.TEST_URL || 'http://127.0.0.1:8099';
const ID = '00000000-0000-0000-0000-000000000001';
const BASE_ID = '00000000-0000-0000-0000-000000000002';
const profile = { vorname: 'Anna', nachname: 'Beispiel', email: 'anna@example.invalid', telefon: '0000 000000', strasse: 'Beispielweg 1', plz: '00000', ort: 'Demodorf' };
const mandate = { version: 'test-v1', creditor_name: 'Testbetrieb', creditor_id: 'TEST', creditor_address: 'Nur Fixture', text: 'Ausschließlich lokaler Testmandatstext.' };
const master = [
  { strichcode: '80001', bezeichnung: 'Bauernbrot', warengruppe: 'Backwaren', edeka_nr: '1001', preis: 4.1 },
  { strichcode: '80002', bezeichnung: 'Vollmilch', warengruppe: 'Molkerei', edeka_nr: '1002', preis: 1.4 },
  { strichcode: '80003', bezeichnung: 'Bergkäse', warengruppe: 'Molkerei', edeka_nr: '1003', preis: 2.8 },
];

async function showReleased(page) {
  if (page.viewportSize().width < 1000) await page.locator('#tab-released').click();
}

async function fixtures(context, { loggedIn = true } = {}) {
  const state = {
    account: {
      profil: { ...profile }, konto_status: 'aktiv', email_verifiziert: true,
      shopkonto_status: '', mandatsstatus: 'kein_mandat', einkaufsberechtigt: false,
      schapfl_kundennummer: '', iban_maskiert: '', sepa_antrag_verfuegbar: true,
      sepa_textversion: mandate.version, sepa_mandatstext: mandate.text,
      prozess: { status: '', mail_status: '', manual_task: '', ereignisse: [] },
    },
    sepa: { config: {}, verfuegbar: false, gespeichert: false }, sepaSaves: [],
    failSepaLoad: false, failSepaSave: false, sepaSaveGate: null,
    applications: [], decisions: [], registrations: [], approvalWrites: [], imageWrites: [], checkouts: [],
    staffCustomers: null, mandatePrintRequests: [],
    mandateProof: {
      glaeubiger_name: 'Testbetrieb', glaeubiger_adresse: 'Nur Fixture', glaeubiger_id: 'TEST',
      zahlungspflichtiger_name: 'Anna Beispiel', zahlungspflichtiger_strasse: 'Beispielweg 1',
      zahlungspflichtiger_plz: '00000', zahlungspflichtiger_ort: 'Demodorf',
      zahlungspflichtiger_email: 'anna@example.invalid', kontoinhaber: 'Anna Beispiel',
      iban_maskiert: 'DE89 **** **** 3000', mandatsreferenz: 'DL-TEST-1',
      mandatsdatum: '2025-01-01', mandatstyp: 'RCUR', mandatstext: mandate.text,
      text_version: 'test-v1', status_beim_antrag: 'beantragt', zustimmung_erfasst: true, zustimmungsart: 'online',
      zustimmung_zeitpunkt: '2025-01-01T10:00:00Z',
    },
    partial: false, urls: [], failAccount: false, failAccountAfterApply: false, failApply: false, failImage: false, failCheckout: false,
    approvals: [{ strichcode: '80001', aktiv: true, gueltig_bis: '2099-12-31', kurzfristig: false, verfuegbare_tage: '' }],
  };
  await context.addInitScript(({ loggedIn, profile }) => {
    localStorage.setItem('cms_auth_token', 'staff-fixture');
    localStorage.setItem('dl-dark-allowed', '1');
    if (loggedIn) {
      localStorage.setItem('dl_shop_token', 'fixture.' + btoa(JSON.stringify({ exp: 4102444800 })) + '.fixture');
      localStorage.setItem('dl_shop_user', JSON.stringify(profile));
    }
  }, { loggedIn, profile });
  context.on('request', (req) => state.urls.push(req.url()));
  await context.route('https://unpkg.com/**', (route) => route.fulfill({
    contentType: 'text/javascript', body: 'window.lucide={createIcons:function(){}};',
  }));
  await context.route('**/api/**', async (route) => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname;
    const body = req.method() === 'GET' ? null : req.postDataJSON();
    const json = (value, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(value) });
    const account = state.account;
    if (path === '/api/cms-config') return json({ success: true, data: { feature_flags: { orders: true, dark_mode: true } } });
    if (path === '/api/cms-auth') return json({ success: true, authenticated: true });
    if (/^\/api\/angebote(?:-(?:verwaltung|bilder|flyer))?$/.test(path)) {
      return json({ success: true, data: [], actions: [], config: {}, homepage: {} });
    }
    if (path === '/api/hours') return json({ success: true, data: Array.from({ length: 7 }, (_, day) => ({
      wochentag: 101000 + day, geschlossen: day === 6,
      vormittag_von: '06:30', vormittag_bis: '14:00',
      nachmittag_von: '16:30', nachmittag_bis: '19:00',
    })) });
    if (path === '/api/werbebilder') {
      if (body && Object.hasOwn(body, 'dl_artikelnummer')) {
        state.imageWrites.push(body);
        return state.failImage ? json({ success: false, error: 'Bild konnte nicht gespeichert werden.' }, 503) : json({ success: true });
      }
      return json([]);
    }
    if (path === '/api/shop-admin') return json({ success: true, kunden: [{ ...profile, id: ID, etag: 'W/"1"', aktiv: true }] });
    if (path === '/api/shop-articles') return json({
      success: true, articles: master.map((a) => ({ ...a, artikelnummer: a.strichcode, vk: a.preis, einheit: 'Stück', menge: '500 g' })),
      categories: ['Backwaren', 'Molkerei'], bestsellers: [],
    });
    if (path === '/api/shop-favorites') return json({ success: true, favorites: [] });
    if (path === '/api/shop-order' && req.method() === 'POST') {
      state.checkouts.push(body);
      return state.failCheckout
        ? json({ success: false, error: 'Der Abholslot wurde geändert. Bitte neu wählen.' }, 409)
        : json({ success: true, bestellnummer: 'FIXTURE-02', gesamtsumme: 12.3, abholdatum: body.abholslot.datum });
    }
    if (path === '/api/shop-order') return json({ success: true, orders: [{
      bestellnummer: 'ALT-01', status: 3, gesamtsumme: 4.1, createdon: '2025-01-01',
      positionen: [{ artikelnummer: '80001', bezeichnung: 'Bauernbrot', menge: 1 }],
    }] });
    if (path === '/api/lunch-order') return json({ success: true, orders: [] });
    if (path === '/api/auth-profile') {
      if (body) account.profil = { ...account.profil, ...body };
      return json({ success: true, profil: account.profil, kunde: account.profil });
    }
    if (path === '/api/auth-register') { state.registrations.push(body); return json({ success: true }); }
    if (path === '/api/shop-account') {
      if (url.searchParams.get('scope') === 'config') return json({ success: true, verfuegbar: true, mandat: mandate });
      if (url.searchParams.get('scope') === 'sepa_config') return state.failSepaLoad
        ? json({ success: false, error: 'Lastschrift-Einstellungen konnten nicht geladen werden.' }, 503)
        : json({ success: true, ...state.sepa });
      if (url.searchParams.get('scope') === 'mandate') return json({ success: true, status: 'beantragt', mandat: state.mandateProof });
      if (url.searchParams.get('scope') === 'mandate_print') {
        state.mandatePrintRequests.push(url.searchParams.get('id'));
        return json({ success: true, status: 'beantragt', mandat: { ...state.mandateProof, iban: 'DE89370400440532013000' } });
      }
      if (req.method() === 'PATCH' && body.action === 'save_sepa_config') {
        if (state.sepaSaveGate) await state.sepaSaveGate;
        if (state.failSepaSave) return json({ success: false, error: 'Lastschrift-Einstellungen wurden nicht gespeichert.' }, 503);
        state.sepaSaves.push(body);
        state.sepa = { config: { ...body, version: 'v-test' }, verfuegbar: true, gespeichert: true };
        return json({ success: true, ...state.sepa });
      }
      if (req.method() === 'GET') {
        if (state.failAccount) return json({ success: false, error: 'Kontodienst nicht verfügbar.' }, 503);
        if (url.searchParams.get('scope') === 'staff') return json({ success: true, kunden: state.staffCustomers || [{
          ...account.profil, id: ID, etag: 'W/"1"', aktiv: true, kontoinhaber: 'Anna Beispiel', ...account,
        }] });
        return json({ success: true, account });
      }
      if (req.method() === 'POST') {
        if (body.action === 'apply' && state.failApply) return json({ success: false, error: 'Der Antrag wurde nicht gespeichert.' }, 503);
        state.applications.push({ ...body, key: req.headers()['idempotency-key'] });
        if (body.action === 'apply') Object.assign(account, { shopkonto_status: 'beantragt', mandatsstatus: 'beantragt', iban_maskiert: 'DE89 **** **** 3000' });
        if (body.action === 'apply' && state.failAccountAfterApply) state.failAccount = true;
        if (body.action === 'withdraw') {
          Object.assign(account, { shopkonto_status: 'widerrufen', mandatsstatus: 'widerrufen', einkaufsberechtigt: false });
          account.prozess.manual_task = 'schapfl_sperren';
        }
        return json({ success: true });
      }
      state.decisions.push(body);
      if (body.decision === 'approve') Object.assign(account, {
        shopkonto_status: 'freigegeben', mandatsstatus: 'aktiv', einkaufsberechtigt: true,
        schapfl_kundennummer: body.schapfl_kundennummer,
      });
      if (body.decision === 'complete_schapfl') account.prozess.manual_task = '';
      if (body.decision === 'delete_request') Object.assign(account, { konto_status: 'loeschung_beantragt', einkaufsberechtigt: false });
      if (body.decision === 'complete_deletion') Object.assign(account, { konto_status: 'geloescht', shopkonto_status: 'geloescht', einkaufsberechtigt: false });
      return json({ success: true, status: account.shopkonto_status, mail_status: 'gesendet' });
    }
    if (path === '/api/shop-freigabe') {
      if (url.searchParams.has('articles')) return json({ success: true, articles: master });
      if (req.method() === 'GET') return json({ success: true, freigaben: state.approvals });
      state.approvalWrites.push(body);
      return json({ success: true, results: body.items.map((item, index) => {
        const status = state.partial && index === 1 ? 'error' : 'updated';
        if (status === 'updated') {
          state.approvals = state.approvals.filter((a) => a.strichcode !== item.strichcode).concat(item);
        }
        return { strichcode: item.strichcode, status };
      }) });
    }
    return json({ success: false, error: `Unexpected fixture endpoint: ${path}` }, 503);
  });
  return state;
}

test('Onlinekonten nutzt die gesamte verfügbare Breite in allen Reitern', async ({ context, page }, testInfo) => {
  const state = await fixtures(context);
  Object.assign(state.account, { mandatsstatus: 'beantragt', shopkonto_status: 'beantragt' });
  state.staffCustomers = Array.from({ length: 24 }, (_, index) => ({
    ...profile, ...state.account, aktiv: true, etag: 'W/"1"',
    id: `00000000-0000-0000-0000-${String(index + 1).padStart(12, '0')}`,
    nachname: `Beispiel ${index + 1}`,
  }));
  await page.goto(`${BASE}/shop-konten.html`);
  const lastCustomer = page.locator('#customers [data-customer]').last();
  await lastCustomer.scrollIntoViewIfNeeded();
  await expect(lastCustomer).toBeInViewport();
  expect(await page.locator('#admin-list').evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await page.locator(`[data-customer="${ID}"]`).click();
  const viewport = page.viewportSize();
  for (const size of [viewport, { width: viewport.width + 80, height: viewport.height + 80 }]) {
    await page.setViewportSize(size);
    for (const name of ['Kundendaten', 'Mandat & Freigabe', 'Verlauf']) {
      await page.getByRole('tab', { name, exact: true }).click();
      const geometry = await page.locator('.workspace-content').evaluate((main) => {
        const style = getComputedStyle(main), bounds = main.getBoundingClientRect();
        const content = main.querySelector('.account-content').getBoundingClientRect();
        const layout = main.querySelector('#admin-layout').getBoundingClientRect();
        return {
          left: bounds.left + parseFloat(style.paddingLeft),
          right: bounds.left + main.clientWidth - parseFloat(style.paddingRight),
          bottom: bounds.top + main.clientHeight - parseFloat(style.paddingBottom),
          contentLeft: content.left, contentRight: content.right,
          layoutLeft: layout.left, layoutRight: layout.right, layoutBottom: layout.bottom,
          overflow: document.documentElement.scrollWidth > innerWidth,
          pageOverflow: document.documentElement.scrollHeight > innerHeight,
        };
      });
      expect(Math.abs(geometry.contentLeft - geometry.left), `${name}: linker Seitenrand`).toBeLessThanOrEqual(1);
      expect(Math.abs(geometry.contentRight - geometry.right), `${name}: rechter Seitenrand`).toBeLessThanOrEqual(1);
      expect(Math.abs(geometry.layoutLeft - geometry.left), `${name}: Kundenbereich links`).toBeLessThanOrEqual(1);
      expect(Math.abs(geometry.layoutRight - geometry.right), `${name}: Kundenbereich rechts`).toBeLessThanOrEqual(1);
      expect(Math.abs(geometry.layoutBottom - geometry.bottom), `${name}: verfügbare Höhe`).toBeLessThanOrEqual(1);
      expect(geometry.overflow).toBe(false);
      expect(geometry.pageOverflow).toBe(false);
    }
  }
  await page.setViewportSize(viewport);
  await page.getByRole('tab', { name: 'Kundendaten', exact: true }).click();
  await page.getByRole('button', { name: 'Kundendaten speichern', exact: true }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Kundendaten speichern', exact: true })).toBeInViewport();
  await page.locator('.admin-detail').evaluate((element) => { element.scrollTop = 0; });
  await page.screenshot({ path: testInfo.outputPath('onlinekonten-full-width.png'), fullPage: true });
});

test('Onlinekonten Variante A erhält Basiskonten, Tabs und den ausdrücklichen Druckweg', async ({ context, page }) => {
  const state = await fixtures(context);
  state.account.mandatsstatus = 'beantragt';
  state.account.shopkonto_status = 'beantragt';
  state.account.iban_maskiert = 'DE89 **** **** 3000';
  state.staffCustomers = [
    { ...profile, id: ID, etag: 'W/"1"', aktiv: true, kontoinhaber: 'Anna Beispiel', ...state.account },
    {
      vorname: 'Berta', nachname: 'Basis', email: 'berta@example.invalid', telefon: '',
      strasse: '', plz: '', ort: '', id: BASE_ID, etag: 'W/"2"', aktiv: true,
      email_verifiziert: true, konto_status: 'aktiv', mandatsstatus: 'kein_mandat',
      shopkonto_status: '', einkaufsberechtigt: false, schapfl_kundennummer: '',
      iban_maskiert: '', sepa_antrag_verfuegbar: true,
      prozess: { status: '', mail_status: '', manual_task: '', ereignisse: [] },
    },
  ];
  await context.addInitScript(() => { window.print = () => { window.__printCalled = true; }; });
  await page.goto(`${BASE}/shop-konten.html`);
  await expect(page.locator('#admin-layout')).toHaveAttribute('data-pane', 'list');
  await page.locator('#all').click();
  await expect(page.locator(`[data-customer="${BASE_ID}"]`)).toBeVisible();
  await page.locator(`[data-customer="${BASE_ID}"]`).click();
  await expect(page.getByRole('tab', { name: 'Kundendaten' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Mandat & Freigabe' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Verlauf' })).toBeVisible();
  await page.getByRole('tab', { name: 'Mandat & Freigabe' }).click();
  await expect(page.getByText('Noch kein Lastschriftantrag vorhanden.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Vollständigen Mandatsnachweis drucken' })).toHaveCount(0);

  if (page.viewportSize().width < 600) {
    await expect(page.locator('#list-back')).toBeVisible();
    await page.locator('#list-back').click();
    await expect(page.locator('#admin-layout')).toHaveAttribute('data-pane', 'list');
    await expect(page.locator(`[data-customer="${BASE_ID}"]`)).toBeVisible();
  } else {
    const listBox = await page.locator('#admin-list').boundingBox();
    const detailBox = await page.locator('.admin-detail').boundingBox();
    expect(detailBox.x).toBeGreaterThanOrEqual(listBox.x + listBox.width - 1);
  }
  await page.locator(`[data-customer="${ID}"]`).click();
  await page.getByRole('tab', { name: 'Mandat & Freigabe' }).click();
  await expect(page.getByText(mandate.text, { exact: true })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('DE89370400440532013000');
  const printResponse = page.waitForResponse((response) => response.url().includes('scope=mandate_print'));
  await page.getByRole('button', { name: 'Vollständigen Mandatsnachweis drucken' }).click();
  await printResponse;
  expect(state.mandatePrintRequests).toEqual([ID]);
  expect(await page.evaluate(() => window.__printCalled)).toBe(true);
  await expect(page.locator('#print-root')).toContainText('DE89370400440532013000');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(page.locator('#print-root')).not.toContainText('DE89370400440532013000');
});

test('Registrierung bleibt ohne Bankdaten möglich und das Konto ist unabhängig vom Shop erreichbar', async ({ context, page }) => {
  const state = await fixtures(context, { loggedIn: false });
  await page.goto(`${BASE}/mein-konto.html#neu`);
  await page.locator('#mk-vorname').fill('Anna');
  await page.locator('#mk-nachname').fill('Beispiel');
  await page.locator('#mk-neu-mail').fill(profile.email);
  await page.locator('#mk-neu-pw').fill('nur-test-passwort');
  await page.locator('#mk-neu-pw2').fill('nur-test-passwort');
  await page.locator('#mk-dsgvo').check();
  await page.locator('#mk-agb').check();
  await page.locator('#mk-neu-knopf').click();
  await expect(page.locator('#mk-bestaetigen')).toBeVisible();
  expect(state.registrations).toHaveLength(1);
  expect(state.registrations[0].ohne_bankdaten).toBe(true);
  expect(state.registrations[0].iban).toBeUndefined();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Antrag, Kiosk-Freigabe, decodierbare Kundenkarte, Widerruf und manuelle Löschprüfung verwenden denselben Zustand', async ({ context, page }) => {
  const state = await fixtures(context);
  await page.goto(`${BASE}/mein-konto.html?von=shop`);
  await expect(page.locator('#mk-shopkonto-badge')).toContainText('nicht freigeschaltet');
  await page.locator('#mk-sepa summary').click();
  await page.locator('#mk-iban').fill('DE89370400440532013000');
  await page.locator('#mk-sepa-zustimmung').check();
  await page.locator('#mk-sepa-antrag').click();
  await expect(page.locator('#mk-shopkonto-badge')).toContainText('wird geprüft');
  expect(state.applications[0].key).toBeTruthy();
  await expect(page.locator('#mk-widerruf')).toBeVisible();
  const staff = await context.newPage();
  await staff.goto(`${BASE}/shop-konten.html`);
  if (staff.viewportSize().width < 600) await staff.locator(`[data-customer="${ID}"]`).click();
  await expect(staff.locator('#profile-form')).toBeVisible();
  await staff.getByRole('tab', { name: 'Mandat & Freigabe' }).click();
  await staff.getByRole('button', { name: 'Einkauf freigeben', exact: true }).click();
  expect(state.decisions).toHaveLength(0);
  await staff.locator('[name="schapfl_kundennummer"]').fill('00012345');
  await staff.locator('[name="schapfl_bestaetigt"]').check();
  await staff.getByRole('button', { name: 'Einkauf freigeben', exact: true }).click();
  await expect(staff.locator('#message')).toContainText('gespeichert');
  expect(state.decisions[0].schapfl_kundennummer).toBe('00012345');
  await page.reload();
  await page.locator('#mk-tab-profile').click();
  await expect(page.locator('#pf-kundenkarte')).toBeVisible();
  await expect(page.locator('#pf-kundennummer')).toContainText('00012345');
  await expect(page.locator('#pf-kundenkarte-status')).toContainText('Online-Einkauf freigegeben');
  await expect(page.locator('#mk-footer-auth')).toBeVisible();
  await expect(page.locator('#mk-footer-auth')).toHaveText('Abmelden');
  await expect(page.locator('#mk-abmelden')).toBeHidden();
  await expect(page.locator('#mk-zu-profil')).toHaveCount(0);
  await expect(page.locator('.workspace-foot a[href="/shop.html"]')).toHaveCount(0);
  await page.addScriptTag({ url: `${BASE}/js/vendor/zxing-library.min.js` });
  const profileDecoded = await page.evaluate(() => {
    const canvas = document.querySelector('#pf-kundenbarcode');
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    const gray = new Uint8ClampedArray(canvas.width * canvas.height);
    for (let i = 0; i < gray.length; i++) gray[i] = pixels[i * 4];
    const source = new ZXing.RGBLuminanceSource(gray, canvas.width, canvas.height);
    return new ZXing.MultiFormatReader().decode(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(source))).getText();
  });
  expect(profileDecoded).toBe('00012345');
  await page.locator('#mk-tab-overview').click();
  await expect(page.locator('#mk-abmelden')).toBeVisible();
  await expect(page.locator('#mk-footer-auth')).toBeHidden();
  await page.locator('#mk-karte-zeigen').click();
  await expect(page.locator('#mk-karten-dialog')).toBeVisible();
  await expect(page.locator('#mk-barcode-fehler')).toBeHidden();
  const decoded = await page.evaluate(() => {
    const canvas = document.querySelector('#mk-kundenbarcode');
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    const gray = new Uint8ClampedArray(canvas.width * canvas.height);
    for (let i = 0; i < gray.length; i++) gray[i] = pixels[i * 4];
    const source = new ZXing.RGBLuminanceSource(gray, canvas.width, canvas.height);
    return new ZXing.MultiFormatReader().decode(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(source))).getText();
  });
  expect(decoded).toBe('00012345');
  expect(state.urls.filter((url) => url.includes('00012345'))).toEqual([]);
  await page.locator('#mk-karte-schliessen').click();
  await page.locator('#mk-widerruf').click();
  await page.locator('#dl-confirm-ok').click();
  await expect(page.locator('#mk-shopkonto-badge')).toContainText('widerrufen');
  await expect(page.locator('#mk-kundenkarte')).toBeHidden();
  await page.locator('#mk-tab-profile').click();
  await expect(page.locator('#pf-kundenkarte')).toBeVisible();
  await expect(page.locator('#pf-kundennummer')).toContainText('00012345');
  await expect(page.locator('#pf-kundenkarte-status')).toContainText('Online-Einkauf ist derzeit nicht freigegeben');
  await staff.reload();
  if (staff.viewportSize().width < 600) await staff.locator(`[data-customer="${ID}"]`).click();
  await staff.getByRole('tab', { name: 'Mandat & Freigabe' }).click();
  await staff.getByRole('button', { name: 'Schapfl-Sperre bestätigen', exact: true }).click();
  await staff.locator('[name="schapfl_bestaetigt"]').check();
  await staff.locator('[name="grund"]').fill('Manuell gesperrt, reiner Fixture-Test.');
  await staff.locator('#decision-submit').click();
  await expect(staff.locator('#decision-dialog')).toBeHidden();
  await staff.locator('#all').click();
  await staff.getByRole('tab', { name: 'Mandat & Freigabe' }).click();
  await staff.getByRole('button', { name: 'Geprüfte Kontolöschung beginnen' }).click();
  await staff.locator('[name="confirm"]').check();
  await staff.locator('[name="grund"]').fill('Test-Löschantrag');
  await staff.locator('#decision-submit').click();
  await expect(staff.getByRole('button', { name: 'Prüfung und zulässige Anonymisierung' })).toBeVisible();
  await staff.getByRole('button', { name: 'Prüfung und zulässige Anonymisierung' }).click();
  await staff.locator('#decision-submit').click();
  expect(state.decisions.some((d) => d.decision === 'complete_deletion')).toBe(false);
  for (const key of ['forderungen_geklaert', 'aufbewahrung_geklaert', 'daten_loeschbar', 'schapfl_bestaetigt']) await staff.locator(`[name="${key}"]`).check();
  await staff.locator('[name="grund"]').fill('Nur Fixture: Belege geprüft und getrennt aufbewahrt.');
  await staff.locator('#decision-submit').click();
  await expect(staff.locator('#decision-dialog')).toBeHidden();
  expect(state.decisions.at(-1).decision).toBe('complete_deletion');
});

test('Artikelfreigabe erhält alle Eigenschaften, trennt Auswahl von Freigabe und behält Teilspeicherfehler als Entwurf', async ({ context, page }) => {
  const state = await fixtures(context);
  await page.goto(`${BASE}/shop-freigabe.html`);
  await showReleased(page);
  await page.locator('[data-action="detail"][data-code="80001"]').click();
  await expect(page.locator('#article-detail')).toBeVisible();
  await page.locator('#field-kurzfristig').check();
  await page.locator('#field-gueltig_bis').fill('');
  await page.locator('[data-day="3"]').uncheck();
  expect(state.approvalWrites).toHaveLength(0);
  await page.locator('#tab-all').click();
  await page.getByRole('checkbox', { name: 'Markieren: Bauernbrot' }).check();
  await page.getByRole('checkbox', { name: 'Markieren: Vollmilch' }).check();
  await page.locator('#bulk-open').click();
  await page.locator('#batch-enable').click();
  state.partial = true;
  await page.locator('#btn-save').click();
  await page.locator('#dl-confirm-ok').click();
  await expect(page.locator('#message')).toContainText('1 von 2');
  await expect(page.locator('#btn-save')).toHaveText('Speichern (1)');
  const first = state.approvalWrites[0].items.find((a) => a.strichcode === '80001');
  expect(first).toMatchObject({ aktiv: true, kurzfristig: true, gueltig_bis: null, verfuegbare_tage: '1,2,4,5,6', edeka_nr: '1001' });
  expect(first.preis).toBeUndefined();
  state.partial = false;
  await page.locator('#btn-save').click();
  await expect(page.locator('#btn-save')).toBeDisabled();
  expect(state.approvalWrites[1].items).toHaveLength(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Artikelfreigabe zeigt alle Warengruppen ohne Blättern und merkt geöffnete Gruppen', async ({ context, page }) => {
  await fixtures(context);
  const many = Array.from({ length: 150 }, (_, i) => ({
    strichcode: String(70000 + i), bezeichnung: `Artikel ${i}`, warengruppe: ['Backwaren', 'Molkerei', 'Obst'][i % 3], preis: 1 + i / 100, edeka_nr: String(i),
  }));
  await page.route('**/api/shop-freigabe**', (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify(new URL(route.request().url()).searchParams.has('articles') ? { success: true, articles: many } : { success: true, freigaben: [] }),
  }));
  await page.goto(`${BASE}/shop-freigabe.html`);
  await expect(page.locator('details[data-group]')).toHaveCount(3);
  await expect(page.locator('.article-row')).toHaveCount(0);
  await expect(page.locator('[data-action="next"], .pagination')).toHaveCount(0);
  await expect(page.locator('details[data-group] summary .count')).toHaveText(['50', '50', '50']);
  await page.locator('details[data-group="Molkerei"] summary').click();
  await expect(page.locator('.article-row')).toHaveCount(50);
  await page.locator('#tab-disabled').click();
  await expect(page.locator('details[data-group="Molkerei"]')).toHaveAttribute('open', '');
  await expect(page.locator('.article-row')).toHaveCount(50);
});

test('Bildpflege unterstützt Datei und Löschen getrennt von Freigabeentwürfen', async ({ context, page }) => {
  const state = await fixtures(context);
  await page.goto(`${BASE}/shop-freigabe.html`);
  await showReleased(page);
  await page.locator('[data-action="detail"][data-code="80001"]').click();
  await page.getByRole('button', { name: 'Bild verwalten' }).click();
  await page.locator('#img-file').setInputFiles({
    name: 'fixture.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCeUAAAAASUVORK5CYII=', 'base64'),
  });
  await page.locator('#img-upload').click();
  await expect(page.locator('#img-dialog')).toBeHidden();
  expect(state.imageWrites[0].dl_bild_base64).toMatch(/^data:image\/png/);
  expect(state.approvalWrites).toHaveLength(0);
  await page.getByRole('button', { name: 'Bild verwalten' }).click();
  await page.locator('#img-delete').click();
  await page.locator('#img-delete-confirm').click();
  await expect(page.locator('#img-dialog')).toBeHidden();
  expect(state.imageWrites[1]).toMatchObject({ dl_artikelnummer: '80001', loeschen: true });
});

test('Bild-Einfügen und Drag-and-drop erhalten die Vorschau bei einem Speicherfehler', async ({ context, page }) => {
  const state = await fixtures(context);
  await page.goto(`${BASE}/shop-freigabe.html`);
  await showReleased(page);
  await page.locator('[data-action="detail"][data-code="80001"]').click();
  for (const kind of ['paste', 'drop']) {
    await page.getByRole('button', { name: 'Bild verwalten' }).click();
    await page.evaluate((kind) => {
      const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCeUAAAAASUVORK5CYII='), (c) => c.charCodeAt(0));
      const transfer = new DataTransfer();
      transfer.items.add(new File([bytes], 'fixture.png', { type: 'image/png' }));
      if (kind === 'paste') document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true }));
      else document.querySelector('#img-drop').dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
    }, kind);
    await expect(page.locator('#img-preview')).toBeVisible();
    await expect(page.locator('#img-upload')).toBeVisible();
    if (kind === 'paste') {
      state.failImage = true;
      await page.locator('#img-upload').click();
      await expect(page.locator('#img-error')).toContainText('nicht gespeichert');
      await expect(page.locator('#img-dialog')).toBeVisible();
      await expect(page.locator('#img-preview')).toBeVisible();
      state.failImage = false;
    }
    await page.locator('#img-upload').click();
    await expect(page.locator('#img-dialog')).toBeHidden();
  }
  expect(state.imageWrites).toHaveLength(3);
  expect(state.approvalWrites).toHaveLength(0);
});

test('CMS erhält die Kundenpflege und öffnet den gemeinsamen Löschprozess sowie die Artikelfreigabe', async ({ context, page }) => {
  await fixtures(context);
  await page.goto(`${BASE}/cms.html`);
  if (!await page.locator('#cms-tab-orders').isVisible()) await page.getByRole('button', { name: 'CMS-Bereich wechseln' }).click();
  await page.locator('#cms-tab-orders').click();
  await page.getByRole('button', { name: 'Kunden laden', exact: true }).click();
  await page.locator('#cms-kunden-list').getByRole('button', { name: 'Bearbeiten' }).click();
  await expect(page.locator('#kd-reset-pw')).toBeVisible();
  const customerPage = context.waitForEvent('page');
  await page.locator('#kd-delete').click();
  const staff = await customerPage;
  await expect(staff.locator('#staff-vorname')).toHaveValue(profile.vorname);
  await expect(staff.locator('#all')).toHaveClass(/active/);
  await expect(staff).toHaveURL(new RegExp(`/shop-konten.html#${ID}$`));
  await page.locator('#kd-close').click();
  const articlePage = context.waitForEvent('page');
  await page.getByRole('link', { name: 'Artikelfreigabe', exact: true }).click();
  const editor = await articlePage;
  await expect(editor.locator('[data-action="detail"]')).toHaveCount(1);
});

test('Checkout behält Warenkorb und Notiz bei Slotkonflikten und leert erst nach bestätigter Bestellung', async ({ context, page }) => {
  const state = await fixtures(context);
  Object.assign(state.account, { shopkonto_status: 'freigegeben', mandatsstatus: 'aktiv', einkaufsberechtigt: true, schapfl_kundennummer: '00012345' });
  await page.goto(`${BASE}/shop.html`);
  const card = page.locator('.shop-card[data-artnr="80001"]');
  await card.locator('[data-add]').click();
  await card.locator('[data-card-qty-inc]').click();
  await card.locator('[data-card-qty-inc]').click();
  if (page.viewportSize().width < 1000) await page.locator('#shop-cart-bar').click();
  await page.locator('#shop-cart-note').fill('Nur Fixture: Bitte Brot nicht schneiden.');
  state.failCheckout = true;
  await page.locator('#shop-checkout-btn').click();
  await expect(page.getByText('Der Abholslot wurde geändert. Bitte neu wählen.', { exact: true })).toBeVisible();
  expect(state.checkouts).toHaveLength(1);
  await expect(page.locator('#shop-cart-note')).toHaveValue('Nur Fixture: Bitte Brot nicht schneiden.');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('dl_shop_cart')).length)).toBe(1);
  state.failCheckout = false;
  await page.locator('#shop-checkout-btn').click();
  await expect(page.getByRole('heading', { name: 'Bestellung aufgegeben!' })).toBeVisible();
  expect(state.checkouts[1].positionen[0].menge).toBe(3);
  expect(state.checkouts[1].anmerkungen).toContain('nicht schneiden');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('dl_shop_cart')).length)).toBe(0);
});

test('Angemeldeter Shop beginnt trotz Historie mit allen Artikeln und öffnet das echte Konto', async ({ context, page }) => {
  await fixtures(context);
  await page.goto(`${BASE}/shop.html`);
  await expect(page.locator('.shop-card')).toHaveCount(master.length);
  if (await page.locator('#shop-menu-btn').isVisible()) {
    await page.locator('#shop-menu-btn').click();
    await page.locator('#shop-menu-account').click();
  } else await page.locator('#shop-user-btn').click();
  await expect(page).toHaveURL(/mein-konto\.html/);
  await page.locator('#mk-tab-orders').click();
  await page.getByRole('link', { name: 'Shopbestellungen mit Wiederbestellung und Nachrichten öffnen' }).click();
  await expect(page).toHaveURL(/shop\.html#bestellungen/);
  await page.locator('[data-order-filter="all"]').click();
  await expect(page.locator('#shop-content')).toContainText('ALT-01');
});

test('Kiosk zeigt den Antragsmerker und öffnet dieselben Konto- und Artikeleditoren wie das CMS', async ({ context, page }) => {
  const state = await fixtures(context);
  Object.assign(state.account, { shopkonto_status: 'beantragt', mandatsstatus: 'beantragt' });
  await context.addInitScript((hash) => sessionStorage.setItem('cms_auth_ok', hash), PW_HASH);
  await page.goto(`${BASE}/kiosk.html`);
  const link = page.locator('[data-shop-accounts]');
  await expect(page.locator('#k-shop-account-badge')).toHaveText('1');
  if (!await link.isVisible()) await page.locator('.k-head-mehr').click();
  const customerPage = context.waitForEvent('page');
  await link.click();
  const staff = await customerPage;
  await staff.waitForLoadState('domcontentloaded');
  await expect(staff.getByRole('button', { name: 'Einkauf freigeben', exact: true })).toBeVisible();
  await expect(staff).toHaveURL(/shop-konten/);
  const articlePage = context.waitForEvent('page');
  await page.getByRole('link', { name: 'Artikelfreigabe', exact: true }).click();
  const editor = await articlePage;
  await expect(editor.locator('.article-row')).toHaveCount(master.length);
  await expect(editor).toHaveURL(/shop-freigabe/);
});

test('Personal trägt Gläubiger-ID, Anschrift und Mandatstext im Einstellungsdialog ein', async ({ context, page }, testInfo) => {
  const state = await fixtures(context);
  await page.goto(`/shop-konten.html`);
  const dialog = page.getByRole('dialog', { name: 'Lastschrift-Einstellungen', exact: true });
  await expect(dialog).toBeHidden();
  await expect(page.locator('.workspace-content #sepa-form')).toHaveCount(0);
  await page.getByRole('button', { name: 'Lastschrift-Einstellungen öffnen', exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect(page.locator('#sepa-status')).toContainText('Fehlt noch');
  await expect(page.locator('#sepa-creditor_id')).toBeEnabled();
  const geometry = await dialog.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const footer = element.querySelector('.modal-foot').getBoundingClientRect();
    return {
      left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom,
      footerTop: footer.top, footerBottom: footer.bottom, width: innerWidth, height: innerHeight,
      horizontalOverflow: element.scrollWidth > element.clientWidth,
    };
  });
  expect(geometry.left).toBeGreaterThanOrEqual(0);
  expect(geometry.top).toBeGreaterThanOrEqual(0);
  expect(geometry.right).toBeLessThanOrEqual(geometry.width);
  expect(geometry.bottom).toBeLessThanOrEqual(geometry.height);
  expect(geometry.footerTop).toBeGreaterThan(geometry.top);
  expect(geometry.footerBottom).toBeLessThanOrEqual(geometry.height);
  expect(geometry.horizontalOverflow).toBe(false);
  await page.screenshot({ path: testInfo.outputPath('lastschrift-einstellungen-light.png') });
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.screenshot({ path: testInfo.outputPath('lastschrift-einstellungen-dark.png') });
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  await page.fill('#sepa-creditor_id', 'DE98ZZZ09999999999');
  await page.fill('#sepa-creditor_name', 'Dorfladen Oberornau UG (haftungsbeschränkt)');
  await page.fill('#sepa-creditor_address', 'Hauptstraße 1, 12345 Oberornau');
  await page.click('#sepa-standard');
  await expect(page.locator('#sepa-text')).toHaveValue(/Dorfladen Oberornau UG .* SEPA-Basis-Lastschrift/);
  await page.click('#sepa-save');
  await expect(page.locator('#sepa-status')).toHaveText('Eingerichtet');
  await expect(page.locator('#sepa-msg')).toContainText('Gespeichert');
  expect(state.sepaSaves).toHaveLength(1);
  expect(state.sepaSaves[0]).toMatchObject({ action: 'save_sepa_config', creditor_id: 'DE98ZZZ09999999999' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Lastschrift-Einstellungsdialog verwirft Entwürfe ohne Kundenbearbeitung oder Fokus zu verlieren', async ({ context, page }) => {
  const state = await fixtures(context);
  Object.assign(state.account, { mandatsstatus: 'beantragt', shopkonto_status: 'beantragt' });
  state.sepa = { config: { ...mandate }, verfuegbar: true, gespeichert: true };
  await page.goto(`${BASE}/shop-konten.html`);
  await page.locator(`[data-customer="${ID}"]`).click();
  await page.locator('#staff-vorname').fill('Anna-Entwurf');
  const opener = page.getByRole('button', { name: 'Lastschrift-Einstellungen öffnen', exact: true });
  for (const close of ['escape', 'sepa-close', 'sepa-cancel']) {
    await opener.click();
    await expect(page.locator('#sepa-creditor_name')).toBeEnabled();
    await expect(page.locator('#sepa-creditor_name')).toHaveValue(mandate.creditor_name);
    await page.locator('#sepa-creditor_name').fill('Ungespeicherter Entwurf');
    await page.locator('#sepa-close').focus();
    await page.keyboard.press('Tab');
    await expect(page.locator('#sepa-creditor_id')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator('#sepa-close')).toBeFocused();
    if (close === 'escape') await page.keyboard.press('Escape');
    else await page.locator(`#${close}`).click();
    await expect(page.locator('#sepa-dialog')).toBeHidden();
    await expect(opener).toBeFocused();
    await expect(page.locator('#staff-vorname')).toHaveValue('Anna-Entwurf');
    await expect(page.getByRole('tab', { name: 'Kundendaten', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(new RegExp(`#${ID}$`));
  }
  expect(state.sepaSaves).toHaveLength(0);
  expect(state.decisions).toHaveLength(0);
});

test('Lastschrift-Einstellungsdialog zeigt Lade- und Speicherfehler und bewahrt die Eingaben', async ({ context, page }) => {
  const state = await fixtures(context);
  state.sepa = { config: { ...mandate }, verfuegbar: true, gespeichert: true };
  state.failSepaLoad = true;
  await page.goto(`${BASE}/shop-konten.html`);
  await page.locator('#sepa-settings-open').click();
  await expect(page.locator('#sepa-msg')).toHaveText('Lastschrift-Einstellungen konnten nicht geladen werden.');
  await expect(page.locator('#sepa-creditor_id')).toBeDisabled();
  await expect(page.locator('#sepa-save')).toBeDisabled();
  state.failSepaLoad = false;
  await page.locator('#sepa-reload').click();
  await expect(page.locator('#sepa-creditor_name')).toBeEnabled();
  await page.locator('#sepa-creditor_name').fill('Geänderter Testbetrieb');
  state.failSepaSave = true;
  await page.locator('#sepa-save').click();
  await expect(page.locator('#sepa-msg')).toHaveText('Lastschrift-Einstellungen wurden nicht gespeichert.');
  await expect(page.locator('#sepa-dialog')).toBeVisible();
  await expect(page.locator('#sepa-creditor_name')).toHaveValue('Geänderter Testbetrieb');
  expect(state.sepaSaves).toHaveLength(0);
  state.failSepaSave = false;
  let releaseSave;
  state.sepaSaveGate = new Promise((resolve) => { releaseSave = resolve; });
  await page.locator('#sepa-save').click();
  await expect(page.locator('#sepa-save')).toBeDisabled();
  await expect(page.locator('#sepa-close')).toBeDisabled();
  await expect(page.locator('#sepa-cancel')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.locator('#sepa-dialog')).toBeVisible();
  releaseSave();
  await expect(page.locator('#sepa-msg')).toContainText('Gespeichert');
  await expect(page.locator('#sepa-save')).toBeEnabled();
  expect(state.sepaSaves).toHaveLength(1);
  await page.locator('#sepa-close').click();
  await page.locator('#sepa-settings-open').click();
  await expect(page.locator('#sepa-creditor_name')).toHaveValue('Geänderter Testbetrieb');
});

test('Mein Konto erklärt den Weg zum Online-Einkauf Schritt für Schritt', async ({ context, page }) => {
  const state = await fixtures(context);
  await page.goto(`${BASE}/mein-konto.html`);
  await expect(page.locator('#mk-schritte li')).toHaveCount(5);
  await expect(page.locator('#mk-schritte li.aktuell')).toHaveAttribute('data-step', 'antrag');
  await expect(page.locator('#mk-jetzt-aktion')).toBeVisible();
  await expect(page.locator('#mk-shopkonto-hinweis')).toContainText('Nächster Schritt');
  await page.locator('#mk-jetzt-aktion').click();
  await expect(page.locator('#mk-sepa')).toHaveAttribute('open', '');
  Object.assign(state.account, { shopkonto_status: 'beantragt', mandatsstatus: 'beantragt' });
  await page.reload();
  await expect(page.locator('#mk-schritte li.aktuell')).toHaveAttribute('data-step', 'pruefung');
  await expect(page.locator('#mk-shopkonto-hinweis')).toContainText('Sie müssen nichts tun');
  await expect(page.locator('#mk-jetzt-aktion')).toBeHidden();
  Object.assign(state.account, { shopkonto_status: 'widerrufen', mandatsstatus: 'widerrufen', iban_maskiert: 'DE64 **** 1169' });
  await page.reload();
  await expect(page.locator('#mk-shopkonto-badge')).toContainText('widerrufen');
  await expect(page.locator('#mk-shopkonto-hinweis')).toContainText('neuen Antrag');
  await expect(page.locator('#mk-shopkonto-hinweis')).not.toContainText('vorbereitet');
  await expect(page.locator('#mk-shopkonto-detail')).not.toContainText('IBAN');
  await expect(page.locator('#mk-jetzt-aktion')).toHaveText('Neuen Antrag stellen');
  Object.assign(state.account, { shopkonto_status: 'freigegeben', mandatsstatus: 'aktiv', einkaufsberechtigt: true, schapfl_kundennummer: '00012345' });
  await page.reload();
  await expect(page.locator('#mk-schritte li.erledigt')).toHaveCount(5);
  await expect(page.locator('#mk-shopkonto-hinweis')).toContainText('bestellen');
});

for (const statusLoadFails of [false, true]) {
  test(`Lastschriftantrag bestätigt die Übermittlung sichtbar ${statusLoadFails ? 'auch bei anschließendem Statusladefehler' : 'mit aktuellem Kontostatus'}`, async ({ context, page }) => {
    const state = await fixtures(context);
    state.failAccountAfterApply = statusLoadFails;
    await page.goto(`${BASE}/mein-konto.html`);
    await page.locator('#mk-jetzt-aktion').click();
    await page.locator('#mk-iban').fill('DE89370400440532013000');
    await page.locator('#mk-sepa-zustimmung').check();
    await page.locator('#mk-sepa-antrag').click();
    const confirmation = page.locator('#mk-konto-meldung');
    await expect(confirmation).toContainText('Ihr Antrag wurde erfolgreich übermittelt.');
    await expect(confirmation).toBeFocused();
    await expect(confirmation).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#mk-sepa')).toBeHidden();
    await expect(page.locator('#mk-iban')).toHaveValue('');
    await expect(page.locator('#mk-sepa-zustimmung')).not.toBeChecked();
    expect(state.applications).toHaveLength(1);
    expect(state.account.mandatsstatus).toBe('beantragt');
    expect(state.account.einkaufsberechtigt).toBe(false);
    if (statusLoadFails) {
      await expect(confirmation).toContainText('Kontostatus konnte nicht neu geladen werden');
      await expect(confirmation).toContainText('keinen weiteren Antrag');
    } else {
      await expect(page.locator('#mk-shopkonto-badge')).toContainText('wird geprüft');
    }
  });
}

test('Antragsfehler erhält Eingaben und ein veralteter Freigabestatus gibt keine Karte frei', async ({ context, page }) => {
  const state = await fixtures(context);
  await page.goto(`${BASE}/mein-konto.html`);
  await page.locator('#mk-sepa summary').click();
  await page.locator('#mk-sepa-strasse').fill('Geänderte Fixture 2');
  await page.locator('#mk-iban').fill('DE89370400440532013000');
  await page.locator('#mk-sepa-zustimmung').check();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('#mk-sepa-strasse')).toHaveValue('Geänderte Fixture 2');
  await expect(page.locator('#mk-sepa')).toHaveAttribute('open', '');
  state.failApply = true;
  await page.locator('#mk-sepa-antrag').click();
  await expect(page.locator('#mk-sepa-fehler')).toContainText('nicht gespeichert');
  await expect(page.locator('#mk-konto-meldung')).toBeHidden();
  await expect(page.locator('#mk-iban')).toHaveValue('DE89370400440532013000');
  await expect(page.locator('#mk-sepa-zustimmung')).toBeChecked();
  await expect(page.locator('#mk-sepa-antrag')).toBeEnabled();
  Object.assign(state.account, { shopkonto_status: 'freigegeben', mandatsstatus: 'aktiv', email_verifiziert: false });
  await page.reload();
  await expect(page.locator('#mk-shopkonto-badge')).toContainText('gesperrt');
  await expect(page.locator('#mk-kundenkarte')).toBeHidden();
  await page.locator('#mk-verify-resend').click();
  await expect(page.locator('#mk-konto-meldung')).toContainText('Bestätigungslink');
  expect(state.applications.at(-1).action).toBe('resend_verification');
  state.failAccount = true;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('#mk-shopkonto-badge')).toHaveText('Stand nicht aktuell');
  await expect(page.locator('#mk-sepa')).toBeHidden();
  await expect(page.locator('#mk-kundenkarte')).toBeHidden();
});

test('Hell/Dunkel, nutzbare Arbeitsfläche, Tastatur und Dialoggrenzen bleiben auf jeder Ansicht bedienbar', async ({ context, page }) => {
  await fixtures(context);
  for (const theme of ['light', 'dark']) {
    for (const target of [
      { url: 'mein-konto.html', workspace: '.mk-box' },
      { url: 'shop-konten.html', workspace: '.workspace-content' },
      { url: 'shop-freigabe.html', workspace: '#workspace' },
    ]) {
      await page.goto(`${BASE}/${target.url}`);
      await page.evaluate((theme) => document.documentElement.setAttribute('data-theme', theme), theme);
      const box = await page.locator(target.workspace).boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(page.viewportSize().height / 2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    if (page.viewportSize().width < 1000) await page.locator('#tab-released').click();
    await page.locator('[data-action="detail"][data-code="80001"]').click();
    const fieldArea = await page.locator('#article-detail').evaluate((pane) => {
      let top = Math.max(0, pane.getBoundingClientRect().top);
      let bottom = Math.min(innerHeight, pane.getBoundingClientRect().bottom);
      for (let parent = pane.parentElement; parent; parent = parent.parentElement) {
        if (getComputedStyle(parent).overflowY !== 'visible') {
          const box = parent.getBoundingClientRect();
          top = Math.max(top, box.top);
          bottom = Math.min(bottom, box.bottom);
        }
      }
      return Math.max(0, bottom - top);
    });
    expect(fieldArea).toBeGreaterThanOrEqual(page.viewportSize().height / 2);
    await page.locator('#release-panel-80001').scrollIntoViewIfNeeded();
    const panelBox = await page.locator('#release-panel-80001').boundingBox();
    expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(page.viewportSize().height);
    const release = page.locator('#field-kurzfristig');
    await release.focus();
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      const style = getComputedStyle(document.activeElement);
      return { width: style.outlineWidth, type: style.outlineStyle };
    });
    expect(parseFloat(focus.width)).toBeGreaterThanOrEqual(2);
    expect(focus.type).not.toBe('none');
    await page.getByRole('button', { name: 'Bild verwalten' }).click();
    const dialog = page.locator('#img-dialog');
    await expect(dialog).toBeVisible();
    const dialogBox = await dialog.boundingBox();
    expect(dialogBox.x).toBeGreaterThanOrEqual(0);
    expect(dialogBox.x + dialogBox.width).toBeLessThanOrEqual(page.viewportSize().width);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    const button = page.locator('[data-action="image"]');
    if (page.viewportSize().width < 600 || await page.evaluate(() => matchMedia('(pointer:coarse)').matches)) {
      expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
  }
});
