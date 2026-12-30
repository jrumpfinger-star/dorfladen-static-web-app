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

async function expectCompactCustomerForm(root) {
  for (const key of ['vorname', 'nachname', 'email', 'telefon', 'strasse', 'plz', 'ort']) {
    const input = root.locator(`#staff-${key}`);
    await expect(input).toBeInViewport({ ratio: 1 });
    expect((await input.boundingBox()).height, `${key}: Trefferfläche`).toBeGreaterThanOrEqual(44);
    await expect(root.locator(`label[for="staff-${key}"]>.field-label`)).toBeVisible();
  }
  await expect(root.locator('#profile-form [name="aktiv"]')).toBeInViewport({ ratio: 1 });
  await expect(root.getByRole('button', { name: 'Kundendaten speichern', exact: true })).toBeInViewport({ ratio: 1 });
  await expect(root.locator('#profile-form [data-action="reset"]')).toBeInViewport({ ratio: 1 });
  const scrolling = await root.locator('#account').evaluate((account) => ({
    top: account.scrollTop, excess: account.scrollHeight - account.clientHeight,
  }));
  expect(scrolling.top).toBe(0);
  expect(scrolling.excess, 'vollständiges Standardformular ohne Scrollweg').toBeLessThanOrEqual(1);
}

async function fixtures(context, { loggedIn = true } = {}) {
  const state = {
    account: {
      profil: { ...profile }, konto_status: 'aktiv', email_verifiziert: true,
      shopkonto_status: '', mandatsstatus: 'kein_mandat', einkaufsberechtigt: false,
      schapfl_kundennummer: '', iban_maskiert: '', sepa_antrag_verfuegbar: true,
      sepa_textversion: mandate.version, sepa_mandatstext: mandate.text,
      prozess: { status: '', mail_status: '', manual_task: '', ereignisse: [] },
      notification_preferences: { email: true, push: true }, etag: 'W/"1"',
    },
    sepa: { config: {}, verfuegbar: false, gespeichert: false }, sepaSaves: [],
    failSepaLoad: false, failSepaSave: false, sepaSaveGate: null,
    applications: [], decisions: [], registrations: [], registrationKeys: [], approvalWrites: [], imageWrites: [], checkouts: [],
    mandateAvailable: true, failMandateConfig: false, publicMandate: { ...mandate },
    registrationError: '', registrationResult: { success: true, mandate_application: { success: true, status: 'beantragt' } },
    staffCustomers: null, mandatePrintRequests: [], shopOrders: null, reorderPreviews: [],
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
    partial: false, failApproval: false, imageRows: [], imageReadGate: null,
    urls: [], failAccount: false, failAccountAfterApply: false, failApply: false, failImage: false, failCheckout: false,
    reserveApplyThenFail: false, applyWarning: '', applyCopyStatus: '',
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
    contentType: 'text/javascript', body: `window.lucide={createIcons:function(){
      document.querySelectorAll('i[data-lucide]').forEach(function(icon){
        var svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
        Array.from(icon.attributes).forEach(function(attribute){svg.setAttribute(attribute.name,attribute.value);});
        svg.setAttribute('width','20');svg.setAttribute('height','20');
        svg.setAttribute('aria-hidden','true');icon.replaceWith(svg);
      });
    }};`,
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
      if (state.imageReadGate) await state.imageReadGate;
      return json(state.imageRows);
    }
    if (path === '/api/shop-admin') return json({ success: true, kunden: [{ ...profile, id: ID, etag: 'W/"1"', aktiv: true }] });
    if (path === '/api/shop-articles') return json({
      success: true, articles: master.map((a) => ({ ...a, artikelnummer: a.strichcode, vk: a.preis, einheit: 'Stück', menge: '500 g' })),
      categories: ['Backwaren', 'Molkerei'], bestsellers: [],
    });
    if (path === '/api/shop-favorites') return json({ success: true, favorites: [] });
    if (path === '/api/shop-order' && req.method() === 'POST' && url.searchParams.get('action') === 'reorder-preview') {
      state.reorderPreviews.push(body);
      if (state.failReorderPreview) return json({ success: false, error: 'Artikel und Abholzeiten können gerade nicht geprüft werden. Ihr Warenkorb bleibt unverändert. Bitte versuchen Sie es erneut.' }, 503);
      return json({
        success: true, abholslot: body.abholslot,
        hinweis: 'Geprüft sind Katalog und Freischaltung am gewählten Abholtag; es wurden keine Artikel übernommen.',
        positionen: body.positionen.map((p) => ({
          strichcode: p.strichcode, katalog_bestellbar: !(state.reorderBlocked || []).includes(p.strichcode),
          freigeschaltet_am_abholtag: !(state.reorderBlocked || []).includes(p.strichcode),
          bezeichnung: master.find((a) => a.strichcode === p.strichcode).bezeichnung,
          einheit: 'Stück', einzelpreis: state.reorderPrice || master.find((a) => a.strichcode === p.strichcode).preis,
          grund: (state.reorderBlocked || []).includes(p.strichcode) ? 'Der Artikel ist für diesen Abholtag nicht für den Shop freigegeben.' : null,
        })),
      });
    }
    if (path === '/api/shop-order' && req.method() === 'POST') {
      state.checkouts.push(body);
      return state.failCheckout
        ? json({ success: false, error: 'Der Abholslot wurde geändert. Bitte neu wählen.' }, 409)
        : json({ success: true, bestellnummer: 'FIXTURE-02', gesamtsumme: 12.3, abholdatum: body.abholslot.datum, notification: state.checkoutNotification });
    }
    if (path === '/api/shop-order' && state.failShopOrders) return json({ success: false, error: 'Shopbestellungen konnten nicht geladen werden.' }, 503);
    if (path === '/api/shop-order') return json({ success: true, orders: state.shopOrders || [{
      bestellnummer: 'ALT-01', status: 3, gesamtsumme: 4.1, createdon: '2025-01-01',
      positionen: [{ artikelnummer: '80001', bezeichnung: 'Bauernbrot', menge: 1 }],
    }] });
    if (path === '/api/lunch-order') return json({ success: true, orders: [] });
    if (path === '/api/auth-profile') {
      if (body) account.profil = { ...account.profil, ...body };
      return json({ success: true, profil: account.profil, kunde: account.profil });
    }
    if (path === '/api/auth-register') {
      state.registrations.push(body);
      state.registrationKeys.push(req.headers()['idempotency-key']);
      return state.registrationError
        ? json({ success: false, error: state.registrationError }, 400)
        : json(state.registrationResult);
    }
    if (path === '/api/shop-account') {
      if (url.searchParams.get('scope') === 'config') return state.failMandateConfig
        ? json({ success: false, error: 'Lastschrift kann gerade nicht geprüft werden.' }, 503)
        : json({ success: true, verfuegbar: state.mandateAvailable, mandat: state.publicMandate });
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
        if (state.accountGate) await state.accountGate;
        if (state.failAccount) return json({ success: false, error: 'Kontodienst nicht verfügbar.' }, 503);
        if (url.searchParams.get('scope') === 'staff') return json({ success: true, kunden: state.staffCustomers || [{
          ...account.profil, id: ID, etag: 'W/"1"', aktiv: true, kontoinhaber: 'Anna Beispiel', ...account,
        }] });
        return json({ success: true, account });
      }
      if (req.method() === 'POST') {
        if (body.action === 'save_notification_preferences') {
          account.notification_preferences = { ...body.notification_preferences };
          state.savedPreferences = body;
          return json({ success: true, account });
        }
        if (body.action === 'apply' && state.reserveApplyThenFail) {
          state.reserveApplyThenFail = false;
          account.prozess.wiederholungsschluessel = req.headers()['idempotency-key'];
          state.applications.push({ ...body, key: req.headers()['idempotency-key'] });
          return json({ success: false, error: 'Der Nachweisstatus ist unklar. Bitte denselben Antrag wiederaufnehmen.' }, 503);
        }
        if (body.action === 'apply' && state.failApply) return json({ success: false, error: 'Der Antrag wurde nicht gespeichert.' }, 503);
        state.applications.push({ ...body, key: req.headers()['idempotency-key'] });
        if (body.action === 'apply') {
          Object.assign(account, { shopkonto_status: 'beantragt', mandatsstatus: 'beantragt', iban_maskiert: 'DE89 **** **** 3000' });
          account.prozess.mail_status = state.applyCopyStatus;
          delete account.prozess.wiederholungsschluessel;
        }
        if (body.action === 'apply' && state.failAccountAfterApply) state.failAccount = true;
        if (body.action === 'withdraw') {
          Object.assign(account, { shopkonto_status: 'widerrufen', mandatsstatus: 'widerrufen', einkaufsberechtigt: false });
          account.prozess.manual_task = 'schapfl_sperren';
        }
        return json({ success: true, warning: body.action === 'apply' ? state.applyWarning : '' });
      }
      state.decisions.push(body);
      if (body.decision === 'change_number') {
        if (state.failNumberChange) return json({ success: false, error: 'Diese Schapfl-Kundennummer ist bereits einem anderen Konto zugeordnet.' }, 409);
        const old = account.schapfl_kundennummer;
        account.schapfl_kundennummer = body.schapfl_kundennummer;
        account.prozess.ereignisse = [{ typ: 'schapfl_kundennummer_geaendert', alte_nummer: old, neue_nummer: body.schapfl_kundennummer, grund: body.grund }];
      }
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
      if (state.failApproval) return json({ success: false, error: 'Freigaben wurden nicht gespeichert.' }, 503);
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

test('Fakturierte Shopbestellungen bleiben offen und zeigen den richtigen Fortschritt', async ({ context, page }) => {
  const state = await fixtures(context);
  state.shopOrders = [6, 5, 2, 3, 4].map((status) => ({
    id: `order-${status}`, bestellnummer: `DL-STATUS-${status}`, status, gesamtsumme: 4.1,
    bestelldatum: '2026-12-24T10:00:00Z', abholdatum: '2099-12-30',
    positionen: [{ artikelnummer: '80001', bezeichnung: 'Bauernbrot', menge: 1 }],
  }));
  await context.route('**/api/fleisch-order**', (route) => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ success: true, bestellungen: [] }),
  }));
  await page.goto(`${BASE}/shop.html#bestellungen`);
  const cards = page.locator('.shop-order-card');
  await expect(cards).toHaveCount(3);
  const packed = page.locator('.shop-order-card.s6');
  await expect(packed.locator('.shop-order-summary-status')).toHaveText('Paketiert');
  await packed.locator('[data-order-toggle]').click();
  await expect(packed.locator('.soc-label.active')).toHaveText('Paketiert');
  const invoiced = page.locator('.shop-order-card.s5');
  await expect(invoiced.locator('.shop-order-summary-status')).toHaveText('Fakturiert');
  await invoiced.locator('[data-order-toggle]').click();
  await expect(invoiced.locator('.soc-label.active')).toHaveText('Fakturiert');
  await expect(invoiced.locator('.soc-label.done')).toHaveText(['Neu', 'Packen', 'Paketiert']);
  await expect(invoiced.locator('[data-shop-comment]')).toBeVisible();
  await expect(invoiced.locator('[data-cancel-order]')).toHaveCount(0);
  await expect(page.locator('.shop-order-card.s2 .soc-label.active')).toHaveText('Bereit');
  for (const theme of ['light', 'dark']) {
    await page.locator('html').evaluate((html, value) => html.setAttribute('data-theme', value), theme);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const labels = await invoiced.locator('.soc-label').evaluateAll((nodes) => nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      return { left: rect.left, right: rect.right };
    }));
    for (let i = 1; i < labels.length; i++) expect(labels[i].left).toBeGreaterThanOrEqual(labels[i - 1].right);
  }
  await page.locator('[data-order-filter="all"]').click();
  await expect(cards).toHaveCount(5);
  await expect(page.locator('.shop-order-card.s3 .soc-label.active')).toHaveText('Abgeholt');
  await expect(page.locator('.shop-order-card.s4 .soc-label.cancel')).toHaveText('Storniert');
});

test('TC-BF-31,33: Konto lädt eigene Shopbestellungen zusätzlich und speichert die Kanalwahl @ohne-layout', async ({ context, page }) => {
  const state = await fixtures(context);
  await context.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { get: () => 'denied' });
    Notification.requestPermission = () => Promise.resolve('denied');
  });
  state.shopOrders = [
    { bestellnummer: 'DL-KONTO-1', status: 1, abholdatum: '2099-12-30', gesamtsumme: 3, positionen: [{ menge: 2 }] },
    { bestellnummer: 'DL-KONTO-2', status: 6, abholdatum: '2099-12-30', gesamtsumme: 3, positionen: [{ menge: 1 }],
      lieferabweichungen: ['Brot: bestellt 2 Stk → geliefert 1 Stk; Grund: Nur ein Brot verfügbar'] },
    { bestellnummer: 'DL-KONTO-3', status: 4, abholdatum: '2099-12-30', gesamtsumme: 0, positionen: [],
      storno_grund: 'Lieferung ausgeblieben' },
  ];
  await page.goto(BASE + '/mein-konto.html');
  await expect(page.locator('#mk-shop-liste')).toContainText('DL-KONTO-1');
  await expect(page.locator('#mk-shop-liste')).toContainText('Angenommen');
  await expect(page.locator('#mk-liste')).toContainText('keine Mittagstischbestellung');
  await page.locator('#mk-notifications summary').click();
  await expect(page.locator('#mk-push-status')).toContainText('gesperrt');
  await page.getByRole('button', { name: 'Push auf diesem Gerät aktivieren' }).click();
  await expect(page.locator('#mk-push-status')).toContainText('nicht freigegeben');
  await page.getByLabel('Nachrichten erhalten über').selectOption('push');
  await page.getByRole('button', { name: 'Auswahl speichern', exact: true }).click();
  await expect.poll(() => state.savedPreferences).toMatchObject({ action: 'save_notification_preferences', etag: 'W/"1"', notification_preferences: { email: false, push: true } });
  await expect(page.locator('#mk-push-status')).not.toHaveText('');
  await page.reload();
  await expect(page.getByLabel('Nachrichten erhalten über')).toHaveValue('push');
  await page.getByRole('button', { name: 'Bestellungen', exact: true }).click();
  await page.getByText('Lieferabweichungen', { exact: true }).click();
  await expect(page.getByText('Brot: bestellt 2 Stk → geliefert 1 Stk; Grund: Nur ein Brot verfügbar', { exact: true })).toBeVisible();
  await expect(page.getByText('Lieferung ausgeblieben', { exact: false })).toBeVisible();
  state.failShopOrders = true;
  await page.getByRole('button', { name: 'Bestellungen erneut laden' }).click();
  await expect(page.locator('#mk-shop-liste')).toContainText('konnten nicht geladen werden');
  await expect(page.locator('#mk-liste')).toContainText('keine Mittagstischbestellung');
  state.failShopOrders = false;
  await page.getByRole('button', { name: 'Bestellungen erneut laden' }).click();
  await expect(page.locator('#mk-shop-liste')).toContainText('DL-KONTO-1');
});

test('Schapfl-Kundennummer lässt sich bestätigt ändern und behält bei Fehlern die Eingaben', async ({ context, page }, testInfo) => {
  const state = await fixtures(context);
  Object.assign(state.account, { shopkonto_status: 'freigegeben', mandatsstatus: 'aktiv', schapfl_kundennummer: '00012345' });
  await page.goto(`${BASE}/shop-konten.html`);
  await page.locator('#all').click();
  await expect(page.locator('[data-customer]')).toBeVisible();
  if (!await page.locator('#tab-approval').isVisible()) await page.locator('[data-customer]').click();
  await page.locator('#tab-approval').click();
  await page.getByRole('button', { name: 'Schapfl-Kundennummer ändern', exact: true }).click();
  const dialog = page.locator('#decision-dialog');
  await expect(dialog).toContainText('Sie bleibt für diesen Kunden reserviert');
  await page.locator('#decision-cancel').click();
  expect(state.decisions).toEqual([]);
  await page.getByRole('button', { name: 'Schapfl-Kundennummer ändern', exact: true }).click();
  await dialog.getByLabel('Neue Schapfl-Kundennummer', { exact: true }).fill('00054321');
  await dialog.locator('[name="schapfl_bestaetigt"]').check();
  await dialog.locator('[name="grund"]').fill('Zuordnung manuell geprüft');
  const typography = await dialog.evaluate((el) => {
    const body = getComputedStyle(el.querySelector('.modal-body p'));
    return Array.from(el.querySelectorAll('input:not([type="checkbox"]),textarea')).map((field) => {
      const style = getComputedStyle(field);
      return { family: style.fontFamily === body.fontFamily, size: style.fontSize === body.fontSize, weight: style.fontWeight };
    });
  });
  expect(typography.every((field) => field.family && field.size && field.weight === '400')).toBe(true);
  const bounds = await dialog.boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(page.viewportSize().width + 1);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(page.viewportSize().height + 1);
  await page.screenshot({ path: testInfo.outputPath('schapfl-nummer-aendern.png') });
  state.failNumberChange = true;
  await page.locator('#decision-submit').click();
  await expect(page.locator('#decision-error')).toContainText('bereits einem anderen Konto');
  await expect(dialog.getByLabel('Neue Schapfl-Kundennummer', { exact: true })).toHaveValue('00054321');
  await expect(page.locator('.approval-panel .number')).toHaveText('00012345');
  state.failNumberChange = false;
  await page.locator('#decision-submit').click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator('.approval-panel .number')).toHaveText('00054321');
  expect(state.decisions.at(-1)).toMatchObject({ decision: 'change_number', etag: 'W/"1"', schapfl_kundennummer: '00054321', schapfl_bestaetigt: true, grund: 'Zuordnung manuell geprüft' });
  expect(state.account.shopkonto_status).toBe('freigegeben');
  expect(state.account.mandatsstatus).toBe('aktiv');
  await page.locator('#tab-history').click();
  await expect(page.locator('#account')).toContainText('00012345 → 00054321');
});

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
  expect(await page.locator('#customer-list').evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await page.locator(`[data-customer="${ID}"]`).click();
  const viewport = page.viewportSize();
  for (const size of [viewport, { width: viewport.width + 80, height: viewport.height + 80 }]) {
    await page.setViewportSize(size);
    for (const name of ['Kundendaten', 'Freigabe', 'Mandat', 'Verlauf']) {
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
  await page.locator('#account').evaluate((element) => { element.scrollTop = 0; });
  await page.screenshot({ path: testInfo.outputPath('onlinekonten-full-width.png'), fullPage: true });
});

test('Kompakte Kundenpflege zeigt alle Felder und Aktionen ohne Scrollen und erhält Entwürfe im Info-Dialog', async ({ context, page }, testInfo) => {
  const state = await fixtures(context);
  Object.assign(state.account, { mandatsstatus: 'beantragt', shopkonto_status: 'beantragt' });
  await page.goto(`${BASE}/shop-konten.html`);
  await page.evaluate(() => { if (!document.getElementById('env-banner')) document.body.style.paddingTop = '28px'; });
  if (page.viewportSize().width < 600) await page.locator(`[data-customer="${ID}"]`).click();
  await page.getByRole('tab', { name: 'Kundendaten', exact: true }).click();
  await expectCompactCustomerForm(page);
  await expect(page.locator('#staff-email')).toHaveAccessibleName('E-Mail');
  await expect(page.locator('#staff-email')).toHaveAccessibleDescription('· bestätigt');
  await expect(page.locator('.customer-title+p')).toHaveCount(0);
  await expect(page.locator('.workspace-foot')).toHaveCount(0);
  const tools = await page.locator('.workspace-tools').boundingBox();
  expect(tools.height, 'Filter, Einstellungen, Aktualisieren und Info in einer Zeile').toBeLessThanOrEqual(50);
  if (page.viewportSize().width < 600) await expect(page.locator('#account-overview')).toBeHidden();
  await page.locator('#staff-vorname').fill('Entwurf');
  await page.locator('#workspace-info-open').click();
  await expect(page.locator('#workspace-info-dialog')).toContainText('Gemeinsame Personalsitzung');
  await expect(page.locator('#workspace-info-dialog')).toContainText('Schapfl wird ausschließlich manuell abgeglichen');
  await expect(page.locator('#workspace-info-dialog')).toContainText('Kundenfreigabe ≠ Artikelfreigabe');
  await page.keyboard.press('Escape');
  await expect(page.locator('#workspace-info-open')).toBeFocused();
  await expect(page.locator('#staff-vorname')).toHaveValue('Entwurf');
  await expect(page.locator('#dl-confirm-overlay')).toHaveCount(0);
  await expectCompactCustomerForm(page);
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
    await page.screenshot({ path: testInfo.outputPath(`kunden-kompakt-${theme}.png`), fullPage: true });
  }
  expect(state.decisions).toEqual([]);
});

test('Freigabe ist direkt erreichbar und Mandat scrollt unter festen Reitern', async ({ context, page }, testInfo) => {
  const state = await fixtures(context);
  Object.assign(state.account, { mandatsstatus: 'beantragt', shopkonto_status: 'beantragt', iban_maskiert: 'DE89 **** **** 3000' });
  state.mandateProof.mandatstext = Array(80).fill('Vollständiger historischer Mandatstext zur Prüfung.').join('\n');
  await page.goto(`${BASE}/shop-konten.html`);
  await page.evaluate(() => { if (!document.getElementById('env-banner')) document.body.style.paddingTop = '28px'; });
  if (page.viewportSize().width < 600) await page.locator(`[data-customer="${ID}"]`).click();
  await expect(page.getByRole('tab', { name: 'Freigabe', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#approval-form')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Einkauf freigeben', exact: true })).toBeInViewport({ ratio: 1 });
  for (const name of ['Einkauf freigeben', 'Begründet ablehnen', 'Geprüfte Kontolöschung beginnen']) {
    const sizes = await page.getByRole('button', { name, exact: true }).evaluate((button) => {
      const range = document.createRange();
      range.selectNodeContents(button);
      const style = getComputedStyle(button);
      return {
        actual: button.getBoundingClientRect().width,
        natural: range.getBoundingClientRect().width + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth),
      };
    });
    expect(sizes.actual, `${name}: keine gestreckte Formularbreite`).toBeLessThanOrEqual(Math.ceil(sizes.natural) + 1);
  }
  expect(await page.locator('#account').evaluate((element) => element.scrollTop)).toBe(0);
  await expect(page.locator('#mandate-proof')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('freigabe-direkt.png'), fullPage: true });

  await page.getByRole('tab', { name: 'Mandat', exact: true }).click();
  await expect(page.locator('#mandate-proof')).toHaveText(state.mandateProof.mandatstext);
  await expect(page.locator('#approval-form')).toHaveCount(0);
  const tabsBefore = await page.locator('#account-tabs').boundingBox();
  const backBefore = await page.locator('#list-back').boundingBox();
  await page.locator('#account').evaluate((element) => { element.scrollTop = element.scrollHeight / 2; });
  expect(await page.locator('#account').evaluate((element) => element.scrollTop)).toBeGreaterThan(100);
  expect(await page.locator('.admin-detail').evaluate((element) => element.scrollTop)).toBe(0);
  expect(await page.locator('#account-tabs').boundingBox()).toEqual(tabsBefore);
  expect(await page.locator('#list-back').boundingBox()).toEqual(backBefore);
  const accountBox = await page.locator('#account').boundingBox();
  expect(accountBox.y).toBeGreaterThanOrEqual(tabsBefore.y + tabsBefore.height);
  await page.screenshot({ path: testInfo.outputPath('mandat-feste-reiter.png'), fullPage: true });
  await page.getByRole('tab', { name: 'Freigabe', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Einkauf freigeben', exact: true })).toBeInViewport({ ratio: 1 });
  expect(state.decisions).toEqual([]);
});

test('Kundensuche steht fest über der Liste und erhält den mobilen Zustand', async ({ context, page }) => {
  const state = await fixtures(context);
  state.staffCustomers = Array.from({ length: 30 }, (_, index) => ({
    ...profile, ...state.account, aktiv: true, etag: 'W/"1"',
    id: `00000000-0000-0000-0000-${String(index + 1).padStart(12, '0')}`,
    nachname: `Beispiel ${index + 1}`,
  }));
  await page.goto(`${BASE}/shop-konten.html`);
  await page.locator('#all').click();
  const search = page.getByRole('searchbox', { name: 'Kunden suchen' });
  await search.fill('Beispiel');
  await expect(page.locator('#customers [data-customer]')).toHaveCount(30);
  expect(await search.evaluate((element) => !!element.closest('#admin-list'))).toBe(true);
  const before = await search.boundingBox();
  const listBox = await page.locator('#customer-list').boundingBox();
  expect(listBox.y).toBeGreaterThanOrEqual(before.y + before.height);
  const last = page.locator('#customers [data-customer]').last();
  await last.scrollIntoViewIfNeeded();
  const scrollTop = await page.locator('#customer-list').evaluate((element) => element.scrollTop);
  expect(scrollTop).toBeGreaterThan(100);
  expect(await search.boundingBox()).toEqual(before);
  await expect(search).toBeInViewport({ ratio: 1 });
  await last.click();
  if (page.viewportSize().width < 600) {
    await expect(search).not.toBeVisible();
    await page.locator('#list-back').click();
  }
  await expect(search).toHaveValue('Beispiel');
  await expect(last).toHaveAttribute('aria-current', 'true');
  expect(await page.locator('#customer-list').evaluate((element) => element.scrollTop)).toBeCloseTo(scrollTop, 0);
  await search.fill('Beispiel 30');
  await expect(page.locator('#customers [data-customer]')).toHaveCount(1);
});

test('Kontotypfilter unterscheidet Zustände, kombiniert die Suche und erhält die mobile Auswahl', async ({ context, page }) => {
  const state = await fixtures(context);
  const variants = [
    { nachname: 'Basis', mandatsstatus: 'kein_mandat', shopkonto_status: '' },
    { nachname: 'Antrag', mandatsstatus: 'beantragt', shopkonto_status: 'beantragt' },
    { nachname: 'Freigabe', mandatsstatus: 'aktiv', shopkonto_status: 'freigegeben', einkaufsberechtigt: true },
    { nachname: 'Sperre', mandatsstatus: 'aktiv', shopkonto_status: 'freigegeben', aktiv: false },
    { nachname: 'Widerruf', mandatsstatus: 'widerrufen', shopkonto_status: 'widerrufen' },
    { nachname: 'Ablehnung', mandatsstatus: 'abgelehnt', shopkonto_status: 'abgelehnt' },
    { nachname: 'Loeschung', konto_status: 'loeschung_beantragt' },
  ];
  state.staffCustomers = variants.map((variant, index) => ({
    ...profile, ...state.account, aktiv: true, etag: 'W/"1"',
    id: `00000000-0000-0000-0000-${String(index + 1).padStart(12, '0')}`, ...variant,
  }));
  await page.goto(`${BASE}/shop-konten.html`);
  const type = page.getByRole('combobox', { name: 'Kontotyp / Status' });
  expect(await type.evaluate((element) => !!element.closest('#admin-list'))).toBe(true);
  const labels = ['Basiskonto', 'Antrag in Prüfung', 'Einkauf freigegeben', 'Konto gesperrt', 'Lastschrift widerrufen', 'Antrag abgelehnt', 'Löschung in Klärung'];
  for (const [index, label] of labels.entries()) {
    await type.selectOption({ label });
    await expect(page.locator('#all')).toHaveClass(/active/);
    await expect(page.locator('#customers [data-customer]')).toHaveCount(1);
    await expect(page.locator('#customers [data-customer]')).toContainText(variants[index].nachname);
  }
  await type.selectOption({ label: 'Basiskonto' });
  await page.locator('#search').fill('Basis');
  await page.locator(`#customers [data-customer="${ID}"]`).click();
  await page.locator('#staff-vorname').fill('Ungespeichert');
  if (page.viewportSize().width < 600) {
    await page.locator('#list-back').click();
    await expect(page.getByRole('dialog', { name: 'Ungespeicherte Kundendaten' })).toBeVisible();
    await page.getByRole('button', { name: 'Verwerfen', exact: true }).click();
  } else {
    await type.selectOption({ label: 'Einkauf freigegeben' });
    await expect(page.getByRole('dialog', { name: 'Ungespeicherte Kundendaten' })).toBeVisible();
    await page.getByRole('button', { name: 'Abbrechen', exact: true }).click();
    await expect(type).toHaveValue('Basiskonto');
    await expect(page.locator('#staff-vorname')).toHaveValue('Ungespeichert');
    await type.selectOption({ label: 'Basiskonto' });
    await page.getByRole('button', { name: 'Verwerfen', exact: true }).click();
  }
  await expect(type).toHaveValue('Basiskonto');
  await expect(page.locator('#search')).toHaveValue('Basis');
  await page.locator('#search').fill('nicht vorhanden');
  await expect(page.locator('#customers [data-customer]')).toHaveCount(0);
  await page.locator('#search').fill('');
  await page.locator('#pending').click();
  await expect(type).toHaveValue('');
  await expect(page.locator('#customers [data-customer]')).toHaveCount(2);
});

test('Antragsbadge am Filter zählt nur neue Anträge und meldet veralteten Stand', async ({ context, page }) => {
  const state = await fixtures(context);
  state.staffCustomers = [
    { ...profile, ...state.account, id: ID, mandatsstatus: 'beantragt', shopkonto_status: 'beantragt', aktiv: true },
    { ...profile, ...state.account, id: BASE_ID, prozess: { manual_task: 'schapfl_sperren', mail_status: 'fehlgeschlagen' }, aktiv: true },
  ];
  await page.goto(`${BASE}/shop-konten.html`);
  await expect(page.locator('#pending-count')).toHaveText('1');
  await expect(page.locator('#pending')).toHaveAccessibleName('Neue Anträge: 1');
  if (page.viewportSize().width < 600) await page.locator(`[data-customer="${ID}"]`).click();
  await page.locator('[name="schapfl_kundennummer"]').fill('00012345');
  state.staffCustomers[0].mandatsstatus = 'aktiv';
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('#pending-count')).toBeHidden();
  await expect(page.locator('[name="schapfl_kundennummer"]')).toHaveValue('00012345');
  state.failAccount = true;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('#pending-count')).toHaveText('!');
  await expect(page.locator('#pending')).toHaveAccessibleName('Neue Anträge: Stand nicht aktuell');
  state.failAccount = false;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('#pending-count')).toBeHidden();
});

for (const entry of ['kiosk.html', 'cms.html']) {
  test(`Antragsbadge ist am Einstieg ${entry} sichtbar und wird aktualisiert`, async ({ context, page }, testInfo) => {
    const state = await fixtures(context);
    state.staffCustomers = [
      { ...profile, ...state.account, id: ID, mandatsstatus: 'beantragt' },
      { ...profile, ...state.account, id: BASE_ID, prozess: { manual_task: 'schapfl_sperren', mail_status: 'fehlgeschlagen' } },
    ];
    await context.addInitScript((hash) => sessionStorage.setItem('cms_auth_ok', hash), PW_HASH);
    await page.goto(`${BASE}/${entry}`);
    const link = page.locator('[data-shop-accounts]').first();
    const badge = link.locator('[data-shop-account-badge]');
    await expect(link).toBeVisible();
    await expect(badge).toHaveText('1');
    await expect(badge).toBeInViewport({ ratio: 1 });
    await expect(link).toHaveAccessibleName('Onlinekonten: 1 neuer Antrag');
    await page.screenshot({ path: testInfo.outputPath('antragsbadge-einstieg.png'), fullPage: true });
    state.staffCustomers[0].mandatsstatus = 'aktiv';
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(badge).toBeHidden();
    await expect(link).toHaveAccessibleName('Onlinekonten: 0 neue Anträge');
    state.failAccount = true;
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(badge).toHaveText('!');
    await expect(link).toHaveAccessibleName('Onlinekonten: Stand nicht aktuell');
  });
}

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
  await expect(page.getByRole('tab', { name: 'Freigabe', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Mandat', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Verlauf' })).toBeVisible();
  await page.getByRole('tab', { name: 'Mandat', exact: true }).click();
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
  await page.getByRole('tab', { name: 'Mandat', exact: true }).click();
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

async function registrationWithMandate(page) {
  await page.goto(`${BASE}/mein-konto.html#neu`);
  await page.locator('#mk-vorname').fill('Anna');
  await page.locator('#mk-nachname').fill('Beispiel');
  await page.locator('#mk-neu-mail').fill(profile.email);
  await page.locator('#mk-neu-pw').fill('nur-test-passwort');
  await page.locator('#mk-neu-pw2').fill('nur-test-passwort');
  await expect(page.locator('#mk-neu-lastschrift')).toBeEnabled();
  await expect(page.locator('#mk-neu-sepa-felder')).toBeHidden();
  await page.locator('#mk-neu-lastschrift').check();
  for (const [key, value] of Object.entries({
    telefon: profile.telefon, strasse: profile.strasse, plz: profile.plz, ort: profile.ort,
    kontoinhaber: 'Anna Beispiel', iban: 'DE89370400440532013000',
  })) await page.locator(`#mk-neu-${key}`).fill(value);
  await page.locator('#mk-neu-sepa-zustimmung').check();
  await page.locator('#mk-dsgvo').check();
  await page.locator('#mk-agb').check();
}

test('TC-F4-09: optionale Lastschriftregistrierung verwendet den gemeinsamen Rechtstext und bleibt bis zur Prüfung ausstehend', async ({ context, page }, testInfo) => {
  const state = await fixtures(context, { loggedIn: false });
  await registrationWithMandate(page);
  await expect(page.locator('#mk-neu-mandattext')).toContainText(mandate.creditor_name);
  await expect(page.locator('#mk-neu-mandattext')).toContainText(mandate.text);
  for (const key of ['telefon', 'strasse', 'plz', 'ort', 'kontoinhaber', 'iban']) {
    const input = page.locator(`#mk-neu-${key}`);
    await input.scrollIntoViewIfNeeded();
    const box = await input.boundingBox();
    expect(box.height, `${key}: Bedienfläche`).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
  }
  await page.screenshot({ path: testInfo.outputPath('registrierung-lastschrift.png'), fullPage: true });
  await page.locator('#mk-neu-knopf').click();
  await expect(page.locator('#mk-bestaetigen')).toBeVisible();
  await expect(page.locator('#mk-best-text')).toContainText('Lastschriftantrag ist gespeichert');
  await expect(page.locator('#mk-best-text')).toContainText('prüft anschließend');
  expect(state.registrations).toHaveLength(1);
  expect(state.registrations[0]).toMatchObject({
    ohne_bankdaten: false, iban: 'DE89370400440532013000', kontoinhaber: 'Anna Beispiel',
    sepa_text_version: mandate.version, sepa_zustimmung: true, telefon: profile.telefon, strasse: profile.strasse,
  });
  expect(state.registrationKeys[0]).toMatch(/^[a-f0-9-]{32,36}$/);
  await expect(page.locator('#mk-neu-iban')).toHaveValue('');
  await expect(page.locator('#mk-neu-sepa-zustimmung')).not.toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('TC-F4-13: fehlende technische Freischaltung sperrt nicht die Registrierung ohne Bankdaten', async ({ context, page }) => {
  const state = await fixtures(context, { loggedIn: false });
  state.mandateAvailable = false;
  await page.goto(`${BASE}/mein-konto.html#neu`);
  await expect(page.locator('#mk-neu-sepa-status')).toContainText('technisch noch nicht verfügbar');
  await expect(page.locator('#mk-neu-lastschrift')).toBeDisabled();
  await page.locator('#mk-vorname').fill('Anna');
  await page.locator('#mk-nachname').fill('Beispiel');
  await page.locator('#mk-neu-mail').fill(profile.email);
  await page.locator('#mk-neu-pw').fill('nur-test-passwort');
  await page.locator('#mk-neu-pw2').fill('nur-test-passwort');
  await page.locator('#mk-dsgvo').check();
  await page.locator('#mk-agb').check();
  await page.locator('#mk-neu-knopf').click();
  await expect(page.locator('#mk-bestaetigen')).toBeVisible();
  expect(state.registrations[0].ohne_bankdaten).toBe(true);
  expect(state.registrations[0].iban).toBeUndefined();
  expect(state.registrationKeys[0]).toBeUndefined();
});

test('TC-F4-12: Antragsfehler erhält Eingaben und Wiederholungsschlüssel; Teilanlage verlangt keine neue Registrierung', async ({ context, page }) => {
  const state = await fixtures(context, { loggedIn: false });
  state.registrationError = 'Bitte prüfen Sie Ihre Bankverbindung.';
  await registrationWithMandate(page);
  await page.locator('#mk-neu-knopf').click();
  await expect(page.locator('#mk-neu-fehler')).toContainText(state.registrationError);
  await expect(page.locator('#mk-neu-iban')).toHaveValue('DE89370400440532013000');
  await expect(page.locator('#mk-neu-sepa-zustimmung')).toBeChecked();
  state.registrationError = '';
  state.registrationResult = { success: true, verification_mail_sent: false, mandate_application: { success: false, warning: 'Ihr Konto wurde angelegt. Der Antrag ist noch nicht bestätigt. Bitte prüfen Sie Ihr Konto. Registrieren Sie sich nicht erneut.' } };
  await page.locator('#mk-neu-knopf').click();
  await expect(page.locator('#mk-bestaetigen')).toBeVisible();
  await expect(page.locator('#mk-best-text')).toContainText('Registrieren Sie sich nicht erneut');
  await expect(page.locator('#mk-best-text')).toContainText('Versand des Bestätigungslinks ist noch nicht bestätigt');
  await expect(page.locator('#mk-best-text')).not.toContainText('Lastschriftantrag ist gespeichert');
  expect(state.registrations).toHaveLength(2);
  expect(state.registrationKeys[1]).toBe(state.registrationKeys[0]);
  await expect(page.locator('#mk-neu-iban')).toHaveValue('DE89370400440532013000');
});

test('TC-F4-09/13: Ladefehler erhält den Lastschriftentwurf und eine neue Textversion verlangt erneute Zustimmung', async ({ context, page }) => {
  const state = await fixtures(context, { loggedIn: false });
  await registrationWithMandate(page);
  state.failMandateConfig = true;
  await page.locator('#mk-zu-anmelden').click();
  await page.locator('#mk-zu-konto').click();
  await expect(page.locator('#mk-neu-sepa-status')).toContainText('konnte nicht geprüft werden');
  await page.locator('#mk-neu-knopf').click();
  await expect(page.locator('#mk-neu-fehler')).toContainText('aktuellen Mandatstext');
  expect(state.registrations).toHaveLength(0);
  await expect(page.locator('#mk-neu-iban')).toHaveValue('DE89370400440532013000');
  state.failMandateConfig = false;
  state.publicMandate = { ...mandate, version: 'test-v2', text: 'Neue freigegebene Testversion.' };
  await page.locator('#mk-neu-sepa-neuladen').click();
  await expect(page.locator('#mk-neu-mandattext')).toContainText('Neue freigegebene Testversion.');
  await expect(page.locator('#mk-neu-sepa-zustimmung')).not.toBeChecked();
  await expect(page.locator('#mk-neu-iban')).toHaveValue('DE89370400440532013000');
  await page.locator('#mk-neu-lastschrift').uncheck();
  await page.locator('#mk-neu-knopf').click();
  await expect(page.locator('#mk-bestaetigen')).toBeVisible();
  expect(state.registrations[0].ohne_bankdaten).toBe(true);
  expect(state.registrations[0].iban).toBeUndefined();
});

for (const confirmed of [true, false]) {
  test(`TC-F4-09/12: Shopregistrierung verwendet denselben Antragsschlüssel und zeigt ${confirmed ? 'gespeicherten Antrag' : 'Teilerfolg'} ausdrücklich`, async ({ context, page }) => {
    const state = await fixtures(context, { loggedIn: false });
    state.registrationError = 'Bitte prüfen Sie Ihre Eingaben.';
    state.registrationResult = { success: true, verification_mail_sent: confirmed, mandate_application: { success: confirmed } };
    await page.goto(`${BASE}/shop.html`);
    await page.locator('#shop-user-btn').click();
    await page.locator('.shop-auth-tab[data-tab="register"]').click();
    await page.locator('input[name="reg-zweck"][value="shop"]').check();
    for (const [key, value] of Object.entries({
      vorname: profile.vorname, nachname: profile.nachname, email: profile.email,
      passwort: 'nur-test-passwort', passwort2: 'nur-test-passwort', telefon: profile.telefon,
      strasse: profile.strasse, plz: profile.plz, ort: profile.ort,
      iban: 'DE89370400440532013000', kontoinhaber: 'Anna Beispiel',
    })) await page.locator(`#reg-${key}`).fill(value);
    await expect(page.locator('#reg-mandattext')).toContainText(mandate.text);
    await page.locator('#reg-sepa').check();
    await page.locator('#reg-dsgvo').check();
    await page.locator('#reg-agb').check();
    await page.locator('#register-submit').click();
    await expect(page.locator('#register-errors')).toContainText(state.registrationError);
    await expect(page.locator('#reg-iban')).toHaveValue('DE89370400440532013000');
    state.registrationError = '';
    await page.locator('#register-submit').click();
    await expect(page.locator('#shop-confirm-overlay')).toHaveClass(/open/);
    await expect(page.locator('#shop-confirm-msg')).toContainText(confirmed
      ? 'Lastschriftantrag ist gespeichert'
      : 'Registrieren Sie sich nicht erneut');
    if(!confirmed) await expect(page.locator('#shop-confirm-msg')).toContainText('Versand des Bestätigungslinks ist noch nicht bestätigt');
    expect(state.registrationKeys[0]).toMatch(/^[a-f0-9-]{32,36}$/);
    expect(state.registrationKeys[1]).toBe(state.registrationKeys[0]);
    expect(state.registrations[1]).toMatchObject({
      ohne_bankdaten: false, sepa_zustimmung: true, sepa_text_version: mandate.version,
    });
    await expect(page.locator('#reg-iban')).toHaveValue(confirmed ? '' : 'DE89370400440532013000');
  });
}

test('Antrag, Kiosk-Freigabe, decodierbare Kundenkarte, Widerruf und manuelle Löschprüfung verwenden denselben Zustand', async ({ context, page }, testInfo) => {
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
  await staff.getByRole('tab', { name: 'Kundendaten', exact: true }).click();
  await expect(staff.locator('#profile-form')).toBeVisible();
  await staff.getByRole('tab', { name: 'Freigabe', exact: true }).click();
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
  await expect(page.locator('#mk-kundenkarte')).toBeVisible();
  await expect(page.locator('#mk-karten-dialog')).toHaveCount(0);
  await expect(page.locator('#mk-karte-zeigen')).toHaveCount(0);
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
  await page.locator('#mk-kundenkarte').scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('kundenkarte-direkt.png') });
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
  await staff.getByRole('tab', { name: 'Freigabe', exact: true }).click();
  await staff.getByRole('button', { name: 'Schapfl-Sperre bestätigen', exact: true }).click();
  await staff.locator('[name="schapfl_bestaetigt"]').check();
  await staff.locator('[name="grund"]').fill('Manuell gesperrt, reiner Fixture-Test.');
  await staff.locator('#decision-submit').click();
  await expect(staff.locator('#decision-dialog')).toBeHidden();
  await staff.locator('#all').click();
  await staff.getByRole('tab', { name: 'Freigabe', exact: true }).click();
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

test('Rechte Freigabegruppen klappen unabhängig und erhalten Artikelentwürfe', async ({ context, page }) => {
  const state = await fixtures(context);
  state.approvals = master.map((article) => ({ strichcode: article.strichcode, aktiv: true, kurzfristig: false, gueltig_bis: '', verfuegbare_tage: '' }));
  await page.goto(`${BASE}/shop-freigabe.html`);
  await showReleased(page);
  const bread = page.locator('[data-release-group="Backwaren"]');
  const dairy = page.locator('[data-release-group="Molkerei"]');
  await expect(bread).toHaveAttribute('open', '');
  await expect(dairy).toHaveAttribute('open', '');
  await expect(bread.locator('summary .count')).toHaveText('1');
  await expect(dairy.locator('summary .count')).toHaveText('2');
  await page.locator('[data-action="detail"][data-code="80001"]').click();
  await page.locator('#field-kurzfristig').check();
  await page.locator('#field-gueltig_bis').fill('2099-12-31');
  await page.locator('[data-day="3"]').uncheck();
  await bread.locator('summary').click();
  await expect(page.locator('#field-gueltig_bis')).toBeHidden();
  await expect(dairy).toHaveAttribute('open', '');
  await page.locator('#search').fill('Molkerei');
  await expect(bread).toHaveCount(0);
  await page.locator('#search').fill('');
  await expect(bread).not.toHaveAttribute('open');
  await bread.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(bread).toHaveAttribute('open', '');
  await expect(page.locator('#field-kurzfristig')).toBeChecked();
  await expect(page.locator('#field-gueltig_bis')).toHaveValue('2099-12-31');
  await expect(page.locator('[data-day="3"]')).not.toBeChecked();
  await expect(page.locator('#btn-save')).toHaveText('Speichern (1)');
  await bread.locator('summary').click();
  await page.locator('#tab-all').click();
  await page.locator('[data-action="reveal"][data-code="80001"]').click();
  await expect(bread).toHaveAttribute('open', '');
  await expect(page.locator('#field-gueltig_bis')).toHaveValue('2099-12-31');
  expect(state.approvalWrites).toEqual([]);
});

test('Freigabekarten nutzen mehrere Spalten und geöffnete Editoren die ganze Gruppenbreite', async ({ context, page }, testInfo) => {
  const state = await fixtures(context);
  const many = Array.from({ length: 8 }, (_, index) => ({
    strichcode: String(90000 + index), bezeichnung: `Ausführlicher Artikelname ${index + 1}`,
    warengruppe: 'Backwaren', preis: 2, edeka_nr: String(index),
  }));
  state.approvals = many.map((article) => ({ strichcode: article.strichcode, aktiv: true }));
  await page.route('**/api/shop-freigabe?articles=1', (route) => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ success: true, articles: many }),
  }));
  await page.goto(`${BASE}/shop-freigabe.html`);
  await showReleased(page);
  await expect(page.locator('#article-detail [data-item]')).toHaveCount(8);
  await page.evaluate(() => { document.body.style.paddingTop = '28px'; });
  const cards = page.locator('.release-cards');
  for (const theme of ['light', 'dark']) {
    await page.locator('html').evaluate((html, value) => html.setAttribute('data-theme', value), theme);
    const geometry = await cards.evaluate((element) => {
      const children = Array.from(element.children);
      const items = children.map((child) => child.getBoundingClientRect());
      const row = children.filter((_, index) => Math.abs(items[index].y - items[0].y) < 1);
      return {
        width: element.clientWidth,
        sameRow: row.length,
        smallestCard: Math.min(...items.map((item) => item.width)),
        separators: row.map((child) => {
          const box = child.getBoundingClientRect();
          const style = getComputedStyle(child);
          const line = getComputedStyle(child, '::before');
          return {
            x: box.x + parseFloat(style.borderLeftWidth) + parseFloat(line.left),
            width: parseFloat(line.borderLeftWidth),
            height: parseFloat(line.height),
            content: line.content,
            color: line.borderLeftColor,
            background: style.backgroundColor,
            previousRight: child.previousElementSibling?.getBoundingClientRect().right ?? element.getBoundingClientRect().x,
            itemHeight: box.height,
            itemLeft: box.x,
          };
        }),
      };
    });
    expect(geometry.sameRow).toBe(Math.min(8, Math.max(1, Math.floor((geometry.width + 8) / 308))));
    expect(geometry.smallestCard).toBeGreaterThanOrEqual(Math.min(300, geometry.width) - 1);
    expect(geometry.separators[0].x + geometry.separators[0].width).toBeLessThanOrEqual(geometry.separators[0].itemLeft);
    for (const line of geometry.separators.slice(1)) {
      expect(line.content).not.toBe('none');
      expect(line.width).toBeGreaterThanOrEqual(1);
      expect(line.height).toBeGreaterThanOrEqual(line.itemHeight - 3);
      expect(line.x).toBeGreaterThan(line.previousRight);
      expect(line.x + line.width).toBeLessThan(line.itemLeft);
      expect(line.color).not.toBe(line.background);
      expect(line.color).not.toBe('rgba(0, 0, 0, 0)');
    }
    await page.screenshot({ path: testInfo.outputPath(`freigabekarten-mehrspaltig-${theme}.png`), fullPage: true });
  }
  await page.locator('[data-action="detail"][data-code="90000"]').click();
  const editor = await page.locator('[data-item="90000"]').boundingBox();
  const group = await cards.boundingBox();
  expect(Math.abs(editor.width - group.width)).toBeLessThanOrEqual(1);
  await expect(page.locator('#field-kurzfristig')).toBeVisible();
  await expect(page.locator('#field-gueltig_bis')).toBeVisible();
  await expect(page.locator('[data-day]')).toHaveCount(6);
  await expect(page.getByRole('button', { name: 'Bild verwalten', exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('freigabe-editor-vollbreit.png'), fullPage: true });
  const frame = await page.locator('.workspace-foot').boundingBox();
  expect(frame.y + frame.height).toBeLessThanOrEqual(page.viewportSize().height + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight)).toBe(true);
  expect(state.approvalWrites).toEqual([]);
});

test('Einzelartikelgruppen stehen untereinander und bleiben mit Symbolen und geöffnetem Editor kompakt', async ({ context, page }, testInfo) => {
  await fixtures(context);
  await page.goto(`${BASE}/shop-freigabe.html`);
  await page.getByRole('button', { name: 'Freigeben: Vollmilch', exact: true }).click();
  await showReleased(page);
  const added = page.locator('[data-new-releases]');
  const bread = page.locator('[data-release-group="Backwaren"]');
  const area = await page.locator('.release-groups').boundingBox();
  const first = await added.boundingBox(), second = await bread.boundingBox();
  const minTarget = await page.evaluate(() => matchMedia('(min-width:600px) and (pointer:fine)').matches ? 32 : 44);
  expect(second.y).toBeGreaterThanOrEqual(first.y + first.height + 7);
  expect(Math.abs(first.width - area.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(second.width - area.width)).toBeLessThanOrEqual(1);
  for (const group of [added, bread]) {
    const header = await group.locator('.release-head').boundingBox();
    expect(header.height).toBeLessThanOrEqual((await group.boundingBox()).width >= 340 ? 64 : 80);
    const remove = await group.locator('.release-head>.icon').boundingBox();
    expect(remove.width).toBeGreaterThanOrEqual(minTarget);
    expect(remove.height).toBeGreaterThanOrEqual(minTarget);
    await expect(group.locator('.release-main svg.chev')).toHaveCount(1);
  }
  await page.screenshot({ path: testInfo.outputPath('einzelgruppen-kompakt.png'), fullPage: true });
  await added.locator('[data-action="detail"]').click();
  const expanded = await added.boundingBox();
  expect(Math.abs(expanded.width - area.width)).toBeLessThanOrEqual(1);
  await page.locator('#field-gueltig_bis').fill('2099-12-31');
  await added.locator('[data-action="detail"]').click();
  const collapsed = await added.boundingBox();
  expect((await bread.boundingBox()).y).toBeGreaterThanOrEqual(collapsed.y + collapsed.height + 7);
  await added.locator('[data-action="detail"]').click();
  await expect(page.locator('#field-gueltig_bis')).toHaveValue('2099-12-31');
  await expect(page.locator('#btn-save')).toHaveText('Speichern (1)');
});

test('Neue Freigaben bleiben bis zur Einzelbestätigung gruppiert und überstehen Speicherfehler', async ({ context, page }) => {
  const state = await fixtures(context);
  await page.goto(`${BASE}/shop-freigabe.html`);
  await page.getByRole('button', { name: 'Freigeben: Vollmilch', exact: true }).click();
  await showReleased(page);
  const added = page.locator('[data-new-releases]');
  await expect(added.locator('[data-item]')).toHaveCount(1);
  await expect(added).toContainText('Molkerei');
  await added.locator('[data-action="detail"]').click();
  await page.locator('#field-kurzfristig').check();
  await page.locator('#field-gueltig_bis').fill('2099-12-31');
  await page.locator('[data-day="3"]').uncheck();
  await expect(added).toContainText('Neu · ungespeichert');
  await page.locator('#tab-all').click();
  await page.getByRole('checkbox', { name: 'Markieren: Bergkäse' }).check();
  await page.locator('#bulk-open').click();
  await page.locator('#batch-enable').click();
  await showReleased(page);
  await expect(added.locator('[data-item]')).toHaveCount(2);
  await expect(page.locator('[data-item]')).toHaveCount(3);
  state.partial = true;
  await page.locator('#btn-save').click();
  await expect(page.locator('#message')).toContainText('1 von 2');
  await expect(added.locator('[data-item]')).toHaveAttribute('data-item', '80003');
  const saved = page.locator('[data-release-group="Molkerei"] [data-item="80002"]');
  await expect(saved).toContainText('Nur kurz');
  await expect(saved).toContainText('Wochentage: Mo Di Do Fr Sa');
  await expect(saved).not.toContainText('ungespeichert');
  state.failApproval = true;
  await page.locator('#btn-save').click();
  await expect(page.locator('#message')).toContainText('nicht gespeichert');
  await expect(added.locator('[data-item]')).toHaveCount(1);
  await expect(page.locator('#btn-save')).toHaveText('Speichern (1)');
  await page.locator('#discard').click();
  await page.locator('#dl-confirm-ok').click();
  await expect(added).toHaveCount(0);
  await expect(saved).toBeVisible();
  await page.locator('#tab-all').click();
  await page.getByRole('button', { name: 'Freigeben: Bergkäse', exact: true }).click();
  state.failApproval = false;
  state.partial = false;
  await page.locator('#btn-save').click();
  await expect(page.locator('#btn-save')).toBeDisabled();
  await expect(added).toHaveCount(0);
  expect(state.approvalWrites.at(-1).items.map((item) => item.strichcode)).toEqual(['80003']);
});

test('Sonderregeln sind beidseitig sichtbar und kombinierte Filter berücksichtigen Entwürfe und Suche', async ({ context, page }) => {
  const state = await fixtures(context);
  state.approvals = [
    { strichcode: '80001', aktiv: true, kurzfristig: true, gueltig_bis: '2099-12-31', verfuegbare_tage: '1,2' },
    { strichcode: '80002', aktiv: true, kurzfristig: true },
    { strichcode: '80003', aktiv: false },
  ];
  await page.goto(`${BASE}/shop-freigabe.html`);
  const breadRow = page.locator('.article-row').filter({ has: page.locator('[data-select="80001"]') });
  await expect(breadRow).toContainText('Nur kurz');
  await expect(breadRow).toContainText('31.12.2099');
  await expect(breadRow).toContainText('Wochentage: Mo Di');
  await page.getByRole('button', { name: 'Freigeben: Bergkäse', exact: true }).click();
  await showReleased(page);
  await page.locator('[data-item="80003"] [data-action="detail"]').click();
  await page.locator('#field-kurzfristig').check();
  await page.locator('#field-gueltig_bis').fill('2099-12-31');
  await page.locator('[data-day="3"]').uncheck();
  await page.locator('[data-rule-filter="short"]').click();
  await page.locator('[data-rule-filter="date"]').click();
  await page.locator('[data-rule-filter="days"]').click();
  await expect(page.locator('#article-detail [data-item]')).toHaveCount(2);
  await expect(page.locator('#article-list [data-select]')).toHaveCount(2);
  await page.locator('[data-rule-filter="new"]').click();
  await page.locator('[data-rule-filter="draft"]').click();
  await expect(page.locator('[data-rule-filter][aria-pressed="true"]')).toHaveCount(5);
  await expect(page.locator('#rule-filter-dialog')).toHaveCount(0);
  await expect(page.locator('#article-detail [data-item]')).toHaveAttribute('data-item', '80003');
  await expect(page.locator('#article-list [data-select]')).toHaveAttribute('data-select', '80003');
  await page.locator('#search').fill('Bauernbrot');
  await expect(page.locator('#article-detail')).toContainText('Keine passenden Freigaben');
  await expect(page.locator('#article-list')).toContainText('Keine passenden Artikel');
  await page.locator('#search').fill('');
  await expect(page.locator('[data-item="80003"]')).toContainText('Neu · ungespeichert');
  await page.locator('#field-gueltig_bis').fill('');
  await page.locator('#search').focus();
  await expect(page.locator('#article-detail [data-item]')).toHaveCount(0);
  await page.locator('#rule-filter-clear').click();
  await expect(page.locator('[data-rule-filter][aria-pressed="true"]')).toHaveCount(0);
  await expect(page.locator('#rule-filter-clear')).toBeHidden();
  await expect(page.locator('#article-detail [data-item]')).toHaveCount(3);
  await expect(page.locator('#field-kurzfristig')).toBeChecked();
  await expect(page.locator('[data-day="3"]')).not.toBeChecked();
  expect(state.approvalWrites).toEqual([]);
});

test('Splitter passt beide Bereiche per Zeiger und Tastatur an und erhält Entwürfe und Gruppenzustand', async ({ context, page }) => {
  const state = await fixtures(context);
  state.approvals = master.map((a) => ({ strichcode: a.strichcode, aktiv: true }));
  await page.goto(`${BASE}/shop-freigabe.html`);
  await expect(page.locator('#stats')).toContainText('3 freigegeben');
  const splitter = page.getByRole('separator');
  if (page.viewportSize().width < 1000) {
    await expect(splitter).toBeHidden();
    await showReleased(page);
    await expect(page.locator('[data-item]')).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    return;
  }
  await page.getByRole('checkbox', { name: 'Markieren: Bauernbrot' }).check();
  await page.locator('[data-release-group="Backwaren"] summary').click();
  await page.locator('[data-item="80002"] [data-action="detail"]').click();
  await page.locator('#field-gueltig_bis').fill('2099-12-31');
  const root = await page.locator('#layout').boundingBox();
  const handle = await splitter.boundingBox();
  const initial = Number(await splitter.getAttribute('aria-valuenow'));
  await page.mouse.move(handle.x + handle.width / 2, handle.y + 40);
  await page.mouse.down();
  await page.mouse.move(root.x + root.width * .6, handle.y + 40, { steps: 8 });
  await page.mouse.up();
  expect(Number(await splitter.getAttribute('aria-valuenow'))).toBeGreaterThan(initial + 100);
  await splitter.press('Home');
  await expect(splitter).toHaveAttribute('aria-valuenow', '300');
  await splitter.press('ArrowRight');
  await expect(splitter).toHaveAttribute('aria-valuenow', '320');
  const ratioBefore = await splitter.evaluate((el) => Number(el.getAttribute('aria-valuenow')) / (el.parentElement.clientWidth - el.offsetWidth));
  await page.setViewportSize({ width: 1400, height: 900 });
  await expect.poll(async () => Math.abs(await splitter.evaluate((el) => Number(el.getAttribute('aria-valuenow')) / (el.parentElement.clientWidth - el.offsetWidth)) - ratioBefore)).toBeLessThan(.002);
  await splitter.press('End');
  expect(await splitter.getAttribute('aria-valuenow')).toBe(await splitter.getAttribute('aria-valuemax'));
  const right = await page.locator('#article-detail').boundingBox();
  expect(right.width).toBeGreaterThanOrEqual(319);
  await expect(page.locator('#field-gueltig_bis')).toHaveValue('2099-12-31');
  await page.locator('[data-item="80002"] [data-action="detail"]').click();
  const milk = page.locator('[data-item="80002"]'), cheese = page.locator('[data-item="80003"]');
  expect(Math.abs((await milk.boundingBox()).y - (await cheese.boundingBox()).y)).toBeGreaterThan(30);
  await splitter.press('Home');
  expect(Math.abs((await milk.boundingBox()).y - (await cheese.boundingBox()).y)).toBeLessThanOrEqual(1);
  await milk.locator('[data-action="detail"]').click();
  await expect(page.locator('#field-gueltig_bis')).toHaveValue('2099-12-31');
  await expect(page.locator('[data-release-group="Backwaren"]')).not.toHaveAttribute('open');
  await expect(page.getByRole('checkbox', { name: 'Markieren: Bauernbrot' })).toBeChecked();
  await expect(page.locator('#btn-save')).toHaveText('Speichern (1)');
  expect(state.approvalWrites).toEqual([]);
});

test('Geladene Hoch-, Quer- und Quadratbilder bleiben auch in geschlossenen Zeilen begrenzt', async ({ context, page }, testInfo) => {
  const state = await fixtures(context);
  state.approvals = master.map((a) => ({ strichcode: a.strichcode, aktiv: true }));
  state.imageRows = await page.evaluate((codes) => codes.map((code, index) => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [[24, 900], [900, 24], [600, 600]][index];
    const context = canvas.getContext('2d');
    context.fillStyle = '#2e7d4f';
    context.fillRect(0, 0, canvas.width, canvas.height);
    return { dl_artikelnummer: code, dl_bild_base64: canvas.toDataURL('image/png') };
  }), master.map((a) => a.strichcode));
  let releaseImages;
  state.imageReadGate = new Promise((resolve) => { releaseImages = resolve; });
  await page.goto(`${BASE}/shop-freigabe.html`);
  await showReleased(page);
  await expect(page.locator('#stats')).toContainText('3 freigegeben');
  await expect(page.locator('.thumb img')).toHaveCount(0);
  releaseImages();
  await expect(page.locator('.thumb img')).toHaveCount(6);
  await expect.poll(() => page.locator('.thumb img').evaluateAll((images) => images.every((image) => image.complete && image.naturalWidth > 0))).toBe(true);
  async function checkBounds() {
    const overflow = await page.locator('.thumb img').evaluateAll((images) => images.some((image) => {
      const box = image.getBoundingClientRect(), thumb = image.parentElement.getBoundingClientRect();
      const header = image.closest('.release-head,.article-row').getBoundingClientRect();
      return box.width > 42.1 || box.height > 46.1 || box.x < thumb.x - 1 || box.right > thumb.right + 1
        || box.y < header.y - 1 || box.bottom > header.bottom + 1 || getComputedStyle(image).objectFit !== 'contain';
    }));
    expect(overflow).toBe(false);
  }
  await checkBounds();
  await page.locator('[data-item="80001"] [data-action="detail"]').click();
  await checkBounds();
  await page.locator('[data-item="80001"] [data-action="detail"]').click();
  if (await page.getByRole('separator').isVisible()) {
    await page.getByRole('separator').press('End');
    await checkBounds();
  }
  await page.screenshot({ path: testInfo.outputPath('produktbilder-begrenzt.png'), fullPage: true });
  expect(state.imageWrites).toEqual([]);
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

test('CMS öffnet den Kundenshop ohne Verwaltungsfunktionen oder Warenkorbeingaben zu verlieren', async ({ context, page }, testInfo) => {
  const state = await fixtures(context);
  state.account.einkaufsberechtigt = true;
  await page.goto(`${BASE}/cms.html`);
  const openMenu = async (id) => {
    if (!await page.locator(`#cms-tab-${id}`).isVisible()) await page.getByRole('button', { name: 'CMS-Bereich wechseln' }).click();
    await page.locator(`#cms-tab-${id}`).click();
  };
  await expect(page.locator('#cms-panel-shop iframe')).not.toHaveAttribute('src');
  await openMenu('shop');
  const shop = page.frameLocator('#cms-panel-shop iframe');
  await expect(shop.locator('[data-add="80001"]')).toBeEnabled();
  await shop.locator('[data-add="80001"]').click();
  await expect(shop.locator('[data-card-qty="80001"]')).toHaveValue('1');
  if (page.viewportSize().width < 1000) await shop.locator('#shop-cart-bar').click();
  await shop.locator('#shop-cart-note').fill('CMS-Entwurf');
  if (page.viewportSize().width < 1000) await shop.locator('#shop-cart-close').click();
  await page.screenshot({ path: testInfo.outputPath('cms-kundenshop.png') });
  const box = await page.locator('#cms-panel-shop iframe').boundingBox();
  const content = await page.locator('.cmsneu-inhalt').boundingBox();
  expect(Math.abs(box.width - content.width)).toBeLessThanOrEqual(2);
  expect(Math.abs(box.height - content.height)).toBeLessThanOrEqual(2);
  await openMenu('orders');
  await expect(page.locator('#cms-panel-orders')).toBeVisible();
  await openMenu('shop');
  await expect(shop.locator('[data-card-qty="80001"]')).toHaveValue('1');
  if (page.viewportSize().width < 1000) await shop.locator('#shop-cart-bar').click();
  await expect(shop.locator('#shop-cart-note')).toHaveValue('CMS-Entwurf');
  expect(context.pages()).toHaveLength(1);
  expect(state.checkouts).toEqual([]);
});

test('CMS integriert eigene Verkaufsmenüs mit gemeinsamen Editoren, Antragsmerker und erhaltenen Entwürfen', async ({ context, page }, testInfo) => {
  const state = await fixtures(context);
  Object.assign(state.account, { mandatsstatus: 'beantragt', shopkonto_status: 'beantragt' });
  await page.goto(`${BASE}/cms.html`);
  await page.evaluate(() => { if (!document.getElementById('env-banner')) document.body.style.paddingTop = '28px'; });
  async function openMenu(id) {
    if (!await page.locator(`#cms-tab-${id}`).isVisible()) await page.getByRole('button', { name: 'CMS-Bereich wechseln' }).click();
    for (const menu of ['article-approval', 'customers']) {
      expect(await page.locator(`#cms-tab-${menu}`).evaluate((button) => {
        const bounds = button.getBoundingClientRect();
        const inside = (rect) => rect.x >= bounds.x - 1 && rect.right <= bounds.right + 1;
        const textFits = Array.from(button.childNodes).filter((node) => node.nodeType === Node.TEXT_NODE).every((node) => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return Array.from(range.getClientRects()).every(inside);
        });
        const badge = button.querySelector('[data-shop-account-badge]');
        return textFits && (!badge || badge.hidden || inside(badge.getBoundingClientRect()));
      }), `${menu}: Beschriftung und Badge passen in das Menü`).toBe(true);
    }
    await page.locator(`#cms-tab-${id}`).click();
  }
  await expect(page.locator('#cms-tab-customers [data-shop-account-badge]')).toHaveText('1');
  await expect(page.locator('#cms-panel-customers iframe')).not.toHaveAttribute('src');
  await openMenu('article-approval');
  const article = page.frameLocator('#cms-panel-article-approval iframe');
  await expect(article.locator('#stats')).toContainText('3 Stammartikel');
  await expect(article.locator('.workspace-head')).toBeHidden();
  await article.getByRole('button', { name: 'Freigeben: Vollmilch', exact: true }).click();
  if (await article.locator('#tab-released').isVisible()) await article.locator('#tab-released').click();
  await expect(article.locator('[data-new-releases]')).toContainText('Vollmilch');
  const frameBox = await page.locator('#cms-panel-article-approval iframe').boundingBox();
  const contentBox = await page.locator('.cmsneu-inhalt').boundingBox();
  expect(Math.abs(frameBox.width - contentBox.width)).toBeLessThanOrEqual(2);
  expect(Math.abs(frameBox.height - contentBox.height)).toBeLessThanOrEqual(2);
  expect(frameBox.y + frameBox.height).toBeLessThanOrEqual(page.viewportSize().height + 1);
  await page.screenshot({ path: testInfo.outputPath('cms-artikelfreigabe.png'), fullPage: true });
  await openMenu('customers');
  await expect(page.locator('.cmsneu-menue-txt')).toHaveText('Kundenbearbeitung');
  const customers = page.frameLocator('#cms-panel-customers iframe');
  await expect(customers.locator('[data-customer]')).toHaveCount(1);
  await expect(customers.locator('.workspace-head')).toBeHidden();
  if (await customers.locator('#list-back').isHidden()) await customers.locator(`[data-customer="${ID}"]`).click();
  await customers.getByRole('tab', { name: 'Kundendaten', exact: true }).click();
  await expectCompactCustomerForm(customers);
  if (page.viewportSize().width < 640) {
    expect((await page.locator('.cmsneu-kopf').boundingBox()).height).toBeLessThanOrEqual(50);
  }
  await customers.locator('#staff-vorname').fill('Entwurf');
  await page.screenshot({ path: testInfo.outputPath('cms-kundenbearbeitung.png'), fullPage: true });
  await openMenu('article-approval');
  await expect(article.locator('[data-new-releases]')).toContainText('Vollmilch');
  await expect(article.locator('#btn-save')).toHaveText('Speichern (1)');
  await openMenu('customers');
  await expect(customers.locator('#staff-vorname')).toHaveValue('Entwurf');
  expect(state.approvalWrites).toEqual([]);
  expect(state.decisions).toEqual([]);
  expect(context.pages()).toHaveLength(1);
});

test('Wiederbestellung prüft Abholtag serverseitig und ändert den Warenkorb erst nach Bestätigung', async ({ context, page }) => {
  const state = await fixtures(context);
  Object.assign(state.account, { einkaufsberechtigt: true });
  state.reorderPrice = 4.5;
  state.reorderBlocked = ['80003'];
  await context.addInitScript(()=>localStorage.setItem('dl_shop_cart',JSON.stringify([
    {artikelnummer:'80001',strichcode:'80001',bezeichnung:'Bauernbrot',vk:4.1,einheit:'Stück',menge:5},
    {artikelnummer:'80002',strichcode:'80002',bezeichnung:'Vollmilch',vk:1.4,einheit:'Stück',menge:1},
  ])));
  state.shopOrders = [{
    id: 'order-alt', bestellnummer: 'DL-ALT-1', status: 3, gesamtsumme: 9.1,
    bestelldatum: '2026-12-01T10:00:00Z', abholdatum: '2026-12-02',
    positionen: [
      { artikelnummer: '80001', bezeichnung: 'Bauernbrot', menge: 2 },
      { artikelnummer: '80003', bezeichnung: 'Bergkäse', menge: 1 },
      { artikelnummer: '99999', bezeichnung: 'Ausgelaufen', menge: 1 },
    ],
  }];
  await context.route('**/api/fleisch-order**', (route) => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ success: true, bestellungen: [] }),
  }));
  await page.goto(`${BASE}/shop.html#bestellungen`);
  await page.locator('[data-order-filter="all"]').click();
  await page.locator('[data-order-toggle="0"]').click();
  const before=await page.evaluate(()=>localStorage.getItem('dl_shop_cart'));
  await page.locator('[data-reorder="0"]').click();
  const dialog = page.locator('#shop-reorder-dialog');
  await expect(dialog).toBeVisible();
  expect(state.reorderPreviews).toHaveLength(1);
  expect(state.reorderPreviews[0].positionen).toEqual([{ strichcode: '80001', menge: 2 }, { strichcode: '80003', menge: 1 }]);
  expect(state.reorderPreviews[0].abholslot.datum).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await expect(dialog.locator('.shop-reorder-ok li')).toHaveText([/Bauernbrot/]);
  await expect(dialog.locator('.shop-reorder-blocked li')).toHaveCount(2);
  await expect(dialog.locator('.shop-reorder-blocked')).toContainText('nicht für den Shop freigegeben');
  await expect(dialog.locator('.shop-reorder-blocked')).toContainText('Nicht mehr im Sortiment');
  await expect(dialog.locator('.shop-reorder-note').last()).toContainText('Freischaltung am gewählten Abholtag');
  await expect(dialog).not.toContainText('Mengen können noch nicht geprüft werden');
  await expect(dialog).toContainText('9,00 €');
  expect(await page.evaluate(() => localStorage.getItem('dl_shop_cart'))).toBe(before);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await dialog.locator('.shop-reorder-cancel').click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('dl_shop_cart'))).toBe(before);

  await page.locator('[data-reorder="0"]').click();
  await page.locator('.shop-reorder-confirm').click();
  await expect(page.locator('#shop-reorder-dialog')).toHaveCount(0);
  const cart = await page.evaluate(() => JSON.parse(localStorage.getItem('dl_shop_cart')));
  expect(cart.map((c) => [c.strichcode || c.artikelnummer, c.menge])).toEqual([['80001', 2],['80002',1]]);
  expect(cart[0].vk).toBe(4.5);
});

test('Wiederbestellung zeigt Prüffehler und lässt den Warenkorb unverändert', async ({ context, page }) => {
  const state = await fixtures(context);
  Object.assign(state.account, { einkaufsberechtigt: true });
  state.failReorderPreview = true;
  state.shopOrders = [{
    id: 'order-alt', bestellnummer: 'DL-ALT-1', status: 3, gesamtsumme: 4.1,
    bestelldatum: '2026-12-01T10:00:00Z', abholdatum: '2026-12-02',
    positionen: [{ artikelnummer: '80001', bezeichnung: 'Bauernbrot', menge: 1 }],
  }];
  await context.route('**/api/fleisch-order**', (route) => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ success: true, bestellungen: [] }),
  }));
  await page.goto(`${BASE}/shop.html#bestellungen`);
  await page.locator('[data-order-filter="all"]').click();
  await page.locator('[data-order-toggle="0"]').click();
  await page.locator('[data-reorder="0"]').click();
  await expect(page.locator('.shop-toast')).toContainText('Ihr Warenkorb bleibt unverändert');
  await expect(page.locator('#shop-reorder-dialog')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('dl_shop_cart') || '[]'))).toEqual([]);
  state.failReorderPreview=false;
  state.reorderBlocked=['80001'];
  await page.locator('[data-reorder="0"]').click();
  await expect(page.locator('#shop-reorder-dialog')).toContainText('Kein Artikel dieser Bestellung kann');
  await expect(page.locator('.shop-reorder-confirm')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#shop-reorder-dialog')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('dl_shop_cart') || '[]'))).toEqual([]);
});

test('Geladene Katalogpreise aktualisieren Warenkorbanzeige und Summe ohne Notizverlust', async ({ context, page }) => {
  await fixtures(context, { loggedIn: false });
  await context.addInitScript(() => localStorage.setItem('dl_shop_cart', JSON.stringify([
    { artikelnummer: '80001', bezeichnung: 'Bauernbrot', vk: 1, einheit: 'Stück', menge: 2 },
  ])));
  let releaseCatalog;
  const catalogGate = new Promise((resolve) => { releaseCatalog = resolve; });
  await page.route('**/api/shop-articles', async (route) => {
    await catalogGate;
    await route.fallback();
  });
  await page.goto(`${BASE}/shop.html`);
  const opener = page.locator(page.viewportSize().width >= 1000 ? '#shop-cart-expand' : '#shop-cart-bar');
  await opener.click();
  await expect(page.locator('#shop-cart-total-val')).toHaveText('2,00 €');
  await page.locator('#shop-cart-note').fill('Entwurf beim Laden behalten.');
  releaseCatalog();
  await expect(page.locator('#shop-cart-total-val')).toHaveText('8,20 €');
  await expect(page.locator('#shop-cart-bar-total')).toHaveText('8,20 €');
  await expect(page.locator('#shop-cart-note')).toHaveValue('Entwurf beim Laden behalten.');
  await expect(page.locator('[data-cart-qty="80001"]')).toHaveValue('2');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('dl_shop_cart'))[0].vk)).toBe(4.1);
});

test('Warenkorb-Splitter trennt die Arbeitsflächen und lässt sich mit Maus und Tastatur verstellen', async ({ context, page }) => {
  await fixtures(context);
  await page.goto(`${BASE}/shop.html`);
  const splitter = page.getByRole('separator', { name: 'Breite von Sortiment und Warenkorb' });
  if (page.viewportSize().width < 1000) {
    await expect(splitter).toBeHidden();
    expect(await page.locator('#shop-content').evaluate((el) => el.getBoundingClientRect().right)).toBe(page.viewportSize().width);
    return;
  }
  await expect(splitter).toBeVisible();
  const start = await splitter.boundingBox();
  const originalWidth = await page.locator('#shop-cart-panel').evaluate((el) => el.getBoundingClientRect().width);
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x - 100, start.y + start.height / 2);
  await page.mouse.up();
  expect(await page.locator('#shop-cart-panel').evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThan(originalWidth + 90);
  await splitter.press('ArrowRight');
  const afterKey = await page.locator('#shop-cart-panel').evaluate((el) => el.getBoundingClientRect().width);
  expect(afterKey).toBeGreaterThan(originalWidth + 60);
  await splitter.press('Home');
  for (const theme of ['light', 'dark']) {
    await page.locator('html').evaluate((el, value) => el.setAttribute('data-theme', value), theme);
    const sizes = await page.evaluate(() => {
      const content = document.querySelector('#shop-content').getBoundingClientRect();
      const separator = document.querySelector('#shop-cart-splitter').getBoundingClientRect();
      const cart = document.querySelector('#shop-cart-panel').getBoundingClientRect();
      return { contentRight: content.right, contentWidth: content.width, separatorLeft: separator.left,
        separatorRight: separator.right, cartLeft: cart.left, cartWidth: cart.width,
        overflow: document.documentElement.scrollWidth > innerWidth,
        cardsFit: Array.from(document.querySelectorAll('.shop-card')).every((el) => el.getBoundingClientRect().right <= content.right) };
    });
    expect(sizes.contentRight).toBe(sizes.separatorLeft);
    expect(sizes.separatorRight).toBe(sizes.cartLeft);
    expect(sizes.contentWidth).toBeGreaterThanOrEqual(400);
    expect(sizes.cartWidth).toBeGreaterThanOrEqual(320);
    expect(sizes.overflow).toBe(false);
    expect(sizes.cardsFit).toBe(true);
  }
  await splitter.press('End');
  expect(await page.locator('#shop-cart-panel').evaluate((el) => el.getBoundingClientRect().width)).toBe(originalWidth);
});

test('Warenkorb-Popup erhält Mengen, Notiz, Abholtermin und Scrollen bei Resize, Escape und Android-Zurück', async ({ context, page }) => {
  const state = await fixtures(context);
  Object.assign(state.account, { einkaufsberechtigt: true });
  await context.addInitScript((items) => localStorage.setItem('dl_shop_cart', JSON.stringify(items)),
    master.map((a) => ({ artikelnummer: a.strichcode, bezeichnung: a.bezeichnung, vk: a.preis, einheit: 'Stück', menge: 2 })));
  await page.goto(`${BASE}/shop.html?von=cms`);
  await expect(page.locator('#shop-search')).toBeVisible();
  await page.locator('#shop-search').fill('Bauernbrot');
  const initialUrl = page.url(), viewport = page.viewportSize();
  const opener = page.locator(viewport.width >= 1000 ? '#shop-cart-expand' : '#shop-cart-bar');
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Ihr Warenkorb' });
  await expect(dialog).toBeVisible();
  await expect(page.locator('#shop-cart-note')).toHaveCount(1);
  await page.locator('[data-cart-qty="80001"]').fill('3');
  await page.locator('[data-cart-qty="80001"]').press('Tab');
  await page.locator('#shop-slot-picker [data-slot-key]').nth(1).click();
  const slot = await page.locator('#shop-slot-picker [aria-pressed="true"]').getAttribute('data-slot-key');
  await page.locator('#shop-cart-note').fill('Bitte nicht schneiden.');
  const scroll = page.locator('.shop-cart-scroll');
  await scroll.evaluate((el) => { el.scrollTop = 100; });
  const scrollTop = await scroll.evaluate((el) => el.scrollTop);
  expect(scrollTop).toBeGreaterThan(0);
  const stored = await page.evaluate(() => localStorage.getItem('dl_shop_cart'));
  for (const theme of ['light', 'dark']) {
    await page.locator('html').evaluate((el, value) => el.setAttribute('data-theme', value), theme);
    for (const width of [1450, 375, viewport.width]) {
      await page.setViewportSize({ width, height: viewport.height });
      const box = await dialog.boundingBox();
      expect(box.width).toBeLessThanOrEqual(width - 16);
      expect(Math.abs(box.x - (width - box.width) / 2)).toBeLessThanOrEqual(1);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
      expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
  }
  await scroll.evaluate((el, value) => { el.scrollTop = value; }, scrollTop);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(opener).toBeFocused();
  await expect.poll(() => page.evaluate(() => !!(history.state && history.state.shopCart))).toBe(false);
  await opener.click();
  await expect(dialog).toBeVisible();
  expect(await scroll.evaluate((el) => el.scrollTop)).toBe(scrollTop);
  await expect(page.locator('#shop-cart-note')).toHaveValue('Bitte nicht schneiden.');
  await expect(page.locator('[data-cart-qty="80001"]')).toHaveValue('3');
  await expect(page.locator(`#shop-slot-picker [data-slot-key="${slot}"]`)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Shift+Tab');
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.goBack();
  await expect(dialog).not.toBeVisible();
  expect(page.url()).toBe(initialUrl);
  await expect(opener).toBeFocused();
  await expect(page.locator('#shop-search')).toHaveValue('Bauernbrot');
  expect(await page.evaluate(() => localStorage.getItem('dl_shop_cart'))).toBe(stored);
  expect(state.checkouts).toHaveLength(0);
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
  state.checkoutNotification={status:'unavailable',persisted:false};
  await page.locator('#shop-checkout-btn').click();
  await expect(page.getByRole('heading', { name: 'Bestellung aufgegeben!' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Bitte nicht erneut bestellen');
  expect(state.checkouts[1].positionen[0].menge).toBe(3);
  expect(state.checkouts[1].anmerkungen).toContain('nicht schneiden');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('dl_shop_cart')).length)).toBe(0);
});

test('Warenkorb-Popup zeigt bei abgelaufener Sitzung die Anmeldung, ohne den Entwurf zu verlieren', async ({ context, page }) => {
  const state = await fixtures(context);
  Object.assign(state.account, { einkaufsberechtigt: true });
  await context.addInitScript(() => localStorage.setItem('dl_shop_cart', JSON.stringify([
    { artikelnummer: '80001', bezeichnung: 'Bauernbrot', vk: 4.1, einheit: 'Stück', menge: 3 },
  ])));
  await page.route('**/api/shop-order', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ success: false }) });
  });
  await page.goto(`${BASE}/shop.html?von=cms`);
  const opener = page.locator(page.viewportSize().width >= 1000 ? '#shop-cart-expand' : '#shop-cart-bar');
  await opener.click();
  await page.locator('#shop-cart-note').fill('Entwurf nach Anmeldung behalten.');
  await page.locator('#shop-checkout-btn').click();
  await expect(page.locator('#shop-cart-dialog')).not.toBeVisible();
  await expect(page.locator('#shop-auth-overlay')).toBeVisible();
  await expect(page.locator('#login-email')).toBeVisible();
  await expect(page.locator('#shop-cart-note')).toHaveValue('Entwurf nach Anmeldung behalten.');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('dl_shop_cart'))[0].menge)).toBe(3);
  await page.goBack();
  await expect(page.locator('#shop-auth-overlay')).not.toBeVisible();
  expect(page.url()).toContain('/shop.html?von=cms');
});

test('Shop verwendet Dorfladenzeiten statt Postfiliale und bietet Kunden keine Verwaltung an', async ({ context, page }) => {
  await fixtures(context);
  await page.clock.install({ time: new Date('2026-01-05T04:00:00+01:00') });
  const hours = ['Dorfladen', 'Postfiliale'].flatMap((name) => Array.from({ length: 7 }, (_, day) => ({
    name, wochentag: 101000 + day, geschlossen: day === 6,
    vormittag_von: name === 'Dorfladen' ? '06:30' : '09:00', vormittag_bis: '14:00',
  })));
  await page.route('**/api/hours', (route) => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ success: true, data: hours }),
  }));
  await page.goto(`${BASE}/shop.html`);
  await expect(page.locator('#shop-slot-dd-label')).toContainText('07:30');
  await expect(page.locator('a[href*="shop-admin"]')).toHaveCount(0);
});

test('Shop sperrt neue Warenkorbinhalte beim Laden, ohne Lastschrift und bei Prüffehlern', async ({ context, page }) => {
  const state = await fixtures(context);
  let release;
  state.accountGate = new Promise((resolve) => { release = resolve; });
  await page.goto(`${BASE}/shop.html`);
  const add = page.locator('[data-add="80001"]');
  await expect(add).toBeDisabled();
  await expect(page.locator('#shop-purchase-message')).toContainText('wird geprüft');
  release();
  await expect(page.locator('#shop-purchase-message')).toContainText('Lastschriftmandat');
  await expect(add).toBeDisabled();
  state.failAccount = true;
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await expect(page.locator('#shop-purchase-message')).toContainText('konnte nicht geprüft');
  await expect(add).toBeDisabled();
  state.failAccount = false;
  state.account.einkaufsberechtigt = true;
  await page.locator('#shop-purchase-retry').click();
  await expect(add).toBeEnabled();
  await add.click();
  await page.locator('[data-card-qty-inc="80001"]').click();
  if (page.viewportSize().width < 1000) await page.locator('#shop-cart-bar').click();
  await page.locator('#shop-cart-note').fill('Entwurf bleibt erhalten.');
  if (page.viewportSize().width < 1000) await page.locator('#shop-cart-close').click();
  state.account.einkaufsberechtigt = false;
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await expect(page.locator('[data-card-qty-inc="80001"]')).toBeDisabled();
  await page.locator('[data-card-qty-dec="80001"]').click();
  await expect(page.locator('[data-card-qty="80001"]')).toHaveValue('1');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('dl_shop_cart'))[0].menge)).toBe(1);
  if (page.viewportSize().width < 1000) await page.locator('#shop-cart-bar').click();
  await expect(page.locator('#shop-cart-note')).toHaveValue('Entwurf bleibt erhalten.');
  await expect(page.locator('#shop-checkout-btn')).toBeDisabled();
  expect(state.checkouts).toEqual([]);
});

test('Nicht angemeldete Kunden können das Sortiment ansehen, aber den Warenkorb nicht befüllen', async ({ context, page }) => {
  await fixtures(context, { loggedIn: false });
  await page.goto(`${BASE}/shop.html`);
  await expect(page.locator('.shop-card')).toHaveCount(master.length);
  await expect(page.locator('[data-add="80001"]')).toBeDisabled();
  await expect(page.locator('#shop-purchase-message')).toContainText('melden Sie sich an');
  await page.locator('#shop-purchase-account').click();
  await expect(page.locator('#shop-auth-overlay')).toHaveClass(/open/);
});

test('TC-KM-08: Kontolöschung bestätigt zentriert ohne Browserdialog und kehrt zum Aufrufer zurück', async ({ context, page }, testInfo) => {
  const state = await fixtures(context, { loggedIn: false });
  const nativeDialogs = [];
  page.on('dialog', async (dialog) => { nativeDialogs.push(dialog.type()); await dialog.dismiss(); });
  await page.goto(`${BASE}/index.html`);
  for (const theme of ['light', 'dark']) {
    await page.evaluate((customer) => {
      localStorage.setItem('dl_shop_token', 'fixture.' + btoa(JSON.stringify({ exp: 4102444800 })) + '.fixture');
      localStorage.setItem('dl_shop_user', JSON.stringify(customer));
      window.openMittagPopup('/mein-konto.html', true);
    }, profile);
    const account = page.frameLocator('#mt-popup-iframe');
    await expect(account.locator('#mk-konto-loeschen')).toBeVisible();
    await account.locator('html').evaluate((html, value) => html.dataset.theme = value, theme);
    const before = state.applications.length;
    await account.locator('#mk-konto-loeschen').click();
    const dialog = account.getByRole('dialog', { name: 'Kontolöschung beantragen?' });
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    const frameBox = await page.locator('#mt-popup-iframe').boundingBox();
    expect(Math.abs(box.x + box.width / 2 - frameBox.x - frameBox.width / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.y + box.height / 2 - frameBox.y - frameBox.height / 2)).toBeLessThanOrEqual(1);
    expect(box.x).toBeGreaterThanOrEqual(frameBox.x);
    expect(box.y).toBeGreaterThanOrEqual(frameBox.y);
    expect(box.x + box.width).toBeLessThanOrEqual(frameBox.x + frameBox.width + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(frameBox.y + frameBox.height + 1);
    const cancel = dialog.getByRole('button', { name: 'Abbrechen' });
    const confirm = dialog.getByRole('button', { name: 'Löschung beantragen', exact: true });
    await expect(cancel).toBeFocused();
    await cancel.press('Shift+Tab');
    await expect(confirm).toBeFocused();
    await confirm.press('Tab');
    await expect(cancel).toBeFocused();
    for (const button of [cancel, confirm]) {
      await expect(button).toBeInViewport({ ratio: 1 });
      await button.click({ trial: true });
      const bounds = await button.boundingBox();
      expect(bounds.height).toBeGreaterThanOrEqual(page.viewportSize().width < 600 || testInfo.project.use.hasTouch ? 44 : 32);
      expect(bounds.width).toBeLessThan(box.width * .7);
    }
    expect(Math.abs((await cancel.boundingBox()).y - (await confirm.boundingBox()).y)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath(`konto-loeschung-${theme}.png`) });
    await cancel.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(account.locator('#mk-konto-loeschen')).toBeFocused();
    expect(state.applications).toHaveLength(before);
    await account.locator('#mk-konto-loeschen').click();
    await page.evaluate(() => history.back());
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('#mt-popup-overlay')).toHaveClass(/open/);
    expect(state.applications).toHaveLength(before);
    await account.locator('#mk-konto-loeschen').click();
    await dialog.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(dialog).toHaveCount(0);
    expect(state.applications).toHaveLength(before);
    await account.locator('#mk-konto-loeschen').click();
    await dialog.getByRole('button', { name: 'Löschung beantragen', exact: true }).click();
    const result = account.getByRole('dialog', { name: 'Löschantrag eingegangen' });
    await expect(result).toBeVisible();
    expect(state.applications.slice(before)).toEqual([{ action: 'delete_request', confirm: true, key: undefined }]);
    expect(await page.evaluate(() => localStorage.getItem('dl_shop_token'))).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem('dl_shop_user'))).toBeNull();
    await expect(result.getByRole('button')).toHaveCount(1);
    if (theme === 'light') await result.getByRole('button', { name: 'Schließen' }).click();
    else await page.evaluate(() => history.back());
    await expect(page.locator('#mt-popup-overlay')).not.toHaveClass(/open/);
    await expect(page).toHaveURL(`${BASE}/index.html`);
  }
  expect(nativeDialogs).toEqual([]);
});

test('TC-KM-09: Fehlgeschlagene Löschanfrage erhält Konto und erneute Bestätigung', async ({ context, page }) => {
  const state = await fixtures(context);
  await page.route('**/api/shop-account', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    state.applications.push(route.request().postDataJSON());
    return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ success: false, error: 'Der Löschantrag konnte nicht gespeichert werden.' }) });
  });
  await page.goto(`${BASE}/mein-konto.html`);
  await page.locator('#mk-konto-loeschen').click();
  await page.getByRole('button', { name: 'Löschung beantragen', exact: true }).click();
  await expect(page.locator('#mk-konto-meldung')).toContainText('konnte nicht gespeichert');
  await expect(page.locator('#mk-konto-loeschen')).toBeEnabled();
  expect(await page.evaluate(() => localStorage.getItem('dl_shop_token'))).toBeTruthy();
  await page.locator('#mk-konto-loeschen').click();
  await page.evaluate(() => history.back());
  await expect(page.locator('#dl-confirm-overlay')).toHaveCount(0);
  expect(state.applications).toEqual([{ action: 'delete_request', confirm: true }]);
  await expect(page).toHaveURL(`${BASE}/mein-konto.html`);
});

test('TC-KM-10: Direktes Konto kehrt auch nach Neuladen per Zurück und Abmelden zum Aufrufer zurück', async ({ context, page }) => {
  await fixtures(context, { loggedIn: false });
  await page.goto(`${BASE}/shop.html?quelle=kontotest`);
  await page.evaluate((customer) => {
    localStorage.setItem('dl_shop_token', 'fixture.' + btoa(JSON.stringify({ exp: 4102444800 })) + '.fixture');
    localStorage.setItem('dl_shop_user', JSON.stringify(customer));
  }, profile);
  const source = page.url();
  await page.evaluate(() => location.assign('/mein-konto.html'));
  await expect(page).toHaveURL(`${BASE}/mein-konto.html`);
  await page.reload();
  await expect(page.locator('#mk-zurueck-link')).toHaveText('Zurück');
  await page.locator('#mk-zurueck-link').click();
  await expect(page).toHaveURL(source);
  await page.evaluate(() => location.assign('/mein-konto.html'));
  await expect(page.locator('#mk-abmelden')).toBeVisible();
  await page.locator('#mk-abmelden').click();
  await expect(page).toHaveURL(source);
  expect(await page.evaluate(() => localStorage.getItem('dl_shop_token'))).toBeNull();
});

test('Angemeldeter Shop öffnet das zentrierte Konto ohne Warenkorb oder Notiz zu verlieren', async ({ context, page }, testInfo) => {
  await fixtures(context);
  await context.addInitScript(() => localStorage.setItem('dl_shop_cart', JSON.stringify([
    { artikelnummer: '80001', bezeichnung: 'Bauernbrot', menge: 1, vk: 4.1 },
  ])));
  await page.goto(`${BASE}/shop.html`);
  await expect(page.locator('.shop-card')).toHaveCount(master.length);
  if (page.viewportSize().width < 1000) await page.locator('#shop-cart-bar').click();
  await page.locator('#shop-cart-note').fill('Nicht verlieren.');
  if (page.viewportSize().width < 1000) await page.locator('#shop-cart-close').click();
  if (await page.locator('#shop-menu-btn').isVisible()) {
    await page.locator('#shop-menu-btn').click();
    await page.locator('#shop-menu-account').click();
  } else await page.locator('#shop-user-btn').click();
  const dialog = page.locator('#shop-account-dialog');
  const account = page.frameLocator('#shop-account-frame');
  await expect(dialog).toBeVisible();
  await expect(account.getByRole('button', { name: 'Schließen', exact: true })).toBeVisible();
  const box = await dialog.boundingBox();
  const viewport = page.viewportSize();
  const banner = await page.locator('#env-banner').count() ? await page.locator('#env-banner').boundingBox() : null;
  const top = banner ? banner.y + banner.height : 0;
  expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.y + box.height / 2 - (top + (viewport.height - top) / 2))).toBeLessThanOrEqual(1);
  expect(box.y).toBeGreaterThanOrEqual(top);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
  await page.screenshot({ path: testInfo.outputPath('shop-konto-zentriert.png') });
  await account.getByRole('button', { name: 'Schließen', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect.poll(() => page.evaluate(() => !!(history.state && history.state.shopAccount))).toBe(false);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('dl_shop_cart'))[0].menge)).toBe(1);
  await page.locator('#shop-user-btn').click();
  await account.locator('#mk-konto-loeschen').click();
  await page.evaluate(() => history.back());
  await expect(account.locator('#dl-confirm-overlay')).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(dialog).not.toBeVisible();
  await page.locator('#shop-user-btn').click();
  await account.locator('#mk-tab-orders').click();
  await account.getByRole('link', { name: 'Shopbestellungen mit Wiederbestellung und Nachrichten öffnen' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page).toHaveURL(/shop\.html/);
  await page.locator('[data-order-filter="all"]').click();
  await expect(page.locator('#shop-content')).toContainText('ALT-01');
  if (page.viewportSize().width < 1000) await page.locator('#shop-cart-bar').click();
  await expect(page.locator('#shop-cart-note')).toHaveValue('Nicht verlieren.');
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
  if (staff.viewportSize().width < 600) await staff.locator(`[data-customer="${ID}"]`).click();
  await expect(staff.getByRole('button', { name: 'Einkauf freigeben', exact: true })).toBeVisible();
  await expect(staff).toHaveURL(/shop-konten/);
  const articlePage = context.waitForEvent('page');
  if (!await page.getByRole('link', { name: 'Artikelfreigabe', exact: true }).isVisible()) await page.locator('.k-head-mehr').click();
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
  await page.getByRole('tab', { name: 'Kundendaten', exact: true }).click();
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

test('Mandatsablauf zeigt unklaren Kopieversand sofort und nach erneutem Laden ohne zweiten Antrag', async ({ context, page }) => {
  const state = await fixtures(context);
  state.applyCopyStatus = 'unklar';
  state.applyWarning = 'Die Zustellung der Mandatskopie ist unklar. Bitte keinen weiteren Antrag stellen.';
  await page.goto(`${BASE}/mein-konto.html`);
  await page.locator('#mk-jetzt-aktion').click();
  await page.locator('#mk-iban').fill('DE89370400440532013000');
  await page.locator('#mk-sepa-zustimmung').check();
  await page.locator('#mk-sepa-antrag').click();
  await expect(page.locator('#mk-konto-meldung')).toContainText(state.applyWarning);
  await expect(page.locator('#mk-konto-meldung')).toHaveClass(/mk-fehler/);
  await expect(page.locator('#mk-konto-meldung')).toBeFocused();
  await page.reload();
  await expect(page.locator('#mk-shopkonto-hinweis')).toContainText('Mandatskopie');
  await expect(page.locator('#mk-shopkonto-hinweis')).toContainText('keinen weiteren Antrag');
  await expect(page.locator('#mk-sepa')).toBeHidden();
  expect(state.applications).toHaveLength(1);
});

test('Mandatsablauf nimmt einen reservierten Antrag nach Reload mit demselben Schlüssel wieder auf', async ({ context, page }) => {
  const state = await fixtures(context);
  state.reserveApplyThenFail = true;
  await page.goto(`${BASE}/mein-konto.html`);
  await page.locator('#mk-jetzt-aktion').click();
  await page.locator('#mk-iban').fill('DE89370400440532013000');
  await page.locator('#mk-sepa-zustimmung').check();
  await page.locator('#mk-sepa-antrag').click();
  await expect(page.locator('#mk-sepa-fehler')).toContainText('wiederaufnehmen');
  const reservedKey = state.applications[0].key;
  await page.reload();
  await page.locator('#mk-jetzt-aktion').click();
  await page.locator('#mk-iban').fill('DE89370400440532013000');
  await page.locator('#mk-sepa-zustimmung').check();
  await page.locator('#mk-sepa-antrag').click();
  await expect(page.locator('#mk-shopkonto-badge')).toContainText('wird geprüft');
  expect(state.applications.map((application) => application.key)).toEqual([reservedKey, reservedKey]);
});

test('Mandatsablauf erklärt die gesperrte sichere Ablage statt nur fehlende Gläubigerdaten zu behaupten', async ({ context, page }) => {
  const state = await fixtures(context);
  state.account.sepa_antrag_verfuegbar = false;
  await page.goto(`${BASE}/mein-konto.html`);
  await expect(page.locator('#mk-shopkonto-hinweis')).toContainText('sichere Mandatsablage');
  await expect(page.locator('#mk-shopkonto-hinweis')).toContainText('Mandatskopienversand');
  await expect(page.locator('#mk-sepa')).toBeHidden();
  await expect(page.locator('#mk-jetzt-aktion')).toBeHidden();
  expect(state.applications).toHaveLength(0);
});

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
