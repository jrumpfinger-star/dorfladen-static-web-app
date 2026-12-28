const { test, expect } = require('@playwright/test');
const BASE = process.env.TEST_URL || 'http://127.0.0.1:8818';
const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6hywAAAAASUVORK5CYII=';

async function openPreviewProperties(list, label) {
  const checkbox = list.getByRole('checkbox', { name: label }).first();
  await checkbox.check();
  const id = await checkbox.getAttribute('data-preview-check');
  const checked = await list.locator('input:checked').evaluateAll(inputs => inputs.map(input => input.dataset.previewCheck));
  for (const other of checked.filter(other => other !== id)) await list.locator('[data-preview-check="' + other + '"]').uncheck();
  await list.locator('[data-preview-properties-for]').click();
}

async function selectPreviewElement(root, id) {
  const list = root.locator('.an-preview-selection');
  if (!await list.evaluate(node => node.open)) await list.locator(':scope>summary').click();
  const checked = await list.locator('input:checked').evaluateAll(nodes => nodes.map(node => node.dataset.previewCheck));
  for (const other of checked) await list.locator('[data-preview-check="' + other + '"]').uncheck();
  await list.locator('[data-preview-check="' + id + '"]').check();
}

async function setup(page, photo = PHOTO) {
  const state = { actions: new Map(), revisions: new Map(), writes: [], errors: [], offerReads: [], imageLookups: [], failSave: false, failReads: false, images: 0, featureArchive: false };
  await page.clock.install({ time: new Date('2026-11-18T12:00:00Z') });
  await page.addInitScript((hash) => {
    if (window !== window.top) return;
    sessionStorage.setItem('cms_auth_ok', hash);
    localStorage.setItem('cms_auth_token', 'test-cms-session');
    localStorage.setItem('dl_cookies', '1');
    window.print = () => { window.__printed = true; };
  }, require('./_kiosk-angemeldet').PW_HASH);
  page.on('pageerror', (error) => state.errors.push(error.message));
  await page.route('**/*', (route) => new URL(route.request().url()).origin === new URL(BASE).origin ? route.fallback() : route.abort());
  await page.route('**/api/**', async (route) => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname;
    const json = (data, status = 200) => route.fulfill({ status, json: data });
    if (path === '/api/cms-auth') return json({ authenticated: true });
    if (path === '/api/angebote-flyer') return json({ success: true, homepage: {}, actions: [] });
    if (path === '/api/cms-config') return json({ success: true, data: { feature_flags: { kiosk_werbebilder: true }, design_config: {} } });
    if (path === '/api/preisliste') return json({ groups: { Getränke: [{
      bezeichnung: 'Testgetränk', artikelnummer: 'ART1', strichcode: '4001234567890', vk: 14.99, menge: '20x0,5 l'
    }] } });
    if (path === '/api/werbebilder') {
      const body = req.postDataJSON();
      if (body.articles) {
        state.imageLookups.push(...body.articles);
        return json([{ dl_artikelnummer: body.articles[0].artikelnummer, dl_werbebildid: '11111111-1111-4111-8111-111111111111', dl_bild_base64: photo }]);
      }
      state.images++;
      if (state.failImages) return json({ success: false, error: 'Das Artikelbild konnte nicht gespeichert werden.' }, 503);
      return json({ success: true, id: '11111111-1111-4111-8111-111111111111' });
    }
    if (path === '/api/angebote') {
      if (req.method() === 'GET') {
        if (state.failReads) return json({ success: false, error: 'Dataverse nicht erreichbar' }, 503);
        const token = req.headers()['x-cms-auth'] || '';
        state.offerReads.push(token);
        const visible = [...state.actions.values()].filter((action) => token === 'test-cms-session'
          || action.valid_to >= '2026-11-18');
        return json({ success: true, config: { scale_enabled: false, scale_scope: 'preview', feature_archive_enabled: state.featureArchive },
          data: visible.flatMap((action) => action.items.map((it, i) => ({
            id: it.id, dl_angeboteid: it.id, dl_aktion_id: action.aktion_id, dl_aktion_titel: action.title,
            dl_gueltig_von: action.valid_from, dl_gueltig_bis: action.valid_to, dl_sortierung: i,
            dl_produkt: it.name, dl_details: it.description, dl_preis: it.price_cents / 100,
            dl_statt_preis: it.old_price_cents == null ? null : it.old_price_cents / 100,
            dl_artikelnummer: it.barcode, dl_werbebildid: it.werbebild_id, image_key: it.image_id?.slice(4),
            bild_data: it.image_id ? photo : '', action_kind: action.kind, action_layout: action.layout,
            units: it.units, volume_ml: it.volume_ml, packaging: it.packaging,
            deposit_cents: it.deposit_cents, deposit_free: it.deposit_free, article_number: it.article_number,
            action_revision: 'rev-' + (state.revisions.get(action.aktion_id) || 1)
          }))) });
      }
      const body = req.postDataJSON(); state.writes.push(body);
      if (state.failSave) return json({ success: false, error: 'Offer action changed; reload before saving' }, 409);
      if (url.searchParams.get('action') === 'delete') {
        if (state.actions.has(body.aktion_id) && body.revision !== 'rev-' + (state.revisions.get(body.aktion_id) || 1)) {
          return json({ success: false, error: 'Offer action changed; reload before deleting' }, 409);
        }
        state.actions.delete(body.aktion_id); return json({ success: true });
      }
      const canonical = (id) => id.replace(/-/g, '').toLowerCase().replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
      const existing = state.actions.get(body.aktion_id);
      if (existing && (existing.items.map((it) => canonical(it.id)).sort().join() !== body.original_ids.map(canonical).sort().join()
        || body.revision !== 'rev-' + (state.revisions.get(body.aktion_id) || 1))) {
        return json({ success: false, error: 'Offer action changed; reload before saving' }, 409);
      }
      state.revisions.set(body.aktion_id, (state.revisions.get(body.aktion_id) || 0) + 1);
      state.actions.set(body.aktion_id, structuredClone(body));
      return json({ success: true, aktion_id: body.aktion_id, items: body.items.map((it) => ({ id: canonical(it.id), client_id: it.id })) });
    }
    if (path === '/api/angebote-verwaltung') return json({ success: true, actions: [], config: { scale_enabled: false } });
    return json({ success: true, data: [], groups: {}, value: [] });
  });
  return state;
}

async function create(page, kind) {
  await page.getByRole('button', { name: kind === 'drinks' ? '+ Getränkeaktion' : '+ Sonderaktion', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: kind === 'drinks' ? 'Getränkeaktion erfassen' : 'Sonderaktion erfassen', exact: true });
  await focusRow(dlg.locator('.cms-ang-row').first());
  await showMeta(dlg);
  return dlg;
}

async function focusRow(row) {
  const toggle = row.locator('[data-row-toggle]');
  if (await row.isVisible()) {
    if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
    return;
  }
  const dlg = row.locator('xpath=ancestor::dialog'), id = await row.getAttribute('id');
  const back = dlg.locator('[data-capture-back]');
  if (await back.isVisible()) await back.click();
  if (await dlg.evaluate((node) => node.classList.contains('an-capture-phone'))) {
    /* Handy-Listenansicht: die Zeile steckt hinter ihrer Karte. */
    await dlg.locator('[data-capture-item="' + id + '"]').click();
  } else {
    await expect(row).toBeVisible({ timeout: 15000 });
    if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  }
}

async function allWeeks(page) {
  const all = page.locator('.an-cms-overview [data-week=all]');
  await all.waitFor({ state: 'attached' });
  if (!(await all.isVisible())) await page.locator('[data-filter-toggle]').click();
  await all.click();
}

async function showMeta(dlg) {
  /* Mobil sind die Aktionsdaten zugeklappt; nach einem Neu-Laden kann der
     Zustand kippen - deshalb notfalls erneut aufklappen. */
  const toggle = dlg.locator('[data-meta-toggle]');
  for (let i = 0; i < 3 && !(await dlg.locator('[data-meta=title]').isVisible()); i++) {
    await toggle.click();
    await expect(dlg.locator('[data-meta=title]')).toBeVisible({ timeout: 3000 }).catch(() => {});
  }
  await expect(dlg.locator('[data-meta=title]')).toBeVisible();
}
async function selectArea(scope, value) {
  const phoneMode = scope.locator('[data-phone-mode="' + value + '"]');
  if (await phoneMode.isVisible()) { await phoneMode.click(); return; }
  const active = scope.locator('[data-action-area=' + value + '][aria-pressed=true]');
  if (await active.count()) return;
  const select = scope.getByLabel('Aktionsbereich', { exact: true });
  if (await select.isVisible()) await select.selectOption(value);
  else {
    const target = scope.locator('[data-action-area=' + value + ']');
    if (!(await target.isVisible())) {
      const menu = scope.locator('.an-phone-overflow');
      if (await menu.count() && await menu.locator('[data-phone-action=' + value + ']').count()) {
        await menu.evaluate(node => { node.open = true; });
        await menu.locator('[data-phone-action=' + value + ']').click();
        return;
      }
      await scope.locator('[data-action-area=output]').click();
    }
    await target.click();
  }
}
async function choosePhoneTarget(page, value) {
  const trigger = page.locator('[data-phone-target-select]');
  const picker = page.locator('.an-phone-flyer-picker');
  await trigger.click();
  await expect(picker).toBeVisible();
  await picker.locator('[data-phone-target-option="' + value + '"]').click();
  await expect(picker).toBeHidden();
  await expect(trigger).toHaveAttribute('data-target-value', value);
}

async function fillDrink(row, index) {
  await focusRow(row);
  await showRowDetails(row);
  await row.getByRole('textbox', { name: 'Produkt', exact: true }).fill('Getränk ' + index);
  await row.getByRole('textbox', { name: 'Angebotspreis', exact: true }).fill('12,49');
  await row.getByRole('textbox', { name: 'Stattpreis', exact: true }).fill('14,99');
  await row.locator('[data-f=details]').fill('Inhalt ' + index);
  await row.locator('[data-f=units]').fill('20');
  await row.locator('[data-f=volume_ml]').fill('0,5');
  await row.locator('[data-f=packaging]').selectOption('Mehrweg');
  await row.locator('[data-f=deposit_mode]').selectOption('yes');
  await row.locator('[data-f=deposit_cents]').fill('3,10');
}

async function showRowDetails(row) {
  const toggle = row.locator('[data-row-details-toggle]');
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
}

for (const kind of ['drinks', 'weekly']) {
  test(`TC-F42-01: direkt editierbare ausgerichtete Erfassung mit erhaltenen Werten (${kind})`, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page);
    await page.goto(BASE + '/angebote.html');
    const dlg = await create(page, kind), rows = dlg.locator('.cms-ang-row');
    for (let i = 0; i < 2; i++) {
      const row = rows.nth(i);
      await focusRow(row);
      if (kind === 'drinks') {
        await fillDrink(row, i + 1);
        await row.locator('[data-f=units]').fill(i ? '12' : '20');
        await row.locator('[data-f=deposit_cents]').fill(i ? '2,00' : '3,10');
      } else {
        await showRowDetails(row);
        await row.locator('[data-f=produkt]').fill('Sonderartikel ' + i);
        await row.locator('[data-f=preis]').fill(i ? '2,99' : '1,49');
        await row.locator('[data-f=details]').fill('Beschreibung ' + i);
      }
      for (const field of await row.locator('.an-capture-extra input,.an-capture-extra select').all()) {
        await expect(field).toBeEditable();
        await expect(field).toBeVisible();
      }
    }
    await expect(dlg.locator('.an-capture-items details')).toHaveCount(0);
    const geometry = await dlg.evaluate(el => {
      const b = el.getBoundingClientRect();
      return [...el.querySelectorAll('input:not([type=hidden]),select,.an-image-trigger')].filter(field => field.checkVisibility()).map(field => {
        const r = field.getBoundingClientRect();
        return { left: r.left - b.left, right: b.right - r.right, height: r.height };
      });
    });
    const minimum = (await compactMouse(page)) ? 32 : 40;
    expect(geometry.every(b => b.left >= 0 && b.right >= -1 && b.height >= minimum)).toBe(true);
    if (page.viewportSize().width >= 1100) {
      const fields = await rows.first().locator(kind === 'drinks'
        ? '[data-f=units],[data-f=volume_ml],[data-f=packaging],[data-f=deposit_mode]' : '[data-f=details]')
        .evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().bottom));
      expect(new Set(fields.map(Math.round)).size).toBe(1);
    }
    await page.screenshot({ path: test.info().outputPath('gemeinsame-erfassung-' + kind + '.png') });
    await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.locator('.an-cms-workspace')).toBeVisible();
    expect(state.writes).toHaveLength(1);
    const original = structuredClone(state.writes[0].items);
    if (kind === 'drinks') expect(original.map(it => [it.units, it.deposit_cents])).toEqual([[20, 310], [12, 200]]);
    await page.reload();
    await allWeeks(page);
    await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
    const reopened = page.getByRole('dialog', { name: kind === 'drinks' ? 'Getränkeaktion erfassen' : 'Sonderaktion erfassen', exact: true });
    await expect(reopened.locator('.cms-ang-row')).toHaveCount(2);
    if (kind === 'drinks') await expect(reopened.locator('[data-f=deposit_cents]').last()).toHaveValue('2,00');
    await reopened.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.locator('.an-cms-workspace')).toBeVisible();
    expect(state.writes[1].items).toEqual(original);
    expect(state.errors).toEqual([]);
  });

  test(`TC-F42-02: gemeinsames Bildmenü mit echter Suche, Datei, Paste und Entfernen (${kind})`, async ({ page }) => {
    const state = await setup(page);
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { read: async () => [] } }));
    await page.goto(BASE + '/angebote.html');
    const dlg = await create(page, kind), row = dlg.locator('.cms-ang-row').first();
    if (kind === 'drinks') await fillDrink(row, 1);
    else { await row.locator('[data-f=produkt]').fill('Sonderartikel'); await row.locator('[data-f=preis]').fill('2,99'); }
    const trigger = row.getByRole('button', { name: 'Produktbild bearbeiten', exact: true });
    await trigger.click();
    await expect(row.locator('.an-capture-image-menu')).toBeVisible();
    await expect(row.locator('[data-offer-action=loadBildSharePoint]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await expect(dlg).toBeVisible();
    await trigger.click();
    await row.locator('[data-offer-action=loadBildSharePoint]').click();
    await expect(row.locator('.cms-bild-preview')).toBeVisible();
    expect(state.imageLookups).toHaveLength(1);
    await trigger.click();
    const chooser = page.waitForEvent('filechooser');
    await row.locator('[data-offer-action=uploadBildSP]').click();
    await (await chooser).setFiles({ name: 'produkt.png', mimeType: 'image/png', buffer: Buffer.from(PHOTO.split(',')[1], 'base64') });
    await expect(row.locator('.cms-bild-preview')).toBeVisible();
    expect(state.images).toBe(0);
    await trigger.click();
    await row.locator('[data-offer-action=clearBild]').click();
    await expect(row.locator('.cms-bild-preview')).toBeHidden();
    await trigger.click();
    await row.locator('[data-offer-action=pasteBildSP]').click();
    await row.evaluate((el, source) => {
      const bytes = Uint8Array.from(atob(source.split(',')[1]), c => c.charCodeAt(0)), data = new DataTransfer();
      data.items.add(new File([bytes], 'zwischenablage.png', { type: 'image/png' }));
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
    }, PHOTO);
    await expect(row.locator('.cms-bild-preview')).toBeVisible();
    expect(state.writes).toHaveLength(0);
    expect(state.images).toBe(0);
    await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.locator('.an-cms-workspace')).toBeVisible();
    expect(state.images).toBe(1);
    expect(state.writes[0].items[0].werbebild_id).toBe('11111111-1111-4111-8111-111111111111');
    expect(state.errors).toEqual([]);
  });

  test(`TC-F42-03: unverdeckte Auswahl am Dialogende mit Tastatur und ohne verwaiste Ebenen (${kind})`, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page);
    await page.route('**/api/preisliste?all=1', route => route.fulfill({ json: { groups: { Artikel: Array.from({ length: 12 }, (_, i) => ({
      bezeichnung: 'Testgetränk ' + (i + 1), artikelnummer: 'ART1-' + i, strichcode: '4001234567890', vk: 14.99, menge: '20x0,5 l'
    })) } } }));
    await page.goto(BASE + '/kiosk.html');
    await page.evaluate(() => window.K.switchTab('angebote'));
    const dlg = await create(page, kind), row = dlg.locator('.cms-ang-row').last(), input = row.locator('[data-f=produkt]'), dd = row.locator('.cms-art-dd');
    await focusRow(row);
    await input.fill('ART1');
    await expect(dd.locator('button')).toHaveCount(12);
    await input.evaluate(el => {
      const body = el.closest('.an-capture-body');
      body.scrollTop += el.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom + 14;
    });
    await expect(dd).toBeVisible();
    await expect.poll(async () => {
      const b = await dd.boundingBox(), anchor = await input.boundingBox();
      const phone = await dlg.evaluate(node => node.classList.contains('an-capture-phone'));
      return !!b && b.y >= 0 && b.y + b.height <= page.viewportSize().height
        && (b.y + b.height <= anchor.y || (phone && b.y >= anchor.y + anchor.height));
    }).toBe(true);
    const hit = await dd.locator('button').first().evaluate(el => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    });
    expect(hit).toBe(true);
    await page.screenshot({ path: test.info().outputPath('artikelauswahl-dialogende.png') });
    await input.press('ArrowDown');
    await expect(dd.locator('button').first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dd).toBeHidden();
    await expect(dlg).toBeVisible();
    await input.fill('ART1-0');
    await expect(dd).toBeVisible();
    await dd.locator('button').first().click();
    await expect(input).toHaveValue('Testgetränk 1');
    await expect(dd).toBeHidden();
    await row.getByRole('button', { name: 'Produktbild bearbeiten', exact: true }).click();
    const menu = row.locator('.an-capture-image-menu'), menuId = await menu.getAttribute('id'), b = await menu.boundingBox();
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.y + b.height).toBeLessThanOrEqual(page.viewportSize().height);
    expect(b.x + b.width).toBeLessThanOrEqual(page.viewportSize().width);
    await page.screenshot({ path: test.info().outputPath('bildmenue-dialogende.png') });
    await row.locator('[data-offer-action=removeAngRow]').click();
    await expect(dlg.locator('#' + menuId)).toHaveCount(0);
    await dlg.getByRole('button', { name: 'Abbrechen', exact: true }).click();
    await page.getByRole('button', { name: 'Änderungen verwerfen', exact: true }).click();
    await expect(page.locator(':popover-open')).toHaveCount(0);
    expect(state.writes).toHaveLength(0);
    expect(state.errors).toEqual([]);
  });
}

test('TC-F18-02/03: Kachelwahl, Folgeseiten, Speichern und Neuöffnen ohne Artikelverlust', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  const dlg = await create(page, 'drinks'), rows = dlg.locator('.cms-ang-row');
  expect(state.offerReads[0]).toBe('test-cms-session');
  await expect(rows).toHaveCount(6);
  for (let i = 0; i < 6; i++) await fillDrink(rows.nth(i), i + 1);
  await showMeta(dlg);
  await dlg.locator('[data-density]').selectOption('4');
  await expect(rows).toHaveCount(6);
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.locator('.an-cms-workspace')).toBeVisible();
  expect(state.writes).toHaveLength(1);
  const saved = state.writes[0];
  await require('node:fs/promises').writeFile(test.info().outputPath('dataverse-action.json'), JSON.stringify(saved));
  expect(saved.layout.density).toBe(4);
  expect(saved.items.map((it) => it.name)).toEqual(Array.from({ length: 6 }, (_, i) => 'Getränk ' + (i + 1)));
  expect(saved.items.every((it) => it.units === 20 && it.volume_ml === 500 && it.deposit_cents === 310)).toBe(true);
  expect(saved.layout.pages.map((p) => p.elements.filter((e) => e.type === 'name').length)).toEqual([4, 2]);
  await showTab(page, 'Ansicht');
  await expect(page.locator('#an-page-label')).toHaveText('Seite 1 / 2');
  await page.getByRole('button', { name: 'Nächste Flyerseite', exact: true }).click();
  await expect(page.locator('#an-page-label')).toHaveText('Seite 2 / 2');
  await expect(page.locator('#an-stage-info')).not.toHaveClass(/an-error/);
  await showTab(page, 'Ausgabe');
  const download = page.waitForEvent('download');
  await page.locator('[data-cms-download]').click();
  expect((await download).suggestedFilename()).toContain('Seite 2');
  await page.screenshot({ path: test.info().outputPath('getraenke-vorschau.png') });
  await page.locator('[data-output-target]').selectOption('single');
  await page.locator('[data-cms-singles]').click();
  const selection = page.getByRole('dialog', { name: 'Einzelflyer auswählen', exact: true });
  await selection.getByRole('button', { name: 'Alle auswählen', exact: true }).click();
  await expect(selection.locator('input:checked')).toHaveCount(6);
  await selection.getByRole('button', { name: 'Abbrechen', exact: true }).click();
  await showTab(page, 'Element');
  await expect(page.locator('#an-design-item option')).toHaveCount(6);
  await page.locator('#an-overview').click();
  await allWeeks(page);
  await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
  const reopened = page.getByRole('dialog', { name: 'Getränkeaktion erfassen', exact: true });
  await expect(reopened.locator('[data-density]')).toHaveValue('4');
  await expect(reopened.locator('.cms-ang-row')).toHaveCount(6);
  await expect(reopened.locator('[data-f=volume_ml]').last()).toHaveValue('0,5');
  await showMeta(reopened);
  await reopened.locator('[data-density]').selectOption('6');
  await reopened.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.locator('.an-cms-workspace')).toBeVisible();
  expect(state.writes[1].layout.pages).toHaveLength(1);
  expect(state.writes[1].layout.targets.single).toEqual(saved.layout.targets.single);
  expect(state.writes[1].items).toEqual(saved.items);
  expect(state.errors).toEqual([]);
});

test('TC-F18-01/05: Erfassung direkt im Kiosk mit Produktsuche und erhaltenem Menü', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/kiosk.html');
  await page.evaluate(() => window.K.switchTab('angebote'));
  await expect(page.locator('.k-tabs .k-tab').last()).toHaveAttribute('data-tab', 'getraenke');
  await expect(page.locator('.k-tabs .k-tab[data-tab="angebote"] + .k-tab')).toHaveAttribute('data-tab', 'wochenplan');
  const dlg = await create(page, 'drinks');
  await dlg.locator('[data-density]').selectOption('4');
  await expect(dlg.locator('.cms-ang-row')).toHaveCount(4);
  const row = dlg.locator('.cms-ang-row').first();
  await row.getByRole('textbox', { name: 'Produkt', exact: true }).fill('ART1');
  await row.getByRole('button', { name: /Testgetränk.*ART1/ }).click();
  await expect(row.locator('[data-f=produkt]')).toHaveValue('Testgetränk');
  await expect(row.locator('[data-f=artikelnummer]')).toHaveValue('4001234567890');
  await expect(row.locator('[data-f=preis]')).toHaveValue('');
  await expect(row.locator('[data-f=volume_ml]')).toHaveValue('0,5');
  await expect(row.locator('.cms-bild-preview')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('getraenke-erfassung-im-kiosk.png') });
  expect(state.images).toBe(0);
  const bounds = await dlg.evaluate((el) => {
    const b = el.getBoundingClientRect();
    return { left: b.left, right: b.right, overflow: el.scrollWidth > el.clientWidth + 1 };
  });
  expect(bounds.left).toBeGreaterThanOrEqual(0);
  expect(bounds.right).toBeLessThanOrEqual(page.viewportSize().width);
  expect(bounds.overflow).toBe(false);
  if (page.viewportSize().width >= 1100) {
    expect(bounds.right - bounds.left).toBeGreaterThanOrEqual(900);
    expect(bounds.right - bounds.left).toBeLessThanOrEqual(980);
  }
  expect((await dlg.locator('.an-dialog-top').boundingBox()).height).toBeLessThan(180);
  for (const field of await dlg.locator('input:visible,select:visible,button:visible').all()) {
    const b = await field.boundingBox();
    expect(b.x).toBeGreaterThanOrEqual(bounds.left);
    expect(b.x + b.width).toBeLessThanOrEqual(bounds.right + 1);
  }
  await dlg.getByRole('button', { name: 'Abbrechen', exact: true }).click();
  await page.getByRole('button', { name: 'Änderungen verwerfen', exact: true }).click();
  expect(page.url()).toContain('/kiosk.html');
  await expect(page.locator('.k-tab[data-tab=angebote]')).toBeVisible();
  await expect(page.locator('#panel-angebote')).toBeVisible();
  expect(state.errors).toEqual([]);
});

test('TC-F18-04/06: gespeicherte Getränke sind ohne weitere Freigabe mit Flyer genau einmal öffentlich sichtbar', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  const dlg = await create(page, 'drinks');
  await dlg.locator('[data-density]').selectOption('4');
  await dlg.locator('[data-meta=valid_from]').fill('2026-11-16');
  await dlg.locator('[data-meta=valid_to]').fill('2026-11-21');
  await fillDrink(dlg.locator('.cms-ang-row').first(), 1);
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.locator('.an-cms-workspace')).toBeVisible();
  expect(state.writes).toHaveLength(1);
  await page.goto(BASE + '/index.html');
  const mobile = page.viewportSize().width <= 768;
  if (mobile) await page.locator('.mob-action[onclick*="offers"]').click();
  const grid = page.locator(mobile ? '#mob-ang-grid' : '#ang-grid');
  await expect(grid.locator('.an-product')).toHaveCount(1);
  await expect(grid.locator('.an-legacy')).toHaveCount(0);
  await expect(grid).toContainText('1,25');
  await grid.locator('..').getByRole('button', { name: 'Flyer ansehen', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Original-Angebotsflyer', exact: true })).toBeVisible();
  expect(state.errors).toEqual([]);
});

test('TC-F25-02: Aktion der nächsten Woche erscheint auf der Startseite nur unter „Nächste Woche“', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  const dlg = await create(page, 'drinks');
  await dlg.locator('[data-density]').selectOption('4');
  await dlg.locator('[data-meta=valid_from]').fill('2026-11-23');
  await dlg.locator('[data-meta=valid_to]').fill('2026-11-28');
  await fillDrink(dlg.locator('.cms-ang-row').first(), 1);
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.locator('.an-cms-workspace')).toBeVisible();
  expect(state.writes).toHaveLength(1);
  await page.goto(BASE + '/index.html');
  const mobile = page.viewportSize().width <= 768;
  if (mobile) await page.locator('.mob-action[onclick*="offers"]').click();
  const grid = page.locator(mobile ? '#mob-ang-grid' : '#ang-grid');
  await expect(grid.locator('.an-product')).toHaveCount(0);
  await page.locator(mobile ? '#mob-ang-btn-next' : '#ang-btn-next').click();
  await expect(grid.locator('.an-product')).toHaveCount(1);
  await expect(grid).toContainText('1,25');
  await page.locator(mobile ? '#mob-ang-btn-this' : '#ang-btn-this').click();
  await expect(grid.locator('.an-product')).toHaveCount(0);
  expect(state.errors).toEqual([]);
});
test('TC-F18-01/06: Sonderaktion bleibt sechszeilig; ungültige Daten und Schreibfehler bleiben sichtbar', async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  const dlg = await create(page, 'weekly');
  await expect(dlg.locator('.cms-ang-row')).toHaveCount(6);
  await expect(dlg.locator('[data-density]')).toHaveCount(0);
  const row = dlg.locator('.cms-ang-row').first();
  await row.locator('[data-f=produkt]').fill('Sonderartikel');
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByRole('dialog').last()).toContainText('gültigen Angebotspreis');
  await page.getByRole('button', { name: 'Schließen', exact: true }).last().click();
  expect(state.writes).toHaveLength(0);
  await row.locator('[data-f=preis]').fill('1,99');
  state.failSave = true;
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByRole('dialog').last()).toContainText('zwischenzeitlich geändert');
  await expect(page.getByRole('dialog').last()).not.toContainText('Offer action');
  expect(state.actions.size).toBe(0);
  await expect(dlg).toBeVisible();
  expect(state.errors).toEqual([]);
});

test('TC-F18-10: Gestaltung direkt nach dem Erfassen mehrfach speichern ohne Konflikt', async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  const dlg = await create(page, 'drinks');
  await fillDrink(dlg.locator('.cms-ang-row').first(), 1);
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.locator('.an-cms-workspace')).toBeVisible();
  await toDesign(page);
  for (let i = 0; i < 2; i++) {
    await saveDesign(page);
    await expect(page.locator('dialog.an-dialog:not(.an-cms-preview-modal):not(.an-capture-suspended)[open]')).toHaveCount(0);
  }
  expect(state.writes).toHaveLength(3);
  const ids = state.writes[0].items.map((it) => it.id.replace(/-/g, '').toLowerCase());
  expect(state.writes[2].original_ids.map((id) => id.replace(/-/g, '').toLowerCase())).toEqual(ids);
  expect(state.writes[2].items.map((it) => it.id)).toEqual(state.writes[0].items.map((it) => it.id));
  expect(state.errors).toEqual([]);
});

test('TC-F55-03: Einzelflyer-Standard laden erhält die Revision; echte Konflikte bleiben geschützt', async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 2);
  await setTarget(page, 'single');
  const root = page.locator('#an-root');
  const original = structuredClone(state.writes[0]);
  await root.locator('#an-defaults').evaluate(button => button.click());
  await page.getByRole('button', { name: 'CMS-Vorlage übernehmen', exact: true }).click();
  await expect(root).toHaveAttribute('aria-busy', 'false');
  expect(state.writes).toHaveLength(1);
  for (let index = 1; index <= 2; index++) {
    await saveDesign(page);
    await expect(page.locator('dialog.an-dialog[open]:not(.an-cms-preview-modal):not(.an-capture-suspended)')).toHaveCount(0);
    expect(state.writes[index].revision).toBe('rev-' + index);
    expect(state.writes[index].original_ids).toEqual(original.items.map(item => item.id));
    expect(state.writes[index].items).toEqual(original.items);
  }
  state.revisions.set(original.aktion_id, 9);
  const stored = structuredClone(state.actions.get(original.aktion_id));
  await root.locator('#an-defaults').evaluate(button => button.click());
  await page.getByRole('button', { name: 'CMS-Vorlage übernehmen', exact: true }).click();
  await expect(root).toHaveAttribute('aria-busy', 'false');
  await saveButton(page).click();
  await expect(page.getByRole('dialog').last()).toContainText('Es wurde nichts überschrieben');
  expect(state.writes[3].revision).toBe('rev-3');
  expect(state.actions.get(original.aktion_id)).toEqual(stored);
  await page.getByRole('button', { name: 'Schließen', exact: true }).last().click();
  await expect(root).toHaveAttribute('aria-busy', 'false');
  expect(state.errors).toEqual([]);
});

test('TC-F18-11: Meldungsfenster stehen im Kiosk mittig im sichtbaren Bereich', { tag: '@layout' }, async ({ page }) => {
  await setup(page);
  await page.goto(BASE + '/kiosk.html');
  await page.evaluate(() => window.K.switchTab('angebote'));
  const dlg = await create(page, 'weekly');
  await dlg.locator('[data-f=produkt]').first().fill('Ohne Preis');
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  const message = page.getByRole('dialog').last();
  await expect(message).toContainText('gültigen Angebotspreis');
  const box = await message.boundingBox(), view = page.viewportSize();
  expect(Math.abs(box.x + box.width / 2 - view.width / 2)).toBeLessThan(2);
  expect(Math.abs(box.y + box.height / 2 - view.height / 2)).toBeLessThan(2);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width);
});

test('TC-F19-05: Magazinkopf richtet Logo, Titel und Zeitraum auf einer Mittellinie aus', async ({ page }) => {
  await setup(page);
  await page.goto(BASE + '/angebote.html');
  const result = await page.evaluate(async () => {
    const M = window.AngeboteModel, out = [];
    for (const template of ['modern-magazine', 'modern-mag-fresh', 'modern-mag-bold', 'modern-mag-xl']) {
      const data = M.blank('drinks');
      data.title = 'Getränkeangebote'; data.valid_from = '2026-11-23'; data.valid_to = '2026-11-28';
      Object.assign(data.items[0] || (data.items[0] = M.item()), { name: 'Bier', price_cents: 999, units: 20, volume_ml: 500, packaging: 'Mehrweg', deposit_cents: 310, deposit_free: false });
      M.useTemplate ? M.useTemplate(data.layout, template) : (data.layout.template = template);
      M.applyTemplate(data);
      const header = Object.fromEntries(data.layout.pages[0].elements.filter((e) => ['logo', 'title', 'period'].includes(e.type)).map((e) => [e.type, e]));
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.font = 'bold ' + header.title.font_size + 'px "' + header.title.font + '"';
      const rendered = await M.render(data, 0, 1);
      out.push({ template, header, titleWidth: ctx.measureText(data.title).width, errors: rendered.errors });
    }
    return out;
  });
  for (const entry of result) {
    const { logo, title, period } = entry.header, middle = (e) => e.y + e.h / 2;
    expect(Math.abs(middle(logo) - middle(title)), entry.template).toBeLessThanOrEqual(2);
    expect(Math.abs(middle(logo) - middle(period)), entry.template).toBeLessThanOrEqual(2);
    expect(logo.x + logo.w).toBeLessThanOrEqual(title.x);
    expect(title.x + title.w).toBeLessThanOrEqual(period.x);
    expect(logo.x).toBe(794 - (period.x + period.w));
    expect(entry.titleWidth, entry.template).toBeLessThanOrEqual(title.w * 1.12);
    expect(entry.errors, entry.template).toEqual([]);
  }
});

test('TC-F20-01/02/04: bildbetonte und Preisschild-Vorlagen ohne Überlappung und Überlauf', async ({ page }) => {
  await setup(page);
  await page.goto(BASE + '/angebote.html');
  const result = await page.evaluate(async () => {
    const M = window.AngeboteModel, ids = ['half-red', 'half-green', 'half-blue', 'tag-red', 'tag-green', 'tag-blue'], output = { ids: M.templateOptions.map((o) => o[0]), cms: M.cmsTemplateOptions.map((o) => o[0]), cases: [] };
    const overlap = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;
    for (const template of ids) for (const kind of ['drinks', 'weekly']) for (const density of [4, 6]) {
      const data = M.blank(kind); data.layout.density = density; data.title = 'Angebote'; data.valid_from = '2026-11-23'; data.valid_to = '2026-11-28';
      M.useTemplate(data.layout, template);
      data.items = ['Mineralwasser still', 'Franziskaner Hefe-Weissbier naturtrüb', 'Cola Zero', 'Apfelschorle', 'Bio-Orangensaft', 'Weißbier'].map((name, i) => Object.assign(M.item(), {
        name, description: 'Kurzbeschreibung', price_cents: 1099 + i, old_price_cents: 1399, units: 12, volume_ml: 750, packaging: 'Mehrweg', deposit_cents: 330 }));
      M.applyTemplate(data); M.ensureTargets(data);
      const problems = [], text = ['name', 'pack', 'description', 'price', 'old_price', 'deposit', 'base', 'period'];
      const check = (elements, box, label) => {
        const shown = elements.filter((e) => !e.hidden);
        for (const e of shown) if (e.x < box.x - 0.5 || e.y < box.y - 0.5 || e.x + e.w > box.x + box.w + 0.5 || e.y + e.h > box.y + box.h + 0.5) problems.push(label + ': ' + e.type + ' außerhalb');
        const words = shown.filter((e) => text.includes(e.type));
        for (let i = 0; i < words.length; i++) for (let j = i + 1; j < words.length; j++) {
          if (words[i].item_id === words[j].item_id && overlap(words[i], words[j])) problems.push(label + ': ' + words[i].type + ' überlappt ' + words[j].type);
        }
      };
      const sheet = data.layout.pages[0], first = data.items[0].id, ratios = [], isHalf = template.startsWith('half');
      const markerOnTag = (elements, label) => {
        const tag = elements.find((e) => e.type === 'shape' && e.rotation !== 0), marker = elements.find((e) => e.type === 'discount');
        if (!tag || !marker || !overlap(tag, marker)) problems.push(label + ': Marker liegt nicht auf dem Preisschild');
      };
      for (const item of data.items.slice(0, density)) {
        const parts = sheet.elements.filter((e) => e.item_id === item.id), card = parts.find((e) => e.type === 'shape');
        const image = parts.find((e) => e.type === 'image');
        if (isHalf) ratios.push(image.w / card.w); else markerOnTag(parts, template + ' Sammelflyer ' + density);
        check(parts, card, template + ' Sammelflyer ' + density);
      }
      for (const target of ['card', 'single', 'scale']) {
        const layout = data.layout.targets[target].find((entry) => entry.item_id === first), image = layout.elements.find((e) => e.type === 'image');
        if (isHalf) ratios.push(image.w / layout.width); else markerOnTag(layout.elements, template + ' ' + target);
        check(layout.elements, { x: 0, y: 0, w: layout.width, h: layout.height }, template + ' ' + target);
      }
      const errors = [];
      for (let n = 0; n < data.layout.pages.length; n++) errors.push(...(await M.render(data, n, 1)).errors);
      for (const target of ['card', 'single', 'scale']) errors.push(...(await M.renderTarget(data, target, first, 1)).errors);
      output.cases.push({ label: template + ' ' + kind + ' ' + density, ratios, problems, errors });
    }
    return output;
  });
  expect(result.ids).toEqual(expect.arrayContaining(['half-red', 'half-green', 'half-blue', 'tag-red', 'tag-green', 'tag-blue']));
  expect(result.cms).not.toEqual(expect.arrayContaining(['half-red']));
  expect(result.cms).not.toEqual(expect.arrayContaining(['tag-red']));
  expect(result.cms).toContain('modern-mag-xl');
  for (const entry of result.cases) {
    for (const ratio of entry.ratios) expect(Math.abs(ratio - 0.5), entry.label).toBeLessThanOrEqual(0.01);
    expect(entry.problems, entry.label).toEqual([]);
    expect(entry.errors, entry.label).toEqual([]);
  }
});

test('TC-F21-01: Startseitenkacheln verwenden halbfette statt fette Schrift', async ({ page }) => {
  await setup(page);
  await page.goto(BASE + '/angebote.html');
  const result = await page.evaluate(async () => {
    const M = window.AngeboteModel, proto = CanvasRenderingContext2D.prototype, desc = Object.getOwnPropertyDescriptor(proto, 'font');
    let fonts = [];
    Object.defineProperty(proto, 'font', { configurable: true, get() { return desc.get.call(this); }, set(value) { fonts.push(String(value)); desc.set.call(this, value); } });
    const output = {};
    const build = async (kind) => {
      const data = M.blank(kind);
      data.title = 'Angebote'; data.valid_from = '2026-11-23'; data.valid_to = '2026-11-28';
      data.items = [Object.assign(M.item(), { name: 'Cookie&Cream 154g', price_cents: 119, old_price_cents: 149, units: 12, volume_ml: 750, packaging: 'Mehrweg', deposit_cents: 330 })];
      M.applyTemplate(data); if (kind === 'weekly') await M.adoptWeekly(data);
      M.ensureTargets(data); return data;
    };
    const heavy = /(^|\s)(bold|700|800|900)\s/;
    for (const kind of ['weekly', 'drinks']) {
      const data = await build(kind), id = data.items[0].id;
      fonts = []; await M.renderTarget(data, 'card', id, 1, true); const light = fonts.slice();
      fonts = []; await M.renderTarget(data, 'card', id, 1); const normal = fonts.slice();
      output[kind] = { lightHeavy: light.filter((f) => heavy.test(f)), lightSemibold: light.filter((f) => /^600\s/.test(f)).length, normalHeavy: normal.filter((f) => heavy.test(f)).length };
    }
    Object.defineProperty(proto, 'font', desc);
    return output;
  });
  for (const kind of ['weekly', 'drinks']) {
    expect(result[kind].lightHeavy, kind).toEqual([]);
    expect(result[kind].lightSemibold, kind).toBeGreaterThan(0);
    expect(result[kind].normalHeavy, kind).toBeGreaterThan(0);
  }
});

test('TC-F18-01/03: eigene Bilddatei bleibt bei Uploadfehler zur erneuten Speicherung erhalten', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  const dlg = await create(page, 'drinks'), row = dlg.locator('.cms-ang-row').first();
  await fillDrink(row, 1);
  await row.getByRole('button', { name: 'Produktbild bearbeiten', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await row.locator('[data-offer-action=uploadBildSP]').click();
  await (await chooser).setFiles({ name: 'produkt.png', mimeType: 'image/png', buffer: Buffer.from(PHOTO.split(',')[1], 'base64') });
  state.failImages = true;
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByRole('dialog').last()).toContainText('nicht geladen oder gespeichert');
  expect(state.writes).toHaveLength(0);
  await page.getByRole('button', { name: 'Schließen', exact: true }).last().click();
  await expect(dlg).toBeVisible();
  state.failImages = false;
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.locator('.an-cms-workspace')).toBeVisible();
  expect(state.images).toBe(2);
  const item = state.writes[0].items[0];
  expect(item.image_id).toBe('cms:ANG-' + item.id);
  expect(state.writes[0].layout.image_refs[item.id]).toBe(item.image_id);
  expect(item.werbebild_id).toBe('11111111-1111-4111-8111-111111111111');
  expect(state.errors).toEqual([]);
});

test('TC-F18-04: Original-Wochenanpassungen überstehen Speichern und Umbenennen des Artikels', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  const dlg = await create(page, 'weekly'), row = dlg.locator('.cms-ang-row').first();
  await row.locator('[data-f=produkt]').fill('Originalartikel');
  await row.locator('[data-f=preis]').fill('1,99');
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.locator('.an-cms-workspace')).toBeVisible();
  await showTab(page, 'Artikel');
  const positions = page.locator('details', { hasText: 'Exakte CMS-Artikelpositionen' }).last();
  if (!(await positions.evaluate((node) => node.open))) await positions.locator('> summary').click();
  await page.locator('[data-cms-override=imgDx]').fill('13');
  await page.locator('[data-cms-override=imgDx]').dispatchEvent('change');
  await saveDesign(page);
  const itemId = state.writes[0].items[0].id;
  expect(state.writes[1].layout.cms.plakat_article_overrides[itemId].imgDx).toBe(13);
  await page.locator('#an-overview').click();
  await allWeeks(page);
  await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Sonderaktion erfassen', exact: true });
  await focusRow(edit.locator('.cms-ang-row').first());
  await edit.locator('[data-f=produkt]').first().fill('Umbenannter Originalartikel');
  await edit.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.locator('.an-cms-workspace')).toBeVisible();
  expect(state.writes[2].layout.cms.plakat_article_overrides[itemId].imgDx).toBe(13);
  expect(state.writes[2].items[0].id).toBe(itemId);
  expect(state.errors).toEqual([]);
});

test('TC-F18-01/03: gefundene CMS-Bilder mit Produktnamen bleiben nach dem Speichern verknüpft', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  const dlg = await create(page, 'drinks'), row = dlg.locator('.cms-ang-row').first();
  await fillDrink(row, 1);
  await row.getByRole('button', { name: 'Produktbild bearbeiten', exact: true }).click();
  await row.locator('[data-offer-action=loadBildSharePoint]').click();
  await expect(row.locator('.cms-bild-preview')).toBeVisible();
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.locator('.an-cms-workspace')).toBeVisible();
  const item = state.writes[0].items[0];
  expect(item.image_id).toBe('cms:Getränk 1');
  expect(state.writes[0].layout.image_refs[item.id]).toBe(item.image_id);
  expect(state.images).toBe(0);
  await page.reload();
  await allWeeks(page);
  await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
  const reopened = page.getByRole('dialog', { name: 'Getränkeaktion erfassen' });
  if (page.viewportSize().width < 600) await expect(reopened.locator('[data-capture-item] img').first()).toBeVisible();
  await focusRow(reopened.locator('.cms-ang-row').first());
  await expect(reopened.locator('.cms-bild-preview').first()).toBeVisible();
  expect(state.errors).toEqual([]);
});

test('TC-F18-07/09/F76-05: Angebotsdetails sind standardmäßig geschlossen und die Übersicht lädt ohne Vorlagenabrufe', async ({ page }) => {
  const state = await setup(page);
  let templates = 0;
  await page.route('**/api/cms-config', async route => {
    templates++;
    await route.fulfill({ json: { success: true, data: { design_config: {} } } });
  });
  await page.route('**/api/angebote', route => route.fulfill({ json: { success: true, data: Array.from({ length: 30 }, (_, i) => ({
    id: '00000000-0000-4000-8000-' + String(i).padStart(12, '0'), aktion_id: 'ALT-' + i,
    aktion_titel: 'Vorhandene Aktion ' + i, name: 'Artikel ' + i, price: 1.99, old_price: 2.49,
    valid_from: '2026-11-16', valid_to: '2026-11-21', barcode: '4001234567890'
  })) } }));
  await page.goto(BASE + '/angebote.html');
  await expect(page.locator('.an-cms-overview .cms-card')).toHaveCount(30, { timeout: 2000 });
  expect(templates).toBe(0);
  expect(state.imageLookups).toHaveLength(0);
  const week = page.getByRole('button', { name: 'Diese Woche', exact: true });
  if (!(await week.isVisible())) await page.locator('[data-filter-toggle]').click();
  expect((await week.boundingBox()).width).toBeLessThan(200);
  const first = page.locator('.an-cms-overview .cms-card').first();
  const product = first.getByText('Artikel 0', { exact: true });
  const price = first.getByText('1,99 €', { exact: true });
  const oldPrice = first.getByText('statt 2,49 €', { exact: true });
  await expect(first.locator('.cms-ang-items')).toBeHidden();
  await expect(product).toBeHidden();
  await expect(price).toBeHidden();
  await expect(oldPrice).toBeHidden();
  await expect(first.locator('.cms-ang-summary')).toHaveAttribute('aria-expanded', 'false');
  await expect(first.locator('.cms-ang-disclosure')).toContainText('Artikel und Bilder anzeigen');
  await first.locator('[data-cms-toggle]').press('Enter');
  await expect(first.locator('.cms-ang-summary')).toHaveAttribute('aria-expanded', 'true');
  await expect(first.locator('.cms-ang-items')).toBeVisible();
  await expect(product).toBeVisible();
  await expect(price).toBeVisible();
  await expect(oldPrice).toBeVisible();
  await first.getByText('Artikel und Bilder ausblenden', { exact: true }).click();
  await expect(first.locator('.cms-ang-summary')).toHaveAttribute('aria-expanded', 'false');
  await expect(first.locator('.cms-ang-items')).toBeHidden();
  await expect(product).toBeHidden();
  await expect(price).toBeHidden();
  await expect(oldPrice).toBeHidden();
  await expect(first.locator('.cms-btn-preview')).toBeVisible();
  await expect(first.locator('.cms-btn-wa')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('urspruengliche-cms-uebersicht.png') });
  await first.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Sonderaktion erfassen' })).toBeVisible();
  expect(templates).toBe(1);
  expect(state.writes).toHaveLength(0);
  expect(state.errors).toEqual([]);
});

test('TC-F18-08: vorhandene SharePoint-Bilder ohne Verknüpfung und mit abgelaufenem Link werden lesend geladen', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.route('**/api/angebote', route => route.fulfill({ json: { success: true, data: [0, 1, 2].map(i => ({
    id: '00000000-0000-4000-8000-' + String(i).padStart(12, '0'), aktion_id: 'ALT-BILDER',
    aktion_titel: 'Vorhandene Bilder', name: 'Artikel ' + i, price: 1.99,
    valid_from: '2026-11-16', valid_to: '2026-11-21', barcode: '400123456789' + i,
    image_key: '400123456789' + i, dl_werbebildid: i ? '11111111-1111-4111-8111-111111111111' : '',
    bild_data: i === 1 ? 'https://expired.invalid/image.jpg' : i === 2 ? PHOTO : '',
    dl_bild_base64: i === 2 ? PHOTO : ''
  })) } }));
  await page.goto(BASE + '/angebote.html');
  await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Sonderaktion erfassen' });
  /* Die Vorschauen werden je Zeile erzeugt - mobil versteckt die Listenansicht
     die Zeilen, entscheidend ist, dass alle drei geladen wurden. */
  await expect(dlg.locator('.cms-bild-preview')).toHaveCount(3);
  if (page.viewportSize().width >= 600) await expect(dlg.locator('.cms-bild-preview:visible')).toHaveCount(3);
  expect(state.imageLookups.map(it => it.artikelnummer).sort()).toEqual(['4001234567890', '4001234567891']);
  expect(state.imageLookups.every(it => it.edeka_nr && it.strichcode)).toBe(true);
  await dlg.getByRole('button', { name: 'Abbrechen', exact: true }).click();
  await page.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true }).click();
  await expect(page.locator('#an-page-label')).toHaveText('Seite 1 / 1');
  await expect(page.locator('#an-stage-info')).not.toHaveClass(/an-error/);
  expect(state.imageLookups).toHaveLength(3);
  expect(state.images).toBe(0);
  expect(state.writes).toHaveLength(0);
  expect(state.errors).toEqual([]);
});

async function openPreview(page, kind, count, withImage, density, stayOnOutput, photo = PHOTO) {
  const dlg = await create(page, kind), rows = dlg.locator('.cms-ang-row');
  if (density) await dlg.locator('[data-density]').selectOption(String(density));
  while (await rows.count() < count) {
    const add = dlg.getByRole('button', { name: '+ Artikel', exact: true });
    if (!(await add.isVisible())) await dlg.locator('[data-capture-back]').click();
    await add.click();
  }
  if (kind === 'drinks') for (let i = 0; i < count; i++) await fillDrink(rows.nth(i), i + 1);
  else for (let i = 0; i < count; i++) {
    await focusRow(rows.nth(i));
    await rows.nth(i).locator('[data-f=produkt]').fill('Original ' + (i + 1));
    await rows.nth(i).locator('[data-f=preis]').fill('1,99');
  }
  if (withImage) {
    await focusRow(rows.first());
    await rows.first().getByRole('button', { name: 'Produktbild bearbeiten', exact: true }).click();
    const chooser = page.waitForEvent('filechooser');
    await rows.first().locator('[data-offer-action=uploadBildSP]').click();
    await (await chooser).setFiles({ name: 'produkt.png', mimeType: 'image/png', buffer: Buffer.from(photo.split(',')[1], 'base64') });
  }
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.locator('.an-cms-workspace')).toBeVisible();
  /* Der erste Speichervorgang öffnet Gestaltung mit erhaltener Artikel-Rücknavigation. */
  if (stayOnOutput) await selectArea(page.locator('#an-root'), 'output');
  else await toDesign(page);
}
// Elementauswahl ohne Sichtbarkeit des Blatts: ueber das Werkzeug-Select (wie ehemals über die Schnellleiste).
const pickElement = async (page, kind, must) => {
  const scope = kind === 'weekly' ? '.an-weekly-tools [data-preview-element]' : '.an-split-tools #an-select-element';
  await page.evaluate(({ scope, must }) => {
    const sel = document.querySelector(scope);
    const opt = Array.from(sel.options).find((o) => new RegExp(must, 'i').test(o.textContent));
    sel.value = opt.value; sel.dispatchEvent(new Event('change', { bubbles: true }));
  }, { scope, must: must instanceof RegExp ? must.source : must });
};
/* Mobile Kopfleiste am Telefon, Hauptleiste sonst. */
const historyButton = (page, which) => page.locator('.an-phone-actions [data-phone-history=' + which + '], .an-motiv-bar [data-motiv-history=' + which + '], .an-compact-actions [data-history=' + which + ']').locator('visible=true').first();
const saveButton = (page) => page.locator('[data-phone-save], [data-motiv-save], #an-save').locator('visible=true').first();
const middle = async (locator) => { const b = await locator.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
for (const kind of ['drinks', 'weekly']) {
  test(`TC-F5-14: Angebotsgestaltung zeigt nur passende Objekteigenschaften (${kind})`, { tag: '@layout' }, async ({ page }, testInfo) => {
    const state = await setup(page);
    await page.goto(BASE + '/angebote.html');
    await openPreview(page, kind, 2, true);
    const root = page.locator('#an-root');
    await openSheet(page);
    const inventory = () => root.locator('[data-style],[data-cms-config]').evaluateAll(nodes =>
      nodes.map(node => node.dataset.style || node.dataset.cmsConfig).sort());
    const originalFields = await inventory();
    const tabs = root.locator('.an-action-tool-tabs');
    await expect(tabs.getByRole('tab')).toHaveText(kind === 'drinks'
      ? ['Look', 'Vorlagen', 'Bearbeiten', 'Sichtbarkeit', 'Vorschauformat']
      : ['Look', 'Vorlagen', 'Bearbeiten', 'Vorschauformat']);
    for (const button of await tabs.getByRole('tab').all()) {
      expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    if (kind === 'weekly') {
      await tabs.getByRole('tab', { name: 'Bearbeiten', exact: true }).focus();
      await page.keyboard.press('ArrowRight');
      await expect(tabs.getByRole('tab', { name: 'Vorschauformat', exact: true })).toBeFocused();
    }
    async function choose(pattern, id) {
      await tabs.getByRole('tab', { name: 'Bearbeiten', exact: true }).click();
      const list = root.locator('.an-preview-selection');
      if (!await list.evaluate(node => node.open)) await list.locator(':scope>summary').click();
      const checkbox = id ? list.locator('[data-preview-check="' + id + '"]') : list.locator('.an-selection-row').filter({ hasText: pattern }).first().locator('input');
      const checked = await list.locator('input:checked').evaluateAll(nodes => nodes.map(node => node.dataset.previewCheck));
      for (const other of checked) await list.locator('[data-preview-check="' + other + '"]').uncheck();
      await checkbox.check();
      await page.clock.runFor(250);
      expect(state.errors).toEqual([]);
      await expect(root.locator('.an-object-inline:not([hidden])')).toBeVisible();
    }
    await choose(/Bild|Produktbild/);
    let panel = root.locator('.an-object-inline:not([hidden])');
    await expect(panel.locator('[data-object-inline-close]')).toHaveCount(0);
    await expect(panel.locator('.an-object-base-heading')).toHaveCount(0);
    await expect(panel.locator('[data-element-prop=font],[data-element-prop=font_size],[data-element-prop=fill]')).toHaveCount(0);
    await expect(panel.locator('.an-preview-properties')).not.toHaveAttribute('open', '');
    const groups = panel.locator('[data-desktop-property]:visible');
    let previousBottom = 0;
    for (const group of await groups.all()) {
      const bounds = await group.boundingBox();
      expect(bounds.y).toBeGreaterThanOrEqual(previousBottom - 1);
      previousBottom = bounds.y + bounds.height;
    }
    for (const slider of await panel.locator('[data-desktop-property=object] input[type=range]:visible').all()) {
      expect((await slider.boundingBox()).width).toBeGreaterThanOrEqual(180);
    }
    await expect(root.locator('#an-inspector')).toBeHidden();
    await expect(root.locator('[data-action-tool-panel=look]')).toBeHidden();
    await page.screenshot({ path: testInfo.outputPath(kind + '-bild-eigenschaften.png') });
    const geometry = panel.locator('.an-preview-properties');
    await geometry.locator(':scope>summary').click();
    const rotation = geometry.locator('[data-preview-property=rotation]');
    const original = Number(await rotation.inputValue());
    await rotation.fill(String(original + 5)); await rotation.dispatchEvent('change');
    await page.clock.runFor(500);
    await historyButton(page, 'undo').click(); await page.clock.runFor(500);
    await choose(/Bild|Produktbild/);
    panel = root.locator('.an-object-inline:not([hidden])');
    await expect(panel.locator('[data-preview-property=rotation]')).toHaveValue(String(original));
    for (const [key, label] of [['look', 'Look'], ['presets', 'Vorlagen'], ['visibility', 'Sichtbarkeit'], ['view', 'Vorschauformat'], ['elements', 'Bearbeiten']]) {
      if (key === 'visibility' && kind === 'weekly') continue;
      await tabs.getByRole('tab', { name: label, exact: true }).click();
      await expect(root.locator('[data-action-tool-panel]:visible')).toHaveAttribute('data-action-tool-panel', key);
    }
    await choose(/Artikelname|Bezeichnung/);
    await expect(root.locator('.an-object-inline:not([hidden])')).toHaveAttribute('data-object-group', 'text');
    await expect(root.locator('.an-object-inline:not([hidden]) [data-cms-config*=img]')).toHaveCount(0);
    await choose(/Angebotspreis|^Preis/);
    await expect(root.locator('.an-object-inline:not([hidden])')).toHaveAttribute('data-object-group', 'price');
    const priceFields = root.locator('.an-object-inline:not([hidden]) [data-style],.an-object-inline:not([hidden]) [data-cms-config]');
    if (kind === 'weekly') {
      await expect(root.locator('.an-object-inline:not([hidden])').getByText('Gemeinsame Preisschildgestaltung', { exact: true })).toBeVisible();
      await expect(priceFields.first()).toBeAttached();
    } else await expect(priceFields).toHaveCount(0);
    if (kind === 'drinks') {
      const canvas = root.locator('#an-stage-canvas');
      const previousShapes = await canvas.evaluate(node => node._offerElements.filter(element => element.type === 'shape').map(element => element.id));
      await root.locator('[data-action-add] [data-add-element=shape]').click();
      await page.clock.runFor(500);
      const shapeId = await canvas.evaluate((node, ids) => node._offerElements.find(element => element.type === 'shape' && !ids.includes(element.id)).id, previousShapes);
      await choose(null, shapeId);
      panel = root.locator('.an-object-inline:not([hidden])');
      await expect(panel).toHaveAttribute('data-object-group', 'shape');
      await expect(panel.locator('[data-element-prop=font],[data-element-prop=font_size]')).toHaveCount(0);
      await expect(panel.locator('[data-element-prop=shape]')).toBeVisible();
      const shape = panel.locator('[data-element-prop=shape]');
      const originalShape = await shape.inputValue();
      await shape.selectOption('ellipse'); await page.clock.runFor(500);
      await expect(shape).toHaveValue('ellipse');
      await historyButton(page, 'undo').click(); await page.clock.runFor(500);
      await choose(null, shapeId);
      await expect(root.locator('.an-object-inline:not([hidden]) [data-element-prop=shape]')).toHaveValue(originalShape);
      await tabs.getByRole('tab', { name: 'Sichtbarkeit', exact: true }).click();
      const row = root.locator('.an-visibility-row[data-visibility-id="' + shapeId + '"]');
      const id = await row.getAttribute('data-visibility-id');
      const pixels = await canvas.evaluate(node => node.toDataURL());
      await row.getByRole('button', { name: /Ausblenden/ }).click(); await page.clock.runFor(500);
      await expect(tabs.getByRole('tab', { name: 'Sichtbarkeit', exact: true })).toHaveAttribute('aria-selected', 'true');
      await expect(row).toHaveAttribute('data-preview-hidden', 'true');
      await expect.poll(() => canvas.evaluate(node => node.toDataURL())).not.toBe(pixels);
      await expect(root.locator('[data-select="' + id + '"]')).toHaveCount(0);
      await row.getByRole('button', { name: /Einblenden/ }).click(); await page.clock.runFor(500);
      await expect(row).toHaveAttribute('data-preview-hidden', 'false');
      await expect.poll(() => canvas.evaluate(node => node.toDataURL())).toBe(pixels);
      await historyButton(page, 'undo').click(); await page.clock.runFor(500);
      await expect(tabs.getByRole('tab', { name: 'Sichtbarkeit', exact: true })).toHaveAttribute('aria-selected', 'true');
      await expect(row).toHaveAttribute('data-preview-hidden', 'true');
      await historyButton(page, 'redo').click(); await page.clock.runFor(500);
      await expect(row).toHaveAttribute('data-preview-hidden', 'false');
      await expect.poll(() => canvas.evaluate(node => node.toDataURL())).toBe(pixels);
    }
    await choose(/Bild|Produktbild/);
    const list = root.locator('.an-preview-selection');
    if (!await list.evaluate(node => node.open)) await list.locator(':scope>summary').click();
    await list.locator('[data-preview-multi]').click();
    await expect(list).toBeVisible();
    await list.locator('.an-selection-row').filter({ hasText: /Artikelname|Bezeichnung/ }).first().locator('input').check();
    await page.clock.runFor(250);
    await expect(list.locator('[data-preview-check]:checked')).toHaveCount(2);
    await expect(list.locator('[data-preview-alignment]')).toBeVisible();
    await expect(list.locator('[data-preview-align=left]')).toBeEnabled();
    await list.locator('[data-preview-multi]').click(); await page.clock.runFor(250);
    await tabs.getByRole('tab', { name: 'Look', exact: true }).click();
    expect(await inventory()).toEqual(originalFields);
    const globalSetting = kind === 'drinks' ? root.locator('[data-style=background]').first() : root.locator('[data-cms-config=imgRotation]');
    await expect(globalSetting).toBeAttached();
    await expect(globalSetting.locator('xpath=ancestor::section[@data-action-tool-panel="look"]')).toHaveCount(1);
    await tabs.getByRole('tab', { name: 'Look', exact: true }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(tabs.getByRole('tab', { name: 'Vorlagen', exact: true })).toBeFocused();
    expect(await root.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath(kind + '-objektbezogene-gestaltung.png') });
    for (const target of ['single', 'scale', 'card', 'sheet']) {
      await tabs.getByRole('tab', { name: 'Vorschauformat', exact: true }).click();
      await root.locator('[data-action-view-target="' + target + '"]').click();
      await page.clock.runFor(500);
      await expect(root.locator('[data-action-view-target="' + target + '"]')).toHaveAttribute('aria-pressed', 'true');
      expect(state.errors).toEqual([]);
    }
    expect(state.writes).toHaveLength(1);
    expect(state.errors).toEqual([]);
  });
}

test('TC-F9-04: Look-Auswahl passt in die Werkzeugspalte und wirkt auf freie Sammelflyer', { tag: '@layout' }, async ({ page }, testInfo) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2, true, 4);
  await openSheet(page);
  const root = page.locator('#an-root'), canvas = root.locator('#an-stage-canvas');
  await expect(root.locator('[data-layout-target=sheet]')).toHaveAttribute('aria-pressed', 'true');
  const tabs = root.locator('.an-action-tool-tabs');
  await tabs.getByRole('tab', { name: 'Look', exact: true }).click();
  const density = root.locator('.an-density-choice');
  const style = root.locator('[data-desktop-group=style]');
  async function openStyle() {
    if (await style.count() && !await style.evaluate(node => node.open)) await style.locator(':scope>summary').click();
  }
  await openStyle();
  async function checkDensity() {
    const result = await density.evaluate(node => {
      const bounds = node.getBoundingClientRect();
      return [...node.querySelectorAll('.an-choice')].map(label => {
        const radio = label.querySelector('input').getBoundingClientRect(), text = label.querySelector('strong').getBoundingClientRect();
        return { value: label.querySelector('input').value, left: radio.left - bounds.left, right: text.right - bounds.right,
          gap: text.left - radio.right, height: label.getBoundingClientRect().height };
      });
    });
    for (const option of result) {
      expect(option.left, JSON.stringify(result)).toBeGreaterThanOrEqual(-1);
      expect(option.right, JSON.stringify(result)).toBeLessThanOrEqual(1);
      expect(option.gap, JSON.stringify(result)).toBeGreaterThanOrEqual(0);
      expect(option.gap, JSON.stringify(result)).toBeLessThanOrEqual(12);
      expect(option.height).toBeGreaterThanOrEqual(testInfo.project.name === 'desktop' || testInfo.project.name === 'ipad-mini' ? 32 : 44);
    }
    expect(await density.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  }
  await checkDensity();
  const splitter = root.locator('.an-split-handle');
  if (await splitter.isVisible()) {
    await splitter.press('Home'); await checkDensity();
    await splitter.press('End'); await checkDensity();
  }
  await page.screenshot({ path: testInfo.outputPath('look-artikelzahl.png') });
  await tabs.getByRole('tab', { name: 'Bearbeiten', exact: true }).click();
  const list = root.locator('.an-preview-selection');
  if (!await list.evaluate(node => node.open)) await list.locator(':scope>summary').click();
  await list.locator('.an-selection-row').filter({ hasText: /^Bild/ }).first().locator('input').check();
  const panel = root.locator('.an-object-inline:not([hidden])');
  await panel.locator('.an-preview-properties>summary').click();
  const rotation = panel.locator('[data-preview-property=rotation]');
  await rotation.fill('17'); await rotation.dispatchEvent('change'); await page.clock.runFor(500);
  const before = await canvas.evaluate(node => node.toDataURL());
  const otherTargets = structuredClone(state.writes[0].layout.targets);
  await tabs.getByRole('tab', { name: 'Look', exact: true }).click();
  await openStyle();
  await root.locator('.an-family:has([data-style=family][value=magazine])').click();
  const confirmation = page.locator('.an-dialog').filter({ hasText: 'Sammelflyer neu anordnen?' });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Abbrechen', exact: true }).click();
  await page.clock.runFor(500);
  expect(await canvas.evaluate(node => node.toDataURL())).toBe(before);
  await expect(root.locator('[data-style=family][value=magazine]')).not.toBeChecked();
  await root.locator('.an-family:has([data-style=family][value=magazine])').click();
  await confirmation.getByRole('button', { name: 'Neu anordnen', exact: true }).click();
  await page.clock.runFor(1000);
  const modern = await canvas.evaluate(node => node.toDataURL());
  expect(modern).not.toBe(before);
  await expect(root.locator('[data-style=family][value=magazine]')).toBeChecked();
  await historyButton(page, 'undo').click(); await page.clock.runFor(500);
  expect(await canvas.evaluate(node => node.toDataURL())).toBe(before);
  await historyButton(page, 'redo').click(); await page.clock.runFor(500);
  expect(await canvas.evaluate(node => node.toDataURL())).toBe(modern);
  await openStyle();
  const height = () => canvas.evaluate(node => node._offerElements.find(element => element.type === 'shape' && element.item_id).h);
  const tall = await height();
  await density.locator('input[value="6"]').check(); await page.clock.runFor(1000);
  expect(await height()).toBeLessThan(tall);
  const geometry = () => canvas.evaluate(node => node._offerElements.map(({ type, item_id, x, y, w, h, rotation }) => ({ type, item_id, x, y, w, h, rotation })));
  const positions = await geometry(), uncolored = await canvas.evaluate(node => node.toDataURL());
  await root.locator('[data-offer-palette=purple]').click();
  const paletteDialog = page.locator('.an-dialog').filter({ hasText: 'Eigene Farben ersetzen?' });
  if (await paletteDialog.isVisible()) await paletteDialog.getByRole('button', { name: 'Palette anwenden', exact: true }).click();
  await page.clock.runFor(1000);
  expect(await canvas.evaluate(node => node.toDataURL())).not.toBe(uncolored);
  expect(await geometry()).toEqual(positions);
  await page.screenshot({ path: testInfo.outputPath('look-vorschau.png') });
  const phoneSave = root.locator('[data-phone-save]');
  if (await phoneSave.isVisible()) {
    await phoneSave.click();
    await expect(root).toHaveAttribute('aria-busy', 'false');
  } else {
    const visibleSave = root.locator('button:visible').filter({ hasText: /^Speichern$/ }).first();
    await expect(visibleSave).toBeVisible();
    await visibleSave.click();
    await expect(root).toHaveAttribute('aria-busy', 'false');
  }
  expect(state.writes).toHaveLength(2);
  expect(state.writes[1].layout.targets).toEqual(otherTargets);
  expect(state.errors).toEqual([]);
});

test('TC-F5-17: Getränke-Ghosts für Bild und Logo bleiben in Einzelzielen erhalten', { tag: '@layout' }, async ({ page }) => {
  const photo = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 120; canvas.height = 180;
    const context = canvas.getContext('2d'); context.fillStyle = '#224488'; context.fillRect(0, 0, 120, 180);
    return canvas.toDataURL();
  });
  const state = await setup(page, photo); await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2, true, undefined, false, photo);
  const root = page.locator('#an-root'), canvas = root.locator('#an-stage-canvas');
  const savedTargets = {};
  for (const target of ['card', 'single', 'scale']) {
    await setTarget(page, target); await openSheet(page); await page.clock.runFor(500);
    for (const type of ['image', 'logo']) {
      if (type === 'logo') {
        await root.locator('[data-action-add] [data-add-element=logo]').click();
        await page.clock.runFor(500);
      }
      const source = await canvas.evaluate((node, type) => node._offerElements.find(element => element.type === type), type);
      await selectPreviewElement(root, source.id);
      const panel = root.locator('.an-object-inline:not([hidden])');
      const actions = panel.locator('[data-desktop-property=actions]');
      if (!await actions.evaluate(node => node.open)) await actions.locator(':scope>summary').click();
      const ghost = panel.locator('[data-element-action=ghost]');
      await expect(ghost).toBeVisible();
      const before = await canvas.evaluate(node => node._offerElements);
      const pixels = await canvas.evaluate(node => node.toDataURL());
      await ghost.click(); await page.clock.runFor(500);
      await expect.poll(() => canvas.evaluate(node => node._offerElements.length)).toBe(before.length + 1);
      const copy = await canvas.evaluate((node, ids) => node._offerElements.find(element => !ids.includes(element.id)), before.map(element => element.id));
      expect(copy.type).toBe(type); expect(copy.opacity).toBe(.35); expect(copy.added).toBe(true);
      expect(await canvas.evaluate((node, before) => node.toDataURL() !== before, pixels), target + ' ' + type + ' Ghost-Pixel').toBe(true);
      await expect(root.locator('[data-preview-check="' + copy.id + '"]')).toBeChecked();
      await historyButton(page, 'undo').click(); await page.clock.runFor(500);
      expect(await canvas.evaluate(node => node._offerElements)).toEqual(before);
      await historyButton(page, 'redo').click(); await page.clock.runFor(500);
      await expect.poll(() => canvas.evaluate(node => node._offerElements.length)).toBe(before.length + 1);
    }
    savedTargets[target] = await canvas.evaluate(node => node._offerElements.map(({ id, type, added, opacity }) => ({ id, type, added, opacity })));
  }
  await root.locator('button:visible').filter({ hasText: /^Speichern$/ }).first().click();
  await expect(root).toHaveAttribute('aria-busy', 'false');
  expect(state.writes).toHaveLength(2);
  for (const target of ['card', 'single', 'scale']) {
    expect(state.writes[1].layout.targets[target][1]).toEqual(state.writes[0].layout.targets[target][1]);
  }
  await page.reload(); await allWeeks(page);
  await page.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true }).click(); await toDesign(page);
  for (const target of ['card', 'single', 'scale']) {
    await setTarget(page, target); await page.clock.runFor(500);
    expect(await canvas.evaluate(node => node._offerElements.map(({ id, type, added, opacity }) => ({ id, type, added, opacity })))).toEqual(savedTargets[target]);
  }
  expect(state.errors).toEqual([]);
});

test('TC-F5-18: Standardelemente bleiben geschützt; neue Elemente sind nach Neuladen löschbar', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page); await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 1, true);
  await setTarget(page, 'card'); await openSheet(page); await page.clock.runFor(500);
  const root = page.locator('#an-root'), canvas = root.locator('#an-stage-canvas');
  const entries = () => canvas.evaluate(node => node._offerElements);
  const original = await entries();
  for (const type of ['price', 'image']) {
    const source = original.find(element => element.type === type);
    await selectPreviewElement(root, source.id);
    await expect(root.locator('[data-object-remove]:visible')).toHaveCount(0);
    await expect(root.locator('[data-element-action=delete]')).toHaveCount(0);
  }
  const unchangedHistory = await historyButton(page, 'undo').isEnabled();
  await root.evaluate(node => {
    const button = document.createElement('button'); button.dataset.elementAction = 'delete';
    node.appendChild(button); button.click(); button.remove();
  });
  const warning = page.locator('.an-dialog').filter({ hasText: 'Standardelemente bleiben erhalten' });
  await expect(warning).toContainText('Standardelemente bleiben erhalten');
  await warning.getByRole('button', { name: 'Schließen', exact: true }).click();
  expect(await entries()).toEqual(original);
  expect(await historyButton(page, 'undo').isEnabled()).toBe(unchangedHistory);
  const imageId = original.find(element => element.type === 'image').id;
  await root.getByRole('tab', { name: 'Sichtbarkeit', exact: true }).click();
  await root.locator('[data-preview-visibility="' + imageId + '"]').click(); await page.clock.runFor(500);
  expect((await entries()).find(element => element.id === imageId).hidden).toBe(true);
  await historyButton(page, 'undo').click(); await page.clock.runFor(500);
  await root.getByRole('tab', { name: 'Bearbeiten', exact: true }).click();
  const addedIds = [];
  for (const type of ['text', 'shape', 'logo']) {
    await root.locator('[data-action-add] [data-add-element="' + type + '"]').click(); await page.clock.runFor(500);
    const added = (await entries()).find(element => element.type === type && element.added);
    expect(added).toBeTruthy(); addedIds.push(added.id);
    await expect(root.locator('[data-object-remove]:visible')).toHaveCount(1);
  }
  await root.locator('button:visible').filter({ hasText: /^Speichern$/ }).first().click();
  await expect(root).toHaveAttribute('aria-busy', 'false');
  await page.reload(); await allWeeks(page);
  await page.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true }).click(); await toDesign(page);
  await setTarget(page, 'card'); await openSheet(page); await page.clock.runFor(500);
  for (const id of addedIds) {
    await selectPreviewElement(root, id);
    await root.locator('[data-object-remove]:visible').click(); await page.clock.runFor(500);
    expect((await entries()).some(element => element.id === id)).toBe(false);
  }
  expect(await entries()).toEqual(original);
  const legacy = structuredClone(state.writes[1].layout.targets.card[0].elements.find(element => element.type === 'logo' && element.added));
  delete legacy.added;
  for (const action of state.actions.values()) action.layout.targets.card[0].elements = original.concat(legacy);
  await page.reload(); await allWeeks(page);
  await page.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true }).click(); await toDesign(page);
  await setTarget(page, 'card'); await openSheet(page); await page.clock.runFor(500);
  await selectPreviewElement(root, legacy.id);
  await expect(root.locator('[data-object-remove]:visible')).toHaveCount(0);
  await expect(root.locator('[data-element-action=delete]')).toHaveCount(0);
  expect(state.errors).toEqual([]);
});

for (const kind of ['drinks', 'weekly']) {
  test(`TC-F5-16: ausgewählte Bildkopien lassen sich direkt im Designer entfernen (${kind})`, { tag: '@layout' }, async ({ page }, testInfo) => {
    const photo = await page.evaluate(() => {
      const canvas = document.createElement('canvas'); canvas.width = 120; canvas.height = 180;
      const context = canvas.getContext('2d'); context.fillStyle = '#224488'; context.fillRect(0, 0, 120, 180);
      context.fillStyle = '#ee6644'; context.fillRect(20, 40, 80, 100);
      return canvas.toDataURL();
    });
    const state = await setup(page, photo); await page.goto(BASE + '/angebote.html');
    await openPreview(page, kind, 2, true, undefined, false, photo);
    await openSheet(page);
    const root = page.locator('#an-root'), canvas = root.locator('#an-stage-canvas');
    await expect(root.locator('[data-layout-target=sheet]')).toHaveAttribute('aria-pressed', 'true');
    const tabs = root.locator('.an-action-tool-tabs');
    await tabs.getByRole('tab', { name: 'Bearbeiten', exact: true }).click();
    const list = root.locator('.an-preview-selection');
    if (!await list.evaluate(node => node.open)) await list.locator(':scope>summary').click();
    const image = list.locator('.an-selection-row').filter({ hasText: /Bild|Produktbild/ }).first().locator('input');
    if (await image.isChecked()) await image.uncheck();
    await image.check();
    const panel = root.locator('.an-object-inline:not([hidden])');
    const actions = () => panel.locator('[data-desktop-property=actions]');
    const remove = root.locator('[data-object-remove]:visible');
    const entries = () => canvas.evaluate((node, kind) => kind === 'weekly'
      ? node._weeklyElements.filter(entry => /^(img|ghost|dup|copy|customImg)$/.test(entry.ovKey)).map(({ id, ovKey }) => ({ id, ovKey }))
      : node._offerElements.filter(entry => entry.type === 'image').map(({ id }) => ({ id })), kind);
    const original = await entries(), count = original.length;
    for (const action of kind === 'weekly' ? ['ghost', 'dup', 'copy', 'customImg'] : ['ghost', 'copy']) {
      if (!await actions().evaluate(node => node.open)) await actions().locator(':scope>summary').click();
      if (kind === 'weekly') {
        if (action === 'customImg') await panel.locator('[data-x-image]').setInputFiles({
          name: 'eigenes-bild.png', mimeType: 'image/png', buffer: Buffer.from(photo.split(',')[1], 'base64')
        });
        else await panel.locator(action === 'copy' ? '[data-x-add=ghost]' : '[data-x-toggle=' + action + ']').click();
      } else await panel.locator('[data-element-action=' + action + ']').click();
      await page.clock.runFor(750);
      await expect.poll(entries).toHaveLength(count + 1);
      const added = (await entries()).find(entry => !original.some(source => source.id === entry.id));
      if (action === 'copy') {
        await expect(list.locator('[data-preview-check="' + added.id + '"]')).toBeChecked();
        await expect(remove).toHaveCount(1);
      }
      if (!await list.evaluate(node => node.open)) await list.locator(':scope>summary').click();
      const checked = await list.locator('input:checked').evaluateAll(nodes => nodes.map(node => node.dataset.previewCheck));
      for (const id of checked) await list.locator('[data-preview-check="' + id + '"]').uncheck();
      await list.locator('[data-preview-check="' + added.id + '"]').check();
      await page.clock.runFor(250);
      if (await actions().evaluate(node => node.open)) await actions().locator(':scope>summary').click();
      await expect(remove).toHaveCount(1);
      await expect(remove).toHaveAccessibleName(/entfernen/);
      await page.screenshot({ path: testInfo.outputPath(kind + '-' + action + '-direkt-entfernen.png') });
      const pixels = await canvas.evaluate(node => node.toDataURL());
      await remove.click(); await page.clock.runFor(750);
      await expect.poll(entries).toEqual(original);
      expect(await canvas.evaluate(node => node.toDataURL())).not.toBe(pixels);
      await historyButton(page, 'undo').click(); await page.clock.runFor(750);
      await expect.poll(entries).toHaveLength(count + 1);
      await historyButton(page, 'redo').click(); await page.clock.runFor(750);
      await expect.poll(entries).toEqual(original);
      await tabs.getByRole('tab', { name: 'Bearbeiten', exact: true }).click();
      if (!await list.evaluate(node => node.open)) await list.locator(':scope>summary').click();
      const source = list.locator('[data-preview-check="' + original[0].id + '"]');
      if (await source.isChecked()) await source.uncheck();
      await source.check();
    }
    expect(state.writes).toHaveLength(1);
    expect(state.errors).toEqual([]);
  });
}

async function drag(page, from, to) {
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 3 });
  await page.mouse.move(to.x, to.y, { steps: 5 }); await page.mouse.up();
}
async function slowDrag(page, handle, dx, dy) {
  await handle.scrollIntoViewIfNeeded();
  const from = await middle(handle);
  expect(await handle.evaluate(node => {
    const r = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }), 'Der sichtbare Griff muss am Mittelpunkt tatsaechlich getroffen werden').toBe(true);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.waitForTimeout(200);
  for (let step = 1; step <= 8; step++) {
    await page.mouse.move(from.x + dx * step / 8, from.y + dy * step / 8);
    await page.waitForTimeout(40);
  }
  await page.mouse.up();
}

for (const target of ['sheet', 'single']) {
  test(`TC-DR-F4-01: hohe Angebotsbilder mit der Maus wirklich skalieren (${target})`, { tag: '@layout' }, async ({ page }) => {
    const photo = await page.evaluate(() => {
      const canvas = document.createElement('canvas'); canvas.width = 120; canvas.height = 600;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#224488'; ctx.fillRect(0, 0, 120, 600);
      ctx.fillStyle = '#dd3344'; ctx.fillRect(30, 200, 60, 200);
      return canvas.toDataURL();
    });
    const state = await setup(page, photo);
    await page.goto(BASE + '/angebote.html');
    await openPreview(page, 'weekly', 2, true, undefined, false, photo);
    await setTarget(page, target);
    await pickElement(page, 'weekly', '^Produktbild|^.*Bild');
    const root = page.locator('#an-root');
    await workspaceView(root.locator('.an-cms-workspace'), 'inputs');
    const lock = root.locator('[data-preview-lock]');
    if (await lock.getAttribute('aria-pressed') !== 'true') await lock.click();
    await workspaceView(root.locator('.an-cms-workspace'), 'picture');
    const canvas = page.locator('#an-stage-canvas');
    const metric = () => canvas.evaluate(c => {
      const entry = c._weeklyElements.find(e => e.ovKey === 'img');
      return { w: entry.w, h: entry.h };
    });
    const pixels = async () => require('node:crypto').createHash('sha256')
      .update(await canvas.evaluate(c => c.toDataURL())).digest('hex');
    const initial = await metric(), initialPixels = await pixels();
    expect(initial.h / initial.w).toBeGreaterThan(4);
    const handle = root.locator('[data-preview-resize]');
    await slowDrag(page, handle, -12, -16);
    await expect.poll(async () => (await metric()).w).toBeLessThan(initial.w - 1);
    await expect.poll(pixels).not.toBe(initialPixels);
    const smaller = await metric();
    expect(smaller.w / smaller.h).toBeCloseTo(initial.w / initial.h, 4);
    const angle = await canvas.evaluate(c => c._weeklyElements.find(e => e.ovKey === 'img').rotation * Math.PI / 180);
    await slowDrag(page, handle, -20 * Math.sin(angle), 20 * Math.cos(angle));
    await expect.poll(async () => (await metric()).w).toBeGreaterThan(smaller.w + 1);
    await workspaceView(root.locator('.an-cms-workspace'), 'inputs');
    await expect(historyButton(page, 'undo')).toBeEnabled();
    await historyButton(page, 'undo').click();
    await expect.poll(metric).toEqual(smaller);
    await historyButton(page, 'redo').click();
    await expect.poll(async () => (await metric()).w).toBeGreaterThan(smaller.w + 1);
    const scaled = await page.evaluate(async ({ original, target }) => {
      const M = window.AngeboteModel;
      const ratios = [];
      for (const template of ['classic-red', 'modern-mag-xl']) {
        const data = M.clone(original), cms = M.cmsFor(data, target, true);
        cms.config[target === 'sheet' ? 'plakatTemplate' : 'flyerTemplate'] = template;
        const render = () => target === 'sheet' ? M.render(data, 0, 1) : M.renderTarget(data, target, data.items[0].id, 1);
        const before = (await render()).canvas._weeklyElements.find(e => e.ovKey === 'img');
        M.changeWeekly(data, before, { scale: .7, width: 1.3, height: .85 }, target);
        const after = (await render()).canvas._weeklyElements.find(e => e.ovKey === 'img');
        ratios.push({ width: after.w / before.w, height: after.h / before.h });
      }
      return ratios;
    }, { original: state.writes[0], target });
    for (const ratio of scaled) {
      expect(ratio.width).toBeCloseTo(.7 * 1.3, 4);
      expect(ratio.height).toBeCloseTo(.7 * .85, 4);
    }
    expect(state.errors).toEqual([]);
  });
}

for (const kind of ['weekly', 'drinks']) for (const target of ['sheet', 'single']) {
  test(`TC-DR-F4-02/03: Angebotsbreite frei ziehen, Undo und speichern (${kind}, ${target})`, { tag: '@layout' }, async ({ page }) => {
    const photo = await page.evaluate(() => {
      const canvas = document.createElement('canvas'); canvas.width = 120; canvas.height = 200;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#224488'; ctx.fillRect(0, 0, 120, 200);
      ctx.fillStyle = '#dd3344'; ctx.fillRect(20, 40, 80, 120);
      return canvas.toDataURL();
    });
    const state = await setup(page, photo);
    await page.goto(BASE + '/angebote.html');
    await openPreview(page, kind, 2, true, undefined, false, photo);
    await setTarget(page, target);
    await pickElement(page, kind, kind === 'weekly' ? '^Produktbild|^.*Bild' : 'Bild');
    const root = page.locator('#an-root'), workspace = root.locator('.an-cms-workspace');
    const canvas = root.locator('#an-stage-canvas');
    const metric = () => canvas.evaluate((c, kind) => {
      const e = kind === 'weekly' ? c._weeklyElements.find(e => e.ovKey === 'img') : c._offerElements.find(e => e.type === 'image');
      return { w: e.w, h: e.h, x: e.x, y: e.y, rotation: e.rotation || 0 };
    }, kind);
    const rasterWidth = () => canvas.evaluate(c => {
      const e = c._weeklyElements.find(e => e.ovKey === 'img'), angle = e.rotation * Math.PI / 180;
      const pixels = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let minimum = Infinity, maximum = -Infinity;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] !== 221 || pixels[i + 1] !== 51 || pixels[i + 2] !== 68 || pixels[i + 3] !== 255) continue;
        const x = (i / 4) % c.width, y = Math.floor(i / 4 / c.width);
        const along = x * Math.cos(angle) + y * Math.sin(angle);
        minimum = Math.min(minimum, along); maximum = Math.max(maximum, along);
      }
      if (!Number.isFinite(minimum)) throw new Error('Das rote Testmotiv fehlt in den echten Vorschaupixeln.');
      return maximum - minimum;
    });
    const side = direction => root.locator(kind === 'weekly' ? '[data-preview-width="' + direction + '"]' : direction === 'left' ? '[data-wleft]' : '[data-wright]');
    const edge = (e, sign) => {
      const angle = e.rotation * Math.PI / 180;
      return { x: e.x + e.w / 2 + sign * Math.cos(angle) * e.w / 2, y: e.y + e.h / 2 + sign * Math.sin(angle) * e.w / 2 };
    };
    const expectSameEdge = (actual, expected) => {
      expect(actual.x).toBeCloseTo(expected.x, 3);
      expect(actual.y).toBeCloseTo(expected.y, 3);
    };
    await workspaceView(workspace, 'picture');
    const before = await metric();
    const initialRasterWidth = kind === 'weekly' ? await rasterWidth() : null;
    const angle = before.rotation * Math.PI / 180;
    await slowDrag(page, side('right'), 18 * Math.cos(angle), 18 * Math.sin(angle));
    await expect.poll(async () => (await metric()).w).toBeGreaterThan(before.w + 1);
    const wider = await metric();
    expect(wider.h).toBeCloseTo(before.h, 4);
    expectSameEdge(edge(wider, -1), edge(before, -1));
    if (kind === 'weekly') expect(await rasterWidth()).toBeGreaterThan(initialRasterWidth + 1);
    await slowDrag(page, side('left'), 10 * Math.cos(angle), 10 * Math.sin(angle));
    await expect.poll(async () => (await metric()).w).toBeLessThan(wider.w - 1);
    const narrower = await metric();
    expect(narrower.h).toBeCloseTo(before.h, 4);
    expectSameEdge(edge(narrower, 1), edge(wider, 1));
    await workspaceView(workspace, 'inputs');
    await historyButton(page, 'undo').click();
    await expect.poll(metric).toEqual(wider);
    await historyButton(page, 'redo').click();
    await expect.poll(metric).toEqual(narrower);
    await showTab(page, 'Elemente');
    const lock = root.locator(kind === 'weekly' ? '[data-preview-lock]' : '#an-aspect-lock');
    if (await lock.getAttribute('aria-pressed') === 'true') await lock.click();
    await workspaceView(workspace, 'picture');
    await slowDrag(page, root.locator(kind === 'weekly' ? '[data-preview-resize]' : '[data-resize]'), -8 * Math.sin(angle), 8 * Math.cos(angle));
    await expect.poll(async () => (await metric()).h).toBeGreaterThan(narrower.h + 1);
    const resized = await metric();
    expect(resized.w).toBeCloseTo(narrower.w, 4);
    await workspaceView(workspace, 'inputs');
    if (kind === 'weekly') {
      await expect(root.locator('input[data-preview-width]')).toHaveValue(String(Math.round(resized.w / before.w * 100)));
      await expect(root.locator('input[data-preview-height]')).toHaveValue(String(Math.round(resized.h / before.h * 100)));
    }
    const writes = state.writes.length;
    await saveDesign(page);
    expect(state.writes).toHaveLength(writes + 1);
    await page.reload();
    await allWeeks(page);
    await page.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true }).click();
    await toDesign(page);
    await setTarget(page, target);
    await expect.poll(metric).toEqual(resized);
    expect(state.errors).toEqual([]);
    await workspaceView(workspace, 'picture');
    await page.screenshot({ path: test.info().outputPath(kind + '-' + target + '-breite.png') });
  });
}
const saveDesign = async (page) => {
  await saveButton(page).click();
  await expect(page.locator('#an-root')).toHaveAttribute('aria-busy', 'false');
};
// Unter 1000 px Dialogbreite liegen die Einstellungen hinter Reitern; sonst stehen sie neben der Vorschau.
const showTab = async (page, name) => {
  const root = page.locator('#an-root');
  await expect(root.locator('.an-cms-workspace')).toBeVisible();
  if (name === 'Ausgabe') { await selectArea(root, 'output'); return; }
  if (await root.getAttribute('data-output-mode') === 'true') await selectArea(root, 'design');
  if (await root.locator('.an-action-tool-tabs').count()) {
    await openSheet(page);
    const key = { Element: 'elements', Elemente: 'elements', Artikel: 'elements', Vorlage: 'look',
      Look: 'look', Vorlagen: 'presets', Marker: 'elements', Ansicht: 'view' }[name];
    await root.locator('button[data-action-tool="' + key + '"]').click();
    const group = root.locator('[data-action-tool-panel="' + key + '"] [data-desktop-group]').first();
    if (await group.count() && !await group.evaluate(node => node.open)) await group.locator('summary').click();
    return;
  }
  /* Telefon (F73): keine Reiter; der Blattkopf zeigt die Kurzwahl, Vorlage, Marker und Ansicht sind aufklappbare Gruppen im Blatt. */
  if (await page.locator('.an-cms-workspace[data-an-tab=phone]').count()) {
    await openSheet(page);
    /* Die Reiter von Tablet und Desktop schließen einander aus; die Gruppen im Telefonblatt bilden das nach. */
    const group = { Vorlage: 'style', Marker: 'marker', Ansicht: 'view' }[name];
    for (const other of ['marker', 'style', 'view']) {
      if (other === group) continue;
      const toggle = page.locator('[data-group="' + other + '"]');
      if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') === 'true') await toggle.click();
    }
    if (group) {
      const toggle = page.locator('[data-group="' + group + '"]');
      if (!(await toggle.isVisible().catch(() => false))) return;
      if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    }
    return;
  }
  if (await root.evaluate(node => node.classList.contains('an-desktop-design'))) {
    const section = root.locator('[data-desktop-section="' + (name === 'Vorlagen' ? 'presets' : 'look') + '"]');
    if (['Vorlage', 'Look', 'Vorlagen'].includes(name)) {
      const group = section.locator('[data-desktop-group]').first();
      if (!(await group.evaluate(node => node.open))) await group.locator('summary').click();
      await group.scrollIntoViewIfNeeded();
    }
    return;
  }
  const key = { Element: 'element', Elemente: 'element', Artikel: 'element', Vorlage: 'design',
    Look: 'design', Vorlagen: 'presets', Marker: 'element', Ansicht: 'view' }[name];
  await root.locator('[data-cms-tab="' + key + '"]').click();
};
/* F73 Motiv zuerst am Telefon: das Eigenschaften-Blatt steht im Peek (nur Kopf); Tests, die Felder darin
   bedienen, ziehen es zuerst auf Halb. */
const sheetRest = (page) => page.locator('.an-cms-workspace').getAttribute('data-sheet-rest');
const setSheetRest = async (page, rest) => {
  for (let step = 0; step < 2 && await sheetRest(page) !== rest; step++) await page.locator('[data-sheet-cycle]').click();
  await expect(page.locator('.an-cms-workspace')).toHaveAttribute('data-sheet-rest', rest);
};
const openSheet = async (page) => {
  if (!(await page.locator('.an-motiv-sheet-head').isVisible().catch(() => false))) return;
  if (await sheetRest(page) === 'peek') await setSheetRest(page, 'expanded');
};
/* Am Telefon bleibt die Zielauswahl im Kopf der Gestaltung erreichbar. */
const setTarget = async (page, value) => {
  const root = page.locator('#an-root');
  if (await root.evaluate(node => node.classList.contains('an-cms-phone'))) {
    if (await root.locator('[data-phone-target-select]').isVisible()) {
      await choosePhoneTarget(page, value);
      return;
    }
    const designing = await root.evaluate(node => node.classList.contains('an-phone-design'));
    await selectArea(root, 'output');
    await page.locator('[data-output-target]').selectOption(value);
    if (designing) await selectArea(root, 'design');
    return;
  }
  if (await root.evaluate(node => node.classList.contains('an-desktop-design'))) {
    const menu = root.locator('.an-desktop-target');
    if (!(await menu.evaluate(node => node.open))) await menu.locator('summary').click();
    await menu.locator('[data-desktop-target="' + value + '"]').click();
    return;
  }
  const select = page.locator('[data-action-target]');
  await select.scrollIntoViewIfNeeded();
  await select.selectOption(value);
};
// Mausbedienung ab 600 px: 32 px hohe Kontrollen; Touch und Telefone behalten mindestens 44 px.
const compactMouse = (page) => page.evaluate(() => innerWidth >= 600 && matchMedia('(hover:hover) and (pointer:fine)').matches && !matchMedia('(any-pointer:coarse)').matches);
async function workspaceView(root, mode) {
  const desktop = await root.evaluate(node => node.closest('#an-root').classList.contains('an-desktop-design'));
  if (desktop && mode === 'inputs') mode = 'split';
  if (await root.getAttribute('data-workspace-view') === mode) return;
  if (desktop) {
    await root.locator('[data-desktop-mode="' + mode + '"]').click();
    await expect(root).toHaveAttribute('data-workspace-view', mode);
    return;
  }
  const select = root.locator('select[aria-label=Arbeitsansicht]');
  const toggle = root.locator('[data-workspace-views]');
  await expect(select.or(toggle).locator('visible=true').first()).toBeVisible();
  if (!(await select.isVisible())) await toggle.click();
  await select.selectOption(mode);
}
async function previewElementPoint(hit, selector = '[data-select]') {
  await hit.scrollIntoViewIfNeeded();
  let point;
  await expect.poll(async () => {
    point = await hit.evaluate((node, selector) => {
      const box = node.getBoundingClientRect();
      for (const y of [.5, .2, .8, .05, .95]) for (const x of [.5, .2, .8, .05, .95]) {
        const point = { x: box.left + box.width * x, y: box.top + box.height * y };
        if (document.elementFromPoint(point.x, point.y)?.closest(selector) === node) return point;
      }
      return null;
    }, selector);
    return point;
  }, { message: 'Erreichbare Trefferfläche des Vorschau-Elements' }).not.toBeNull();
  return point;
}
/* Ausgabe ist der Standardbereich; Gestaltungsprüfungen schalten vorher um. */
async function toDesign(page) {
  const root = page.locator('#an-root');
  await selectArea(root, 'design');
}

test('TC-F65-03: Aktion laedt benannten Bereichsstandard bestaetigt und behaelt fremde Ziele', async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2);
  await toDesign(page);
  const root = page.locator('#an-root');
  const standard = await page.evaluate(() => {
    const M = window.AngeboteModel, layout = M.blank('drinks').layout;
    layout.background = '#224466';
    M.setDesignProvenance(layout, 'sheet', 'Fruehlingsvorlage');
    return layout;
  });
  await page.route('**/api/angebote-verwaltung?view=design', route => route.fulfill({ json: { success: true, design: { drinks: standard } } }));
  await workspaceView(root.locator('.an-cms-workspace'), 'inputs');
  await showTab(page, 'Vorlage');
  const color = root.locator('input[data-style=background]');
  await color.fill('#552244');
  await root.locator('#an-defaults').click();
  await page.getByRole('dialog').last().getByRole('button', { name: 'Abbrechen', exact: true }).click();
  await expect(color).toHaveValue('#552244');
  expect(state.writes).toHaveLength(1);
  await root.locator('#an-defaults').click();
  await page.getByRole('dialog').last().getByRole('button', { name: 'Vorlage anwenden', exact: true }).click();
  await expect(root.locator('[data-action-design-context]')).toContainText('Fruehlingsvorlage');
  await expect(color).toHaveValue('#224466');
  await saveDesign(page);
  expect(state.writes[1].layout.targets.card).toEqual(state.writes[0].layout.targets.card);
  expect(state.writes[1].items).toEqual(state.writes[0].items);
  await root.locator('#an-overview').click();
  await allWeeks(page);
  await page.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true }).click();
  await expect(root.locator('[data-action-design-context]')).toContainText('Fruehlingsvorlage');
  expect(state.writes).toHaveLength(2);
  expect(state.errors).toEqual([]);
});

test('TC-F65-01: Neue Getraenkeaktion uebernimmt die Herkunft des gespeicherten Bereichsstandards', async ({ page }) => {
  const state = await setup(page);
  state.featureArchive = true;
  await page.goto(BASE + '/angebote.html');
  const layout = await page.evaluate(() => {
    const M = window.AngeboteModel, layout = M.blank('drinks').layout;
    M.setDesignProvenance(layout, 'sheet', 'Sommerangebote');
    return layout;
  });
  await page.route('**/api/angebote-verwaltung?view=design', route => route.fulfill({ json: { success: true, design: { drinks: layout } } }));
  await openPreview(page, 'drinks', 1);
  await expect(page.locator('[data-action-design-context]')).toContainText('Sommerangebote');
  await expect(page.locator('[data-article-prev]')).toBeDisabled();
  await expect(page.locator('[data-article-next]')).toBeDisabled();
  expect(state.writes[0].layout.design_provenance.targets.sheet.name).toBe('Sommerangebote');
  expect(state.errors).toEqual([]);
});

test('TC-F80-05: neue Getränkeaktion übernimmt den getrennten Standard nur für den Einzelflyer', async ({ page }) => {
  const state = await setup(page);
  state.featureArchive = true;
  await page.goto(BASE + '/angebote.html');
  const standards = await page.evaluate(() => {
    const M = window.AngeboteModel, drinks = M.blank('drinks').layout, single = M.clone(drinks);
    single.background = '#112233';
    return { drinks, drinks_single: single };
  });
  let singleStandard = structuredClone(standards.drinks_single);
  await page.route('**/api/angebote-verwaltung?view=design', (route) =>
    route.fulfill({ json: { success: true, design: { version: 0, ...standards, drinks_single: singleStandard } } }));
  const dlg = await create(page, 'drinks');
  await fillDrink(dlg.locator('.cms-ang-row').first(), 1);
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.locator('.an-cms-workspace')).toBeVisible();
  await expect.poll(() => state.writes.length).toBe(1);
  const saved = state.writes[0].layout;
  expect(saved.background).toBe(standards.drinks.background);
  expect(saved.target_styles.single.background).toBe('#112233');
  expect(saved.target_styles.card).toBeUndefined();
  expect(saved.target_styles.scale).toBeUndefined();
  const singleElements = saved.targets.single[0].elements.map((entry) => entry.type);
  for (const field of ['pack', 'deposit', 'base', 'old_price', 'discount', 'description']) expect(singleElements).toContain(field);

  singleStandard = structuredClone(singleStandard);
  singleStandard.background = '#445566';
  await page.locator('#an-overview').click();
  await allWeeks(page);
  await page.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true }).click();
  await toDesign(page);
  await setTarget(page, 'single');
  const root = page.locator('#an-root');
  await expect(root.locator('#an-style-controls [data-style=background]')).toHaveValue('#112233');
  expect(state.writes).toHaveLength(1);
  await showTab(page, 'Vorlage');
  await root.locator('#an-defaults').click();
  await page.getByRole('dialog').last().getByRole('button', { name: 'Vorlage anwenden', exact: true }).click();
  await expect(root.locator('#an-style-controls [data-style=background]')).toHaveValue('#445566');
  expect(state.writes).toHaveLength(1);
  await saveDesign(page);
  expect(state.writes).toHaveLength(2);
  expect(state.writes[1].layout.target_styles.single.background).toBe('#445566');
  expect(state.writes[1].layout.target_styles.card).toBeUndefined();
  expect(state.writes[1].layout.background).toBe(standards.drinks.background);
  await selectArea(root, 'output');
  await root.locator('[data-output-target]').selectOption('single');
  await page.evaluate(() => { window.__printed = false; });
  await root.locator('[data-cms-print]').click();
  await expect.poll(() => page.evaluate(() => window.__printed)).toBe(true);
  const printed = page.locator('#an-print img');
  await expect(printed).toHaveCount(1);
  expect(await printed.evaluate((image) => [image.naturalWidth, image.naturalHeight])).toEqual([1600, 2260]);
  const printData = await printed.getAttribute('src');
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  const downloadWait = page.waitForEvent('download');
  await root.locator('[data-cms-download]').click();
  const download = await downloadWait, stream = await download.createReadStream(), chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  expect(Buffer.concat(chunks).toString('base64')).toBe(printData.split(',')[1]);
  expect(state.errors).toEqual([]);
});

test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });
test('TC-F66-04: Exakter Name und exakter Code stehen vor den ersten zwoelf Teiltreffern', async ({ page }) => {
  await setup(page);
  const catalog = Array.from({ length: 14 }, (_, index) => ({
    bezeichnung: 'Brezel Snack ' + (index + 1), artikelnummer: 'ART-' + index, strichcode: '1508' + index, vk: 1.99
  }));
  catalog.push({ bezeichnung: 'Breze', artikelnummer: '', strichcode: '508', vk: 0.79 });
  await page.route('**/api/preisliste?all=1', route => route.fulfill({ json: { groups: { Backwaren: catalog } } }));
  await page.goto(BASE + '/angebote.html');
  const dlg = await create(page, 'weekly'), input = dlg.locator('.cms-ang-row').first().locator('[data-f=produkt]');
  const dd = dlg.locator('.cms-ang-row').first().locator('.cms-art-dd');
  for (const [index, query] of ['Breze', '508'].entries()) {
    if (index) await input.fill('');
    await input.fill(query);
    await expect(dd.locator('button')).toHaveCount(12);
    await expect(dd.locator('button').first().locator('strong')).toHaveText('Breze');
  }
});
test('TC-F66-02: Produktauswahl bleibt beim echten Scrollbalkenziehen geöffnet', async ({ page }) => {
  test.skip(['mobile', 'tablet-hoch'].includes(test.info().project.name));
  const state = await setup(page);
  await page.route('**/api/preisliste?all=1', route => route.fulfill({ json: { groups: { Artikel: Array.from({ length: 12 }, (_, i) => ({
    bezeichnung: 'Breze ' + (i + 1), artikelnummer: 'BREZE-' + i, vk: 1.99
  })) } } }));
  await page.goto(BASE + '/angebote.html');
  await page.addStyleTag({ content: '.cms-art-dd{scrollbar-width:auto!important;scrollbar-gutter:stable}.cms-art-dd::-webkit-scrollbar{width:16px;background:#eee}.cms-art-dd::-webkit-scrollbar-thumb{background:#777}' });
  const dlg = await create(page, 'weekly'), row = dlg.locator('.cms-ang-row').first();
  const input = row.locator('[data-f=produkt]'), dd = row.locator('.cms-art-dd');
  await input.fill('Breze');
  await expect(dd.locator('button')).toHaveCount(12);
  await expect(dd).toBeVisible();
  const scrollbar = await dd.evaluate(el => {
    const r = el.getBoundingClientRect(), style = getComputedStyle(el);
    return { x: r.right - (el.offsetWidth - el.clientWidth) / 2 - parseFloat(style.borderRightWidth) / 2,
      top: r.top, height: r.height, gutter: el.offsetWidth - el.clientWidth, overflow: el.scrollHeight > el.clientHeight };
  });
  expect(scrollbar.overflow).toBe(true);
  expect(scrollbar.gutter).toBeGreaterThan(2);
  await drag(page, { x: scrollbar.x, y: scrollbar.top + 36 },
    { x: scrollbar.x, y: scrollbar.top + scrollbar.height - 30 });
  await expect(dd).toBeVisible();
  await expect.poll(() => dd.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await expect(input).toHaveValue('Breze');
  await dd.locator('button').last().click();
  await expect(input).toHaveValue('Breze 12');
  await expect(dd).toBeHidden();
  await input.fill('Breze');
  await expect(dd).toBeVisible();
  const track = await dd.boundingBox();
  await page.mouse.click(scrollbar.x, track.y + track.height - 18);
  await expect(dd).toBeVisible();
  await expect.poll(() => dd.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await input.press('Escape');
  await expect(dd).toBeHidden();
  await input.fill('Brez');
  await expect(dd).toBeVisible();
  await dd.hover();
  await page.mouse.wheel(0, 150);
  await expect(dd).toBeVisible();
  await row.locator('[data-f=preis]').click();
  await expect(dd).toBeHidden();
  await input.fill('Breze');
  await expect(dd).toBeVisible();
  await input.press('Tab');
  await expect(dd).toBeHidden();
  expect(state.writes).toHaveLength(0);
  expect(state.errors).toEqual([]);
});

for (const kind of ['weekly', 'drinks']) {
  test(`TC-F66-03: Gestaltung rendert waehrend input ohne Auswahlwechsel (${kind})`, async ({ page }) => {
    const state = await setup(page);
    await page.goto(BASE + '/angebote.html');
    await openPreview(page, kind, 2);
    const root = page.locator('#an-root');
    await workspaceView(root.locator('.an-cms-workspace'), 'inputs');
    await showTab(page, 'Vorlage');
    const color = kind === 'drinks' ? root.locator('input[data-style=background]') : root.locator('[data-cms-config=plakat_decoBgColor]');
    const colorGroup = color.locator('xpath=ancestor::details[1]');
    if (await colorGroup.count() && !await colorGroup.evaluate(node => node.open)) await colorGroup.locator(':scope>summary').click();
    await expect(color).toBeVisible();
    const before = await color.inputValue();
    const canvas = root.locator('#an-stage-canvas');
    const image = await canvas.evaluate(el => el.toDataURL());
    await color.focus();
    await color.evaluate(el => { window.__liveInput = el; el.value = '#112233'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await expect.poll(() => canvas.evaluate(el => el.toDataURL())).not.toBe(image);
    const intermediate = await canvas.evaluate(el => el.toDataURL());
    await color.evaluate(el => { el.value = '#556677'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await expect.poll(() => canvas.evaluate(el => el.toDataURL())).not.toBe(intermediate);
    expect(await color.evaluate(el => ({ same: el === window.__liveInput, focused: el === document.activeElement,
      active: document.activeElement.tagName, collapsed: !!el.closest('details:not([open])') }))).toMatchObject({ same: true, focused: true });
    await historyButton(page, 'undo').click();
    await showTab(page, 'Vorlage');
    await expect(color).toHaveValue(before);
    expect(state.writes).toHaveLength(1);
    expect(state.errors).toEqual([]);
  });

  test(`TC-F67/68/69: Artikelwechsel und reine zieltreue Einzelausgabe (${kind})`, async ({ page }) => {
    const state = await setup(page);
    await page.goto(BASE + '/angebote.html');
    await openPreview(page, kind, 3);
    const root = page.locator('#an-root'), workspace = root.locator('.an-cms-workspace');
    await workspaceView(workspace, 'inputs');
    const sizes = await root.evaluate(el => {
      const outer = el.querySelector('.an-layout').getBoundingClientRect(), inner = el.querySelector('#an-preview').getBoundingClientRect();
      return { outer: outer.width, inner: inner.width };
    });
    expect(sizes.inner).toBeGreaterThan(sizes.outer * .95);
    await expect(root.locator('[data-article-position]')).toBeVisible();
    await root.getByRole('button', { name: 'Nächster Artikel', exact: true }).click();
    await expect(root.locator('[data-article-position]')).toHaveText('Artikel 2 von 3');
    await root.getByRole('button', { name: 'Vorheriger Artikel', exact: true }).click();
    await setTarget(page, 'single');
    await expect(root.locator('[data-article-position]')).toHaveText('Artikel 1 von 3');
    await expect(root.getByRole('button', { name: 'Vorheriger Artikel', exact: true })).toBeDisabled();
    await root.getByRole('button', { name: 'Nächster Artikel', exact: true }).click();
    await expect(root.locator('[data-article-position]')).toHaveText('Artikel 2 von 3');
    await root.getByRole('button', { name: 'Nächster Artikel', exact: true }).click();
    await expect(root.locator('[data-article-position]')).toHaveText('Artikel 3 von 3');
    await expect(root.getByRole('button', { name: 'Nächster Artikel', exact: true })).toBeDisabled();
    await showTab(page, 'Ansicht');
    await root.locator('#an-design-item').selectOption({ index: 0 });
    await expect(root.locator('[data-article-position]')).toHaveText('Artikel 1 von 3');
    await root.getByRole('button', { name: 'Nächster Artikel', exact: true }).click();
    await expect(root.locator('[data-article-position]')).toHaveText('Artikel 2 von 3');
    await root.getByRole('button', { name: 'Nächster Artikel', exact: true }).click();
    await expect(root.locator('[data-article-position]')).toHaveText('Artikel 3 von 3');
    await expect(root.getByRole('button', { name: 'Nächster Artikel', exact: true })).toBeDisabled();
    await root.getByRole('button', { name: 'Vorheriger Artikel', exact: true }).click();
    const selectedId = await root.locator('#an-design-item').inputValue();
    const writes = state.writes.length;
    await selectArea(root, 'output');
    await expect(root.locator('[data-cms-print]')).toBeVisible();
    await expect(root.locator('#an-save')).toBeHidden();
    await expect(root.locator('#an-hit-layer')).toBeHidden();
    await expect(root.locator('.an-weekly-picture')).toBeHidden();
    await expect(root.locator('#an-design-item')).toHaveValue(selectedId);
    const readonlyCanvas = root.locator('#an-stage-canvas');
    const readonlyImage = await readonlyCanvas.evaluate(el => el.toDataURL());
    await root.locator('#an-stage').press('Delete');
    await root.locator('#an-stage').press('Control+z');
    expect(await readonlyCanvas.evaluate(el => el.toDataURL())).toBe(readonlyImage);
    await root.locator('[data-cms-print]').click();
    await expect.poll(() => page.evaluate(() => window.__printed)).toBe(true);
    await expect(page.locator('#an-print .an-print-page')).toHaveCount(1);
    expect(await page.locator('#an-print img').getAttribute('alt')).toContain('2');
    const pdf = await page.pdf({ path: test.info().outputPath(kind + '-einzelflyer.pdf'), preferCSSPageSize: true, printBackground: true });
    expect((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length).toBe(1);
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    const download = page.waitForEvent('download');
    await root.locator('[data-cms-download]').click();
    expect((await download).suggestedFilename()).toContain('2');
    await root.locator('[data-cms-singles]').click();
    const batch = page.getByRole('dialog', { name: 'Einzelflyer auswählen', exact: true });
    await expect(batch.locator('input:checked')).toHaveCount(1);
    await batch.getByRole('button', { name: 'Auswahl aufheben', exact: true }).click();
    await expect(batch.locator('[data-batch-print]')).toBeDisabled();
    await batch.locator('input').nth(1).check();
    await batch.locator('input').nth(2).check();
    await page.evaluate(() => { window.__printed = false; });
    await batch.locator('[data-batch-print]').click();
    await expect.poll(() => page.evaluate(() => window.__printed)).toBe(true);
    await expect(page.locator('#an-print .an-print-page')).toHaveCount(2);
    const batchPdf = await page.pdf({ path: test.info().outputPath(kind + '-auswahl.pdf'), preferCSSPageSize: true, printBackground: true });
    expect((batchPdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length).toBe(2);
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await root.locator('[data-output-target]').selectOption('card');
    const cardDownload = page.waitForEvent('download');
    await root.locator('[data-cms-download]').click();
    const card = await cardDownload;
    expect(card.suggestedFilename()).toContain('2-card.png');
    const png = await require('node:fs/promises').readFile(await card.path());
    const targetSize = await page.evaluate(() => window.AngeboteModel.targetSizes.card);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([targetSize.w * 2, targetSize.h * 2]);
    await selectArea(root, 'design');
    expect(state.writes).toHaveLength(writes);
    expect(state.errors).toEqual([]);
  });

  test(`TC-F69-01: Sammeldruck hat exakt zwei A4-Seiten ohne Restbogen (${kind})`, async ({ page }) => {
    const state = await setup(page);
    await page.goto(BASE + '/angebote.html');
    await openPreview(page, kind, kind === 'drinks' ? 6 : 7, false, kind === 'drinks' ? 4 : undefined);
    const picker = page.locator('#an-design-item'), ids = await picker.locator('option').evaluateAll(options => options.map(option => option.value));
    await picker.selectOption(ids.at(-1));
    await expect(page.locator('#an-page-label')).toHaveText('Seite 2 / 2');
    await picker.selectOption(ids[0]);
    await expect(page.locator('#an-page-label')).toHaveText('Seite 1 / 2');
    await showTab(page, 'Ausgabe');
    await expect(page.locator('#an-page-label')).toBeVisible();
    await page.locator('#an-page-next').click();
    await expect(page.locator('#an-page-label')).toHaveText('Seite 2 / 2');
    const download = page.waitForEvent('download');
    await page.locator('[data-cms-download]').click();
    expect((await download).suggestedFilename()).toContain('Seite 2');
    await page.locator('[data-cms-print]').click();
    await expect.poll(() => page.evaluate(() => window.__printed)).toBe(true);
    const pdf = await page.pdf({ path: test.info().outputPath(kind + '-sammeldruck.pdf'), preferCSSPageSize: true, printBackground: true });
    const content = pdf.toString('latin1');
    expect((content.match(/\/Type\s*\/Page\b/g) || []).length).toBe(2);
    const mediaBoxes = [...content.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)];
    expect(mediaBoxes.length).toBeGreaterThan(0);
    for (const box of mediaBoxes) { expect(Number(box[1])).toBeCloseTo(595, 0); expect(Number(box[2])).toBeCloseTo(842, 0); }
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await expect(page.locator('#an-print .an-print-page')).toHaveCount(0);
    await expect(page.locator('body')).not.toHaveClass(/an-printing/);
    expect(state.writes).toHaveLength(1);
    expect(state.errors).toEqual([]);
  });
}

test('TC-F19-01: Elemente direkt verschieben, vergrößern und frei drehen', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2);
  await toDesign(page);
  const stage = page.locator('#an-stage'), selected = page.locator('#an-hit-layer .an-selected'), workspace = page.locator('.an-cms-workspace');
  const mobile = await workspace.evaluate((node) => node.classList.contains('an-split-mobile'));
  // Mobil sind Eingaben und Motiv getrennte Arbeitsansichten; verborgene Felder sind weiterhin lesbar.
  const numeric = async (prop) => Number(await page.locator('[data-element-prop=' + prop + ']').first().inputValue());
  if (mobile) await workspaceView(workspace, 'picture');
  await expect(selected).toBeVisible();
  const stageBefore = await stage.boundingBox();
  const id = await page.locator('#an-select-element').inputValue();
  const xBefore = await numeric('x');
  const start = await selected.evaluate((element) => {
    const box = element.getBoundingClientRect();
    for (let y = box.top + 3; y < box.bottom; y += 3) for (let x = box.left + 3; x < box.right; x += 3) {
      if (document.elementFromPoint(x, y) === element) return { x, y };
    }
    return null;
  });
  expect(start).not.toBeNull();
  await drag(page, start, { x: start.x + 30, y: start.y + 20 });
  expect(await stage.boundingBox()).toEqual(stageBefore);
  expect(await page.locator('#an-select-element').inputValue()).toBe(id);
  expect(await numeric('x')).toBeGreaterThan(xBefore + 10);
  const width = await numeric('w');
  for (const handle of await page.locator('#an-hit-layer [data-resize],#an-hit-layer [data-rotate]').all()) {
    const metrics = await handle.evaluate(el => {
      const style = getComputedStyle(el), glyph = getComputedStyle(el, '::before');
      let scale = 1;
      for (let parent = el.parentElement; parent; parent = parent.parentElement) {
        const transform = new DOMMatrixReadOnly(getComputedStyle(parent).transform);
        scale *= Math.hypot(transform.a, transform.b);
      }
      return { visible: parseFloat(glyph.width) * scale, hit: el.getBoundingClientRect().width,
        transparent: style.backgroundColor === 'rgba(0, 0, 0, 0)', coarse: matchMedia('(pointer:coarse)').matches };
    });
    expect(metrics.visible).toBeGreaterThanOrEqual(13.9);
    expect(metrics.visible).toBeLessThanOrEqual(24.1);
    expect(metrics.transparent).toBe(true);
    expect(metrics.hit).toBeGreaterThanOrEqual(metrics.coarse ? 43.9 : 31.9);
  }
  await page.screenshot({ path: test.info().outputPath('kleine-proportionale-griffe.png') });
  const grip = await middle(page.locator('#an-hit-layer [data-resize]'));
  await drag(page, grip, { x: grip.x + 30, y: grip.y + 30 });
  expect(await numeric('w')).toBeGreaterThan(width);
  const turn = await middle(page.locator('#an-hit-layer [data-rotate]')), center = await middle(page.locator('#an-hit-layer .an-selected'));
  await drag(page, turn, { x: center.x + 80, y: center.y });
  await expect(page.locator('[data-element-prop=rotation][type=number]')).toHaveValue('90');
  if (mobile) await workspaceView(workspace, 'inputs');
  await saveDesign(page);
  const saved = state.writes.at(-1).layout.pages.flatMap((entry) => entry.elements).find((entry) => entry.id === id);
  expect(saved.rotation).toBe(90);
  expect(saved.w).toBeGreaterThan(width);
  expect(state.errors).toEqual([]);
});

test('TC-F60-03/TC-F62-02: Aktionsreiter zeigen nur ihren Inhalt und behalten Ziel und Entwurf', async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 1);
  const workspace = page.locator('.an-cms-workspace');
  await workspaceView(workspace, 'inputs');
  await setTarget(page, 'card');
  await showTab(page, 'Ausgabe');
  await expect(page.locator('#an-inspector')).toBeHidden();
  await expect(page.locator('.an-cms-style-options')).toBeHidden();
  await expect(page.locator('[data-cms-download]')).toBeVisible();
  await expect(page.locator('[data-cms-print]')).toBeVisible();
  /* Desktop zeigt die Exportaktionen weiter direkt; das Ueberlaufmenue wird erst mobil eingeblendet. */
  await expect(page.locator('.an-output-more>summary')).toBeHidden();
  await expect(page.locator('[data-cms-scale]')).toBeVisible();
  await expect(page.locator('[data-action-target]')).toHaveValue('card');
  await showTab(page, 'Ansicht');
  if (await workspace.getAttribute('data-an-tab') === 'phone') await expect(page.locator('#an-inspector')).toBeVisible();
  else await expect(page.locator('#an-inspector')).toBeHidden();
  await expect(page.locator('[data-cms-download]')).toBeHidden();
  await showTab(page, 'Element');
  await expect(page.locator('#an-inspector')).toBeVisible();
  await expect(page.locator('[data-cms-download]')).toBeHidden();
  await expect(page.locator('.an-action-footer #an-save')).toBeVisible();
  await expect(page.locator('#an-inspector [data-history]')).toHaveCount(0);
  expect(state.writes).toHaveLength(1);
  expect(state.errors).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('aktion-panelbesitz.png') });
});

test('TC-F66-08: Ausgabe ist ein direkter Knopf und laesst den Flyer gross sichtbar', async ({ page }, testInfo) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2);
  await expect(page.locator('.an-workspace-area')).toBeHidden();
  const button = page.locator('[data-action-area=output]');
  await expect(button).toBeVisible();
  await button.click();
  await expect(page.locator('#an-root')).toHaveAttribute('data-output-mode', 'true');
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-cms-print]')).toBeVisible();
  await expect(page.locator('#an-stage canvas')).toBeVisible();
  const metrics = await page.evaluate(() => {
    const barNode = document.querySelector('.an-output-bar'), bar = barNode.getBoundingClientRect();
    const stage = document.querySelector('#an-stage').getBoundingClientRect();
    const host = barNode.parentElement;
    return { bar: bar.height, barWidth: bar.width, hostClient: host.clientWidth, hostScroll: host.scrollWidth, hostClass: host.className,
      visible: Math.min(stage.bottom, innerHeight) - Math.max(stage.top, 0), height: innerHeight, width: innerWidth,
      kids: [...barNode.children].map((node) => node.tagName + '.' + node.className + ':' + Math.round(node.getBoundingClientRect().left) + '-' + Math.round(node.getBoundingClientRect().right)) };
  });
  console.log(JSON.stringify(metrics));
  await page.screenshot({ path: testInfo.outputPath('ausgabe-kompakt.png') });
  expect(metrics.visible, JSON.stringify(metrics)).toBeGreaterThan(metrics.height * .4);
  await page.locator('[data-action-area=design]').click();
  await expect(page.locator('#an-root')).toHaveAttribute('data-output-mode', 'false');
  expect(state.errors).toEqual([]);
});

test('TC-F95-01: Mobile Ausgabe zeigt die Aktion einmalig und fixiert Exportfunktionen unten', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 2, false, undefined, true);
  const root = page.locator('#an-root'), bar = root.locator('.an-output-bar');
  await expect(root).toHaveAttribute('data-output-mode', 'true');
  await expect(root.locator('.an-phone-back-button')).toBeVisible();
  await expect(root.locator('.an-phone-modes [data-phone-mode=output]')).toHaveAttribute('aria-pressed', 'true');
  await expect(root.locator('.an-phone-modes [data-phone-mode=design]')).toHaveAttribute('aria-pressed', 'false');
  await expect(root.locator('.an-main-steps')).toBeHidden();
  await expect(root.locator('.an-design-context')).toBeHidden();
  await expect(bar.locator('[data-output-target]')).toBeHidden();
  await expect(bar.locator('#an-page-tools')).toBeHidden();
  await expect(root.locator('.an-meta-strip')).toBeVisible();
  await expect(root.locator('.an-meta-strip [data-meta-title]')).toHaveCount(1);
  await expect(root.locator('.an-meta-strip [data-meta-edit]')).toBeHidden();
  await expect(bar.locator('[data-cms-print]')).toBeVisible();
  const geometry = await page.evaluate(() => {
    const bar = document.querySelector('.an-output-bar').getBoundingClientRect();
    const stage = document.querySelector('#an-stage').getBoundingClientRect();
    const zoomControl = document.querySelector('.an-output-zoom>.an-zoombar>:first-child').getBoundingClientRect();
    const print = document.querySelector('[data-cms-print]').getBoundingClientRect();
    const dialog = document.querySelector('.an-cms-preview-modal').getBoundingClientRect();
    return { position: getComputedStyle(document.querySelector('.an-output-bar')).position,
      bottomGap: innerHeight - bar.bottom, stageToDock: bar.top - stage.bottom, dockHeight: bar.height,
      zoomStartOffset: zoomControl.left - bar.left, sameRow: Math.abs(zoomControl.top - print.top) <= 8, printHeight: print.height,
      dialogWidth: dialog.width, dialogHeight: dialog.height,
      horizontalOverflow: document.documentElement.scrollWidth > innerWidth };
  });
  expect(geometry.position).toBe('fixed');
  expect(Math.abs(geometry.bottomGap)).toBeLessThanOrEqual(1);
  expect(geometry.stageToDock).toBeGreaterThanOrEqual(-1);
  expect(Math.abs(geometry.zoomStartOffset - 12), JSON.stringify(geometry)).toBeLessThanOrEqual(3);
  expect(geometry.sameRow, JSON.stringify(geometry)).toBe(true);
  expect(geometry.printHeight).toBeLessThanOrEqual(44);
  expect(geometry.dockHeight, JSON.stringify(geometry)).toBeLessThanOrEqual(80);
  expect(geometry.dialogWidth).toBe(375);
  expect(geometry.dialogHeight).toBe(667);
  expect(geometry.horizontalOverflow).toBe(false);
  await page.screenshot({ path: test.info().outputPath('ausgabe-375x667.png') });
  const more = bar.locator('.an-output-more');
  await expect(more).toBeVisible();
  await more.locator('summary').click();
  for (const selector of ['[data-cms-download]', '[data-cms-all-pages]', '[data-cms-scale]']) {
    await expect(more.locator(selector)).toBeVisible();
  }
  expect(state.writes).toHaveLength(1);
  expect(state.errors).toEqual([]);
});

test('TC-F95-08: Mehrseitige Ausgabe zeigt die Seitenwahl, einseitige nicht; Dock bleibt flach und ohne Rahmenkaesten', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 7, false, undefined, true);
  const bar = page.locator('#an-root .an-output-bar');
  await expect(bar.locator('#an-page-tools')).toBeVisible();
  await expect(page.locator('#an-page-label')).toHaveText('Seite 1 / 2');
  const dock = await page.evaluate(() => {
    const boxes = ['.an-output-bar', '#an-page-tools', '.an-output-zoom', '[data-cms-print]', '.an-output-more>summary']
      .map(selector => document.querySelector(selector).getBoundingClientRect());
    const styled = ['#an-page-tools button', '.an-output-zoom [data-zoom-out]', '.an-output-more>summary'].map(selector => {
      const style = getComputedStyle(document.querySelector(selector));
      return { selector, border: parseFloat(style.borderTopWidth), shadow: style.boxShadow, height: document.querySelector(selector).getBoundingClientRect().height };
    });
    return { dockHeight: boxes[0].height, controlsAbove: boxes[1].bottom <= boxes[2].top + 1, rowAligned: Math.abs(boxes[2].top - boxes[3].top) <= 8, styled };
  });
  expect(dock.dockHeight, JSON.stringify(dock)).toBeLessThanOrEqual(112);
  expect(dock.controlsAbove).toBe(true);
  expect(dock.rowAligned).toBe(true);
  for (const control of dock.styled) {
    expect(control.border, control.selector).toBe(0);
    expect(control.shadow, control.selector).toBe('none');
    expect(control.height, control.selector).toBeLessThanOrEqual(44);
  }
  await page.locator('#an-page-next').click();
  await expect(page.locator('#an-page-label')).toHaveText('Seite 2 / 2');
  expect(state.errors).toEqual([]);
});

for (const [w, h] of [[375, 667], [320, 480]]) test(`TC-F95-09: Umschalter Ausgabe/Gestaltung im Kopf wechselt in beide Richtungen (${w}x${h})`, { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: w, height: h });
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 4, false, undefined, true);
  const root = page.locator('#an-root'), modes = root.locator('.an-phone-modes');
  const header = () => page.evaluate(() => {
    const toolbar = document.querySelector('#an-root>.an-toolbar'), box = toolbar.getBoundingClientRect();
    const visible = Array.from(toolbar.querySelectorAll('button')).filter(b => b.getBoundingClientRect().width > 0);
    const rights = visible.map(b => b.getBoundingClientRect().right), lefts = visible.map(b => b.getBoundingClientRect().left);
    const modesBox = document.querySelector('.an-phone-modes').getBoundingClientRect();
    return { overflow: Math.max(...rights) - innerWidth, minLeft: Math.min(...lefts), modesWidth: modesBox.width, height: box.height,
      small: visible.filter(b => b.getBoundingClientRect().height < 40).map(b => b.className + '/' + b.textContent.trim()) };
  });
  await expect(root).toHaveAttribute('data-output-mode', 'true');
  await expect(modes.locator('[data-phone-mode=output]')).toHaveAttribute('aria-pressed', 'true');
  let geometry = await header();
  expect(geometry.overflow, JSON.stringify(geometry)).toBeLessThanOrEqual(0);
  expect(geometry.small, JSON.stringify(geometry)).toEqual([]);
  await modes.locator('[data-phone-mode=design]').click();
  await expect(root).toHaveAttribute('data-output-mode', 'false');
  await expect(modes.locator('[data-phone-mode=design]')).toHaveAttribute('aria-pressed', 'true');
  await expect(modes.locator('[data-phone-mode=output]')).toHaveAttribute('aria-pressed', 'false');
  await expect(root.locator('.an-phone-actions [data-phone-save]')).toBeVisible();
  geometry = await header();
  expect(geometry.overflow, JSON.stringify(geometry)).toBeLessThanOrEqual(0);
  expect(geometry.modesWidth, JSON.stringify(geometry)).toBeGreaterThanOrEqual(w <= 320 ? 100 : 130);
  expect(geometry.small, JSON.stringify(geometry)).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('kopf-gestaltung-' + w + '.png') });
  await modes.locator('[data-phone-mode=output]').click();
  await expect(root).toHaveAttribute('data-output-mode', 'true');
  await expect(root.locator('.an-output-bar [data-cms-print]')).toBeVisible();
  expect(state.writes).toHaveLength(1);
  expect(state.errors).toEqual([]);
});

for (const kind of ['weekly', 'drinks']) test(`TC-F95-06: Mobile Flyer-Pill oeffnet gruppiertes Auswahlblatt und zeigt das aktive Ziel (${kind})`, { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, kind, 2);
  await choosePhoneTarget(page, 'sheet');

  const trigger = page.locator('[data-phone-target-select]');
  const picker = page.locator('.an-phone-flyer-picker');
  const prefix = kind === 'drinks' ? 'Getränke' : 'Wochen';
  await expect(trigger).toContainText(prefix + ' · Sammelflyer');
  await trigger.click();
  await expect(picker).toBeVisible();
  await expect(picker.getByRole('heading', { name: 'Flyer auswählen' })).toBeVisible();
  await expect(picker.getByRole('heading', { name: kind === 'drinks' ? 'GETRÄNKE' : 'WOCHENANGEBOTE' })).toBeVisible();
  await expect(picker.getByRole('heading', { name: 'WAAGE' })).toBeVisible();
  await expect(picker.getByRole('heading', { name: 'HOMEPAGE' })).toBeVisible();
  await expect(picker.locator('[data-phone-target-option="sheet"]')).toHaveAttribute('aria-pressed', 'true');
  const rowLayout = await picker.locator('[data-phone-target-option]').first().evaluate(option => {
    const row = option.getBoundingClientRect(), label = option.querySelector('strong').getBoundingClientRect();
    const check = option.querySelector('.an-phone-flyer-check').getBoundingClientRect();
    return { labelOffset: label.left - row.left, checkOffset: row.right - check.right, background: getComputedStyle(option).backgroundColor };
  });
  expect(rowLayout.labelOffset).toBeLessThan(60);
  expect(rowLayout.checkOffset).toBeLessThan(12);
  expect(rowLayout.background).toBe('rgb(255, 255, 255)');
  const formatIcons = await picker.locator('[data-phone-target-option] [data-phone-target-icon]').evaluateAll(icons => icons.map(icon => icon.innerHTML));
  expect(new Set(formatIcons).size).toBe(await picker.locator('[data-phone-target-option]').count());
  const sheetIcon = await picker.locator('[data-phone-target-option="sheet"] [data-phone-target-icon]').innerHTML();
  await picker.getByRole('button', { name: 'Schließen' }).click();
  await expect(picker).toBeHidden();
  await expect(trigger).toHaveAttribute('data-target-value', 'sheet');
  expect(await trigger.locator('[data-phone-target-icon]').innerHTML()).toBe(sheetIcon);

  await choosePhoneTarget(page, 'single');
  await expect(trigger).toContainText(prefix + ' · Einzelflyer');
  await expect(page.locator('[data-action-target]')).toHaveValue('single');
  await expect(picker.locator('[data-phone-target-option="single"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await trigger.locator('[data-phone-target-icon]').innerHTML()).toBe(await picker.locator('[data-phone-target-option="single"] [data-phone-target-icon]').innerHTML());
  expect(await picker.locator('[data-phone-target-option="sheet"] [data-phone-target-icon]').innerHTML()).toBe(sheetIcon);
  expect(state.errors).toEqual([]);
});

test('TC-F66-10 TC-F83-04: Preisschild ist in jeder Aktionsgestaltung ohne Modal erreichbar', async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  for (const kind of ['weekly', 'drinks']) {
    await page.goto(BASE + '/angebote.html');
    await openPreview(page, kind, 2);
    const root = page.locator('#an-root');
    for (const target of ['sheet', 'single']) {
      await setTarget(page, target);
      await root.locator('[data-cms-tab=element]').click();
      const list = root.locator('.an-preview-selection').first();
      await list.evaluate(node => { node.open = true; });
      await openPreviewProperties(list, /^Preis(?: · .+)?$/);
      await expect(root.locator('.an-object-inline[data-object-group=price]')).toBeVisible();
      await expect(root.locator('.an-object-inline [data-cms-config$="_tagPreset"]:visible,.an-object-inline [data-style=price_preset]:visible')).toHaveCount(1);
      await expect(root.locator('dialog[open]')).toHaveCount(0);
    }
    await root.locator('#an-overview').click();
  }
  expect(state.errors).toEqual([]);
});

test('TC-F66-11: Eigene Vorlage laesst sich im Aktionseditor waehlen und ersetzt nur das aktuelle Ziel', async ({ page }) => {
  const state = await setup(page);
  await page.route('**/api/cms-config', (route) => route.fulfill({ json: { success: true, data: {
    feature_flags: { kiosk_werbebilder: true }, design_config: {},
    design_presets: { plakat: [{ name: 'Mein Test', ts: 1, data: { plakat_decoBgColor: '#123456' } }], flyer: [] },
  } } }));
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 2);
  const root = page.locator('#an-root');
  const picker = root.locator('[data-action-preset]');
  await showTab(page, 'Vorlagen');
  await expect(picker).toBeVisible();
  await workspaceView(root.locator('.an-cms-workspace'), 'inputs');
  await showTab(page, 'Vorlage');
  const color = root.locator('[data-cms-config=plakat_decoBgColor]');
  const before = await color.inputValue();
  expect(before).not.toBe('#123456');
  await showTab(page, 'Vorlagen');
  await picker.selectOption({ label: 'Mein Test' });
  await page.getByRole('dialog').last().getByRole('button', { name: 'Vorlage laden', exact: true }).click();
  await expect(color).toHaveValue('#123456');
  await expect(root.locator('[data-action-design-context]')).toContainText('Mein Test');
  await expect(picker).toHaveValue('');
  expect(state.writes).toHaveLength(1);
  await setTarget(page, 'single');
  await expect(picker).toBeHidden();
  expect(state.errors).toEqual([]);
});

for (const variant of ['mobil', 'mobil-ohne-teilen', 'desktop-mit-teilen', 'desktop']) {
  test(`TC-F66-12: Teilen per WhatsApp (${variant}) oeffnet das Teilen-Menue bzw. die App statt WhatsApp Web`, async ({ page }) => {
    const state = await setup(page);
    await page.addInitScript((mode) => {
      window.__opened = []; window.__copied = []; window.__shared = null;
      document.addEventListener('click', (event) => {
        const link = event.target.closest && event.target.closest('a');
        if (link && /^(whatsapp:|https:\/\/(wa\.me|web\.whatsapp\.com))/.test(link.href)) { window.__opened.push(link.href); event.preventDefault(); }
      }, true);
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write: async (items) => { items.forEach((item) => window.__copied.push(item.types.join(','))); } } });
      if (mode.startsWith('mobil')) Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Mozilla/5.0 (Linux; Android 14; SM-S911B) Chrome/120 Mobile Safari/537.36' });
      // canShare bewusst false: das Teilen-Menü muss trotzdem versucht werden (wie früher).
      if (mode === 'mobil' || mode === 'desktop-mit-teilen') {
        navigator.canShare = () => false;
        navigator.share = async (data) => { window.__shared = { files: data.files.length, text: data.text, title: data.title }; };
      } else if (mode === 'mobil-ohne-teilen') {
        navigator.share = async () => { throw new DOMException('nicht erlaubt', 'NotAllowedError'); };
      } else { navigator.share = undefined; navigator.canShare = undefined; }
    }, variant);
    await page.goto(BASE + '/angebote.html');
    await openPreview(page, 'drinks', 2, true);
    await page.locator('#an-overview').click();
    await allWeeks(page);
    await page.locator('[data-share-action]').first().click();
    const dialog = page.getByRole('dialog', { name: 'Angebot teilen' });
    if (variant === 'mobil' || variant === 'desktop-mit-teilen') {
      await expect.poll(() => page.evaluate(() => window.__shared)).not.toBeNull();
      await expect(dialog).toHaveCount(0);
      const shared = await page.evaluate(() => window.__shared);
      expect(shared.files).toBeGreaterThan(0);
      expect(shared.text).toContain('Gültig');
    } else if (variant === 'mobil-ohne-teilen') {
      await expect(dialog).toBeVisible();
      await expect(dialog.locator('[data-share-status]')).toContainText('Teilen-Menü');
      await expect(dialog.getByRole('button', { name: /kopieren/ })).toHaveCount(0);
      await dialog.getByRole('button', { name: 'WhatsApp öffnen', exact: true }).click();
      expect((await page.evaluate(() => window.__opened))[0]).toMatch(/^https:\/\/wa\.me\/\?text=/);
    } else {
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Bild kopieren & WhatsApp öffnen', exact: true }).click();
      await expect(dialog.locator('[data-share-status]')).toContainText('Strg+V');
      expect(await page.evaluate(() => window.__copied)).toEqual(['image/png']);
      const opened = await page.evaluate(() => window.__opened);
      expect(opened).toHaveLength(1);
      expect(opened[0]).toMatch(/^whatsapp:\/\/send\?text=/);
      await dialog.getByRole('button', { name: 'WhatsApp Web', exact: true }).click();
      expect((await page.evaluate(() => window.__opened))[1]).toContain('web.whatsapp.com/send?text=');
      const download = page.waitForEvent('download');
      await dialog.getByRole('button', { name: 'Herunterladen', exact: true }).click();
      expect((await download).suggestedFilename()).toMatch(/^Angebot-1\.png$/);
    }
    expect(state.errors).toEqual([]);
  });
}

test('TC-F66-09: Waage ist in der Aktionsliste direkt erreichbar und oeffnet ohne Zwischendialog', async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2, true);
  await page.locator('#an-overview').click();
  await allWeeks(page);
  const scaleButton = page.locator('[data-scale-action]').first();
  await expect(scaleButton).toBeVisible();
  await expect(page.locator('.cms-akt-btns [data-delete-action]').first()).toBeVisible();
  await expect(page.locator('.an-action-more>summary').first()).toHaveAttribute('aria-label', 'Weitere Aktionsfunktionen');
  await scaleButton.click();
  await expect(page.locator('#wb-ueb')).toBeVisible();
  await expect(page.locator('#an-scale-prepare')).toHaveCount(0);
  expect(state.errors).toEqual([]);
});

test('TC-F66-07: Waagenvorschau liegt sichtbar und bedienbar ueber dem modalen Aktionseditor', async ({ page }) => {
  await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 1);
  await showTab(page, 'Ausgabe');
  await page.locator('[data-cms-scale]').click();
  const overlay = page.locator('#wb-ueb');
  await expect(overlay).toBeVisible();
  const topmost = await overlay.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
  });
  expect(topmost).toBe(true);
  await expect(overlay.locator('[data-ueb-neu] b').first()).not.toHaveText(/^21_/);
  await expect(overlay.locator('[data-ueb-neu] b').first()).toHaveAttribute('title', /^21_.*\.jpg$/);
  await page.keyboard.press('Escape');
  await expect(overlay).toHaveCount(0);
  await expect(page.locator('.an-cms-capture, #an-root').first()).toBeVisible();
});

test('TC-F61-03: Original-CMS-Familie und Palette erhalten fremde Ausgabeziele und Historie', async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 1);
  const original = structuredClone(state.writes[0].layout.cms);
  await workspaceView(page.locator('.an-cms-workspace'), 'inputs');
  await setTarget(page, 'card');
  await showTab(page, 'Artikel');
  await page.locator('[data-cms-override=imgDx]').fill('23');
  await page.locator('[data-cms-override=imgDx]').dispatchEvent('change');
  await showTab(page, 'Vorlage');
  await page.locator('[data-cms-family][data-cms-kind=plakat][value=magazine]').locator('..').click();
  await expect(page.locator('[data-cms-family][data-cms-kind=plakat][value=magazine]')).toBeChecked();
  const palette = page.locator('[data-cms-palette][data-cms-kind=plakat]').first();
  await palette.click();
  const confirm = page.getByRole('button', { name: 'Palette übernehmen', exact: true });
  await expect.poll(async () => await confirm.isVisible() || await page.locator('#an-root').getAttribute('aria-busy') !== 'true').toBe(true);
  if (await confirm.isVisible()) await confirm.click();
  await expect(page.locator('#an-root')).toHaveAttribute('aria-busy', 'false');
  await page.locator('[data-history=undo]').click();
  await expect(page.locator('[data-cms-family][data-cms-kind=plakat][value=magazine]')).toBeChecked();
  await page.locator('[data-history=redo]').click();
  await saveDesign(page);
  const saved = state.writes.at(-1).layout.cms;
  expect(saved.config).toEqual(original.config);
  expect(saved.targets.single ? saved.targets.single.config : saved.config).toEqual(original.config);
  expect(saved.targets.card.config.plakatTemplate).toBe('modern-magazine');
  expect(saved.targets.card.config).not.toEqual(original.config);
  expect(saved.targets.card.plakat_article_overrides[state.writes[0].items[0].id].imgDx).toBe(23);
  expect(state.errors).toEqual([]);
});

test('TC-F61-05: Aktionspaletten erhalten freie Geometrie, fremde Ziele und Undo nach Speichern', async ({ page }) => {
  test.setTimeout(120000);
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2);
  const geometry = layout => JSON.stringify([layout.pages, layout.targets], (key, value) => ['fill', 'background'].includes(key) ? undefined : value);
  const colours = layout => page.evaluate(layout => Object.fromEntries(['sheet', 'card', 'single', 'scale'].map(target =>
    [target, window.AngeboteModel.effectiveColors(window.AngeboteModel.styleOf(layout, target))])), layout);
  for (const [index, target] of ['card', 'single', 'scale', 'sheet'].entries()) {
      await setTarget(page, target);
    await showTab(page, 'Element');
    const select = page.locator('#an-select-element');
    const imageId = await select.locator('option').evaluateAll(options => options.find(option => /\bBild\b/.test(option.textContent)).value);
    await select.selectOption(imageId);
    const x = page.locator('[data-element-prop=x]');
    await x.fill('77'); await x.dispatchEvent('change');
    await saveDesign(page);
    const baseline = structuredClone(state.writes.at(-1).layout), before = await colours(baseline);
    await showTab(page, 'Vorlage');
    const palette = page.locator('[data-offer-palette]').nth(index);
    const id = await palette.getAttribute('data-offer-palette');
    await palette.click();
    const confirmation = page.getByRole('dialog', { name: 'Eigene Farben ersetzen?', exact: true });
    if (await confirmation.isVisible()) {
      await confirmation.getByRole('button', { name: 'Abbrechen', exact: true }).click();
      await expect(page.locator('input[data-style=background]')).toHaveValue(before[target].background);
      await palette.click();
      await confirmation.getByRole('button', { name: 'Palette anwenden', exact: true }).click();
    }
    await expect(page.locator('[data-offer-palette="' + id + '"]')).toHaveAttribute('aria-pressed', 'true');
    await historyButton(page, 'undo').click();
    await expect(page.locator('input[data-style=background]')).toHaveValue(before[target].background);
    await historyButton(page, 'redo').click();
    await saveDesign(page);
    const result = state.writes.at(-1).layout, after = await colours(result);
    expect(geometry(result)).toBe(geometry(baseline));
    expect(after[target]).not.toEqual(before[target]);
    for (const other of ['sheet', 'card', 'single', 'scale'].filter(other => other !== target)) expect(after[other]).toEqual(before[other]);
    await showTab(page, 'Element');
    await select.selectOption(imageId);
    await expect(page.locator('[data-element-prop=x]')).toHaveValue('77');
  }
  expect(state.errors).toEqual([]);
});

test('TC-F19-06: sichtbare Griffe schrumpfen mit der dargestellten Kachel statt den Inhalt zu verdecken', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2);
  const grip = page.locator('#an-hit-layer [data-resize]');
  const visibleSize = () => grip.evaluate(el => parseFloat(getComputedStyle(el, '::before').width) * el.getBoundingClientRect().width / el.offsetWidth);
  const large = await visibleSize();
  await page.setViewportSize({ width: 320, height: 568 });
  await workspaceView(page.locator('.an-cms-workspace'), 'picture');
  await expect.poll(visibleSize).toBeLessThan(large - 1);
  expect(await visibleSize()).toBeGreaterThanOrEqual(13.9);
  await page.screenshot({ path: test.info().outputPath('kleine-griffe-320px.png') });
  expect(state.errors).toEqual([]);
});

test('TC-F19-02: Werkzeuge stehen links bzw. mobil als Eingaben vor dem separat erreichbaren Motiv', { tag: '@layout' }, async ({ page }) => {
  await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2);
  await toDesign(page);
  const modal = page.locator('.an-cms-preview-modal'), canvas = page.locator('.an-cms-canvas'), side = page.locator('.an-cms-side');
  const workspace = page.locator('.an-cms-workspace'), view = page.viewportSize(), dialogBox = await modal.boundingBox();
  const mobile = await workspace.evaluate((node) => node.classList.contains('an-split-mobile'));
  const minimum = (await compactMouse(page)) ? 32 : 44;
  const stageInView = async () => {
    const stage = await page.locator('#an-stage').boundingBox();
    expect(stage.y).toBeGreaterThanOrEqual(0);
    expect(stage.y + stage.height).toBeLessThanOrEqual(view.height);
    return stage;
  };
  if (mobile) {
    await expect(workspace).toHaveAttribute('data-workspace-view', 'split');
    await expect(canvas).toBeVisible();
    await workspaceView(workspace, 'inputs');
    await expect(canvas).toBeHidden();
    expect((await page.locator('.an-task-fields').boundingBox()).height).toBeGreaterThanOrEqual(view.height * .5);
    await workspaceView(workspace, 'picture');
    await expect(side).toBeHidden();
    expect((await stageInView()).width).toBeGreaterThanOrEqual(view.width * .5);
    await workspaceView(workspace, 'inputs');
    await expect(canvas).toBeHidden();
  } else {
    const canvasBox = await canvas.boundingBox(), sideBox = await side.boundingBox(), total = canvasBox.width + sideBox.width;
    expect(sideBox.x + sideBox.width).toBeLessThanOrEqual(canvasBox.x + 2);
    expect(sideBox.width).toBeGreaterThanOrEqual(total * .5 - 1);
    if (dialogBox.width >= 1000) expect(canvasBox.width).toBeGreaterThanOrEqual(total * .35);
    else expect((await stageInView()).width).toBeGreaterThanOrEqual(Math.min(view.width * .35, 240) - 1);
  }
  for (const field of await side.locator('input:not([type=checkbox]):visible,select:visible').all()) {
    // Radios gelten über ihre mindestens 44 px hohe Beschriftung als Trefferfläche.
    const height = await field.evaluate((node) => (node.type === 'radio' && node.closest('label') || node).getBoundingClientRect().height);
    const label = await field.evaluate((node) => node.outerHTML.slice(0, 120));
    expect(height, label).toBeGreaterThanOrEqual(minimum - .5);
  }
  for (const button of await side.locator('button:visible').all()) {
    const height = (await button.boundingBox()).height, label = await button.evaluate((node) => node.outerHTML.slice(0, 120));
    expect(height, label).toBeGreaterThanOrEqual(minimum - .5);
  }
  if (view.width >= 1200) expect(await modal.evaluate((element) => element.scrollHeight <= element.clientHeight + 1)).toBe(true);
  await expect(side.locator('[data-element-prop=fill]')).toBeVisible();
  await expect(side.locator('[data-element-prop=opacity]')).toBeVisible();
  await expect(side.locator('[data-nudge]')).toHaveCount(4);
  if (mobile) await workspaceView(workspace, 'picture');
  await modal.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await stageInView();
  expect(await modal.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('vorschau-mit-seitlichen-werkzeugen.png') });
});

test('TC-F19-03/TC-F39-04: Artikel, Farbe und Undo/Redo in der Vorschau bearbeiten und speichern', async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2);
  await toDesign(page);
  await openSheet(page);
  const undo = historyButton(page, 'undo'), redo = historyButton(page, 'redo');
  await expect(undo).toBeVisible(); await expect(redo).toBeVisible();
  await expect(undo).toBeDisabled(); await expect(redo).toBeDisabled();
  const name = page.locator('[data-cms-article=name]'), price = page.locator('[data-cms-article=price_cents]');
  await showTab(page, 'Artikel');
  await name.fill('Geändertes Bier'); await name.dispatchEvent('change');
  await price.fill('9,5'); await price.dispatchEvent('change');
  await expect(price).toHaveValue('9,50');
  await showTab(page, 'Element');
  const id = await page.locator('#an-select-element').inputValue();
  const fill = page.locator('[data-element-prop=fill]'), original = await fill.inputValue();
  await fill.fill('#ff0000');
  await expect(fill).toHaveValue('#ff0000');
  await expect(undo).toBeEnabled();
  const writes = state.writes.length;
  await undo.click();
  await expect(page.locator('[data-element-prop=fill]')).toHaveValue(original);
  await expect(redo).toBeEnabled(); await redo.click();
  await expect(page.locator('[data-element-prop=fill]')).toHaveValue('#ff0000');
  await undo.focus(); await page.keyboard.press('Control+z');
  await expect(page.locator('[data-element-prop=fill]')).toHaveValue(original);
  await redo.focus(); await page.keyboard.press('Control+Shift+z');
  await expect(page.locator('[data-element-prop=fill]')).toHaveValue('#ff0000');
  expect(state.writes).toHaveLength(writes);
  await page.locator('[data-element-prop=fill]').fill('#00aa00');
  await expect(redo).toBeDisabled();
  await saveDesign(page);
  const write = state.writes.at(-1);
  expect(write.items[0].name).toBe('Geändertes Bier');
  expect(write.items[0].price_cents).toBe(950);
  expect(write.layout.pages.flatMap((entry) => entry.elements).find((entry) => entry.id === id).fill).toBe('#00aa00');
  await showTab(page, 'Artikel');
  await name.fill(''); await name.dispatchEvent('change');
  await expect(page.getByRole('dialog').last()).toContainText('Artikelnamen');
  expect(state.errors).toEqual([]);
});

test('TC-F19-04: Original-Wochenvorschau mit Seitenleiste und frei ziehbarem Drehgriff', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 1);
  await toDesign(page);
  const surface = page.locator('.an-weekly-surface'), workspace = page.locator('.an-cms-workspace');
  const tools = page.locator('.an-cms-side .an-direct-tools');
  const mobile = await workspace.evaluate((node) => node.classList.contains('an-split-mobile'));
  await openSheet(page);
  await expect(tools).toBeVisible();
  const toolsBox = await tools.boundingBox();
  if (mobile) {
    await expect(surface.locator('canvas')).toBeVisible();
    await workspaceView(workspace, 'picture');
  }
  await expect(surface.locator('canvas')).toBeVisible();
  const stageBox = await surface.locator('.an-stage').boundingBox();
  if (!mobile) expect(toolsBox.x + toolsBox.width).toBeLessThanOrEqual(stageBox.x + 2);
  const turn = await middle(surface.locator('[data-preview-rotate]')), center = await middle(surface.locator('.an-selected'));
  await drag(page, turn, { x: center.x + 80, y: center.y });
  if (mobile) await workspaceView(workspace, 'inputs');
  await saveDesign(page);
  const overrides = Object.values(state.writes.at(-1).layout.cms.plakat_article_overrides)[0];
  const part = (await tools.locator('[data-preview-element]').inputValue()).split(':').pop();
  expect(Math.abs(overrides[part + 'Rot'])).toBeGreaterThan(60);
  expect(state.errors).toEqual([]);
});

test('TC-F95-11: Drehen mit der Maus fuehrt die geoeffneten Eigenschaftsfelder nach', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 1, true);
  await pickElement(page, 'weekly', 'Produktbild');
  await page.locator('#an-selection-host .an-preview-selection [data-preview-properties-for]').click();
  const properties = page.locator('.an-object-inline:not([hidden])');
  await properties.locator('[data-object-tool=more]').click();
  const field = properties.locator('[data-cms-override=imgRot]');
  await expect(field).toBeVisible();
  const before = Number(await field.inputValue());
  const surface = page.locator('.an-weekly-surface');
  const turn = await middle(surface.locator('[data-preview-rotate]')), center = await middle(surface.locator('.an-selected'));
  await drag(page, turn, { x: center.x + 70, y: center.y });
  await expect.poll(async () => Number(await field.inputValue()), { timeout: 5000 }).not.toBe(before);
  const shown = Number(await field.inputValue());
  await page.locator('[data-phone-save]').click();
  await expect.poll(() => state.writes.length).toBeGreaterThan(1);
  const overrides = Object.values(state.writes.at(-1).layout.cms.plakat_article_overrides)[0];
  const rotations = Object.entries(overrides).filter(([key]) => /Rot$/.test(key)).map(([, value]) => value);
  expect(rotations).toContain(shown);
  expect(state.errors).toEqual([]);
});

const SURFACES = [['angebote', '/angebote.html'], ['kiosk', '/kiosk.html'], ['cms', '/cms.html?tab=ang']];
for (const kind of ['weekly', 'drinks']) {
  test('TC-DR-F3-03 TC-F81-04: Angebote verwendet dieselbe kompakte Gestaltung - ' + kind, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page);
    await page.goto(BASE + '/angebote.html');
    await openPreview(page, kind, 1);
    const root = page.locator('#an-root');
    const phone = page.viewportSize().width < 640;
    if (!phone) {
      await expect(root.locator('[data-cms-tab]:not([hidden])')).toHaveText(['Look', 'Vorlagen', 'Elemente', 'Ansicht']);
      await root.locator('[data-cms-tab=design]').click();
      await expect(root.locator('[data-action-fields=look]')).toBeVisible();
      await expect(root.locator('[data-action-fields=elements]')).toBeHidden();
      await root.locator('[data-cms-tab=presets]').click();
      await expect(root.locator('[data-task-panel=presets]')).toBeVisible();
      await root.locator('[data-cms-tab=element]').click();
      await expect(root.locator('[data-action-fields=look]')).toBeHidden();
    } else {
      await root.locator('[data-sheet-cycle]').click();
    }
    await expect(root.locator('#an-select-element')).toBeHidden();
    if (kind === 'drinks') {
      await expect(root.locator('.an-native-tools')).toHaveJSProperty('open', false);
      await expect(root.locator('#an-inspector [data-transform]').first()).toBeHidden();
    }
    const list = root.locator('.an-preview-selection').first();
    await list.evaluate(node => { node.open = true; });
    await openPreviewProperties(list, /^Preis(?: · .*)?$/);
    await expect(root.locator('.an-object-inline')).toBeVisible();
    await expect(root.locator('.an-stage .an-preview-selection,.an-stage .an-preview-properties,.an-stage .an-object-inline')).toHaveCount(0);
    await expect(root.locator('.an-object-inline[data-priced] .an-price-panel')).toBeVisible();
    const overflow = await root.locator('.an-object-grid,.an-task-fields,.an-direct-tools,.an-element-dimensions,.an-action-footer').evaluateAll(nodes =>
      nodes.filter(node => node.checkVisibility() && node.scrollWidth > node.clientWidth + 1)
        .map(node => ({ class: node.className, width: node.clientWidth, content: node.scrollWidth })));
    expect(overflow).toEqual([]);
    await expect(root.locator(phone ? '[data-motiv-save]' : '#an-save')).toBeInViewport({ ratio: .99 });
    await page.screenshot({ path: test.info().outputPath(kind + '-eigenschaften.png') });
    await root.locator('[data-object-inline-close]').click();
    const article = root.locator('#an-cms-article details').first();
    if (!phone && await article.count()) {
      await expect(article).toBeVisible();
      await article.evaluate(node => { node.open = true; });
      await expect(article.locator('[data-cms-article=name]')).toHaveValue(kind === 'weekly' ? 'Original 1' : /.+/);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: test.info().outputPath(kind + '-elemente.png') });
    expect(state.errors).toEqual([]);
  });
}
async function openSurface(page, path) {
  await page.goto(BASE + path);
  if (path.startsWith('/kiosk')) await page.evaluate(() => window.K.switchTab('angebote'));
}

for (const [surface, path] of SURFACES) {
  for (const kind of ['weekly', 'drinks']) {
    test(`TC-F77-01/03: Kalenderwoche vorbelegt, gespeichert und eigener Titel erhalten (${surface}, ${kind})`, { tag: '@layout' }, async ({ page }) => {
      const state = await setup(page);
      await page.clock.setSystemTime(new Date('2026-11-28T12:00:00Z'));
      await openSurface(page, path);
      let dlg = await create(page, kind);
      const title = (kind === 'drinks' ? 'Getränkeangebote' : 'Sonderangebote') + ' KW 49/2026';
      await expect(dlg.locator('[data-meta=valid_from]')).toHaveValue('2026-11-30');
      await expect(dlg.locator('[data-meta=valid_to]')).toHaveValue('2026-12-05');
      await expect(dlg.locator('[data-meta=title]')).toHaveValue(title);
      const titleBox = await dlg.locator('[data-meta=title]').boundingBox();
      expect(titleBox.x).toBeGreaterThanOrEqual(0);
      expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(page.viewportSize().width);
      const row = dlg.locator('.cms-ang-row').first();
      await focusRow(row);
      if (kind === 'drinks') await fillDrink(row, 1);
      else {
        await row.locator('[data-f=produkt]').fill('Wochenartikel');
        await row.locator('[data-f=preis]').fill('1,99');
      }
      await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
      await expect(page.locator('.an-cms-workspace')).toBeVisible();
      expect(state.writes.at(-1).title).toBe(title);
      await page.locator('#an-overview').click();
      await allWeeks(page);
      await page.locator('[data-edit]').click();
      dlg = page.locator('.an-cms-capture');
      await showMeta(dlg);
      await expect(dlg.locator('[data-meta=title]')).toHaveValue(title);
      await dlg.locator('[data-meta=title]').fill('Meine Weihnachtsangebote');
      await dlg.locator('[data-meta=valid_from]').fill('2026-12-07');
      await dlg.locator('[data-meta=valid_to]').fill('2026-12-12');
      await expect(dlg.locator('[data-meta=title]')).toHaveValue('Meine Weihnachtsangebote');
      await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
      await expect(page.locator('.an-cms-workspace')).toBeVisible();
      expect(state.writes.at(-1).title).toBe('Meine Weihnachtsangebote');
      await page.locator('#an-overview').click();
      await allWeeks(page);
      await page.locator('[data-edit]').click();
      await showMeta(dlg);
      await expect(dlg.locator('[data-meta=title]')).toHaveValue('Meine Weihnachtsangebote');
      expect(state.errors).toEqual([]);
    });
  }
}

for (const kind of ['weekly', 'drinks']) {
  test(`TC-F77-02: Kalenderwoche verwendet an Jahresgrenzen das ISO-Wochenjahr (${kind})`, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page);
    for (const [today, from, week] of [
      ['2020-12-27', '2020-12-28', '53/2020'],
      ['2020-12-31', '2021-01-04', '1/2021'],
      ['2024-12-29', '2024-12-30', '1/2025']
    ]) {
      await page.clock.setSystemTime(new Date(today + 'T12:00:00Z'));
      await page.goto(BASE + '/angebote.html');
      const dlg = await create(page, kind);
      await expect(dlg.locator('[data-meta=valid_from]')).toHaveValue(from);
      await expect(dlg.locator('[data-meta=title]')).toHaveValue(
        (kind === 'drinks' ? 'Getränkeangebote' : 'Sonderangebote') + ' KW ' + week);
    }
    expect(state.writes).toHaveLength(0);
    expect(state.errors).toEqual([]);
  });
}

for (const [surface, path] of SURFACES) {
  test(`TC-F45-01/02: alle Aktionsvorschauen rechts und ohne Schreibvorgang (${surface})`, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page);
    await openSurface(page, path);
    for (const kind of ['weekly', 'drinks']) {
      await openPreview(page, kind, 2);
      await toDesign(page);
      const modal = page.locator('.an-cms-preview-modal'), workspace = page.locator('.an-cms-workspace');
      const mobile = await workspace.evaluate((node) => node.classList.contains('an-split-mobile'));
      const writes = state.writes.length;
        if (mobile) await openSheet(page);
      for (const target of ['card', 'single', 'sheet', 'scale']) {
        await setTarget(page, target);
        await showTab(page, 'Element');
        const stage = page.locator('.an-task-picture .an-stage:visible');
        const tools = page.locator('.an-task-tools');
        await modal.evaluate((node) => { node.scrollTop = 0; });
        // F70 Motiv zuerst: mobil ist das Motiv voll sichtbar und die Werkzeuge liegen als Blatt darüber.
        if (mobile) {
          await workspaceView(workspace, 'split');
          await expect(stage, 'Motiv ' + kind + ' ' + target).toBeVisible();
          await openSheet(page);
          await expect(tools).toBeVisible();
        }
        const fields = await tools.boundingBox();
        const working = await page.locator('.an-task-fields').boundingBox();
        if (!mobile) expect(working.height).toBeGreaterThanOrEqual(fields.height * .5);
        if (mobile) await workspaceView(workspace, 'picture');
        await expect(stage.locator('canvas')).toBeVisible();
        const picture = await stage.boundingBox(), dialog = await modal.boundingBox();
        await expect(page.locator('.an-task-picture').locator(':is(input,select,.an-direct-tools,.an-actions,h2,.an-note):visible')).toHaveCount(0);
        const contentWidths = await page.locator('#an-root').evaluate(el => ({
          outer: el.querySelector('.an-layout').getBoundingClientRect().width,
          inner: el.querySelector('#an-preview').getBoundingClientRect().width
        }));
        expect(contentWidths.inner).toBeGreaterThan(contentWidths.outer * .95);
        if (mobile) {
          await expect(tools).toBeHidden();
          await workspaceView(workspace, 'inputs');
        }
        const split = page.getByRole('separator');
        if (await split.isVisible()) {
          // Ende gibt den Eingaben maximal Platz, Pos1 genau die Hälfte; die Vorschau bleibt nutzbar.
          await split.focus(); await split.press('End');
          let right = await page.locator('.an-task-picture').boundingBox(), left = await tools.boundingBox();
          expect(left.width).toBeGreaterThan(right.width);
          expect(right.width).toBeGreaterThanOrEqual(240);
          await split.press('Home');
          right = await page.locator('.an-task-picture').boundingBox(); left = await tools.boundingBox();
          expect(left.width).toBeGreaterThanOrEqual(right.width - 1);
          await split.press('ArrowRight');
        }
        if (!mobile) {
          expect(fields.x + fields.width).toBeLessThanOrEqual(picture.x + 2);
          const styles = page.locator('.an-cms-style-options');
          if (await styles.isVisible()) {
            const box = await styles.boundingBox();
            expect(box.x + box.width).toBeLessThanOrEqual(picture.x + 2);
          }
        }
        await expect(page.locator('[data-action-target] option')).toHaveCount(5);
        if (await page.locator('#an-root').evaluate(node => node.classList.contains('an-phone-design'))) {
          await expect(page.locator('[data-action-target]')).toBeHidden();
        } else await expect(page.locator('[data-action-target]')).toBeVisible();
        expect(await modal.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
        expect(state.writes).toHaveLength(writes);
      }
      await setTarget(page, 'sheet');
      await page.screenshot({ path: test.info().outputPath('aktionsvorschau-rechts-' + kind + '.png') });
      await page.locator('#an-overview').click();
      await expect(modal).toHaveCount(0);
    }
    expect(state.errors).toEqual([]);
  });
}

for (const [surface, path] of SURFACES) {
  test(`TC-F26-01/F27-01: Original-Wochenvorschau hat überall dieselben Werkzeuge (${surface})`, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page);
    await openSurface(page, path);
    await openPreview(page, 'weekly', 1, true);
    const surfaceBox = page.locator('.an-cms-side'), workspace = page.locator('.an-cms-workspace'), canvas = page.locator('.an-weekly-surface canvas');
    const mobile = await workspace.evaluate((node) => node.classList.contains('an-split-mobile'));
    if (mobile) { await expect(canvas).toBeVisible(); await workspaceView(workspace, 'picture'); }
    await expect(canvas).toBeVisible();
    if (mobile) await workspaceView(workspace, 'inputs');
    const select = surfaceBox.locator('[data-preview-element]');
    const part = async (suffix) => select.locator('option[value$=":' + suffix + '"]');
    // kompakt: keine Streckung zwischen den Werkzeugblöcken desselben Reiters
    const stacked = (await page.locator('.an-cms-preview-modal').boundingBox()).width < 1000;
    if (!stacked) {
      for (const [tab, selectors] of [['Element', ['.an-direct-tools', '.an-extras']], ['Artikel', ['#an-cms-article', '#an-inspector > details']]]) {
        await showTab(page, tab);
        const boxes = [];
        for (const selector of selectors) {
          const block = page.locator('.an-cms-preview-modal ' + selector).first();
          if (await block.isVisible()) boxes.push(await block.boundingBox());
        }
        expect(boxes.length, tab).toBeGreaterThan(0);
        for (let i = 1; i < boxes.length; i++) expect(boxes[i].y - (boxes[i - 1].y + boxes[i - 1].height), tab).toBeLessThanOrEqual(60);
      }
      await showTab(page, 'Element');
    }
    // Pfeile, Drehung
    await surfaceBox.locator('[data-preview-nudge="2,0"]').click();
    await surfaceBox.locator('[data-x-rot]').fill('40');
    await expect(surfaceBox.locator('[data-x-rot-out]')).toHaveText('40°');
    // Ghost, Duplikat, Kopien
    await surfaceBox.getByRole('button', { name: 'Ghost', exact: true }).click();
    await expect(surfaceBox.getByRole('button', { name: 'Ghost', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(await part('ghost')).toHaveCount(1);
    await surfaceBox.getByRole('button', { name: 'Duplikat', exact: true }).click();
    await expect(await part('dup')).toHaveCount(1);
    await surfaceBox.getByRole('button', { name: '+ Ghost', exact: true }).click();
    await expect(surfaceBox.locator('.an-chip')).toHaveCount(1);
    await expect(await part('copy-0')).toHaveCount(1);
    await surfaceBox.getByRole('button', { name: 'Kopie 1 löschen', exact: true }).click();
    await expect(surfaceBox.locator('.an-chip')).toHaveCount(0);
    await surfaceBox.locator('[data-x-prop=ghostAlpha]').fill('60');
    // Eigenes Bild
    await surfaceBox.locator('[data-x-image]').setInputFiles({ name: 'eigen.png', mimeType: 'image/png', buffer: Buffer.from(PHOTO.split(',')[1], 'base64') });
    await expect(await part('customImg')).toHaveCount(1, { timeout: 15000 });
    await saveDesign(page);
    const saved = Object.values(state.writes.at(-1).layout.cms.plakat_article_overrides)[0];
    expect(saved).toMatchObject({ ghostMode: 'on', dupOn: true, imgRot: 40 });
    expect(saved.imgDx).toBeGreaterThan(0);
    expect(saved.ghostAlpha).toBeCloseTo(.6);
    expect(saved.customImg).toMatch(/^data:image\/png;base64,/);
    // Alles zurücksetzen
    if (mobile) await openSheet(page);
    await surfaceBox.getByRole('button', { name: 'Alles zurücksetzen', exact: true }).click();
    await page.getByRole('dialog').last().getByRole('button', { name: 'Zurücksetzen', exact: true }).click();
    await expect(surfaceBox.getByRole('button', { name: 'Ghost', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await expect(await part('customImg')).toHaveCount(0);
    expect(state.errors).toEqual([]);
  });

  test(`TC-F27-02: Freie Gestaltung bietet überall Ghost, Duplizieren, Eigenes Bild und Drehung (${surface})`, async ({ page }) => {
    const state = await setup(page);
    await openSurface(page, path);
    await openPreview(page, 'drinks', 2);
    const tools = page.locator('#an-inspector');
    const count = async () => (await page.locator('#an-select-element option').count());
    const before = await count();
    await expect(tools.getByRole('button', { name: '+ Eigenes Bild', exact: true })).toBeVisible();
    await tools.getByRole('button', { name: 'Ghost', exact: true }).click();
    await expect.poll(count).toBe(before + 1);
    await tools.getByRole('button', { name: 'Duplizieren', exact: true }).click();
    await expect.poll(count).toBe(before + 2);
    await tools.locator('[data-element-prop=rotation][type=range]').fill('30');
    await saveDesign(page);
    const elements = state.writes.at(-1).layout.pages.flatMap((entry) => entry.elements);
    expect(elements.some((e) => e.opacity === .35)).toBe(true);
    expect(elements.some((e) => e.rotation === 30)).toBe(true);
    expect(state.errors).toEqual([]);
  });
}

test('TC-F23-01..03: Stil gilt je Ausgabeziel; freie Positionen werden erst nach Bestätigung ersetzt', async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2);
  const chosen = () => page.locator('input[data-style=template]:checked').first().inputValue();
  const pick = async (id) => {
    await showTab(page, 'Vorlage');
    await page.locator('label.an-family', { has: page.locator('input[data-style=family][value=' + id + ']') }).click();
  };
  const original = await chosen();
  await setTarget(page, 'card');
  await pick('half');
  await expect.poll(chosen).toBe('half-red');
  await expect(page.getByRole('dialog', { name: 'Gestaltung ersetzen?' })).toHaveCount(0);
  await expect(page.locator('[data-style=density]').first()).toBeHidden();
  await setTarget(page, 'single');
  await expect.poll(chosen).toBe(original);
  await setTarget(page, 'card');
  await expect.poll(chosen).toBe('half-red');
  await saveDesign(page);
  let layout = state.writes.at(-1).layout;
  expect(layout.target_styles.card.template).toBe('half-red');
  expect(layout.target_styles.single).toBeUndefined();
  expect(layout.template).toBe(original);
  expect(layout.targets.card.every((entry) => entry.background === layout.target_styles.card.background)).toBe(true);
  // freie Position → Rückfrage
  await showTab(page, 'Element');
  await page.locator('#an-select-element').selectOption({ index: 1 });
  await page.locator('[data-element-prop=x]').fill('77');
  await page.locator('[data-element-prop=x]').dispatchEvent('change');
  await pick('tag');
  const dialog = page.getByRole('dialog').last();
  await expect(dialog).toContainText('Gestaltung ersetzen?');
  await dialog.getByRole('button', { name: 'Abbrechen', exact: true }).click();
  await expect.poll(chosen).toBe('half-red');
  await pick('tag');
  await page.getByRole('dialog').last().getByRole('button', { name: 'Stil anwenden', exact: true }).click();
  await expect.poll(chosen).toBe('tag-red');
  await saveDesign(page);
  layout = state.writes.at(-1).layout;
  expect(layout.target_styles.card.template).toBe('tag-red');
  expect(state.errors).toEqual([]);
});
test('TC-F24-01: Buttons und Felder sind klar erkennbar (Kontrast)', async ({ page }) => {
  await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2);
  await showTab(page, 'Artikel');
  const result = await page.evaluate(() => {
    const parse = (value) => value.match(/[\d.]+/g).slice(0, 4).map(Number);
    const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
    const out = [];
    const check = (label, element, around) => {
      const style = getComputedStyle(element);
      out.push({ label, border: ratio(parse(style.borderTopColor), around), text: ratio(parse(style.color), parse(style.backgroundColor)) });
    };
    const dialog = document.querySelector('.an-cms-preview-modal');
    const white = [255, 255, 255];
    check('Standard', dialog.querySelector('[data-cms-download]'), white);
    check('Standard klein', dialog.querySelector('.an-cms-side [data-element-action=copy]'), white);
    check('Feld', dialog.querySelector('.an-cms-side input[data-cms-article=name]'), white);
    const primary = dialog.querySelector('#an-save');
    out.push({ label: 'Primär', border: 4, text: ratio(parse(getComputedStyle(primary).color), parse(getComputedStyle(primary).backgroundColor)) });
    return out;
  });
  for (const entry of result) {
    expect(entry.border, entry.label).toBeGreaterThanOrEqual(3);
    expect(entry.text, entry.label).toBeGreaterThanOrEqual(4.5);
  }
});

for (const kind of ['weekly', 'drinks']) {
  test(`TC-F31-01: Gestaltung liegt neben der Vorschau bzw. hinter Reitern (${kind})`, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page);
    await page.goto(BASE + '/angebote.html');
    await openPreview(page, kind, 2);
    const modal = page.locator('.an-cms-preview-modal'), panel = page.locator('.an-cms-style-options');
    const stage = page.locator(kind === 'weekly' ? '.an-weekly-surface .an-stage' : '#an-stage');
    const dialog = await modal.boundingBox(), view = page.viewportSize();
    await expect(page.locator('details.an-cms-style-options')).toHaveCount(0);
    const inView = async (locator) => {
      // Am Telefon liegen die Bereiche in einer scrollbaren Spalte; erreichbar heißt hier: per Scrollen in der Spalte sichtbar.
      await locator.scrollIntoViewIfNeeded();
      const b = await locator.boundingBox();
      expect(b.y).toBeGreaterThanOrEqual(-1);
      expect(b.y + b.height).toBeLessThanOrEqual(view.height + 1);
    };
    const workspace = page.locator('.an-cms-workspace');
    const mobile = await workspace.evaluate((node) => node.classList.contains('an-split-mobile'));
    const stageInView = async () => {
      if (mobile) await workspaceView(workspace, 'picture');
      await inView(stage);
      if (mobile) await workspaceView(workspace, 'inputs');
    };
    // Die Gestaltungsbereiche stehen auf Tablet und Desktop hinter Reitern; am Telefon (F73) gibt es Kurzwahl-Chips im Blattkopf.
    const phone = await page.locator('.an-motiv-sheet-head').isVisible().catch(() => false);
    if (phone) {
      await expect(page.locator('.an-cms-tabbar')).toBeHidden();
      const markerChip = page.locator('.an-sheet-chips [data-sheet-chip=marker]');
      if (kind === 'weekly') await expect(markerChip).toBeVisible(); else await expect(markerChip).toBeHidden();
    } else {
      await expect(page.locator('[data-action-area=output]')).toBeVisible();
      await expect(page.locator('.an-cms-tabbar button')).toHaveCount(kind === 'weekly' ? 6 : 5);
    }
    await openSheet(page);
    // Am Telefon sind die Bereiche Gruppen im selben Blatt; nur Reiter blenden Vorlage aus.
    if (!phone) await expect(panel).toBeHidden();
    await showTab(page, 'Vorlage');
    await expect(panel).toBeVisible();
    if (!mobile) {
      const s = await stage.boundingBox(), p = await panel.boundingBox();
      expect(p.x + p.width).toBeLessThanOrEqual(s.x + 2);
      if (dialog.width >= 1000) expect(await page.locator('.an-cms-canvas').evaluate((node) => node.clientWidth)).toBeGreaterThanOrEqual(dialog.width * .35);
    }
    await stageInView();
    await inView(panel.locator('.an-style-families:visible legend'));
    if (kind === 'weekly') {
      await expect(panel.locator('.an-style-families:visible legend')).toBeVisible();
      await expect(page.locator('[data-cms-config=plakatTemplate]')).toHaveCount(1);
      await expect(page.locator('[data-cms-config=savingsMarkerType]')).toBeHidden();
      await showTab(page, 'Marker');
      await expect(page.locator('[data-cms-config=savingsMarkerType]')).toBeVisible();
      await expect(page.locator('[data-cms-config=plakatTemplate]')).toBeHidden();
      await inView(page.locator('[data-cms-config=savingsMarkerType]'));
      await stageInView();
    }
    await showTab(page, 'Element');
    if (!phone) await expect(panel).toBeHidden();
    expect(await modal.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    expect(state.errors).toEqual([]);
  });
}

test('TC-F31-02: Weekly-Ziele behalten alle Werkzeuge; Farbänderung wirkt sofort in der Vorschau', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 2);
  const surface = page.locator('.an-weekly-surface'), side = page.locator('.an-cms-side'), workspace = page.locator('.an-cms-workspace');
  const mobile = await workspace.evaluate((node) => node.classList.contains('an-split-mobile'));
  await openSheet(page);
  for (const target of ['card', 'single', 'sheet', 'scale']) {
    await setTarget(page, target);
    await showTab(page, 'Element');
    // F47: Die Waage hat ein eigenes Zielrenderer-Layout und damit die nativen Gestaltungswerkzeuge statt der Originalwochenvorschau.
    const native = target === 'scale', canvas = native ? page.locator('#an-stage canvas') : surface.locator('canvas');
    if (mobile) await workspaceView(workspace, 'picture');
    await expect(canvas).toBeVisible();
    if (mobile) await workspaceView(workspace, 'inputs');
    if (native) {
      for (const name of ['+ Eigenes Bild', 'Ghost', 'Duplizieren']) await expect(side.getByRole('button', { name, exact: true })).toBeVisible();
      await expect(side.locator('[data-element-prop=rotation][type=range]')).toBeVisible();
      continue;
    }
    // Der Namensblock bringt eigene Textfelder statt Ghost/Duplikat; die Bildwerkzeuge gehören zu den übrigen Elementen.
    const choice = side.locator('[data-preview-element] option:not([value=""])').filter({ hasNotText: /^Bezeichnung/ }).first();
    await side.locator('[data-preview-element]').selectOption(await choice.getAttribute('value'));
    for (const name of ['Ghost', 'Duplikat', '+ Ghost', '+ Duplikat', 'Element zurücksetzen', 'Alles zurücksetzen']) {
      await expect(side.getByRole('button', { name, exact: true })).toBeVisible();
    }
    await expect(side.locator('[data-x-image]')).toBeAttached();
    await expect(side.locator('[data-x-rot]')).toBeVisible();
  }
  await setTarget(page, 'sheet');
  const canvas = surface.locator('canvas'), before = await canvas.evaluate((c) => c.toDataURL());
  await showTab(page, 'Vorlage');
  const color = page.locator('[data-cms-config=plakat_decoBgColor]');
  await color.fill('#336699'); await color.dispatchEvent('change');
  await expect.poll(async () => (await surface.locator('canvas').evaluate((c) => c.toDataURL())) !== before).toBe(true);
  await saveDesign(page);
  expect(state.writes.at(-1).layout.cms.config.plakat_decoBgColor).toBe('#336699');
  expect(state.errors).toEqual([]);
});

test('TC-F31-02: Getränke-Ziele behalten alle Werkzeuge; Stiländerung wirkt je Ziel', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2);
  const tools = page.locator('#an-inspector');
  await openSheet(page);
  for (const target of ['card', 'single', 'sheet', 'scale']) {
    await setTarget(page, target);
    await showTab(page, 'Element');
    for (const name of ['+ Eigenes Bild', 'Ghost', 'Duplizieren']) await expect(tools.getByRole('button', { name, exact: true })).toBeVisible();
    await expect(tools.locator('[data-element-prop=rotation][type=range]')).toBeVisible();
  }
  await setTarget(page, 'card');
  await showTab(page, 'Vorlage');
  const color = page.locator('input[data-style=background]');
  await color.fill('#336699'); await color.dispatchEvent('change');
  await saveDesign(page);
  expect(state.writes.at(-1).layout.target_styles.card.background).toBe('#336699');
  expect(state.errors).toEqual([]);
});

for (const kind of ['drinks', 'weekly']) {
  test(`TC-F58-01: vollständiger Roundtrip aus Erfassung, Bild, Gestaltung, Neuöffnung und Ausgabe (${kind})`, async ({ page }) => {
    const state = await setup(page);
    await page.goto(BASE + '/angebote.html');
    await openPreview(page, kind, 2, true);
    expect(state.writes).toHaveLength(1);
    await setTarget(page, 'sheet');
    await showTab(page, 'Vorlage');
    const color = kind === 'drinks' ? page.locator('input[data-style=background]') : page.locator('[data-cms-config=plakat_decoBgColor]');
    await color.fill('#336699'); await color.dispatchEvent('change');
    await saveDesign(page);
    expect(state.writes).toHaveLength(2);
    const saved = state.writes[1];
    if (kind === 'drinks') expect(saved.layout.background).toBe('#336699'); else expect(saved.layout.cms.config.plakat_decoBgColor).toBe('#336699');
    expect(saved.items).toHaveLength(2);
    expect(saved.items[0].image_id).toMatch(/^cms:/);
    expect(saved.layout.image_refs[saved.items[0].id]).toBe(saved.items[0].image_id);
    const fs = require('node:fs/promises');
    async function output() {
      await showTab(page, 'Ausgabe');
      const download = page.waitForEvent('download');
      await page.locator('[data-cms-download]').click();
      return fs.readFile(await (await download).path());
    }
    const before = await output();
    const pngSize = (buffer) => buffer.subarray(16, 24).toString('hex');
    expect(before.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    await page.locator('#an-overview').click();
    await page.goto(BASE + '/angebote.html');
    await allWeeks(page);
    await page.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true }).click();
    await expect(page.locator('#an-stage-info')).not.toHaveClass(/an-error/);
    const after = await output();
    // Der Originalwochenrenderer streut Dekoration zufällig; dort gilt gleiche Ausgabegröße, bei Getränken Byte-Gleichheit.
    if (kind === 'drinks') expect(after.equals(before)).toBe(true);
    else expect(pngSize(after)).toBe(pngSize(before));
    await page.locator('#an-overview').click();
    await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
    const edit = page.getByRole('dialog', { name: kind === 'drinks' ? 'Getränkeaktion erfassen' : 'Sonderaktion erfassen', exact: true });
    await expect(edit.locator('[data-f=produkt]').first()).toHaveValue(saved.items[0].name);
    await expect(edit.locator('.cms-ang-row').first().locator('.an-has-image')).toHaveCount(1);
    await edit.getByRole('button', { name: 'Abbrechen', exact: true }).first().click();
    expect(state.writes).toHaveLength(2);
    expect(state.errors).toEqual([]);
  });
}

const seededAction = (id, title, from, to) => ({
  aktion_id: id, title, kind: 'drinks', valid_from: from, valid_to: to, layout: null,
  items: [{ id: id + '-item', name: 'Seed ' + title, description: '', price_cents: 1249, old_price_cents: 1499, barcode: '', werbebild_id: '', image_id: '',
    units: 20, volume_ml: 500, packaging: 'Mehrweg', deposit_cents: 310, deposit_free: false, article_number: '' }]
});

test('TC-F55-01: wahrheitsgemäße Zustände, Schutz vor Verlust und kein doppeltes Anlegen nach unlesbarem Speichern', async ({ page }) => {
  const state = await setup(page);
  [['AKT-PLAN', 'Geplant', '2026-12-01', '2026-12-07'], ['AKT-AKTIV', 'Aktiv', '2026-11-16', '2026-11-21'], ['AKT-ALT', 'Abgelaufen', '2026-11-01', '2026-11-07']]
    .forEach((entry) => state.actions.set(entry[0], seededAction(...entry)));
  await page.goto(BASE + '/angebote.html');
  await allWeeks(page);
  for (const label of ['Geplant', 'Aktiv', 'Abgelaufen']) {
    await expect(page.locator('.an-action-list .an-state-chip').filter({ hasText: label })).toHaveCount(1);
  }
  const dlg = await create(page, 'drinks');
  const status = dlg.locator('[data-capture-status]');
  const prevented = () => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  expect(await prevented()).toBe(false);
  await fillDrink(dlg.locator('.cms-ang-row').first(), 1);
  await expect(status).toContainText('Ungespeicherte Änderungen');
  expect(await prevented()).toBe(true);
  state.failReads = true;
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByRole('dialog').last()).toContainText('konnte aber nicht geladen werden');
  await page.getByRole('button', { name: 'Schließen', exact: true }).last().click();
  await expect(dlg).toBeVisible();
  await expect(status).toContainText('Speichern nicht abgeschlossen');
  expect(state.actions.size).toBe(4);
  state.failReads = false;
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.locator('.an-cms-workspace')).toBeVisible();
  expect(state.actions.size).toBe(4);
  const written = state.writes.filter((body) => body.title === 'Getränkeangebote');
  expect(written).toHaveLength(2);
  expect(new Set(written.map((body) => body.aktion_id)).size).toBe(1);
  expect(written[1].original_ids).toHaveLength(1);
  await page.locator('#an-overview').click();
  expect(await prevented()).toBe(false);
  expect(state.errors).toEqual([]);
});

test('TC-F55-02: zwei Bearbeitungen desselben Inhalts überschreiben sich nicht', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  state.actions.set('AKT-ZWEI', seededAction('AKT-ZWEI', 'Gemeinsame Aktion', '2026-11-16', '2026-11-21'));
  await page.goto(BASE + '/angebote.html');
  await allWeeks(page);
  await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Getränkeaktion erfassen', exact: true });
  await showMeta(dlg);
  await dlg.locator('[data-meta=title]').fill('Meine Fassung');
  state.actions.set('AKT-ZWEI', { ...state.actions.get('AKT-ZWEI'), title: 'Fassung des anderen Clients' });
  state.revisions.set('AKT-ZWEI', 2);
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByRole('dialog').last()).toContainText('Es wurde nichts überschrieben');
  await page.getByRole('button', { name: 'Schließen', exact: true }).last().click();
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('[data-meta=title]')).toHaveValue('Meine Fassung');
  expect(state.actions.get('AKT-ZWEI').title).toBe('Fassung des anderen Clients');
  /* Mobil steckt der Knopf hinter „Weitere Aktionen". */
  const mehr = dlg.locator('.an-capture-more');
  if (!(await dlg.getByRole('button', { name: 'Gespeicherten Stand laden', exact: true }).isVisible())) {
    await mehr.locator('summary').click();
    await expect(mehr).toHaveAttribute('open', '');
  }
  await dlg.getByRole('button', { name: 'Gespeicherten Stand laden', exact: true }).click();
  await page.getByRole('button', { name: 'Stand neu laden', exact: true }).click();
  /* Das Nachladen baut die Erfassung neu auf: der alte Dialog verschwindet,
     der neue wird geöffnet - auf den offenen, frisch geladenen warten. */
  const fresh = page.locator('dialog.an-cms-capture[open][aria-label="Getränkeaktion erfassen"]');
  await expect(fresh.locator('[data-meta=title]')).toHaveValue('Fassung des anderen Clients');
  await showMeta(fresh);
  await expect(fresh.locator('[data-meta=title]')).toHaveValue('Fassung des anderen Clients');
  await fresh.locator('[data-meta=title]').fill('Zusammengeführt');
  await fresh.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.locator('.an-cms-workspace')).toBeVisible();
  expect(state.actions.get('AKT-ZWEI').title).toBe('Zusammengeführt');
  await page.locator('#an-overview').click();
  await allWeeks(page);
  state.revisions.set('AKT-ZWEI', 9);
  await page.getByRole('button', { name: 'Aktion löschen', exact: true }).click();
  await page.getByRole('button', { name: 'Aktion löschen', exact: true }).last().click();
  await expect(page.getByRole('dialog').last()).toContainText('nicht gelöscht');
  expect(state.actions.has('AKT-ZWEI')).toBe(true);
  expect(state.errors).toEqual([]);
});

test('TC-F62-01: Bereichswechsel erhält ungespeicherte Artikel, Bilder und Gestaltungshistorie', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  const dlg = await create(page, 'drinks'), row = dlg.locator('.cms-ang-row').first();
  await fillDrink(row, 1);
  await row.getByRole('button', { name: 'Produktbild bearbeiten', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await row.locator('[data-offer-action=uploadBildSP]').click();
  await (await chooser).setFiles({ name: 'artikel.png', mimeType: 'image/png', buffer: Buffer.from(PHOTO.split(',')[1], 'base64') });
  await row.evaluate(el => { window.__captureRow = el; });
  await expect(dlg.locator('[data-action-area=design]')).toBeDisabled();
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  const workspace = page.getByRole('dialog', { name: 'Vorschau', exact: true });
  await expect(workspace).toBeVisible();
  if (page.viewportSize().width < 600) await workspaceView(workspace, 'picture');
  await expect(workspace.locator('#an-stage-canvas')).toBeVisible();
  if (page.viewportSize().width < 600) await workspaceView(workspace, 'inputs');
  expect(state.writes).toHaveLength(1); expect(state.images).toBe(1);
  await openSheet(page);
  await showTab(page, 'Vorlage');
  const color = page.locator('input[data-style=background]');
  await color.fill('#336699');
  await selectArea(workspace, 'articles');
  await expect(workspace).toHaveCount(0);
  await expect(row.locator('[data-f=produkt]')).toHaveValue('Getränk 1');
  expect(await row.evaluate(el => el === window.__captureRow)).toBe(true);
  await row.locator('[data-f=produkt]').fill('Korrigierter Artikel');
  await selectArea(dlg, 'output');
  await expect(workspace.locator('[data-cms-download]')).toBeVisible();
  expect(state.writes).toHaveLength(1); expect(state.images).toBe(1);
  await openSheet(page);
  await showTab(page, 'Vorlage');
  await expect(page.locator('input[data-style=background]')).toHaveValue('#336699');
  const undo = historyButton(page, 'undo');
  await expect(undo).toBeEnabled(); await undo.click();
  await expect(page.locator('input[data-style=background]')).not.toHaveValue('#336699');
  await historyButton(page, 'redo').click();
  await selectArea(workspace, 'articles');
  await expect(row.locator('[data-f=produkt]')).toHaveValue('Korrigierter Artikel');
  await selectArea(dlg, 'design');
  /* Am Telefon liegt Speichern in der Hauptleiste, sonst im Fuss der Werkzeugspalte. */
  const phoneSave = workspace.locator('[data-motiv-save]');
  await ((await phoneSave.isVisible()) ? phoneSave : workspace.locator('#an-save')).click();
  await expect.poll(() => state.writes.length).toBe(2);
  expect(state.images).toBe(1);
  expect(state.writes[1].items[0].name).toBe('Korrigierter Artikel');
  expect(state.writes[1].items[0].image_id).not.toContain('pending-');
  expect(state.writes[1].layout.background).toBe('#336699');
  expect(state.errors).toEqual([]);
});

test('TC-F62-02: Speicherkonflikt nach Bildupload erhält Bild, Artikel und gemeinsame Gestaltung', async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  const dlg = await create(page, 'drinks'), row = dlg.locator('.cms-ang-row').first();
  await fillDrink(row, 1);
  await row.getByRole('button', { name: 'Produktbild bearbeiten', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await row.locator('[data-offer-action=uploadBildSP]').click();
  await (await chooser).setFiles({ name: 'konflikt.png', mimeType: 'image/png', buffer: Buffer.from(PHOTO.split(',')[1], 'base64') });
  await expect(dlg.locator('[data-action-area=design]')).toBeDisabled();
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  const workspace = page.getByRole('dialog', { name: 'Vorschau', exact: true });
  await expect(workspace).toBeVisible();
  await showTab(page, 'Vorlage');
  await page.locator('input[data-style=background]').fill('#336699');
  state.failSave = true;
  const phoneSave = workspace.locator('[data-motiv-save]');
  await ((await phoneSave.isVisible().catch(() => false)) ? phoneSave : workspace.locator('#an-save')).click();
  await expect(page.getByRole('dialog').last()).toContainText('zwischenzeitlich geändert');
  await page.getByRole('button', { name: 'Schließen', exact: true }).last().click();
  await selectArea(workspace, 'articles');
  await expect(row.locator('[data-f=produkt]')).toHaveValue('Getränk 1');
  await expect(row.locator('.cms-bild-preview')).toBeVisible();
  expect(state.images).toBe(1); expect(state.actions.size).toBe(1);
  state.failSave = false;
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(workspace).toBeVisible();
  expect(state.images).toBe(1);
  expect(state.writes).toHaveLength(3);
  expect(state.writes[2].items[0].image_id).not.toContain('pending-');
  expect(state.writes[2].items[0].werbebild_id).toBe('11111111-1111-4111-8111-111111111111');
  expect(state.writes[2].items[0].name).toBe('Getränk 1');
  expect(state.errors).toEqual([]);
});

test('TC-F63-01: kompakte Handyliste, Einzelartikel und Größenwechsel behalten dieselben Zeilen', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  const dlg = await create(page, 'drinks');
  for (let index = 0; index < 3; index++) await fillDrink(dlg.locator('.cms-ang-row').nth(index), index + 1);
  await page.setViewportSize({ width: 375, height: 667 });
  await dlg.locator('[data-capture-back]').click();
  const first = dlg.locator('[data-capture-item]').first();
  await expect(first).toContainText('Getränk 1');
  const geometry = await dlg.evaluate(el => ({
    header: el.querySelector('.an-dialog-top').getBoundingClientRect().height,
    body: el.querySelector('.an-capture-body').getBoundingClientRect().height,
    first: el.querySelector('[data-capture-item]').getBoundingClientRect().top,
    overflow: el.scrollWidth > el.clientWidth
  }));
  expect(geometry.header).toBe(56); expect(geometry.body).toBeGreaterThanOrEqual(450);
  expect(geometry.first).toBeLessThanOrEqual(220); expect(geometry.overflow).toBe(false);
  for (const [width, height] of [[320, 568], [360, 640], [375, 667], [390, 844]]) {
    await page.setViewportSize({ width, height });
    const list = await dlg.evaluate(el => {
      const body = el.querySelector('.an-capture-body').getBoundingClientRect();
      return { header: el.querySelector('.an-dialog-top').getBoundingClientRect().height, height: body.height,
        cards: [...el.querySelectorAll('[data-capture-item]')].slice(0, 3).map(node => {
          const box = node.getBoundingClientRect(); return { top: box.top, bottom: box.bottom, visible: box.top >= body.top && box.bottom <= body.bottom };
        }) };
    });
    expect(list.header).toBe(56); expect(list.height).toBeGreaterThanOrEqual(height * .65);
    expect(list.cards[0].top).toBeLessThanOrEqual(220); expect(list.cards.every(card => card.visible)).toBe(true);
    await page.screenshot({ path: test.info().outputPath('artikelliste-' + width + '.png') });
  }
  await first.click();
  await dlg.locator('.cms-ang-row').first().evaluate(el => { window.__mobileRow = el; });
  await dlg.locator('[data-capture-next]').click();
  await expect(dlg.locator('[data-capture-count]')).toHaveText('2 / 6');
  await dlg.locator('[data-capture-prev]').click();
  await expect(dlg.locator('[data-f=produkt]').first()).toHaveValue('Getränk 1');
  expect(await dlg.locator('.cms-ang-row').first().evaluate(el => el === window.__mobileRow)).toBe(true);
  await page.setViewportSize({ width: 686, height: 1095 });
  await expect(dlg.locator('.cms-ang-row:visible')).toHaveCount(6);
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(dlg.locator('.cms-ang-row:visible')).toHaveCount(1);
  expect(state.writes).toHaveLength(0); expect(state.errors).toEqual([]);
});

test('TC-F63-02: alle zehn Getränkefelder passen in den mobilen Einzelarbeitsraum', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  const dlg = await create(page, 'drinks'), row = dlg.locator('.cms-ang-row').first();
  await fillDrink(row, 1);
  for (const [width, height] of [[360, 640], [375, 667], [390, 844], [320, 568], [686, 432]]) {
    await page.setViewportSize({ width, height });
    await expect(dlg).toHaveClass(/an-capture-phone/);
    if (await dlg.locator('[data-meta-toggle]').getAttribute('aria-expanded') === 'true') await dlg.locator('[data-meta-toggle]').click();
    await expect(dlg.locator('[data-meta-toggle]')).toHaveAttribute('aria-expanded', 'false');
    await focusRow(row);
    const bounds = await row.evaluate(el => {
      const body = el.closest('.an-capture-body').getBoundingClientRect();
      return [...el.querySelectorAll('input[data-f]:not([type=hidden]),select[data-f]')].map(field => {
        const box = field.getBoundingClientRect(); return { height: box.height, left: box.left, right: box.right, bottom: box.bottom, bodyBottom: body.bottom };
      });
    });
    expect(bounds).toHaveLength(10);
    expect(bounds.every(box => box.height >= 44 && box.left >= 0 && box.right <= width)).toBe(true);
    const remove = await row.locator('.cms-ang-row-close').boundingBox();
    expect(remove.width).toBeGreaterThanOrEqual(44); expect(remove.height).toBeGreaterThanOrEqual(44);
    await row.locator('[data-f=deposit_cents]').scrollIntoViewIfNeeded();
    const last = await row.locator('[data-f=deposit_cents]').boundingBox(), scrollBody = await dlg.locator('.an-capture-body').boundingBox();
    expect(last.y + last.height).toBeLessThanOrEqual(scrollBody.y + scrollBody.height + 1);
    await page.screenshot({ path: test.info().outputPath('einzelartikel-' + width + 'x' + height + '.png') });
  }
  await expect(row.locator('[data-f=produkt]')).toHaveValue('Getränk 1');
  expect(state.writes).toHaveLength(0); expect(state.errors).toEqual([]);
});

test('TC-F57-01: Duplizieren öffnet eine ungespeicherte Kopie mit neuen Kennungen und gleichen Bildern', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2, true);
  expect(state.writes).toHaveLength(1);
  const source = structuredClone(state.writes[0]);
  await page.locator('#an-overview').click();
  await allWeeks(page);
  await page.locator('.an-action-more > summary').click();
  await page.getByRole('button', { name: 'Duplizieren', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Getränkeaktion erfassen', exact: true });
  await expect(dlg.locator('[data-meta=title]')).toHaveValue(/ · Kopie$/);
  await expect(dlg.locator('[data-capture-status]')).toContainText('Ungespeicherte Änderungen');
  expect(state.writes).toHaveLength(1);
  await showMeta(dlg);
  await dlg.locator('[data-meta=title]').fill('Meine Kopie');
  await dlg.getByRole('button', { name: 'Abbrechen', exact: true }).first().click();
  await page.getByRole('button', { name: 'Änderungen verwerfen', exact: true }).click();
  expect(state.writes).toHaveLength(1);
  const more = page.locator('.an-action-more');
  if (!(await more.evaluate(node => node.open))) await more.locator('summary').click();
  await page.getByRole('button', { name: 'Duplizieren', exact: true }).click();
  await showMeta(dlg);
  await dlg.locator('[data-meta=title]').fill('Meine Kopie');
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.locator('.an-cms-workspace')).toBeVisible();
  expect(state.writes).toHaveLength(2);
  const copy = state.writes[1];
  expect(copy.aktion_id).not.toBe(source.aktion_id);
  expect(copy.original_ids).toEqual([]);
  const oldIds = source.items.map((item) => item.id.toLowerCase());
  expect(copy.items.map((item) => item.id.toLowerCase()).filter((id) => oldIds.includes(id))).toEqual([]);
  expect(copy.items.map((item) => item.name)).toEqual(source.items.map((item) => item.name));
  expect(copy.items[0].image_id).toBe(source.items[0].image_id);
  expect(copy.items[0].werbebild_id).toBe(source.items[0].werbebild_id);
  expect(Object.keys(copy.layout.image_refs)).toEqual([copy.items[0].id]);
  const leaks = [], layoutWithoutImages = structuredClone(copy.layout);
  delete layoutWithoutImages.image_refs;
  (function walk(value, path) {
    if (typeof value === 'string' && value.includes(source.items[0].id)) leaks.push(path);
    else if (value && typeof value === 'object') Object.entries(value).forEach(([key, entry]) => { if (key.includes(source.items[0].id)) leaks.push(path + '/' + key); walk(entry, path + '/' + key); });
  })(layoutWithoutImages, 'layout');
  expect(leaks).toEqual([]);
  expect(state.actions.get(source.aktion_id).title).toBe(source.title);
  expect(state.errors).toEqual([]);
});

test('TC-AEA-F1-01/F2-01: Aktions-Editor startet geteilt; am Telefon Motiv zuerst mit Blatt', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  /* Ab F70 nutzen Wochen- und Getränkeaktionen am Telefon „Motiv zuerst" mit geschlossenem Werkzeugblatt. */
  for (const kind of ['weekly', 'drinks']) {
    await openPreview(page, kind, 2, false, null, true);
    await selectArea(page.locator('#an-root'), 'design');
    const workspace = page.locator('.an-cms-workspace');
    await expect(workspace).toHaveAttribute('data-workspace-view', 'split');
    const tools = page.locator('.an-split-tools'), picture = page.locator('.an-split-picture');
    const mobile = await workspace.evaluate((node) => node.classList.contains('an-split-mobile'));
    if (mobile) {
      /* Geschlossen zeigt das Blatt nur seinen Kopf (F73). */
      await expect(page.locator('.an-motiv-sheet-head')).toBeVisible();
      expect((await tools.boundingBox()).height).toBeLessThanOrEqual(130);
      await expect(picture).toBeVisible();
      const wsBox = await workspace.boundingBox(), p = await picture.boundingBox();
      expect(p.height).toBeGreaterThan(wsBox.height * .5);
      await openSheet(page);
      await expect(tools).toBeVisible();
      expect((await tools.boundingBox()).height).toBeGreaterThan(130);
    } else {
      await expect(tools).toBeVisible(); await expect(picture).toBeVisible();
      const [t, p] = [await tools.boundingBox(), await picture.boundingBox()];
      const share = mobile ? p.height / (t.height + p.height) : p.width / (t.width + p.width);
      expect(share).toBeGreaterThan(mobile ? .28 : .36); expect(share).toBeLessThanOrEqual(.401);
      if (mobile) expect(t.height).toBeGreaterThan(p.height);
      else expect(t.width).toBeGreaterThan(p.width);
    }
    await page.locator(mobile ? '.an-phone-back-button' : '#an-overview').click();
    const discardF1 = page.getByRole('dialog').getByRole('button', { name: 'Änderungen verwerfen', exact: true });
    if (await discardF1.isVisible().catch(() => false)) await discardF1.click();
    await expect(page.locator('.an-cms-preview-modal')).toHaveCount(0);
  }
  expect(state.errors).toEqual([]);
});

test('TC-F71-01/02: Mobile Gestaltung nutzt Kopfzeile und kompaktes Auswahlblatt (weekly, drinks)', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(BASE + '/angebote.html');
  for (const kind of ['weekly', 'drinks']) {
    await openPreview(page, kind, 4, true);
    const root = page.locator('#an-root'), workspace = page.locator('.an-cms-workspace');
    const selection = page.locator('#an-selection-host .an-preview-selection');
    await expect(root.locator('.an-phone-actions')).toBeVisible();
    await expect(root.locator('.an-phone-target-row')).toBeVisible();
    await expect(root.locator('.an-phone-target')).toContainText(kind === 'drinks' ? /Getr/ : 'Wochen');
    await expect(page.locator('.an-motiv-dock')).toBeHidden();
    await expect(page.locator('.an-motiv-bar')).toBeHidden();
    await expect(workspace).toHaveAttribute('data-sheet-rest', 'peek');
    await expect.poll(async () => (await page.locator('.an-split-picture canvas:visible').first().boundingBox()).height, { timeout: 8000 }).toBeGreaterThan(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const zoom = root.locator('.an-phone-zoom-toggle');
    await zoom.click();
    await expect(workspace).toHaveClass(/an-phone-zoom-open/);
    const zoomLayout = await page.locator('.an-split-picture > .an-zoombar').evaluate(node => ({
      position: getComputedStyle(node).position,
      height: node.getBoundingClientRect().height
    }));
    expect(['static', 'sticky']).toContain(zoomLayout.position);
    expect(zoomLayout.height).toBeGreaterThanOrEqual(44);
    await zoom.click();
    await setTarget(page, 'single');
    await page.locator('[data-phone-nav=next]').click();
    await expect(page.locator('[data-motiv-position]')).toHaveText('2 / 4');
    await page.locator('[data-phone-nav=prev]').click();
    await expect(page.locator('[data-motiv-position]')).toHaveText('1 / 4');
    await setTarget(page, 'sheet');
    const historyUndo = root.locator('[data-phone-history=undo]');
    const historyRedo = root.locator('[data-phone-history=redo]');
    if (kind === 'weekly') {
      await page.locator('[data-sheet-cycle]').click();
      await root.locator('[data-preview-multi]').first().evaluate(node => { for (let d = node.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; });
      await root.locator('[data-preview-multi]:visible').first().click();
      const hits = page.locator('.an-hit-layer [data-preview-select]');
      const second = await hits.evaluateAll(nodes => nodes.findIndex(node => node.dataset.previewSelect.split(':')[0] !== nodes[0].dataset.previewSelect.split(':')[0]));
      await hits.nth(0).evaluate(el => el.click());
      await hits.nth(second).evaluate(el => el.click());
      await expect(root.locator('[data-sheet-title]').first()).toContainText('Elemente ausgew');
      await expect(root.locator('[data-preview-align=left]:visible')).toBeEnabled();
      await root.locator('[data-preview-align=left]:visible').click();
    } else {
      await pickElement(page, kind, /Preis/);
      await touchGesture(page, '#an-hit-layer [data-move]', 20, 12);
    }
    await expect(historyUndo).toBeEnabled();
    await historyUndo.click();
    await expect(historyRedo).toBeEnabled();
    await historyRedo.click();
    await expect(historyUndo).toBeEnabled();
    if (kind === 'weekly') await page.locator('[data-sheet-close]').click();
    await expect(page.locator('.an-phone-overflow')).not.toHaveAttribute('open');
    await page.locator('.an-phone-back-button').click();
    const discard = page.getByRole('dialog').getByRole('button', { name: '\u00c4nderungen verwerfen', exact: true });
    if (await discard.isVisible().catch(() => false)) await discard.click();
    await expect(page.locator('.an-cms-preview-modal')).toHaveCount(0);
  }
  expect(state.errors).toEqual([]);
});
test('TC-F71-03: Mobile Zoomleiste steht oberhalb des Motivs und das Blatt bleibt eigenstaendig (drinks)', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 4, true);
  const picture = page.locator('.an-cms-workspace>.an-split-picture');
  const workspace = page.locator('.an-cms-workspace');
  await expect(page.locator('.an-motiv-dock')).toBeHidden();
  const before = await picture.boundingBox();
  await page.locator('.an-phone-zoom-toggle').click();
  const zoomLayout = await picture.locator('.an-zoombar').evaluate(node => ({
    position: getComputedStyle(node).position,
    bottom: node.getBoundingClientRect().bottom,
    stageTop: node.parentElement.querySelector('.an-stage').getBoundingClientRect().top
  }));
  expect(['static', 'sticky']).toContain(zoomLayout.position);
  expect(zoomLayout.bottom).toBeLessThanOrEqual(zoomLayout.stageTop);
  await page.locator('[data-sheet-cycle]').click();
  await expect(workspace).toHaveAttribute('data-sheet-rest', 'expanded');
  expect(await picture.boundingBox()).toEqual(before);
  await page.locator('[data-sheet-close]').click();
  await expect(workspace).toHaveAttribute('data-sheet-rest', 'peek');
  await expect(page.locator('.an-phone-actions')).toBeVisible();
  await expect(page.locator('[data-phone-save]')).toBeVisible();
  await page.locator('.an-phone-back-button').click();
  const discard = page.getByRole('dialog').getByRole('button', { name: '\u00c4nderungen verwerfen', exact: true });
  if (await discard.isVisible().catch(() => false)) await discard.click();
  await expect(page.locator('.an-cms-preview-modal')).toHaveCount(0);
  expect(state.errors).toEqual([]);
});
test('TC-AEA-F4-01: gespeicherte Aktion sucht fehlende Artikelbilder erneut und uebersteht Fehler einzelner Artikel', async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  const result = await page.evaluate(async () => {
    const M = window.AngeboteModel, D = window.AngeboteDataverse, layout = M.blank('weekly').layout;
    const row = (id, extra) => Object.assign({ dl_angeboteid: id, dl_aktion_id: 'A1', dl_aktion_titel: 'Test', dl_gueltig_von: '2026-11-23',
      dl_gueltig_bis: '2026-11-28', dl_preis: 0.99, action_kind: 'weekly', action_layout: layout }, extra);
    const rows = [row('r1', { dl_produkt: 'Haribo Weinland 175g', dl_artikelnummer: '4001686327692', article_number: '5389173002' }),
      row('r2', { dl_produkt: 'Cream&Choc ohne Kennung' }), row('r3', { dl_produkt: 'Mit Bild', dl_artikelnummer: '4017100405518', image_key: '4017100405518', bild_data: 'data:image/png;base64,AAAA' })];
    const [action] = await D.actions(rows);
    const flag = action.restore_images;
    await D.restoreImages(action.data);
    const done = await D.actions(rows.map((r) => Object.assign({}, r, { bild_data: 'data:image/png;base64,AAAA', image_key: r.dl_artikelnummer || 'x' })));
    return { flag, ids: action.data.items.map((it) => it.image_id), fullFlag: done[0].restore_images };
  });
  expect(result.flag).toBe(true);
  expect(result.ids[0]).toBe('cms:4001686327692');
  expect(result.ids[1]).toBe('');
  expect(result.ids[2]).toBe('cms:4017100405518');
  expect(result.fullFlag).toBe(false);
  expect(state.imageLookups.some((entry) => entry.strichcode === '4001686327692' && entry.edeka_nr === '5389173002')).toBe(true);
  expect(state.errors).toEqual([]);
});

for (const [now, current, later] of [['2026-11-20T12:00:00Z', 'Alt', 'Neu'], ['2026-11-21T12:00:00Z', 'Neu', 'Spaeter'], ['2026-11-22T12:00:00Z', 'Neu', 'Spaeter'], ['2026-11-23T12:00:00Z', 'Neu', 'Spaeter']]) {
  test(`TC-WO-F1-01: Diese Woche beginnt ab Samstag mit der kommenden Woche (${now.slice(0, 10)})`, async ({ page }) => {
    const state = await setup(page);
    [['AKT-ALT', 'Alt', '2026-11-16', '2026-11-21'], ['AKT-NEU', 'Neu', '2026-11-23', '2026-11-28'], ['AKT-SPAETER', 'Spaeter', '2026-11-30', '2026-12-05']]
      .forEach((entry) => state.actions.set(entry[0], seededAction(...entry)));
    await page.clock.setFixedTime(new Date(now));
    await page.goto(BASE + '/angebote.html');
    const list = page.locator('.an-action-list');
    await expect(list.locator('.cms-card')).toHaveCount(1);
    for (const [filter, shown] of [['this', current], ['next', later]]) {
      const button = page.locator('[data-week=' + filter + ']');
      if (!(await button.isVisible())) await page.locator('[data-filter-toggle]').click();
      await button.click();
      await expect(page.locator('.an-cms-overview .cms-card')).toHaveCount(1);
      await expect(list.locator('.cms-card').first()).toContainText(shown);
    }
    expect(state.errors).toEqual([]);
  });
}

test('TC-F69-02: Einzelflyer-Druck aus dem CMS-Modal ergibt je Artikel eine eigene A4-Seite', async ({ page }, testInfo) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  const dlg = await create(page, 'drinks');
  await dlg.locator('[data-meta=title]').fill('Probe Druckseiten');
  const rows = dlg.locator('.cms-ang-row');
  await dlg.getByRole('button', { name: '+ Artikel', exact: true }).click();
  await fillDrink(rows.nth(0), 1);
  await fillDrink(rows.nth(1), 2);
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.locator('.an-cms-workspace')).toBeVisible();
  await page.locator('.an-phone-back-button').click();
  await page.waitForTimeout(500);
  await page.goto(BASE + '/cms.html?tab=ang');
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Alle', exact: true }).click();
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true }).first().click();
  await page.waitForTimeout(1200);
  await page.locator('[data-output-target]').selectOption('single');
  await page.waitForTimeout(800);
  await page.evaluate(() => { window.__printed = 0; window.print = function () { window.__printed++; }; });
  await page.getByRole('button', { name: 'Alle Einzelflyer drucken' }).click();
  await page.waitForSelector('#an-print .an-print-page img', { state: 'attached' });
  await page.waitForTimeout(1200);
  const pdf = await page.pdf({ path: testInfo.outputPath('cms-modal-einzelflyer.pdf'), preferCSSPageSize: true, printBackground: true });
  expect((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length).toBe(2);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(page.locator('#an-print .an-print-page')).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveClass(/an-printing/);
  expect(state.errors).toEqual([]);
});

/* Synthetische Touch-Zeigerfolge: Antippen am Ziel, optional Ziehen um dx/dy, dann Loslassen. */
async function touchGesture(page, selector, dx, dy, { tap = false } = {}) {
  await page.evaluate(({ selector, dx, dy, tap }) => {
    const target = document.querySelector(selector), r = target.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2, base = { pointerId: 77, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, button: 0 };
    target.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ clientX: x, clientY: y }, base)));
    for (let i = 1; i <= 6; i++) document.dispatchEvent(new PointerEvent('pointermove', Object.assign({ clientX: x + dx * i / 6, clientY: y + dy * i / 6 }, base)));
    document.dispatchEvent(new PointerEvent('pointerup', Object.assign({ clientX: x + dx, clientY: y + dy }, base)));
    if (tap) target.click();
  }, { selector, dx, dy, tap });
}

test('TC-F72-01: Touch - Antippen waehlt, Ziehen am Element veraendert nichts, Verschieben nur am Griff', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(BASE + '/angebote.html');
  for (const kind of ['drinks', 'weekly']) {
    await openPreview(page, kind, 2, true, null, true);
    await selectArea(page.locator('#an-root'), 'design');
    const body = kind === 'weekly' ? '.an-weekly-surface [data-preview-select]' : '#an-hit-layer [data-select]';
    const handle = kind === 'weekly' ? '.an-weekly-surface [data-preview-move]' : '#an-hit-layer [data-move]';
    const stateText = () => page.locator('#an-state').textContent();
    await expect(page.locator(body).first()).toBeVisible();
    /* Elementflaechen lassen das native Scrollen zu, Griffe nicht */
    expect(await page.locator(body).first().evaluate((node) => getComputedStyle(node).touchAction), kind).toMatch(/manipulation|pan-y/);
    expect(await page.locator(handle).evaluate((node) => getComputedStyle(node).touchAction), kind).toBe('none');
    /* Ziehen mit dem Finger am Element (= Scrollen) veraendert nichts und waehlt nicht */
    const before = await stateText();
    await touchGesture(page, body + ':nth-of-type(3)', 40, 60);
    await page.waitForTimeout(300);
    expect(await stateText(), kind).toBe(before);
    expect(await stateText()).not.toContain('geändert');
    /* Antippen waehlt das Element */
    const second = page.locator(body).nth(4);
    await touchGesture(page, body + ':nth-of-type(5)', 0, 0, { tap: true });
    await expect(page.locator('.an-split-picture .an-selected'), kind).toHaveCount(1);
    expect(await stateText()).not.toContain('geändert');
    void second;
    /* Am Griff veraendert Ziehen die Gestaltung */
    await touchGesture(page, handle, 30, 20);
    await expect(page.locator('#an-state'), kind).toContainText('geändert');
    await page.locator('.an-phone-back-button').click();
    const discard = page.getByRole('dialog').getByRole('button', { name: 'Änderungen verwerfen', exact: true });
    if (await discard.isVisible().catch(() => false)) await discard.click();
    await expect(page.locator('.an-cms-preview-modal')).toHaveCount(0);
  }
  expect(state.errors).toEqual([]);
});

test('TC-F72-02: Zurueck-Taste schliesst Blatt und Gestaltung ohne Datenverlust; Verwerfen fragt nach', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(BASE + '/angebote.html');
  const url = page.url();
  await openPreview(page, 'drinks', 2);
  const modal = page.locator('.an-cms-preview-modal'), workspace = page.locator('.an-cms-workspace');
  const selection = page.locator('#an-selection-host .an-preview-selection');
  await expect(selection).toBeVisible();
  await pickElement(page, 'drinks', /Preis/);
  await touchGesture(page, '#an-hit-layer [data-move]', 20, 12);
  await expect(page.locator('[data-phone-history=undo]')).toBeEnabled();
  await page.locator('[data-sheet-cycle]').click();
  await expect(workspace).toHaveAttribute('data-sheet-rest', 'expanded');
  await page.goBack();
  await expect(workspace).toHaveAttribute('data-sheet-rest', 'peek');
  await expect(modal).toHaveCount(1);
  await page.goBack();
  await expect(modal).toHaveCount(0);
  const capture = page.locator('.an-cms-capture');
  await expect(capture).toBeVisible();
  await expect(capture.locator('[data-f=produkt]').first()).toHaveValue('Getränk 1');
  await capture.getByRole('button', { name: 'Zur Angebotsübersicht', exact: true }).click();
  const ask = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Änderungen verwerfen?', exact: true }) });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Abbrechen', exact: true }).click();
  await selectArea(capture, 'design');
  await expect(page.locator('[data-phone-history=undo]')).toBeEnabled();
  await page.locator('.an-phone-back-button').click();
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: '\u00c4nderungen verwerfen', exact: true }).click();
  await expect(modal).toHaveCount(0);
  expect(page.url()).toBe(url);
  expect(state.errors).toEqual([]);
});
test('TC-F70-01..03: Mobile Shell, Blatt-Rastpunkte, Artikelnavigation und Ausgabe-Menue', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2);
  const root = page.locator('#an-root'), workspace = page.locator('.an-cms-workspace');
  await expect(root).toHaveClass(/an-cms-phone/);
  await expect(root.locator('.an-phone-actions')).toBeVisible();
  await expect(root.locator('.an-phone-target-row')).toBeVisible();
  await expect(page.locator('.an-motiv-bar')).toBeHidden();
  await expect(page.locator('.an-motiv-dock')).toBeHidden();
  await expect(workspace).toHaveAttribute('data-sheet-rest', 'peek');
  await page.locator('[data-sheet-cycle]').click();
  await expect(workspace).toHaveAttribute('data-sheet-rest', 'expanded');
  await page.locator('[data-sheet-cycle]').click();
  await expect(workspace).toHaveAttribute('data-sheet-rest', 'peek');
  await page.locator('[data-sheet-cycle]').click();
  await expect(workspace).toHaveAttribute('data-sheet-rest', 'expanded');
  await page.locator('[data-sheet-close]').click();
  await expect(workspace).toHaveAttribute('data-sheet-rest', 'peek');
  await setTarget(page, 'single');
  const position = page.locator('[data-motiv-position]');
  await page.locator('[data-phone-nav=next]').click();
  await expect(position).toHaveText('2 / 2');
  await page.locator('.an-phone-overflow > summary').click();
  await page.locator('[data-phone-action=output]').click();
  await expect(workspace).toHaveAttribute('data-an-tab', 'output');
  await expect(page.locator('.an-motiv-sheet-head')).toBeHidden();
  expect(state.errors).toEqual([]);
});
test('TC-H17: Handy-Menue ist gruppiert; Artikel- und Seitenpfeile liegen an der Vorschau', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2);
  const root = page.locator('#an-root');
  await root.locator('.an-phone-overflow > summary').click();
  const entries = await root.locator('.an-phone-overflow [role=menu] button').allTextContents();
  expect(entries).toEqual(['Aktionsdaten ändern', 'Gespeicherten Stand laden', 'Vollbild', 'Ausgabe / Export']);
  expect(await root.locator('.an-phone-overflow .an-phone-menu-title').allTextContents()).toEqual(['Bearbeiten', 'Anzeige', 'Ausgabe']);
  await root.locator('.an-phone-overflow > summary').click();
  await setTarget(page, 'single');
  const position = page.locator('[data-motiv-position]');
  await expect(position).toHaveText('1 / 2');
  await expect(root.locator('.an-phone-nav')).toBeVisible();
  await root.locator('[data-phone-nav=next]').click();
  await expect(position).toHaveText('2 / 2');
  await expect(root.locator('[data-phone-nav-label=article]')).toHaveText(/2 (von|\/) 2/);
  await root.locator('[data-phone-nav=prev]').click();
  await expect(position).toHaveText('1 / 2');
  expect(state.errors).toEqual([]);
});

test('TC-H19: Einzelflyer hat genau ein Artikelpfeilpaar; einseitiger Sammelflyer keines', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 2);
  const root = page.locator('#an-root');
  const arrows = root.locator('[data-phone-nav]:visible,[data-article-prev]:visible,[data-article-next]:visible,[data-motiv-prev]:visible,[data-motiv-next]:visible,#an-page-prev:visible,#an-page-next:visible');
  await expect(arrows).toHaveCount(0);
  await setTarget(page, 'single');
  await expect(arrows).toHaveCount(2);
  const forward = root.locator('[data-phone-nav=next]:visible,[data-article-next]:visible,[data-motiv-next]:visible');
  await forward.click();
  const counter = root.locator('[data-phone-nav-label=article]:visible,[data-article-position]:visible,[data-motiv-position]:visible');
  await expect(counter).toHaveText(/2 (von|\/) 2/);
  await expect(forward).toBeDisabled();
  const minSize = page.viewportSize().width < 600 || test.info().project.name === 'tablet-hoch' ? 44 : 32;
  for (const arrow of await arrows.all()) {
    const box = await arrow.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(minSize);
    expect(box.height).toBeGreaterThanOrEqual(minSize);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
    await expect(arrow.locator('svg.lucide')).toHaveCount(1);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('einzelflyer-navigation.png') });
  await setTarget(page, 'sheet');
  await expect(arrows).toHaveCount(0);
  expect(state.writes).toHaveLength(1);
  expect(state.errors).toEqual([]);
});

test('TC-H20: Mehrseitiger Sammelflyer hat nur Seitenpfeile; ein einzelner Artikel keine', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 5, false, 4);
  const root = page.locator('#an-root');
  const articles = root.locator('[data-phone-nav=prev]:visible,[data-phone-nav=next]:visible,[data-article-prev]:visible,[data-article-next]:visible,[data-motiv-prev]:visible,[data-motiv-next]:visible');
  const pages = root.locator('[data-phone-nav=page-prev]:visible,[data-phone-nav=page-next]:visible,#an-page-prev:visible,#an-page-next:visible');
  await expect(articles).toHaveCount(0);
  await expect(pages).toHaveCount(2);
  const previous = root.locator('[data-phone-nav=page-prev]:visible,#an-page-prev:visible');
  const next = root.locator('[data-phone-nav=page-next]:visible,#an-page-next:visible');
  const counter = root.locator('[data-phone-nav-label=page]:visible,#an-page-label:visible');
  await expect(previous).toBeDisabled();
  await expect(counter).toHaveText('Seite 1 / 2');
  await next.click();
  await expect(counter).toHaveText('Seite 2 / 2');
  await expect(next).toBeDisabled();
  await expect(previous).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('sammelflyer-navigation.png') });
  expect(state.writes).toHaveLength(1);
  const singleAction = structuredClone(state.actions.values().next().value);
  singleAction.items = singleAction.items.slice(0, 1);
  singleAction.layout = null;
  state.actions.set(singleAction.aktion_id, singleAction);
  await page.reload();
  await allWeeks(page);
  await page.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true }).click();
  await toDesign(page);
  await setTarget(page, 'single');
  await expect(articles).toHaveCount(0);
  await expect(pages).toHaveCount(0);
  expect(state.writes).toHaveLength(1);
  expect(state.errors).toEqual([]);
});

test('TC-F73-01..04: Mobile Zielzeile und kompaktes Eigenschaftenblatt bleiben bedienbar', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2);
  const root = page.locator('#an-root'), workspace = page.locator('.an-cms-workspace');
  const selection = page.locator('#an-selection-host .an-preview-selection');
  await expect(page.locator('.an-cms-tabbar')).toBeHidden();
  await expect(root.locator('.an-phone-actions')).toBeVisible();
  await expect(root.locator('.an-phone-target-row')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Fertig', exact: true })).toHaveCount(0);
  await expect(selection).toBeVisible();
  await expect(selection.locator('[data-preview-properties-for]')).toHaveAttribute('aria-label', /einstellen/);
  const picture = page.locator('.an-split-picture'), before = await picture.boundingBox();
  await page.locator('[data-sheet-cycle]').click();
  await expect(workspace).toHaveAttribute('data-sheet-rest', 'expanded');
  expect(await picture.boundingBox()).toEqual(before);
  await choosePhoneTarget(page, 'single');
  await expect(page.locator('[data-action-target]')).toHaveValue('single');
  expect(await page.evaluate(() => ({ x: document.documentElement.scrollWidth > innerWidth, y: document.documentElement.scrollHeight > innerHeight }))).toEqual({ x: false, y: false });
  expect(state.errors).toEqual([]);
});
test('TC-F73-03b: Antippen eines Elements oeffnet dessen Eigenschaften im kompakten Blatt', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(BASE + '/angebote.html');
  for (const kind of ['drinks', 'weekly']) {
    await openPreview(page, kind, 2, true);
    const writes = state.writes.length, picture = page.locator('.an-split-picture');
    const before = await picture.boundingBox();
    const selection = page.locator('#an-selection-host .an-preview-selection');
    await expect(selection).toBeVisible();
    for (const [element, group] of (kind === 'weekly'
      ? [['Bezeichnung', 'text'], ['Produktbild', 'image']]
      : [['Preis', 'price'], ['Bild', 'image']])) {
      await pickElement(page, kind, element);
      await expect(selection.locator('[data-preview-properties-for]')).toBeEnabled();
      await selection.locator('[data-preview-properties-for]').click();
      const properties = page.locator('.an-object-inline:not([hidden])');
      await expect(properties).toBeVisible();
      await expect(properties).toHaveAttribute('data-object-group', group);
      await expect(properties.locator('input:visible,select:visible').first()).toBeVisible();
      expect(await picture.boundingBox()).toEqual(before);
      await properties.locator('[data-object-inline-close]').click();
      await expect(properties).toBeHidden();
      expect(await picture.boundingBox()).toEqual(before);
      expect(state.writes).toHaveLength(writes);
    }
    await page.locator('.an-phone-back-button').click();
  }
  expect(state.errors).toEqual([]);
});
test('TC-F73-05: Android-Zurueck - Blatt, Editor; schnelle Folgen zerstoeren den Verlauf nicht', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(BASE + '/angebote.html');
  const url = page.url();
  await openPreview(page, 'drinks', 2);
  const modal = page.locator('.an-cms-preview-modal'), workspace = page.locator('.an-cms-workspace');
  /* Blatt auf Halb; Zurueck klappt es auf Peek, ein weiteres Zurueck erreicht den Editor */
  await page.locator('[data-sheet-cycle]').click();
  await expect(workspace).toHaveAttribute('data-sheet-rest', 'expanded');
  await page.goBack();
  await expect(workspace).toHaveAttribute('data-sheet-rest', 'peek');
  await expect(modal).toHaveCount(1);
  /* Schnelle Folgen: Peek und Halb wechseln rasch, ohne den Verlauf zu zerstoeren */
  for (let i = 0; i < 3; i++) {
    await page.locator('[data-sheet-cycle]').click();
    await expect(workspace).toHaveAttribute('data-sheet-rest', 'expanded');
    await page.locator('[data-sheet-close]').click();
    await expect(workspace).toHaveAttribute('data-sheet-rest', 'peek');
  }
  await expect(modal).toHaveCount(1);
  /* Zurueck verlaesst weder Editor noch Seite, solange nichts mehr offen ist: erst jetzt schliesst der Editor */
  await page.goBack();
  await expect(modal).toHaveCount(0);
  expect(page.url()).toBe(url);
  expect(state.errors).toEqual([]);
});

test('TC-F73-02b: Wochenangebote behalten den Zugang zu Ersparnis-Markern', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 2);
  await page.locator('[data-sheet-cycle]').click();
  const marker = page.locator('.an-cms-preview-modal #an-design-options [data-group=marker]');
  await expect(marker).toBeVisible();
  await marker.click();
  const properties = page.locator('.an-object-inline:not([hidden])');
  await expect(properties).toBeVisible();
  await expect(properties).toHaveAttribute('data-object-group', 'marker');
  expect(state.errors).toEqual([]);
});
test('TC-F73-05b: Tablet und Desktop behalten die Reiter', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2);
  await expect(page.locator('.an-motiv-sheet-head')).toBeHidden();
  await expect(page.locator('.an-cms-tabbar [data-cms-tab=design]')).toBeVisible();
  expect(state.errors).toEqual([]);
});

for (const kind of ['drinks', 'weekly']) {
  test(`TC-F76-02: Erstes Speichern schaltet Gestaltung und Ausgabe nur bei Erfolg frei (${kind})`, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page);
    await page.goto(BASE + '/angebote.html');
    const dlg = await create(page, kind), row = dlg.locator('.cms-ang-row').first();
    if (kind === 'drinks') await fillDrink(row, 1);
    else {
      await row.locator('[data-f=produkt]').fill('Sonderartikel');
      await row.locator('[data-f=preis]').fill('1,99');
    }
    const assertLocked = async () => {
      for (const area of ['design', 'output']) {
        await expect(dlg.locator('[data-action-area=' + area + ']')).toBeDisabled();
        await expect(dlg.locator('[data-capture-area] option[value=' + area + ']')).toBeDisabled();
      }
      await expect(page.locator('.an-cms-workspace')).toHaveCount(0);
    };
    await assertLocked();
    state.failSave = true;
    await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
    const error = page.getByRole('dialog').last();
    await expect(error).toContainText('zwischenzeitlich geändert');
    await error.getByRole('button', { name: 'Schließen', exact: true }).click();
    await assertLocked();
    await expect(row.locator('[data-f=produkt]')).toHaveValue(kind === 'drinks' ? 'Getränk 1' : 'Sonderartikel');
    expect(state.actions.size).toBe(0);
    state.failSave = false;
    await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
    const workspace = page.locator('.an-cms-workspace');
    await expect(workspace).toBeVisible();
    await selectArea(page.locator('#an-root'), 'articles');
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('[data-action-area=design]')).toBeEnabled();
    await expect(dlg.locator('[data-action-area=output]')).toBeEnabled();
    await expect(page.locator('#an-root').getByRole('heading', { name: 'Sonderangebote', exact: true })).toBeAttached();
    await expect(page.locator('#an-root .an-task-editor')).toHaveCount(0);
    await selectArea(dlg, 'output');
    await expect(workspace.locator('[data-cms-download]')).toBeVisible();
    await page.locator('#an-overview').click();
    await expect(dlg).toHaveCount(0);
    expect(state.actions.size).toBe(1);
    expect(state.writes).toHaveLength(2);
    expect(state.errors).toEqual([]);
  });
}

test('TC-F76-03: Rückweg zur Übersicht bestätigt Änderungen und Abbrechen erhält Artikel und Gestaltung', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 1);
  const workspace = page.locator('.an-cms-workspace'), dlg = page.locator('.an-cms-capture');
  await showTab(page, 'Vorlage');
  await page.locator('input[data-style=background]').fill('#336699');
  await page.locator('#an-overview').click();
  const confirmation = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Änderungen verwerfen?', exact: true }) });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Abbrechen', exact: true }).click();
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('[data-f=produkt]').first()).toHaveValue('Getränk 1');
  await selectArea(dlg, 'design');
  await expect(workspace).toBeVisible();
  await showTab(page, 'Vorlage');
  await expect(page.locator('input[data-style=background]')).toHaveValue('#336699');
  await expect(historyButton(page, 'undo')).toBeEnabled();
  await page.locator('#an-overview').click();
  await confirmation.getByRole('button', { name: 'Änderungen verwerfen', exact: true }).click();
  await expect(dlg).toHaveCount(0);
  await expect(workspace).toHaveCount(0);
  await allWeeks(page);
  await expect(page.locator('.an-overview-action')).toHaveCount(1);
  expect(state.writes).toHaveLength(1);
  expect(state.writes[0].layout.background).not.toBe('#336699');
  expect(state.errors).toEqual([]);
});

for (const [surface, path] of SURFACES) {
  test(`TC-F76-06: Artikel/Bilder öffnet nach Gestaltung bei gespeicherter Aktion wieder den Bearbeitungsdialog (${surface})`, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page);
    await page.goto(BASE + '/angebote.html');
    let dlg = await create(page, 'drinks');
    await fillDrink(dlg.locator('.cms-ang-row').first(), 1);
    await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.locator('.an-cms-workspace')).toBeVisible();
    await page.locator('#an-overview').click();
    await expect(dlg).toHaveCount(0);
    await openSurface(page, path);
    await expect(page.locator('.an-cms-overview')).toBeVisible();
    await allWeeks(page);
    const card = page.locator('.an-overview-action').first();
    await expect(card).toBeVisible();
    await card.locator('[data-edit]').click();
    dlg = page.locator('.an-cms-capture');
    await expect(dlg).toBeVisible();
    await selectArea(dlg, 'design');
    await expect(page.locator('.an-cms-workspace')).toBeVisible();
    await selectArea(page.locator('#an-root'), 'articles');
    await expect(dlg).toBeVisible();
    await expect(dlg).not.toHaveClass(/an-capture-suspended/);
    await expect(dlg.locator('[data-f=produkt]').first()).toHaveValue('Getränk 1');
    expect(await dlg.evaluate((node) => node.matches(':modal'))).toBe(true);
    expect(state.errors).toEqual([]);
  });
}

test('TC-F76-04: Angebotsaktionen sind gruppiert, kompakt und als Touchziele erreichbar', async ({ browser }) => {
  for (const [width, height, touch] of [[375, 667, true], [768, 1024, true], [1280, 800, false], [686, 1095, true]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, serviceWorkers: 'block' });
    try {
      const page = await context.newPage(), state = await setup(page);
      state.featureArchive = true;
      const seeded = seededAction('AKT-NAV', 'Navigationsprobe', '2026-11-16', '2026-11-21');
      seeded.items.push({ ...seeded.items[0], id: 'AKT-NAV-item-2', name: 'Zweiter Testartikel', price_cents: 999, old_price_cents: 1299 });
      state.actions.set('AKT-NAV', seeded);
      await page.goto(BASE + '/angebote.html');
      const card = page.locator('.an-overview-action');
      const product = card.getByText('Seed Navigationsprobe', { exact: true });
      const price = card.getByText('12,49 €', { exact: true });
      const oldPrice = card.getByText('statt 14,99 €', { exact: true });
      const secondProduct = card.getByText('Zweiter Testartikel', { exact: true });
      const secondPrice = card.getByText('9,99 €', { exact: true });
      await expect(product).toBeHidden();
      await expect(price).toBeHidden();
      await expect(oldPrice).toBeHidden();
      await expect(card.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Feature-Bestand öffnen', exact: true })).toHaveCount(0);
      await expect(card.locator('.cms-ang-items')).toBeHidden();
      const primary = card.locator('.cms-akt-primary button');
      const secondary = card.locator('.cms-akt-secondary>button,.cms-akt-secondary>.an-action-more>summary');
      const controls = card.locator('.cms-akt-primary button,.cms-akt-secondary>button,.cms-akt-secondary>.an-action-more>summary');
      await expect(controls).toHaveCount(6);
      const boxes = await controls.evaluateAll(nodes => nodes.map(node => {
        const r = node.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height, name: node.getAttribute('aria-label') };
      }));
      expect(boxes.every(b => b.name && b.width >= 44 && b.height >= (touch ? 44 : 32)
        && b.x >= 0 && b.x + b.width <= width), JSON.stringify(boxes)).toBe(true);
      const primaryY = await primary.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().y));
      const secondaryY = await secondary.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().y));
      expect(Math.max(...primaryY) - Math.min(...primaryY)).toBeLessThanOrEqual(1);
      if ((await card.boundingBox()).width <= 560) {
        expect(Math.abs(secondaryY[0] - secondaryY[1])).toBeLessThanOrEqual(1);
        expect(Math.abs(secondaryY[2] - secondaryY[3])).toBeLessThanOrEqual(1);
        expect(secondaryY[2] - secondaryY[0]).toBeGreaterThanOrEqual(52);
      } else expect(Math.max(...secondaryY) - Math.min(...secondaryY)).toBeLessThanOrEqual(1);
      expect(secondaryY[0]).toBeGreaterThan(primaryY[0] - 1);
      const texts = await card.locator('.an-action-label').evaluateAll(nodes => nodes.filter(n => getComputedStyle(n).display !== 'none').length);
      expect(texts).toBe(4);
      await page.screenshot({ path: test.info().outputPath('navigation-overview-' + width + '.png') });
      await card.getByText('Artikel und Bilder anzeigen', { exact: true }).click();
      await expect(product).toBeVisible();
      await expect(price).toBeVisible();
      await expect(oldPrice).toBeVisible();
      await expect(secondProduct).toBeVisible();
      await expect(secondPrice).toBeVisible();
      const itemBoxes = await card.locator('.cms-ang-item').evaluateAll(nodes => nodes.map(node => {
        const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width };
      }));
      expect(itemBoxes).toHaveLength(2);
      expect(itemBoxes.every(box => box.width <= 360)).toBe(true);
      const cardWidth = await card.evaluate(node => node.getBoundingClientRect().width);
      if (cardWidth > 760) {
        expect(Math.abs(itemBoxes[0].y - itemBoxes[1].y)).toBeLessThan(1);
        expect(itemBoxes[1].x).toBeGreaterThan(itemBoxes[0].x + itemBoxes[0].width);
      } else {
        expect(itemBoxes[1].y).toBeGreaterThan(itemBoxes[0].y);
      }
      await card.getByText('Artikel und Bilder ausblenden', { exact: true }).click();
      await expect(product).toBeHidden();
      await expect(price).toBeHidden();
      await expect(oldPrice).toBeHidden();
      await expect(secondProduct).toBeHidden();
      await expect(secondPrice).toBeHidden();
      await card.locator('.an-action-more>summary').click();
      await expect(card.getByRole('button', { name: 'Duplizieren', exact: true })).toBeVisible();
      await card.locator('.an-action-more>summary').click();
      await card.getByRole('button', { name: 'Aktion löschen', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Abbrechen', exact: true }).click();
      await expect(card).toHaveCount(1);
      expect(state.writes).toHaveLength(0); expect(state.errors).toEqual([]);
    } finally { await context.close(); }
  }
});

for (const kind of ['drinks', 'weekly']) {
  test(`TC-F74-02/03: Erfassungskopf und feste mobile Zielwahl (${kind})`, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page);
    state.actions.set('AKT-NAV', { ...seededAction('AKT-NAV', 'Navigationsprobe', '2026-11-16', '2026-11-21'), kind });
    await page.goto(BASE + '/angebote.html');
    await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
    const dlg = page.locator('.an-cms-capture'), nav = dlg.locator('.an-capture-nav');
    await expect(nav).toBeVisible();
    const mobile = await dlg.evaluate(n => n.classList.contains('an-capture-phone'));
    const areaButtons = dlg.locator('.an-dialog-top [data-action-area]'), titleButtons = dlg.locator('.an-capture-titlebar button');
    await expect(areaButtons).toHaveCount(3);
    await expect(nav.locator('.an-step-label')).toHaveText(['Artikel', 'Gestaltung', 'Ausgabe']);
    await expect(titleButtons).toHaveCount(2);
    await expect(dlg.locator('.an-capture-titlebar [data-meta-toggle]')).toBeVisible();
    await expect(dlg.locator('.an-capture-titlebar').getByRole('button', { name: 'Zur Angebotsübersicht', exact: true })).toBeVisible();
    const minimum = (await compactMouse(page)) ? 32 : 44;
    for (const group of [areaButtons, titleButtons]) {
      const boxes = await group.evaluateAll(nodes => nodes.map(n => {
        const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height };
      }));
      expect(boxes.every(b => b.width >= minimum && b.height >= minimum
        && Math.abs(b.y - boxes[0].y) <= 1 && b.x >= 0 && b.x + b.width <= page.viewportSize().width)).toBe(true);
      expect(boxes.every((b, index) => boxes.slice(index + 1).every(c => b.x + b.width <= c.x || c.x + c.width <= b.x))).toBe(true);
      if (group === titleButtons) boxes.forEach(box => expect(box).toMatchObject({ width: minimum, height: minimum }));
    }
    const labels = await nav.locator('.an-step-label').evaluateAll(nodes => nodes.filter(n => getComputedStyle(n).display !== 'none').length);
    expect(labels).toBe(mobile ? 1 : 3);
    await dlg.locator('.an-capture-titlebar [data-meta-toggle]').click();
    await expect(dlg.locator('[data-meta=title]')).toBeVisible();
    await dlg.locator('.an-capture-titlebar [data-meta-toggle]').click();
    await expect(dlg.locator('[data-meta=title]')).toBeHidden();
    await page.screenshot({ path: test.info().outputPath('navigation-capture-' + kind + '.png') });
    await selectArea(dlg, 'output');
    await expect(page.locator('[data-output-target]')).toBeVisible();
    await page.locator('[data-output-target]').selectOption('scale');
    await selectArea(page.locator('#an-root'), 'design');
    await expect(page.locator('[data-action-target]')).toHaveValue('scale');
    if (mobile) {
      await expect(page.locator('[data-action-target]')).toBeHidden();
      await expect(page.locator('[data-phone-target-select]')).toHaveAttribute('data-target-value', 'scale');
      await openSheet(page);
      await page.goBack();
      await expect(page.locator('.an-cms-workspace')).toHaveAttribute('data-sheet-rest', 'peek');
      await page.goBack();
      await expect(dlg).toBeVisible();
      expect(page.url()).toBe(BASE + '/angebote.html');
    } else await selectArea(page.locator('#an-root'), 'articles');
    await expect(dlg.locator('.cms-ang-row').first().locator('[data-f=produkt]')).toHaveValue('Seed Navigationsprobe');
    await dlg.getByRole('button', { name: 'Zur Angebotsübersicht', exact: true }).click();
    await expect(dlg).toHaveCount(0);
    expect(state.writes).toHaveLength(0); expect(state.errors).toEqual([]);
  });
}

test('TC-F74-04: Vorlagenauswahl erhaelt Breite, Standardknopf bleibt zweizeilig und gleich hoch', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.route('**/api/cms-config', route => route.fulfill({ json: { success: true, data: {
    feature_flags: { kiosk_werbebilder: true }, design_config: {},
    design_presets: { plakat: [{ name: 'Meine gut lesbare Vorlage', ts: 1, data: { plakat_decoBgColor: '#123456' } }], flyer: [] }
  } } }));
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 2);
  await openSheet(page);
  const picker = page.locator('[data-action-preset]'), standard = page.getByRole('button', { name: 'Standard-Gestaltung laden', exact: true });
  await expect(picker).toBeVisible();
  await expect(standard).toBeVisible();
  const p = await picker.boundingBox(), s = await standard.boundingBox();
  expect(p.width).toBeGreaterThanOrEqual(160); expect(s.width).toBeLessThanOrEqual(100);
  expect(p.height).toBe(44); expect(s.height).toBe(44);
  await expect(standard.locator('.an-standard-short')).toBeVisible();
  await expect(standard.locator('.an-standard-full')).toBeHidden();
  await page.screenshot({ path: test.info().outputPath('navigation-vorlagen.png') });
  const writes = state.writes.length;
  await picker.selectOption('0');
  await expect(page.getByRole('dialog').last().getByRole('heading', { name: 'Eigene Vorlage laden?', exact: true })).toBeVisible();
  await page.getByRole('dialog').last().getByRole('button', { name: 'Abbrechen', exact: true }).click();
  await standard.click();
  const confirmation = page.getByRole('dialog').last().filter({ has: page.getByRole('heading', { name: 'CMS-Wochenvorlage übernehmen?', exact: true }) });
  await expect(confirmation).toBeVisible();
  await page.goBack();
  await expect(confirmation).toHaveCount(0);
  await expect(page.locator('.an-cms-preview-modal')).toBeVisible();
  expect(state.writes).toHaveLength(writes); expect(state.errors).toEqual([]);
});

async function swipePreview(page) {
  const picture = page.locator('.an-split-picture');
  const point = await picture.evaluate(node => {
    const r = node.getBoundingClientRect();
    const overlays = [...document.querySelectorAll('.an-cms-side,.an-motiv-dock,dialog.an-phone-object[open]')]
      .filter(n => n.getClientRects().length).map(n => n.getBoundingClientRect());
    const bottom = Math.min(r.bottom, ...overlays.filter(b => b.bottom > r.top).map(b => b.top));
    return { x: r.left + r.width * .85, start: Math.min(bottom - 12, r.top + 180), end: r.top + 60 };
  });
  expect(point.start - point.end).toBeGreaterThan(30);
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: point.x, y: point.start }] });
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: point.x, y: point.start + (point.end - point.start) * i / 8 }] });
      await page.waitForTimeout(20);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally { await cdp.detach(); }
}

for (const kind of ['drinks', 'weekly']) {
  test(`TC-F75-01: native Touchgesten scrollen unter offenen Eigenschaften (${kind})`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, serviceWorkers: 'block' });
    try {
      const page = await context.newPage(), state = await setup(page);
      await page.goto(BASE + '/angebote.html');
      await openPreview(page, kind, 6);
      const picture = page.locator('.an-split-picture'), status = await page.locator('#an-state').textContent(), writes = state.writes.length;
      for (const group of ['peek', 'template', 'background', 'card', 'accent']) {
        if (group !== 'peek') await page.locator('[data-sheet-chip=' + group + ']').click();
        await picture.evaluate(node => { node.scrollTop = 0; });
        await swipePreview(page);
        await expect.poll(() => picture.evaluate(node => node.scrollTop), group).toBeGreaterThan(20);
        await page.waitForTimeout(250);
        expect(await picture.evaluate(node => node.scrollTop), group).toBeGreaterThan(20);
        expect(await page.locator('#an-state').textContent()).toBe(status);
        if (group !== 'peek') await setSheetRest(page, 'peek');
      }
      expect(state.writes).toHaveLength(writes); expect(state.errors).toEqual([]);
    } finally { await context.close(); }
  });

  test(`TC-F75-02: mobiles Objektblatt zeigt Live-Pixel und Undo/Redo (${kind})`, async ({ page }) => {
    const state = await setup(page);
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto(BASE + '/angebote.html');
    await openPreview(page, kind, 6, true);
    const pixels = async () => require('node:crypto').createHash('sha256')
      .update(await page.locator('.an-split-picture .an-stage:visible canvas').evaluate(node => node.toDataURL())).digest('hex');
    const writes = state.writes.length;
    const properties = page.locator('.an-object-inline:not([hidden])');
    const undo = page.locator('[data-phone-history=undo]');
    const redo = page.locator('[data-phone-history=redo]');
    await pickElement(page, kind, kind === 'weekly' ? 'Bezeichnung' : 'Artikelname');
    await page.locator('#an-selection-host [data-preview-properties-for]').click();
    await expect(properties).toBeVisible();
    const before = await pixels(), scale = properties.locator('[data-object-scale]');
    await scale.evaluate(node => {
      node.value = '120';
      node.dispatchEvent(new Event('input', { bubbles: true }));
      node.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await expect.poll(pixels).not.toBe(before);
    await expect(undo).toBeEnabled();
    await undo.click();
    await expect(scale).toHaveValue('100');
    await expect(redo).toBeEnabled();
    await redo.click();
    await expect(scale).toHaveValue('120');
    await undo.click();
    await expect(scale).toHaveValue('100');
    await properties.locator('[data-object-inline-close]').click();
    await expect(properties).toBeHidden();
    expect(state.writes).toHaveLength(writes); expect(state.errors).toEqual([]);
  });
}

test('TC-F75-03: Mobile Vorschau bleibt unter offenen Stilblaettern erreichbar', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 6);
  const phone = await page.locator('#an-root').evaluate(node => node.classList.contains('an-phone-design'));
  if (!phone) {
    await pickElement(page, 'weekly', 'Bezeichnung');
    const selectedId = await page.locator('.an-weekly-tools [data-preview-element]').inputValue();
    await page.locator('[data-preview-select="' + selectedId + '"]').first().click();
    const properties = page.locator('.an-object-inline:not([hidden])');
    await expect(properties).toBeVisible();
    expect(await properties.evaluate(node => node.matches(':modal'))).toBe(false);
    await expect(page.locator('.an-split-picture')).toBeVisible();
    await properties.locator('[data-object-inline-close]').click();
    expect(state.errors).toEqual([]);
    return;
  }
  await setSheetRest(page, 'peek');
  const picture = page.locator('.an-split-picture'), before = await picture.boundingBox();
  const zoom = await page.locator('.an-zoombar output').textContent();
  const end = await picture.evaluate(node => {
    node.scrollTop = node.scrollHeight;
    return { top: node.scrollTop, height: node.clientHeight, scrollHeight: node.scrollHeight };
  });
  expect(end.top).toBeGreaterThan(0);
  expect(end.top + end.height).toBeGreaterThanOrEqual(end.scrollHeight);
  for (const group of ['template', 'background', 'card', 'accent']) {
    await page.locator('[data-sheet-chip=' + group + ']').click();
    await expect(picture).toBeVisible();
    await expect.poll(() => picture.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
    expect(await picture.boundingBox()).toEqual(before);
    expect(await page.locator('.an-zoombar output').textContent()).toBe(zoom);
    await page.screenshot({ path: test.info().outputPath('f75-last-tile-' + group + '.png') });
    await setSheetRest(page, 'peek');
  }
  expect(state.errors).toEqual([]);
});

test('TC-F75-04: Ausstehende Live-Vorschau nach Abbrechen und Schliessen erzeugt keinen Fehlerdialog', async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2);
  const writes = state.writes.length;
  await page.locator('[data-sheet-chip=text]').click();
  await page.evaluate(() => {
    const original = window.AngeboteDesign.previewChoices;
    let delay = true;
    window.AngeboteDesign.previewChoices = async function (...args) {
      const result = await original.apply(this, args);
      if (delay) {
        delay = false;
        await new Promise(resolve => { window.releasePreview = resolve; });
      }
      return result;
    };
  });
  await page.locator('dialog.an-phone-object[open] input[type=color]').first().evaluate(node => {
    node.value = '#1267d9'; node.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect.poll(() => page.evaluate(() => typeof window.releasePreview)).toBe('function');
  await page.goBack();
  await expect(page.locator('dialog.an-phone-object[open]')).toHaveCount(0);
  await page.locator('#an-overview').click();
  await expect(page.locator('.an-cms-preview-modal')).toHaveCount(0);
  await page.evaluate(() => {
    window.releasePreview();
    return new Promise(resolve => requestAnimationFrame(resolve));
  });
  await expect(page.getByRole('heading', { name: 'Das hat leider nicht geklappt', exact: true })).toHaveCount(0);
  expect(state.writes).toHaveLength(writes); expect(state.errors).toEqual([]);
});
test('TC-F78-03: Textbreite bleibt beim Artikel und Ausgabeziel, mit Speicherruecklauf und Reset', async ({ page }) => {
  const state = await setup(page);
  await page.route('**/api/cms-config', route => route.fulfill({ json: { success: true, data: {
    feature_flags: { kiosk_werbebilder: true },
    design_config: { plakat_inline: { nameWidth: 125 }, flyer_inline: { nameWidth: 90 } },
  } } }));
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 2);
  await setTarget(page, 'sheet'); await showTab(page, 'Element'); await openSheet(page);
  await pickElement(page, 'weekly', /Bezeichnung/);
  const input = page.locator('.an-weekly-tools [data-preview-width]');
  await expect(input).toHaveValue('125');
  const initial = structuredClone(state.writes[0]);
  const firstKey = initial.items[0].layout_key || initial.items[0].name.toLowerCase().replace(/\s+/g, '_');
  const secondKey = initial.items[1].layout_key || initial.items[1].name.toLowerCase().replace(/\s+/g, '_');
  await input.fill('60'); await input.dispatchEvent('change');
  await expect.poll(() => page.locator('#an-stage-canvas').evaluate(canvas =>
    canvas._weeklyElements.find(entry => entry.ovKey === 'name').widthPercent)).toBe(60);
  await saveDesign(page);
  const saved = state.writes.at(-1);
  expect(saved.items).toEqual(initial.items);
  expect(saved.layout.cms.plakat_article_overrides[firstKey].nameWidth).toBe(60);
  expect(saved.layout.cms.plakat_article_overrides[secondKey]).toEqual(initial.layout.cms.plakat_article_overrides[secondKey]);
  expect(saved.layout.cms.targets.card.config.plakat_inline.nameWidth).toBe(125);
  expect(saved.layout.cms.targets.single.config.flyer_inline.nameWidth).toBe(90);
  await page.locator('#an-overview').click();
  await page.goto(BASE + '/angebote.html'); await allWeeks(page);
  await page.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true }).click();
  await toDesign(page); await setTarget(page, 'sheet'); await showTab(page, 'Element'); await openSheet(page);
  await pickElement(page, 'weekly', /Bezeichnung/);
  await expect(input).toHaveValue('60');
  await page.locator('.an-weekly-tools [data-x-reset=element]').click();
  await expect(input).toHaveValue('125');
  await setTarget(page, 'single'); await showTab(page, 'Element'); await openSheet(page);
  await pickElement(page, 'weekly', /Bezeichnung/);
  await expect(input).toHaveValue('90');
  expect(state.writes).toHaveLength(2);
  expect(state.errors).toEqual([]);
});

test('TC-F74-02: Markierung der Aktionsbereiche folgt Ausgabe und Gestaltung', async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 2);
  await page.reload();
  await allWeeks(page);
  await page.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true }).click();
  const root = page.locator('#an-root'), nav = root.locator('.an-main-steps');
  const output = nav.locator('[data-action-area=output]');
  const design = nav.locator('[data-action-area=design]');
  const writes = state.writes.length;
  await expect(output).toHaveAttribute('aria-pressed', 'true');
  await expect(root.locator('.an-output-bar')).toBeVisible();
  const activeBackground = await output.evaluate(button => getComputedStyle(button).backgroundColor);
  await toDesign(page);
  await expect(design).toHaveAttribute('aria-pressed', 'true');
  await expect(output).toHaveAttribute('aria-pressed', 'false');
  await expect(nav.locator('[aria-pressed=true]')).toHaveCount(1);
  await expect(root.locator('.an-output-bar')).toBeHidden();
  if (await design.isVisible()) {
    await expect(design).toHaveCSS('background-color', activeBackground);
    await expect(output).not.toHaveCSS('background-color', activeBackground);
  }
  await selectArea(root, 'output');
  await expect(output).toHaveAttribute('aria-pressed', 'true');
  await expect(design).toHaveAttribute('aria-pressed', 'false');
  await expect(nav.locator('[aria-pressed=true]')).toHaveCount(1);
  await expect(root.locator('.an-output-bar')).toBeVisible();
  expect(state.writes).toHaveLength(writes);
  expect(state.errors).toEqual([]);
});

test('TC-F85-01: Aktionsbuttons bleiben in der Karte, Texte in ihrem Button', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  state.actions.set('AKT-F85', seededAction('AKT-F85', 'Telefonkarte mit sehr langem Aktionstitel für die Probe', '2026-11-16', '2026-11-21'));
  await page.goto(BASE + '/angebote.html');
  const card = page.locator('.an-overview-action').first();
  await expect(card).toBeVisible();
  for (const [width, height, enlarged] of [[320, 568], [360, 640], [375, 667], [390, 844], [768, 1024], [1280, 800], [375, 667, true]]) {
    await page.setViewportSize({ width, height });
    await expect(card).toBeVisible();
    if (enlarged) await card.locator('.cms-akt-btns button').evaluateAll(buttons => buttons.forEach(button => { button.style.fontSize = '18px'; }));
    const geometry = await card.evaluate((node) => {
      const frame = node.getBoundingClientRect(), box = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
      return { frame: { x: frame.x, w: frame.width },
        buttons: [...node.querySelectorAll('.cms-akt-primary>button, .cms-akt-secondary>button, .cms-akt-secondary>.an-action-more>summary')].map((el) => ({
          ...box(el), label: el.getAttribute('aria-label') || el.textContent.trim(), clipped: el.scrollWidth > el.clientWidth + 1,
          textOutside: [...el.querySelectorAll('.an-action-label')].some((label) => {
            const l = label.getBoundingClientRect(), b = el.getBoundingClientRect(); return l.left < b.left - 1 || l.right > b.right + 1;
          }),
          labelClipped: [...el.querySelectorAll('.an-action-label')].some(label => label.scrollWidth > label.clientWidth + 1),
          visibleLabel: [...el.querySelectorAll('.an-action-label')].map(label => label.textContent.trim()).join('') })),
        pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth };
    });
    const where = width + ': ';
    expect(geometry.buttons.map((b) => b.label)).toEqual(['Bearbeiten', 'Vorschau/Ausgabe', 'Teilen', 'Waage', 'Aktion löschen', 'Weitere Aktionsfunktionen']);
    for (const b of geometry.buttons) {
      expect(b.x, where + b.label).toBeGreaterThanOrEqual(geometry.frame.x - 1);
      expect(b.x + b.w, where + b.label).toBeLessThanOrEqual(geometry.frame.x + geometry.frame.w + 1);
      expect(b.h, where + b.label).toBeGreaterThanOrEqual(32);
      expect(b.clipped, where + b.label + ' gekürzt statt überlaufend').toBe(false);
      expect(b.textOutside, where + b.label).toBe(false);
      expect(b.labelClipped, where + b.label + ' muss vollständig lesbar sein').toBe(false);
    }
    expect(geometry.pageOverflow, where + 'Seite verschiebt sich').toBe(false);
    if (geometry.frame.w <= 560) {
      const [edit, preview, share, scale, remove, more] = geometry.buttons;
      expect(Math.abs(edit.y - preview.y), where + 'erste Reihe').toBeLessThanOrEqual(1);
      expect(Math.abs(share.y - scale.y), where + 'zweite Reihe').toBeLessThanOrEqual(1);
      expect(Math.abs(remove.y - more.y), where + 'dritte Reihe').toBeLessThanOrEqual(1);
      expect(remove.y - share.y - share.h, where + 'Abstand zur dritten Reihe').toBeGreaterThanOrEqual(8);
      expect(scale.x - share.x - share.w, where + 'Abstand Teilen/Waage').toBeGreaterThanOrEqual(8);
      expect(more.x - remove.x - remove.w, where + 'Abstand Löschen/Mehr').toBeGreaterThanOrEqual(8);
      expect(share.visibleLabel).toBe('Teilen'); expect(scale.visibleLabel).toBe('Waage');
      expect(share.y).toBeGreaterThan(edit.y + edit.h - 1);
      expect(Math.abs(edit.w - preview.w), where + 'gleich breit').toBeLessThanOrEqual(1);
      expect(remove.w, where + 'Löschen').toBeGreaterThanOrEqual(44); expect(more.w, where + 'Mehr').toBeGreaterThanOrEqual(44);
      if (width < 600) for (const b of geometry.buttons) expect(b.h, where + b.label).toBeGreaterThanOrEqual(44);
    }
    if (width === 375) await page.screenshot({ path: test.info().outputPath('telefonkarte.png'), fullPage: true });
  }
  expect(state.writes).toHaveLength(0); expect(state.errors).toEqual([]);
});

test('TC-F86-01: Menü „Aktionsdaten ändern“ öffnet die Erfassung mit sichtbaren Aktionsdaten', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  state.actions.set('AKT-F86', seededAction('AKT-F86', 'Alte Aktion', '2026-11-16', '2026-11-21'));
  await page.goto(BASE + '/angebote.html');
  const card = page.locator('.an-overview-action').first();
  await card.locator('.an-action-more>summary').click();
  await card.getByRole('button', { name: 'Aktionsdaten ändern', exact: true }).click();
  const dlg = page.locator('.an-cms-capture');
  await expect(dlg.locator('[data-meta=title]')).toBeVisible();
  await expect(dlg.locator('[data-meta=title]')).toHaveValue('Alte Aktion');
  await dlg.locator('[data-meta=title]').fill('Neue Aktion');
  await dlg.locator('[data-meta=valid_to]').fill('2026-11-22');
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.locator('.an-cms-workspace')).toBeVisible();
  expect(state.writes.at(-1)).toMatchObject({ title: 'Neue Aktion', valid_to: '2026-11-22' });
  expect(state.errors).toEqual([]);
});

test('TC-F86-02/03: Aktionsdaten in Gestaltung und Ausgabe ändern die Vorschau, sind rückgängig und speicherbar', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  state.actions.set('AKT-F86B', seededAction('AKT-F86B', 'Erster Titel', '2026-11-16', '2026-11-21'));
  await page.goto(BASE + '/angebote.html');
  await page.evaluate(() => {
    const original = CanvasRenderingContext2D.prototype.fillText; window.__texts = [];
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) { window.__texts.push(String(text)); return original.call(this, text, ...rest); };
  });
  await page.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true }).click();
  const root = page.locator('#an-root'), strip = root.locator('.an-meta-strip');
  await expect(strip).toBeVisible();
  await expect(strip.locator('[data-meta-title]')).toHaveText('Erster Titel');
  await expect(strip.locator('[data-meta-period]')).toContainText('16.11.2026 – 21.11.2026');
  const panel = strip.locator('.an-meta-panel');
  await expect(panel).toBeHidden();
  const edit = strip.locator('[data-meta-edit]');
  await edit.click();
  await expect(panel).toBeVisible();
  await page.evaluate(() => { window.__texts.length = 0; });
  await strip.locator('[data-meta-field=title]').fill('Zweiter Titel');
  await expect(strip.locator('[data-meta-title]')).toHaveText('Zweiter Titel');
  await expect.poll(() => page.evaluate(() => window.__texts.some((text) => text.includes('Zweiter Titel')))).toBe(true);
  await strip.locator('[data-meta-field=valid_to]').fill('2026-11-10');
  await expect(strip.locator('[data-meta-note]')).toContainText('liegt vor');
  await strip.locator('[data-meta-field=valid_to]').fill('2026-11-25');
  await expect(strip.locator('[data-meta-note]')).toHaveText('');
  await selectArea(root, 'output');
  await expect(strip).toBeVisible();
  if (!(await panel.isVisible())) await edit.click();
  await expect(panel).toBeVisible();
  await strip.locator('[data-meta-field=title]').fill('Dritter Titel');
  await expect(strip.locator('[data-meta-title]')).toHaveText('Dritter Titel');
  await expect(strip.locator('[data-meta-period]')).toContainText('25.11.2026');
  const density = strip.locator('[data-meta-density]');
  await expect(density).toBeVisible();
  await density.selectOption('6');
  await expect(strip.locator('[data-meta-period]')).toContainText('6 Kacheln je Seite');
  await selectArea(root, 'design');
  await saveButton(page).click();
  await expect.poll(() => state.writes.length).toBe(1);
  expect(state.writes[0]).toMatchObject({ title: 'Dritter Titel', valid_to: '2026-11-25' });
  expect(state.writes[0].layout.density).toBe(6);
  expect(state.errors).toEqual([]);
});

test('TC-F88-01: Datumsfelder zeigen überall das deutsche Datum, der Wert bleibt ISO', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  const dlg = await create(page, 'drinks');
  const from = dlg.locator('[data-meta=valid_from]'), shown = dlg.locator('[data-meta=valid_from] + .de-datum-anzeige');
  await expect(shown).toBeVisible();
  const typography = element => {
    const s = getComputedStyle(element); return [s.fontFamily, s.fontSize, s.fontWeight];
  };
  const titleFont = await dlg.locator('[data-meta=title]').evaluate(typography);
  await expect.poll(() => from.evaluate(typography)).toEqual(titleFont);
  await expect.poll(() => shown.evaluate(typography)).toEqual(titleFont);
  await dlg.screenshot({ path: test.info().outputPath('datumsfelder.png') });
  await expect(shown).toHaveText(/^\d{2}\.\d{2}\.\d{4}$/);
  await from.fill('2026-12-05');
  await expect(from).toHaveValue('2026-12-05');
  await expect(shown).toHaveText('05.12.2026');
  await from.evaluate((input) => { input.value = '2026-12-24'; });
  await expect(shown).toHaveText('24.12.2026');
  await from.evaluate((input) => { input.value = ''; });
  await expect(shown).toHaveText('TT.MM.JJJJ');
  await from.evaluate(input => { input.style.setProperty('font', '18px Arial', 'important'); });
  await expect.poll(() => shown.evaluate(typography)).toEqual(['Arial', '18px', '400']);
  expect(state.errors).toEqual([]);
});

test('TC-F87-04: gespeicherte Getränkeaktion öffnet die verbesserte Vorschau ohne Schreibzugriff', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  const data = await page.evaluate(() => {
    const M = window.AngeboteModel, data = M.blank('drinks');
    data.title = 'Getränkeangebote KW 51/52'; data.valid_from = '2026-11-16'; data.valid_to = '2026-11-21';
    data.items = Array.from({ length: 4 }, () => Object.assign(M.item(), {
      name: 'AUGUSTINER HELL 20X0,5l', price_cents: 1699, old_price_cents: 2099,
      units: 20, volume_ml: 500, packaging: 'Mehrweg', deposit_cents: 310 }));
    M.applyTemplate(data); delete data.layout.decoration.tile_separation;
    data.layout.pages[0].elements = data.layout.pages[0].elements.filter(e => !(e.type === 'shape' && e.item_id && e.h === 6));
    data.items.forEach(item => {
      const own = data.layout.pages[0].elements.filter(e => e.item_id === item.id);
      const card = own.find(e => e.type === 'shape');
      own.find(e => e.type === 'price').y = card.y + 260;
    });
    return data;
  });
  state.actions.set('AKT-BESTAND', { ...data, aktion_id: 'AKT-BESTAND' });
  const saved = JSON.stringify(state.actions.get('AKT-BESTAND'));
  await page.goto(BASE + '/angebote.html');
  await page.evaluate(() => {
    const M = window.AngeboteModel, render = M.render;
    M.render = async (...args) => { const result = await render(...args); window.__drinkPreview = structuredClone(args[0]); return result; };
  });
  await page.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__drinkPreview?.layout.decoration?.tile_separation)).toBe(true);
  const preview = await page.evaluate(() => window.__drinkPreview);
  expect(preview.items.map(it => [it.name, it.price_cents])).toEqual(data.items.map(it => [it.name, it.price_cents]));
  expect(preview.layout.pages[0].elements.filter(e => e.item_id && e.type === 'shape' && e.h === 6)).toHaveLength(4);
  expect(preview.layout.pages[0].elements.filter(e => e.type === 'price').every(e => {
    const card = preview.layout.pages[0].elements.find(c => c.item_id === e.item_id && c.type === 'shape');
    return e.y - card.y < 200;
  })).toBe(true);
  await toDesign(page);
  const root = page.locator('#an-root');
  if (page.viewportSize().width < 640) await root.locator('[data-sheet-cycle]').click();
  await expect(root.locator('#an-select-element')).toBeHidden();
  await expect(root.locator('.an-native-tools')).toHaveJSProperty('open', false);
  const list = root.locator('.an-preview-selection').first();
  await list.evaluate(node => { node.open = true; });
  await openPreviewProperties(list, /^Preis(?: · .*)?$/);
  await expect(root.locator('.an-object-inline[data-priced] .an-price-panel')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('bestand-drinks-preisschild.png') });
  expect(JSON.stringify(state.actions.get('AKT-BESTAND'))).toBe(saved);
  expect(state.writes).toHaveLength(0); expect(state.errors).toEqual([]);
});

test('TC-F81-06: Vorschauklick wechselt zum passenden Eigenschaftenrahmen der Kachel', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 4, true, 4);
  const root = page.locator('#an-root');
  await workspaceView(root.locator('.an-cms-workspace'), 'split');
  const entries = await root.locator('#an-stage-canvas').evaluate(canvas => {
    const items = [...new Set(canvas._offerElements.filter(e => e.item_id).map(e => e.item_id))];
    return Object.fromEntries(['image', 'price', 'name', 'old_price', 'discount'].map(type => {
      const element = canvas._offerElements.find(e => e.type === type && e.item_id === items[type === 'image' ? 0 : 1]);
      return [type, { id: element.id, itemId: element.item_id }];
    }));
  });
  async function clickElement(type, modifiers = [], gesture = 'mouse') {
    const { id } = entries[type], hit = root.locator('[data-select="' + id + '"]');
    const point = await previewElementPoint(hit);
    if (gesture === 'touch') return page.touchscreen.tap(point.x, point.y);
    if (gesture === 'cancel') {
      const session = await page.context().newCDPSession(page);
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
      await session.detach();
      return;
    }
    for (const modifier of modifiers) await page.keyboard.down(modifier);
    await page.mouse.move(point.x, point.y); await page.mouse.down();
    await page.waitForTimeout(250);
    await page.mouse.up();
    for (const modifier of modifiers) await page.keyboard.up(modifier);
  }
  const writes = state.writes.length;
  for (const [type, group] of [['image', 'image'], ['price', 'price'], ['name', 'text'], ['old_price', 'old'], ['discount', 'marker']]) {
    await clickElement(type);
    await expect(root.locator('#an-hit-layer .an-selected')).toHaveCount(1);
    await expect(root.locator('[data-select="' + entries[type].id + '"]')).toHaveClass('an-selected');
    await expect(root.locator('.an-object-inline:not([hidden])')).toHaveAttribute('data-object-group', group);
    await expect(root.locator('#an-design-item')).toHaveValue(entries[type].itemId);
  }
  await clickElement('price', ['Shift']);
  await expect(root.locator('#an-hit-layer .an-selected')).toHaveCount(2);
  if (await root.evaluate(node => node.classList.contains('an-desktop-design'))) {
    await expect(root.locator('.an-object-inline:not([hidden])')).toHaveCount(0);
    await expect(root.locator('.an-preview-selection')).toBeVisible();
    await expect(root.locator('.an-preview-selection [data-preview-align=left]')).toBeEnabled();
  } else await expect(root.locator('.an-object-inline:not([hidden])')).toHaveAttribute('data-object-group', 'marker');
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) {
    await clickElement('image', [], 'touch');
    await expect(root.locator('.an-object-inline:not([hidden])')).toHaveAttribute('data-object-group', 'image');
    await clickElement('price', [], 'touch');
    await expect(root.locator('.an-object-inline:not([hidden])')).toHaveAttribute('data-object-group', 'price');
    await expect(root.locator('#an-design-item')).toHaveValue(entries.price.itemId);
    await clickElement('name', [], 'cancel');
    await expect(root.locator('.an-object-inline:not([hidden])')).toHaveAttribute('data-object-group', 'price');
    await expect(root.locator('[data-select="' + entries.price.id + '"]')).toHaveClass('an-selected');
  }
  expect(state.writes).toHaveLength(writes);
  expect(state.errors).toEqual([]);
});

test('TC-F81-07: Rechtsklick erhält Mehrfachauswahl und aktiviert Ausrichten', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2, true, 4);
  const root = page.locator('#an-root');
  await workspaceView(root.locator('.an-cms-workspace'), 'split');
  await showTab(page, 'Element');
  const ids = await root.locator('#an-stage-canvas').evaluate(canvas =>
    ['image', 'price', 'name'].map(type => canvas._offerElements.find(e => e.type === type).id));
  const price = root.locator('[data-select="' + ids[1] + '"]'), menu = root.locator('.an-context-menu');
  async function rightClick(hit) {
    const point = await previewElementPoint(hit);
    await page.mouse.click(point.x, point.y, { button: 'right' });
  }
  async function mark(id, additive = false) {
    const point = await previewElementPoint(root.locator('[data-select="' + id + '"]'));
    if (additive) await page.keyboard.down('Shift');
    await page.mouse.click(point.x, point.y);
    if (additive) await page.keyboard.up('Shift');
  }
  await mark(ids[0]);
  await mark(ids[1], true);
  await rightClick(price);
  await expect(root.locator('#an-hit-layer .an-selected')).toHaveCount(2);
  await expect(menu.locator('[data-cm-align=left]')).toBeEnabled();
  await expect(menu.locator('[data-cm-align=distribute-x]')).toBeDisabled();
  await menu.press('Escape');
  await expect.poll(() => page.evaluate(() => !!history.state?.anMenu)).toBe(false);
  await mark(ids[2], true);
  await rightClick(price);
  await expect(root.locator('#an-hit-layer .an-selected')).toHaveCount(3);
  await expect(menu.locator('[data-cm-align=distribute-x]')).toBeEnabled();
  await menu.locator('[data-cm-align=left]').click();
  await expect(menu).toBeHidden();
  await expect.poll(() => page.evaluate(() => !!history.state?.anMenu)).toBe(false);
  await expect(root.locator('.an-cms-workspace')).toBeVisible();
  await expect.poll(() => root.locator('#an-stage-canvas').evaluate((canvas, ids) => {
    const xs = ids.map(id => canvas._offerElements.find(e => e.id === id).x);
    return Math.max(...xs) - Math.min(...xs);
  }, ids)).toBeLessThan(.02);
  const otherId = await root.locator('#an-stage-canvas').evaluate((canvas, ids) =>
    canvas._offerElements.find(e => e.type === 'price' && !ids.includes(e.id)).id, ids);
  await rightClick(root.locator('[data-select="' + otherId + '"]'));
  await expect(root.locator('#an-hit-layer .an-selected')).toHaveCount(1);
  await expect(menu.locator('[data-cm-align=left]')).toBeDisabled();
  await expect(menu.locator('[data-cm-more]')).toBeHidden();
  expect(state.writes).toHaveLength(1); expect(state.errors).toEqual([]);
});

test('TC-F81-08: Kontextmenü schließt ohne den Angebotsdialog zu verlassen', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2, true, 4);
  const root = page.locator('#an-root');
  await workspaceView(root.locator('.an-cms-workspace'), 'split');
  const phone = await root.evaluate(node => node.classList.contains('an-cms-phone'));
  const workspace = root.locator('.an-cms-workspace');
  if (phone && await root.locator('[data-sheet-close]').isVisible()) {
    await root.locator('[data-sheet-close]').click();
    await expect.poll(() => page.evaluate(() => history.state?.angeboteLayer)).not.toBe('sheet');
  }
  const id = await root.locator('#an-stage-canvas').evaluate(canvas =>
    canvas._offerElements.find(e => e.type === 'price').id);
  const hit = root.locator('[data-select="' + id + '"]'), menu = root.locator('.an-context-menu');
  for (const close of ['outside', 'escape', 'properties', 'back']) {
    const before = await page.evaluate(() => history.state);
    const point = await previewElementPoint(hit);
    await page.mouse.click(point.x, point.y, { button: 'right' });
    await expect(menu).toBeVisible();
    const length = await page.evaluate(() => history.length);
    await hit.dispatchEvent('contextmenu', { button: 2, clientX: 100, clientY: 100 });
    expect(await page.evaluate(() => history.length)).toBe(length);
    if (close === 'outside') await page.mouse.click(1, 1);
    else if (close === 'escape') await menu.press('Escape');
    else if (close === 'properties') await menu.locator('[data-cm-props]').click();
    else await page.goBack();
    await expect(menu).toBeHidden();
    if (close === 'properties' && phone) {
      await expect(workspace).toHaveClass(/an-motiv-sheet-open/);
      await expect.poll(() => page.evaluate(() => history.state)).toEqual({ angeboteLayer: 'sheet' });
      await page.goBack();
      await expect(workspace).toHaveAttribute('data-sheet-rest', 'peek');
    }
    await expect.poll(() => page.evaluate(() => history.state)).toEqual(before);
    await expect(page.locator('.an-cms-preview-modal[open]'), close).toBeVisible();
    await expect(root.locator('.an-cms-workspace')).toBeVisible();
    if (close === 'properties') await expect(root.locator('.an-object-inline:not([hidden])')).toHaveAttribute('data-object-group', 'price');
  }
  await page.goBack();
  await expect(page.locator('.an-cms-preview-modal[open]')).toHaveCount(0);
  if (!phone) await expect(root).not.toHaveClass(/an-desktop-design/);
  expect(state.writes).toHaveLength(1); expect(state.errors).toEqual([]);
});

test('TC-F97-01: Desktop folgt dem Mockup mit exklusiven Objektgruppen und kompakten Menüs', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop');
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'drinks', 2, true, 4);
  const root = page.locator('#an-root'), workspace = root.locator('.an-cms-workspace');
  await expect(root).toHaveClass(/an-desktop-design/);
  await workspaceView(workspace, 'split');
  await expect(root.locator('.an-cms-tabbar')).toBeHidden();
  await expect(root.locator('.an-preview-selection')).toBeHidden();
  const side = await workspace.locator('.an-split-tools').boundingBox(), whole = await workspace.boundingBox();
  expect(side.width).toBeLessThanOrEqual(whole.width / 2);
  const modes = workspace.locator('[data-desktop-mode]');
  await expect(modes).toHaveCount(2);
  await expect(modes.first()).toBeVisible();
  await expect(modes.last()).toBeVisible();
  const modeBoxes = await modes.evaluateAll(buttons => buttons.map(button => {
    const box = button.getBoundingClientRect(); return { y: box.y, height: box.height };
  }));
  expect(modeBoxes[0]).toEqual(modeBoxes[1]);
  const targets = root.locator('.an-desktop-target');
  await targets.locator('summary').click();
  await expect(targets.locator('[data-desktop-target]')).toHaveCount(5);
  const rows = await targets.locator('div button').evaluateAll(buttons => buttons.map(button => {
    const style = getComputedStyle(button); return { align: style.textAlign, justify: style.justifyContent, shadow: style.boxShadow };
  }));
  expect(rows.every(row => row.align === 'left' && row.justify === 'flex-start' && row.shadow === 'none')).toBe(true);
  await targets.locator('[data-desktop-target=sheet]').click();
  await expect(targets).not.toHaveAttribute('open', '');
  const id = await root.locator('#an-stage-canvas').evaluate(canvas => canvas._offerElements.find(element => element.type === 'old_price').id);
  const hit = root.locator('[data-select="' + id + '"]');
  let point = await previewElementPoint(hit);
  await page.mouse.click(point.x, point.y);
  const panel = root.locator('.an-object-inline:not([hidden])');
  await expect(panel).toHaveAttribute('data-object-group', 'old');
  await expect(panel.locator('[data-desktop-property]').first()).toHaveAttribute('data-desktop-property', 'object');
  await expect(panel.locator('[data-desktop-property=object]')).toHaveAttribute('open', '');
  const opened = root.locator('.an-desktop-group[open],[data-desktop-property][open]');
  await expect(opened).toHaveCount(1);
  await root.locator('[data-desktop-jump=look]').click();
  await expect(root.locator('[data-desktop-group=style]')).toHaveAttribute('open', '');
  await expect(opened).toHaveCount(1);
  point = await previewElementPoint(hit);
  await page.mouse.click(point.x, point.y, { button: 'right' });
  const menu = root.locator('.an-context-menu');
  await expect(menu).toBeVisible();
  await expect(menu.locator('[data-cm-more]')).toBeHidden();
  const menuBox = await menu.boundingBox();
  expect(menuBox.width).toBeLessThanOrEqual(300);
  expect(await menu.evaluate(node => getComputedStyle(node).fontSize)).toBe('13px');
  const controls = await menu.locator('input,select,button').evaluateAll(nodes => nodes.filter(node => node.getClientRects().length).map(node => ({
    tag: node.tagName, text: node.textContent.trim(), type: node.type,
    height: node.getBoundingClientRect().height, font: getComputedStyle(node).fontSize
  })));
  expect(controls.length).toBeGreaterThan(0);
  expect.soft(controls.filter(control => control.height > 32 || control.font !== (control.tag === 'BUTTON' ? '12px' : '13px'))).toEqual([]);
  await menu.locator('[data-cm-props]').click();
  await expect(menu).toBeHidden();
  await expect(panel.locator('[data-desktop-property=object]')).toHaveAttribute('open', '');
  await expect(opened).toHaveCount(1);
  expect(state.writes).toHaveLength(1);
  expect(state.errors).toEqual([]);
});

for (const kind of ['drinks', 'weekly']) test(`TC-F97-05: Schriftliste und Segoe UI bleiben nach Speichern und Laden erhalten (${kind})`, async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop');
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, kind, 2, true, kind === 'drinks' ? 4 : undefined);
  const root = page.locator('#an-root');
  await workspaceView(root.locator('.an-cms-workspace'), 'split');
  const fonts = ['Arial', 'Segoe UI', 'Calibri', 'Aptos', 'Georgia', 'Verdana', 'Trebuchet MS'];
  expect(await page.evaluate(() => window.AngeboteModel.fonts)).toEqual(fonts);
  async function selectText() {
    const id = await root.locator('#an-stage-canvas').evaluate((canvas, kind) => kind === 'weekly'
      ? canvas._weeklyElements.find(entry => entry.ovKey === 'name').id
      : canvas._offerElements.find(entry => entry.type === 'name').id, kind);
    const selector = kind === 'weekly' ? '[data-preview-select]' : '[data-select]';
    const hit = root.locator(selector.slice(0, -1) + '="' + id + '"]');
    const point = await previewElementPoint(hit, selector);
    await page.mouse.click(point.x, point.y);
  }
  await selectText();
  const panel = root.locator('.an-object-inline:not([hidden])');
  await expect(panel).toHaveAttribute('data-object-group', 'text');
  const allFonts = await root.locator('select[data-style=font],select[data-style=old_price_font],select[data-cms-config$=nameFont],select[data-element-prop=font]')
    .evaluateAll(selects => selects.map(select => Array.from(select.options, option => option.value)));
  expect(allFonts.length).toBeGreaterThan(0);
  for (const options of allFonts) expect(options).toEqual(fonts);
  const font = panel.locator(kind === 'weekly' ? 'select[data-cms-config=plakat_nameFont]' : 'select[data-style=font]');
  await expect(font).toBeVisible();
  const canvas = root.locator('#an-stage-canvas'), initial = await canvas.evaluate(node => node.toDataURL());
  await font.selectOption('Segoe UI');
  await expect(font).toHaveValue('Segoe UI');
  await expect.poll(() => canvas.evaluate(node => node.toDataURL())).not.toBe(initial);
  await saveDesign(page);
  await expect.poll(() => state.writes.length).toBe(2);
  const saved = state.writes.at(-1);
  expect(kind === 'weekly' ? saved.layout.cms.config.plakat_nameFont : saved.layout.font).toBe('Segoe UI');
  await page.reload();
  await allWeeks(page);
  await page.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true }).click();
  await toDesign(page);
  await workspaceView(root.locator('.an-cms-workspace'), 'split');
  await selectText();
  await expect(font).toBeVisible();
  await expect(font).toHaveValue('Segoe UI');
  expect(state.writes).toHaveLength(2);
  expect(state.errors).toEqual([]);
});

test('TC-F97-06: Eigene Desktop-Vorlage speichert, ersetzt und meldet API-Fehler ohne Erfolg', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop');
  const state = await setup(page);
  const initialPresets = {
    flyer: [{ name: 'Erhaltener Einzelflyer', ts: 1, data: { flyer_nameFont: 'Georgia', flyer_nameColor: '#345678' } }],
    plakat: [{ name: 'Erhaltenes Plakat', ts: 2, data: { plakat_nameFont: 'Verdana', plakat_decoBgColor: '#234567' } }]
  };
  let presets = structuredClone(initialPresets), failPost = false;
  const posts = [], reads = [];
  await page.route('**/api/cms-config', async route => {
    const request = route.request();
    if (request.method() === 'GET') {
      reads.push(structuredClone(presets));
      return route.fulfill({ json: { success: true, data: {
        feature_flags: { kiosk_werbebilder: true }, design_config: {}, design_presets: structuredClone(presets)
      } } });
    }
    if (request.method() === 'POST') {
      const body = request.postDataJSON(); posts.push(structuredClone(body));
      if (body.name !== 'design_presets' || !body.wert || !Array.isArray(body.wert.flyer) || !Array.isArray(body.wert.plakat))
        return route.fulfill({ status: 400, json: { success: false, error: 'Ungültige Vorlagenstruktur' } });
      if (failPost) return route.fulfill({ status: 503, json: { success: false, error: 'Vorlagen-Dienst nicht erreichbar' } });
      presets = structuredClone(body.wert);
      return route.fulfill({ json: { success: true } });
    }
    return route.fulfill({ status: 405, json: { success: false, error: 'Unzulässige Methode' } });
  });
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 2, true);
  const root = page.locator('#an-root');
  await workspaceView(root.locator('.an-cms-workspace'), 'split');
  await setTarget(page, 'sheet');
  await root.locator('[data-desktop-jump=presets]').click();
  const name = root.locator('[data-desktop-preset-name]'), save = root.locator('[data-desktop-preset-save]');
  const status = root.locator('[data-desktop-preset-status]'), picker = root.locator('[data-action-preset]');
  await expect(name).toBeVisible();
  await name.fill('   '); await save.click();
  await expect(root).toHaveAttribute('aria-busy', 'false');
  expect(await name.evaluate(field => field.checkValidity())).toBe(false);
  expect(posts).toHaveLength(0);
  expect(presets).toEqual(initialPresets);
  const expectedConfig = structuredClone(state.writes[0].layout.cms.config);
  delete expectedConfig.design_provenance;
  await name.fill('  Meine aktuelle Vorlage  '); await save.click();
  await expect(status).toHaveText('Vorlage „Meine aktuelle Vorlage“ gespeichert.');
  await expect(name).toHaveValue('');
  expect(posts).toHaveLength(1);
  expect(Object.keys(posts[0]).sort()).toEqual(['name', 'wert']);
  expect(posts[0].name).toBe('design_presets');
  expect(posts[0].wert.flyer).toEqual(initialPresets.flyer);
  expect(posts[0].wert.plakat[0]).toEqual(initialPresets.plakat[0]);
  expect(posts[0].wert.plakat[1]).toEqual({ name: 'Meine aktuelle Vorlage', ts: expect.any(Number), data: expectedConfig });
  await expect(picker.locator('option')).toHaveText(['Eigene Vorlage laden …', 'Erhaltenes Plakat', 'Meine aktuelle Vorlage']);
  const readsBeforeReload = reads.length;
  await page.reload(); await allWeeks(page);
  await page.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true }).click();
  await toDesign(page);
  await root.locator('[data-desktop-jump=presets]').click();
  await expect(picker.locator('option')).toHaveText(['Eigene Vorlage laden …', 'Erhaltenes Plakat', 'Meine aktuelle Vorlage']);
  expect(reads.length).toBeGreaterThan(readsBeforeReload);
  expect(reads.at(-1)).toEqual(posts[0].wert);
  const id = await root.locator('#an-stage-canvas').evaluate(canvas => canvas._weeklyElements.find(entry => entry.ovKey === 'name').id);
  const hit = root.locator('[data-preview-select="' + id + '"]');
  const point = await previewElementPoint(hit, '[data-preview-select]');
  await page.mouse.click(point.x, point.y);
  await root.locator('.an-object-inline:not([hidden]) select[data-cms-config=plakat_nameFont]').selectOption('Segoe UI');
  await root.locator('[data-desktop-jump=presets]').click();
  await name.fill('Meine aktuelle Vorlage'); await save.click();
  const replacement = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Vorlage ersetzen?', exact: true }) });
  await expect(replacement).toBeVisible();
  expect(posts).toHaveLength(1);
  await replacement.getByRole('button', { name: 'Vorlage ersetzen', exact: true }).click();
  await expect(status).toHaveText('Vorlage „Meine aktuelle Vorlage“ gespeichert.');
  await expect(root).toHaveAttribute('aria-busy', 'false');
  expect(posts).toHaveLength(2);
  expect(presets.plakat).toHaveLength(2);
  expect(presets.plakat.filter(entry => entry.name === 'Meine aktuelle Vorlage')).toHaveLength(1);
  expect(presets.flyer).toEqual(initialPresets.flyer);
  expect(presets.plakat[0]).toEqual(initialPresets.plakat[0]);
  expect(presets.plakat[1].data).toEqual({ ...expectedConfig, plakat_nameFont: 'Segoe UI' });
  const beforeFailure = structuredClone(presets);
  failPost = true;
  await name.fill('Fehlversuch'); await save.click();
  const error = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Das hat leider nicht geklappt', exact: true }) });
  await expect(error).toBeVisible();
  await expect(error).toContainText('Die Angebote konnten nicht geladen oder gespeichert werden.');
  expect(posts).toHaveLength(3);
  expect(posts[2].name).toBe('design_presets');
  expect(posts[2].wert.plakat.at(-1)).toEqual({ name: 'Fehlversuch', ts: expect.any(Number), data: { ...expectedConfig, plakat_nameFont: 'Segoe UI' } });
  expect(presets).toEqual(beforeFailure);
  await expect(name).toHaveValue('Fehlversuch');
  await expect(picker.locator('option')).toHaveText(['Eigene Vorlage laden …', 'Erhaltenes Plakat', 'Meine aktuelle Vorlage']);
  await expect(status).not.toContainText(/gespeichert/i);
  expect(state.writes).toHaveLength(1);
  expect(state.errors).toEqual([]);
});

for (const kind of ['drinks', 'weekly']) {
  test(`TC-F98-01: ${kind} klappt ganze Artikel ohne Neuaufbau auf und erhält Maus-/Touch-Größen`, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page); await page.goto(BASE + '/angebote.html');
    await page.getByRole('button', { name: kind === 'drinks' ? '+ Getränkeaktion' : '+ Sonderaktion', exact: true }).click();
    const dlg = page.locator('.an-cms-capture'), rows = dlg.locator('.cms-ang-row');
    await expect(dlg).toBeVisible();
    const initialCount = await rows.count();
    expect(initialCount).toBeGreaterThanOrEqual(2);
    for (let index = 0; index < initialCount; index++) {
      const row = rows.nth(index), id = await row.getAttribute('id');
      await expect(row.locator('[data-row-toggle]')).toHaveAttribute('aria-expanded', 'false');
      await expect(row.locator('[data-row-toggle]')).toHaveAttribute('aria-controls', id + '-body');
      await expect(row.locator('.an-capture-row-body')).toHaveAttribute('id', id + '-body');
      await expect(row.locator('.an-capture-row-body')).toBeHidden();
      await expect(row.locator('[data-row-title]')).toHaveText('Artikel ' + (index + 1));
    }
    const phone = await dlg.evaluate(node => node.classList.contains('an-capture-phone'));
    if (phone) await expect(dlg.locator('[data-capture-item]')).toHaveCount(initialCount);
    const first = rows.first();
    await focusRow(first);
    await expect(first.locator('[data-row-toggle]')).toHaveAttribute('aria-expanded', 'true');
    await expect(first.locator('.an-capture-row-body')).toBeVisible();
    await expect(rows.nth(1).locator('[data-row-toggle]')).toHaveAttribute('aria-expanded', 'false');
    const originalNodes = await first.evaluateHandle(node => ({ body: node.querySelector('.an-capture-row-body'), product: node.querySelector('[data-f=produkt]') }));
    if (kind === 'drinks') await fillDrink(first, 1);
    else {
      await showRowDetails(first);
      await first.locator('[data-f=produkt]').fill('Sonderartikel 1');
      await first.locator('[data-f=preis]').fill('2,49');
    }
    const name = kind === 'drinks' ? 'Getränk 1 aktualisiert' : 'Sonderartikel 1 aktualisiert';
    await first.locator('[data-f=produkt]').fill(name);
    await first.locator('[data-f=details]').fill('Beschreibung bleibt beim Aufklappen');
    await first.locator('[data-f=artikelnummer]').fill('F98-1');
    await expect(first.locator('[data-row-title]')).toHaveText(name);
    await first.locator('[data-row-toggle]').click();
    await expect(first.locator('[data-row-toggle]')).toHaveAttribute('aria-expanded', 'false');
    await expect(first.locator('.an-capture-row-body')).toBeHidden();
    await expect(first.locator('[data-row-title]')).toHaveText(name);
    if (phone) {
      await expect(dlg.locator('[data-capture-back]')).toBeHidden();
      await expect(dlg.locator('[data-capture-item]').first()).toContainText(name);
    }
    await focusRow(first);
    await expect(first.locator('.an-capture-row-body')).toBeVisible();
    await expect(first.locator('[data-f=produkt]')).toHaveValue(name);
    await expect(first.locator('[data-f=preis]')).toHaveValue(kind === 'drinks' ? '12,49' : '2,49');
    await expect(first.locator('[data-f=details]')).toHaveValue('Beschreibung bleibt beim Aufklappen');
    await expect(first.locator('[data-f=artikelnummer]')).toHaveValue('F98-1');
    expect(await first.evaluate((node, original) => node.querySelector('.an-capture-row-body') === original.body && node.querySelector('[data-f=produkt]') === original.product, originalNodes)).toBe(true);
    if (kind === 'drinks') {
      await expect(first.locator('[data-f=units]')).toHaveValue('20');
      await expect(first.locator('[data-f=volume_ml]')).toHaveValue('0,5');
      await expect(first.locator('[data-f=deposit_cents]')).toHaveValue('3,10');
    }
    const second = rows.nth(1);
    await focusRow(second);
    await expect(second.locator('.an-capture-row-body')).toBeVisible();
    if (phone) {
      await expect(first.locator('.an-capture-row-body')).toBeHidden();
      await dlg.locator('[data-capture-back]').click();
      await expect(second.locator('[data-row-toggle]')).toHaveAttribute('aria-expanded', 'false');
      await expect(second.locator('.an-capture-row-body')).toBeHidden();
      await expect(dlg.locator('[data-capture-item]')).toHaveCount(initialCount);
    } else {
      await expect(first.locator('[data-row-toggle]')).toHaveAttribute('aria-expanded', 'true');
      await expect(first.locator('.an-capture-row-body')).toBeVisible();
    }
    await dlg.getByRole('button', { name: '+ Artikel', exact: true }).click();
    await expect(rows).toHaveCount(initialCount + 1);
    await expect(rows.last().locator('[data-row-toggle]')).toHaveAttribute('aria-expanded', 'false');
    await expect(rows.last().locator('.an-capture-row-body')).toBeHidden();
    await expect(rows.last().locator('[data-row-title]')).toHaveText('Artikel ' + (initialCount + 1));
    if (!phone) await expect(second.locator('[data-row-toggle]')).toHaveAttribute('aria-expanded', 'true');
    await focusRow(first);
    await expect(first.locator('[data-f=produkt]')).toHaveValue(name);
    expect(await first.evaluate((node, original) => node.querySelector('.an-capture-row-body') === original.body && node.querySelector('[data-f=produkt]') === original.product, originalNodes)).toBe(true);
    const geometry = await first.evaluate(node => {
      const size = el => ({ name: el.dataset.f || el.getAttribute('aria-label') || el.textContent.trim(), height: el.getBoundingClientRect().height, font: getComputedStyle(el).fontSize });
      return { buttons: [...node.querySelectorAll('.an-capture-row-head button')].filter(el => el.getClientRects().length).map(size),
        inputs: [...node.querySelectorAll('.an-field input:not([type=hidden]),.an-field select')].filter(el => el.getClientRects().length).map(size),
        labels: [...node.querySelectorAll('.an-field>span')].filter(el => el.getClientRects().length).map(el => getComputedStyle(el).fontSize) };
    });
    expect(geometry.buttons.length).toBeGreaterThanOrEqual(4);
    expect(geometry.inputs.length).toBeGreaterThanOrEqual(2);
    if (await compactMouse(page)) {
      expect(geometry.buttons.filter(control => control.height !== 32 || control.font !== '12px')).toEqual([]);
      expect(geometry.inputs.filter(control => control.height !== 32 || control.font !== '13px')).toEqual([]);
      expect(geometry.labels.every(font => font === '12px')).toBe(true);
    } else {
      expect(geometry.buttons.filter(control => control.height < 44)).toEqual([]);
      expect(geometry.inputs.filter(control => control.height < 44)).toEqual([]);
    }
    expect(state.writes).toHaveLength(0);
    expect(state.errors).toEqual([]);
  });

  test(`TC-F98-02: ${kind} bearbeitet gespeicherte Artikel zugeklappt und erhält Reihenfolge und Details`, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page);
    await page.route('**/api/werbebilder?sharepoint=1', async route => {
      const body = route.request().postDataJSON();
      if (!Array.isArray(body.articles) || body.articles.some(item => !['F98-1', 'F98-2'].includes(item.artikelnummer))) {
        return route.fulfill({ status: 400, json: { error: 'Unbekannter Artikel in der isolierten Bildsuche' } });
      }
      state.imageLookups.push(...body.articles);
      return route.fulfill({ json: [] });
    });
    await page.goto(BASE + '/angebote.html');
    let dlg = await create(page, kind), rows = dlg.locator('.cms-ang-row');
    for (let index = 0; index < 2; index++) {
      const row = rows.nth(index);
      await focusRow(row);
      if (kind === 'drinks') await fillDrink(row, index + 1);
      else {
        await showRowDetails(row);
        await row.locator('[data-f=produkt]').fill('Sonderartikel ' + (index + 1));
        await row.locator('[data-f=preis]').fill(index ? '2,99' : '1,49');
      }
      await row.locator('[data-f=details]').fill('Erhaltene Beschreibung ' + (index + 1));
      await row.locator('[data-f=artikelnummer]').fill('F98-' + (index + 1));
    }
    await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.locator('.an-cms-workspace')).toBeVisible();
    expect(state.writes).toHaveLength(1);
    const original = structuredClone(state.writes[0].items);
    expect(original).toHaveLength(2);
    expect(original.map(item => [item.description, item.barcode])).toEqual([['Erhaltene Beschreibung 1', 'F98-1'], ['Erhaltene Beschreibung 2', 'F98-2']]);
    await page.reload(); await allWeeks(page);
    await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
    dlg = page.locator('.an-cms-capture'); rows = dlg.locator('.cms-ang-row');
    await expect(rows).toHaveCount(2);
    await expect(rows.locator('[data-row-title]')).toHaveText(original.map(item => item.name));
    for (const row of await rows.all()) {
      await expect(row.locator('[data-row-toggle]')).toHaveAttribute('aria-expanded', 'false');
      await expect(row.locator('.an-capture-row-body')).toBeHidden();
      await expect(row.locator('.an-capture-row-details')).toBeHidden();
    }
    const first = rows.first(), phone = await dlg.evaluate(node => node.classList.contains('an-capture-phone'));
    if (phone) await focusRow(first);
    await first.locator('[data-row-down]').click();
    if (phone) await dlg.locator('[data-capture-back]').click();
    await expect(rows.locator('[data-row-title]')).toHaveText([original[1].name, original[0].name]);
    for (const row of await rows.all()) await expect(row.locator('[data-row-toggle]')).toHaveAttribute('aria-expanded', 'false');
    const moved = rows.first();
    await focusRow(moved); await showRowDetails(moved);
    await expect(moved.locator('[data-f=produkt]')).toHaveValue(original[1].name);
    await expect(moved.locator('[data-f=details]')).toHaveValue('Erhaltene Beschreibung 2');
    await expect(moved.locator('[data-f=artikelnummer]')).toHaveValue('F98-2');
    await moved.locator('[data-row-details-toggle]').click();
    await expect(moved.locator('.an-capture-row-details')).toBeHidden();
    await moved.locator('[data-row-toggle]').click();
    await expect(moved.locator('.an-capture-row-body')).toBeHidden();
    await focusRow(moved); await showRowDetails(moved);
    await expect(moved.locator('[data-f=details]')).toHaveValue('Erhaltene Beschreibung 2');
    await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.locator('.an-cms-workspace')).toBeVisible();
    expect(state.writes).toHaveLength(2);
    expect(state.writes[1].items).toEqual([original[1], original[0]]);
    const reorderedLayout = structuredClone(state.writes[1].layout);
    await page.reload(); await allWeeks(page);
    await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
    dlg = page.locator('.an-cms-capture'); rows = dlg.locator('.cms-ang-row');
    await expect(rows.locator('[data-row-title]')).toHaveText([original[1].name, original[0].name]);
    for (const row of await rows.all()) {
      await expect(row.locator('[data-row-toggle]')).toHaveAttribute('aria-expanded', 'false');
      await expect(row.locator('.an-capture-row-body')).toBeHidden();
    }
    await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.locator('.an-cms-workspace')).toBeVisible();
    expect(state.writes).toHaveLength(3);
    expect(state.writes[2].items).toEqual([original[1], original[0]]);
    // Template-Seiten erhalten beim Speichern neue Element-IDs; Artikel- und Ziel-IDs bleiben unverändert.
    const comparableLayout = layout => {
      const result = structuredClone(layout);
      if (result.mode === 'template') {
        const ids = result.pages.flatMap(entry => entry.elements.map(element => element.id));
        expect(ids.every(id => typeof id === 'string' && id.length > 0)).toBe(true);
        expect(new Set(ids).size).toBe(ids.length);
        result.pages.forEach((entry, pageIndex) => entry.elements.forEach((element, elementIndex) => {
          element.id = 'template-' + pageIndex + '-' + elementIndex;
        }));
      }
      return result;
    };
    expect(comparableLayout(state.writes[2].layout)).toEqual(comparableLayout(reorderedLayout));
    expect(state.errors).toEqual([]);
  });

  test(`TC-F98-03: ${kind} zeigt zentrierte Artikelbilder und ein ungekapptes linksbündiges Bildmenü`, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page); await page.goto(BASE + '/angebote.html');
    await page.getByRole('button', { name: kind === 'drinks' ? '+ Getränkeaktion' : '+ Sonderaktion', exact: true }).click();
    const dlg = page.locator('.an-cms-capture'), row = dlg.locator('.cms-ang-row').first();
    await expect(dlg).toBeVisible(); await focusRow(row); await showRowDetails(row);
    await row.locator('[data-f=artikelnummer]').fill('ART1');
    const trigger = row.getByRole('button', { name: 'Produktbild bearbeiten', exact: true }), image = row.locator('.cms-bild-preview');
    await trigger.click();
    await row.getByRole('button', { name: /Bild im Bestand suchen/ }).click();
    await expect(image).toBeVisible();
    await expect(trigger).toHaveClass(/an-has-image/);
    const compact = await compactMouse(page);
    const thumbnail = await trigger.evaluate(node => {
      const rect = el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
      return { trigger: rect(node), image: rect(node.querySelector('img')) };
    });
    expect(thumbnail.trigger).toMatchObject(compact ? { w: 80, h: 96 } : { w: 112, h: 128 });
    expect(thumbnail.image).toMatchObject(compact ? { w: 68, h: 60 } : { w: 96, h: 88 });
    expect(Math.abs(thumbnail.trigger.x + thumbnail.trigger.w / 2 - thumbnail.image.x - thumbnail.image.w / 2)).toBeLessThanOrEqual(1);
    expect(thumbnail.image.y).toBeGreaterThanOrEqual(thumbnail.trigger.y);
    expect(thumbnail.image.y + thumbnail.image.h).toBeLessThanOrEqual(thumbnail.trigger.y + thumbnail.trigger.h);
    await trigger.click();
    const menu = row.locator('.an-capture-image-menu');
    await expect(menu).toBeVisible();
    await expect(menu.locator('[data-offer-action]:visible')).toHaveCount(4);
    await expect(menu.locator('[data-offer-action] strong')).toHaveText(['Bild im Bestand suchen', 'Bilddatei auswählen', 'Aus Zwischenablage einfügen', 'Bildzuordnung entfernen']);
    const controls = await menu.locator('[data-offer-action]').evaluateAll(nodes => nodes.map(node => {
      const style = getComputedStyle(node), box = node.getBoundingClientRect();
      const strong = node.querySelector('strong'), small = node.querySelector('small'), title = strong.getBoundingClientRect(), hint = small.getBoundingClientRect();
      const fits = rect => rect.left >= box.left && rect.right <= box.right && rect.top >= box.top && rect.bottom <= box.bottom;
      return { name: strong.textContent, align: style.textAlign, items: style.alignItems, direction: style.flexDirection,
        radius: style.borderRadius, border: style.borderTopWidth, shadow: style.boxShadow, height: box.height,
        titleFont: getComputedStyle(strong).fontSize, hintFont: getComputedStyle(small).fontSize,
        fits: fits(title) && fits(hint) && hint.top >= title.bottom,
        clipped: node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1 };
    }));
    for (const control of controls) {
      expect(control, control.name).toMatchObject({ align: 'left', items: 'flex-start', direction: 'column', radius: '0px', border: '0px', shadow: 'none',
        titleFont: compact ? '12px' : '13px', hintFont: '11px', fits: true, clipped: false });
      expect(control.height, control.name).toBeGreaterThanOrEqual(44);
    }
    await menu.locator('[data-image-close]').click();
    await expect(menu).toBeHidden();
    await expect(image).toBeVisible();
    expect(state.imageLookups.map(item => item.artikelnummer)).toEqual(['ART1', 'ART1']);
    expect(state.images).toBe(0);
    expect(state.writes).toHaveLength(0);
    expect(state.errors).toEqual([]);
  });
}

test('TC-F98-04: Sonderangebote fügt über das Bild-Kontextmenü eine auswählbare gespeicherte Ghost-Kopie hinzu', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop');
  const photo = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 600; canvas.height = 900;
    const context = canvas.getContext('2d'); context.fillStyle = '#224488'; context.fillRect(0, 0, 600, 900);
    context.fillStyle = '#dd3344'; context.fillRect(120, 200, 360, 500);
    return canvas.toDataURL();
  });
  const state = await setup(page, photo); await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 2, true, undefined, false, photo);
  const root = page.locator('#an-root'), canvas = root.locator('#an-stage-canvas');
  await workspaceView(root.locator('.an-cms-workspace'), 'split'); await setTarget(page, 'sheet');
  const original = await canvas.evaluate(node => node._weeklyElements.find(entry => entry.ovKey === 'img'));
  expect(original).toBeTruthy();
  expect(await canvas.evaluate(node => node._weeklyElements.filter(entry => entry.ovKey === 'copy'))).toHaveLength(0);
  const hit = root.locator('[data-preview-select="' + original.id + '"]');
  let point = await previewElementPoint(hit, '[data-preview-select]');
  await page.mouse.click(point.x, point.y);
  const panel = root.locator('.an-object-inline:not([hidden])');
  await expect(panel).toHaveAttribute('data-object-group', 'image');
  const rotation = panel.locator('[data-x-rot]');
  await expect(rotation).toBeVisible();
  expect(await rotation.evaluate(node => !!node.closest('#an-root') && !node.closest('.an-weekly-tools'))).toBe(true);
  const initialRotation = Number(await rotation.inputValue());
  for (let index = 0; index < 15; index++) await rotation.press('ArrowRight');
  const rotated = Number(await rotation.inputValue());
  expect(rotated).toBe(initialRotation + 15);
  expect([-1, 1]).toContain(original.rotationSign);
  const renderedRotation = original.rotation + (rotated - initialRotation) * original.rotationSign;
  expect(renderedRotation).not.toBe(original.rotation);
  await expect.poll(() => canvas.evaluate((node, id) => node._weeklyElements.find(entry => entry.id === id).rotation, original.id)).toBe(renderedRotation);
  point = await previewElementPoint(hit, '[data-preview-select]');
  await page.mouse.click(point.x, point.y, { button: 'right' });
  const menu = root.locator('.an-stage:has([data-preview-select]) .an-context-menu');
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Ghost hinzufügen', exact: true }).click();
  await expect(menu).toBeHidden();
  const copies = () => canvas.evaluate((node, itemId) => node._weeklyElements.filter(entry => entry.itemId === itemId && entry.ovKey === 'copy'), original.itemId);
  await expect.poll(copies, { message: 'Ghost hinzufügen muss eine tatsächliche weekly Canvas-Kopie erzeugen' }).toHaveLength(1);
  const copy = (await copies())[0];
  expect(copy).toMatchObject({ itemId: original.itemId, group: original.group, ovKey: 'copy', copyIdx: 0 });
  expect(copy.id).not.toBe(original.id);
  expect(copy.w).toBeGreaterThan(0); expect(copy.h).toBeGreaterThan(0);
  const copyHit = root.locator('[data-preview-select="' + copy.id + '"]');
  await expect(copyHit).toHaveClass(/an-selected/);
  point = await previewElementPoint(copyHit, '[data-preview-select]');
  await page.mouse.click(point.x, point.y);
  await expect(copyHit).toHaveClass(/an-selected/);
  await expect(hit).not.toHaveClass(/an-selected/);
  await expect(root.locator('.an-weekly-tools [data-preview-element]')).toHaveValue(copy.id);
  await expect(historyButton(page, 'undo')).toBeEnabled();
  await historyButton(page, 'undo').click();
  await expect.poll(copies).toHaveLength(0);
  await expect.poll(() => canvas.evaluate((node, id) => node._weeklyElements.find(entry => entry.id === id).rotation, original.id)).toBe(renderedRotation);
  await expect(historyButton(page, 'redo')).toBeEnabled();
  await historyButton(page, 'redo').click();
  await expect.poll(copies).toHaveLength(1);
  await expect.poll(() => canvas.evaluate((node, id) => node._weeklyElements.find(entry => entry.id === id).rotation, original.id)).toBe(renderedRotation);
  point = await previewElementPoint(copyHit, '[data-preview-select]');
  await page.mouse.click(point.x, point.y);
  await expect(copyHit).toHaveClass(/an-selected/);
  await saveDesign(page);
  expect(state.writes).toHaveLength(2);
  const savedOverrides = Object.values(state.writes[1].layout.cms[original.group]);
  const savedCopies = savedOverrides.flatMap(override => override.copies);
  expect(savedCopies).toHaveLength(1);
  expect(savedCopies[0]).toMatchObject({ type: 'ghost', alpha: .35, scale: 100 });
  expect(savedOverrides.find(override => override.copies.length === 1).imgRot).toBe(rotated);
  await page.reload(); await allWeeks(page);
  await page.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true }).click(); await toDesign(page);
  await workspaceView(root.locator('.an-cms-workspace'), 'split');
  await expect.poll(copies).toHaveLength(1);
  const reloaded = (await copies())[0];
  expect(reloaded).toMatchObject({ ovKey: 'copy', copyIdx: 0, itemId: original.itemId });
  await expect.poll(() => canvas.evaluate((node, id) => node._weeklyElements.find(entry => entry.id === id).rotation, original.id)).toBe(renderedRotation);
  const reloadedHit = root.locator('[data-preview-select="' + reloaded.id + '"]');
  point = await previewElementPoint(reloadedHit, '[data-preview-select]');
  await page.mouse.click(point.x, point.y);
  await expect(reloadedHit).toHaveClass(/an-selected/);
  await expect(root.locator('.an-weekly-tools [data-preview-element]')).toHaveValue(reloaded.id);
  expect(state.writes).toHaveLength(2);
  expect(state.errors).toEqual([]);
});

for (const template of ['classic-red', 'modern-magazine']) test(`TC-F98-05: Ghost-Eckgriff ändert freie Proportionen, hält feste Proportionen und erhält beide Dimensionen beim Laden (${template})`, async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop');
  const photo = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 600; canvas.height = 900;
    const context = canvas.getContext('2d'); context.fillStyle = '#224488'; context.fillRect(0, 0, 600, 900);
    context.fillStyle = '#dd3344'; context.fillRect(120, 200, 360, 500);
    return canvas.toDataURL();
  });
  const state = await setup(page, photo); await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 2, true, undefined, false, photo);
  const root = page.locator('#an-root'), canvas = root.locator('#an-stage-canvas');
  await workspaceView(root.locator('.an-cms-workspace'), 'split'); await setTarget(page, 'sheet');
  await showTab(page, 'Vorlage');
  const look = root.locator('[data-desktop-section=look]');
  const families = look.locator('.an-style-families:has([data-cms-kind=plakat])').first();
  const family = families.locator('[data-cms-family="' + (template === 'classic-red' ? 'classic' : 'magazine') + '"][data-cms-kind=plakat]');
  await expect(family).toHaveCount(1);
  await expect(family.locator('..')).toBeVisible();
  if (!(await family.isChecked())) await family.locator('..').click();
  await expect(family).toBeChecked();
  await expect.poll(() => canvas.evaluate(node => node._weeklyElements.find(entry => entry.ovKey === 'img').rotationSign)).toBe(template === 'classic-red' ? -1 : 1);
  const diagnoseMovedFamilies = async phase => console.log('DESKTOP-MOVED ' + template + ' ' + phase + ' ' + JSON.stringify(await look.locator('.an-style-families').evaluateAll(nodes => nodes.map((node, index) => ({ index, kinds: [...new Set([...node.querySelectorAll('[data-cms-kind]')].map(input => input.dataset.cmsKind))], homePresent: !!node._desktopHome, homeConnected: node._desktopHome?.isConnected, nodeConnected: node.isConnected, visible: node.getClientRects().length > 0, homeParent: node._desktopHome?.parentElement?.className, tracked: (node.closest('#an-root').querySelector('.an-cms-workspace')._desktopMoved || []).includes(node) })))));
  await diagnoseMovedFamilies('after-template');
  const original = await canvas.evaluate(node => node._weeklyElements.find(entry => entry.ovKey === 'img'));
  expect(original).toBeTruthy();
  expect(original.rotationSign).toBe(template === 'classic-red' ? -1 : 1);
  const originalHit = root.locator('[data-preview-select="' + original.id + '"]');
  let point = await previewElementPoint(originalHit, '[data-preview-select]');
  await page.mouse.click(point.x, point.y);
  point = await previewElementPoint(originalHit, '[data-preview-select]');
  await page.mouse.click(point.x, point.y, { button: 'right' });
  const menu = root.locator('.an-stage:has([data-preview-select]) .an-context-menu');
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Ghost hinzufügen', exact: true }).click();
  const copies = () => canvas.evaluate((node, itemId) => node._weeklyElements.filter(entry => entry.itemId === itemId && entry.ovKey === 'copy'), original.itemId);
  await expect.poll(copies).toHaveLength(1);
  const copy = (await copies())[0], copyHit = root.locator('[data-preview-select="' + copy.id + '"]');
  point = await previewElementPoint(copyHit, '[data-preview-select]');
  await page.mouse.click(point.x, point.y);
  await expect(copyHit).toHaveClass(/an-selected/);
  await diagnoseMovedFamilies('after-ghost-selection');
  const metric = async () => { const entry = (await copies())[0]; return { w: entry.w, h: entry.h }; };
  const initial = await metric(), lock = root.locator('#an-aspect-lock');
  await expect(lock).toBeVisible();
  if (await lock.getAttribute('aria-pressed') === 'true') await lock.click();
  await expect(lock).toHaveAttribute('aria-pressed', 'false');
  await expect(copyHit).toHaveClass(/an-selected/);
  const corner = root.locator('[data-preview-resize="' + copy.id + '"]');
  await slowDrag(page, corner, 28, 4);
  await expect.poll(async () => { const value = await metric(); return Math.abs(value.w / value.h - initial.w / initial.h); },
    { message: 'Ein freier Ghost-Eckgriff muss Breite und Höhe unabhängig ändern' }).toBeGreaterThan(.02);
  const free = await metric();
  expect(free.w).toBeGreaterThan(initial.w + 1);
  await lock.click();
  await expect(lock).toHaveAttribute('aria-pressed', 'true');
  await expect(copyHit).toHaveClass(/an-selected/);
  await slowDrag(page, corner, 14, 2);
  await expect.poll(async () => (await metric()).w).toBeGreaterThan(free.w + 1);
  const fixed = await metric();
  expect(fixed.w / fixed.h).toBeCloseTo(free.w / free.h, 4);
  expect(fixed.h).toBeGreaterThan(free.h + 1);
  await saveDesign(page);
  expect(state.writes).toHaveLength(2);
  expect(state.writes[1].layout.cms.config.plakatTemplate).toBe(template);
  const savedCopies = Object.values(state.writes[1].layout.cms[original.group]).flatMap(override => override.copies);
  expect(savedCopies).toHaveLength(1);
  expect(savedCopies[0]).toMatchObject({ type: 'ghost', alpha: .35 });
  await page.reload(); await allWeeks(page);
  await page.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true }).click(); await toDesign(page);
  await workspaceView(root.locator('.an-cms-workspace'), 'split'); await setTarget(page, 'sheet');
  await expect.poll(copies).toHaveLength(1);
  await expect.poll(metric).toEqual(fixed);
  const reloaded = (await copies())[0], reloadedHit = root.locator('[data-preview-select="' + reloaded.id + '"]');
  point = await previewElementPoint(reloadedHit, '[data-preview-select]');
  await page.mouse.click(point.x, point.y);
  await expect(reloadedHit).toHaveClass(/an-selected/);
  expect(state.writes).toHaveLength(2);
  expect(state.errors).toEqual([]);
});

for (const template of ['classic-red', 'modern-magazine']) test(`TC-F98-06: Oberes + Bild erzeugt ohne Originalbild ein eigenes Bild mit auswählbarer gespeicherter Ghost-Kopie (${template})`, async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop');
  const photo = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 600; canvas.height = 900;
    const context = canvas.getContext('2d'); context.fillStyle = '#224488'; context.fillRect(0, 0, 600, 900);
    context.fillStyle = '#dd3344'; context.fillRect(120, 200, 360, 500);
    return canvas.toDataURL();
  });
  const state = await setup(page, photo); await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 2, false);
  const root = page.locator('#an-root'), canvas = root.locator('#an-stage-canvas');
  await workspaceView(root.locator('.an-cms-workspace'), 'split'); await setTarget(page, 'sheet');
  await showTab(page, 'Vorlage');
  const families = root.locator('[data-desktop-section=look] .an-style-families:has([data-cms-kind=plakat])').first();
  const family = families.locator('[data-cms-family="' + (template === 'classic-red' ? 'classic' : 'magazine') + '"][data-cms-kind=plakat]');
  await expect(family).toHaveCount(1);
  await expect(family.locator('..')).toBeVisible();
  if (!(await family.isChecked())) await family.locator('..').click();
  await expect(family).toBeChecked();
  await expect(root.locator('[data-desktop-section=look] [data-cms-config=plakatTemplate]').first()).toHaveValue(template);
  expect(await canvas.evaluate(node => node._weeklyElements.filter(entry => entry.ovKey === 'img'))).toHaveLength(0);
  const add = root.locator('.an-desktop-add [data-add-element=image]');
  await expect(add).toBeVisible();
  const chooser = page.waitForEvent('filechooser');
  await add.click();
  await (await chooser).setFiles({ name: 'eigenes-motiv.png', mimeType: 'image/png', buffer: Buffer.from(photo.split(',')[1], 'base64') });
  const customImages = () => canvas.evaluate(node => node._weeklyElements.filter(entry => entry.ovKey === 'customImg'));
  await expect.poll(customImages).toHaveLength(1);
  const custom = (await customImages())[0];
  expect(custom.w).toBeGreaterThan(0); expect(custom.h).toBeGreaterThan(0);
  const customHit = root.locator('[data-preview-select="' + custom.id + '"]');
  let point = await previewElementPoint(customHit, '[data-preview-select]');
  await page.mouse.click(point.x, point.y);
  await expect(customHit).toHaveClass(/an-selected/);
  await expect(root.locator('.an-object-inline:not([hidden])')).toHaveAttribute('data-object-group', 'image');
  point = await previewElementPoint(customHit, '[data-preview-select]');
  await page.mouse.click(point.x, point.y, { button: 'right' });
  const menu = root.locator('.an-stage:has([data-preview-select]) .an-context-menu');
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Ghost hinzufügen', exact: true }).click();
  const copies = () => canvas.evaluate((node, itemId) => node._weeklyElements.filter(entry => entry.itemId === itemId && entry.ovKey === 'copy'), custom.itemId);
  await expect.poll(copies, { message: 'Ghost aus eigenem Bild ohne Original muss tatsächlich im Canvas erscheinen' }).toHaveLength(1);
  const copy = (await copies())[0];
  expect(copy).toMatchObject({ itemId: custom.itemId, group: custom.group, ovKey: 'copy', copyIdx: 0 });
  expect(copy.id).not.toBe(custom.id);
  expect(copy.w / copy.h).toBeCloseTo(custom.w / custom.h, 3);
  const copyHit = root.locator('[data-preview-select="' + copy.id + '"]');
  point = await previewElementPoint(copyHit, '[data-preview-select]');
  await page.mouse.click(point.x, point.y);
  await expect(copyHit).toHaveClass(/an-selected/);
  await expect(customHit).not.toHaveClass(/an-selected/);
  await expect(root.locator('.an-weekly-tools [data-preview-element]')).toHaveValue(copy.id);
  await saveDesign(page);
  expect(state.writes).toHaveLength(2);
  expect(state.writes[1].layout.cms.config.plakatTemplate).toBe(template);
  const savedOverrides = Object.values(state.writes[1].layout.cms[custom.group]), savedCopies = savedOverrides.flatMap(override => override.copies);
  expect(savedCopies).toHaveLength(1);
  expect(savedCopies[0]).toMatchObject({ type: 'ghost', alpha: .35 });
  const source = savedCopies[0].source;
  expect(source.image).toMatch(/^data:image\/png;base64,/);
  expect(source.w).toBeGreaterThan(0); expect(source.h).toBeGreaterThan(0);
  expect([source.x, source.y, source.w, source.h, source.rotation].every(Number.isFinite)).toBe(true);
  expect(savedOverrides.find(override => override.copies.length === 1).customImg).toMatch(/^data:image\/(png|jpeg);base64,/);
  expect(state.writes[1].items.every(item => !item.image_id)).toBe(true);
  expect(state.images).toBe(0);
  await page.reload(); await allWeeks(page);
  await page.getByRole('button', { name: 'Vorschau/Ausgabe', exact: true }).click(); await toDesign(page);
  await workspaceView(root.locator('.an-cms-workspace'), 'split'); await setTarget(page, 'sheet');
  await expect.poll(customImages).toHaveLength(1);
  await expect.poll(copies).toHaveLength(1);
  expect(await canvas.evaluate(node => node._weeklyElements.filter(entry => entry.ovKey === 'img'))).toHaveLength(0);
  const reloaded = (await copies())[0], reloadedHit = root.locator('[data-preview-select="' + reloaded.id + '"]');
  expect(reloaded).toMatchObject({ ovKey: 'copy', copyIdx: 0, itemId: custom.itemId });
  point = await previewElementPoint(reloadedHit, '[data-preview-select]');
  await page.mouse.click(point.x, point.y);
  await expect(reloadedHit).toHaveClass(/an-selected/);
  await expect(root.locator('.an-weekly-tools [data-preview-element]')).toHaveValue(reloaded.id);
  expect(state.writes).toHaveLength(2);
  expect(state.images).toBe(0);
  expect(state.errors).toEqual([]);
});

test('TC-F89-01: Gebinde „Kiste“ ist wählbar und wird gespeichert', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/angebote.html');
  const dlg = await create(page, 'drinks'), row = dlg.locator('.cms-ang-row').first();
  await fillDrink(row, 1);
  await focusRow(row);
  await row.locator('[data-f=packaging]').selectOption('Kiste');
  await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.locator('.an-cms-workspace')).toBeVisible();
  expect(state.writes.at(-1).items[0].packaging).toBe('Kiste');
  expect(state.errors).toEqual([]);
});

for (const kind of ['drinks', 'weekly']) {
  test(`TC-F91-01/02: ${kind} priorisiert Artikel und erhält zugeklappte Werte`, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page); await page.goto(BASE + '/angebote.html');
    await page.getByRole('button', { name: kind === 'drinks' ? '+ Getränkeaktion' : '+ Sonderaktion', exact: true }).click();
    let dlg = page.locator('.an-cms-capture'), row = dlg.locator('.cms-ang-row').first();
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('.an-capture-meta')).toBeHidden();
    await expect(dlg.locator('.an-meta-bar')).toBeVisible();
    await expect(row.locator('.an-capture-row-details')).toBeHidden();
    await focusRow(row);
    const space = await row.evaluate(node => {
      const body = node.closest('.an-capture-body').getBoundingClientRect(), product = node.querySelector('[data-f=produkt]').getBoundingClientRect();
      const card = node.getBoundingClientRect(), buttons = [...node.querySelectorAll('.an-capture-row-order button')].map(el => el.getBoundingClientRect());
      return { width: card.width, height: card.height, productTop: product.top - body.top,
        overlaps: buttons.some((b, i) => buttons.slice(i + 1).some(c => b.left < c.right && c.left < b.right && b.top < c.bottom && c.top < b.bottom)) };
    });
    expect(space.productTop).toBeLessThanOrEqual(300); expect(space.overlaps).toBe(false);
    if (space.width > 560) expect(space.height).toBeLessThanOrEqual(320);
    await dlg.locator('[data-meta-bar-edit]').click();
    await expect(dlg.locator('.an-capture-meta')).toBeVisible();
    await dlg.locator('[data-meta=title]').fill('Kompakte Artikelaktion');
    await dlg.locator('[data-meta-bar-edit]').click();
    await expect(dlg.locator('.an-capture-meta')).toBeHidden();
    if (kind === 'drinks') await fillDrink(row, 1);
    else {
      await showRowDetails(row); await row.locator('[data-f=produkt]').fill('Sonderartikel');
      await row.locator('[data-f=preis]').fill('2,49');
    }
    await row.locator('[data-f=details]').fill('Beschreibung bleibt erhalten');
    await row.locator('[data-f=artikelnummer]').fill('ART1');
    await row.locator('[data-row-details-toggle]').click();
    await expect(row.locator('.an-capture-row-details')).toBeHidden();
    await expect(row.locator('[data-f=details]')).toHaveValue('Beschreibung bleibt erhalten');
    await expect(row.locator('[data-f=artikelnummer]')).toHaveValue('ART1');
    await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.locator('.an-cms-workspace')).toBeVisible();
    expect(state.writes.at(-1)).toMatchObject({ title: 'Kompakte Artikelaktion',
      items: [expect.objectContaining({ description: 'Beschreibung bleibt erhalten', barcode: 'ART1' })] });
    await page.reload(); await allWeeks(page);
    await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
    dlg = page.locator('.an-cms-capture'); row = dlg.locator('.cms-ang-row').first();
    await expect(dlg.locator('.an-capture-meta')).toBeHidden();
    await expect(row.locator('.an-capture-row-details')).toBeHidden();
    await expect(dlg.locator('[data-meta=title]')).toHaveValue('Kompakte Artikelaktion');
    await expect(row.locator('[data-f=details]')).toHaveValue('Beschreibung bleibt erhalten');
    await focusRow(row);
    if (kind === 'drinks') {
      const layout = await row.evaluate(node => {
        const body = node.closest('.an-capture-body'), style = getComputedStyle(body);
        const width = body.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        const fields = [...node.querySelectorAll('.an-drinks-fields input,.an-drinks-fields select')];
        return { width, rows: new Set(fields.map(el => Math.round(el.getBoundingClientRect().top))).size,
          heights: fields.map(el => el.getBoundingClientRect().height),
          numbers: ['units', 'volume_ml', 'deposit_cents'].map(name => {
            const rect = node.querySelector('[data-f="' + name + '"]').getBoundingClientRect();
            return { width: rect.width, fits: rect.left >= node.getBoundingClientRect().left && rect.right <= node.getBoundingClientRect().right };
          }) };
      });
      if (layout.width >= 340 && layout.width <= 520) expect(layout.rows).toBe(2);
      if (layout.width > 520) expect(layout.rows).toBe(1);
      const minimum = (await compactMouse(page)) ? 32 : 44;
      layout.heights.forEach(height => expect(height).toBeGreaterThanOrEqual(minimum));
      layout.numbers.forEach((field, index) => {
        expect(field.width).toBeLessThanOrEqual([72, 88, 104][index]); expect(field.fits).toBe(true);
      });
    }
    await dlg.screenshot({ path: test.info().outputPath('kompakter-dialog-' + kind + '.png') });
    expect(state.errors).toEqual([]);
  });

  test(`TC-F90-01: ${kind} verwendet den freigegebenen Dialog mit lesbarer Typografie`, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page); await page.goto(BASE + '/angebote.html');
    const dlg = await create(page, kind), row = dlg.locator('.cms-ang-row').first();
    await expect(dlg.locator('.an-capture-titlebar h2')).toBeVisible();
    await expect(row.locator('.an-capture-row-heading')).toHaveText(/1Artikel 1/);
    await expect(row.getByRole('button', { name: 'Produktbild bearbeiten', exact: true })).toContainText('Bild ändern');
    const geometry = await dlg.evaluate(node => {
      const rect = el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
      const first = node.querySelector('.cms-ang-row'), number = first.querySelector('.cms-ang-row-num'), ns = getComputedStyle(number);
      const font = el => { const s = getComputedStyle(el); return [s.fontFamily, s.fontSize, s.fontWeight]; };
      const luminance = color => color.match(/\d+/g).slice(0, 3).map(Number).map(v => {
        v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
      }).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
      const ink = luminance(ns.color), bg = luminance(ns.backgroundColor);
      return { overflow: node.scrollWidth > node.clientWidth, number: rect(number), numberFont: ns.fontSize,
        contrast: (Math.max(ink, bg) + .05) / (Math.min(ink, bg) + .05),
        image: rect(first.querySelector('.an-image-trigger')),
        tabs: [...node.querySelectorAll('.an-capture-nav button')].map(el => ({ ...rect(el), font: font(el) })),
        fonts: [...node.querySelectorAll('.an-field input:not([type=hidden]),.an-field select')].map(font),
        fields: [...first.querySelectorAll('.an-field input:not([type=hidden]),.an-field select')].filter(el => el.checkVisibility()).map(rect),
        frame: rect(node), body: rect(first.querySelector('.an-capture-row-body')),
        imageColumn: rect(first.querySelector('.cms-ang-row-img')), content: rect(first.querySelector('.cms-ang-fields')) };
    });
    expect(geometry.overflow).toBe(false);
    const compact = await compactMouse(page), minimum = compact ? 32 : 44;
    expect(geometry.number.w).toBeGreaterThanOrEqual(compact ? 24 : 32); expect(geometry.number.h).toBe(compact ? 24 : 32);
    expect(geometry.numberFont).toBe(compact ? '12px' : '16px'); expect(geometry.contrast).toBeGreaterThanOrEqual(4.5);
    expect(geometry.image).toMatchObject(compact ? { w: 80, h: 96 } : { w: 112, h: 128 });
    expect(new Set(geometry.fonts.map(f => JSON.stringify(f))).size).toBe(1);
    expect(geometry.fonts[0][1]).toBe(compact ? '13px' : await dlg.evaluate(el => el.classList.contains('an-capture-phone') ? '16px' : '15px'));
    expect(geometry.tabs.every(t => t.h === minimum)).toBe(true);
    expect(new Set(geometry.tabs.map(t => Math.round(t.y))).size).toBe(1);
    expect(new Set(geometry.tabs.map(t => JSON.stringify(t.font))).size).toBe(1);
    for (const field of geometry.fields) {
      expect(field.w).toBeGreaterThan(0);
      expect(field.x).toBeGreaterThanOrEqual(geometry.frame.x);
      expect(field.x + field.w).toBeLessThanOrEqual(geometry.frame.x + geometry.frame.w + 1);
    }
    if (geometry.content.x > geometry.imageColumn.x + 10) {
      expect(geometry.content.x - geometry.imageColumn.x - geometry.imageColumn.w).toBeGreaterThanOrEqual(compact ? 12 : 16);
    } else expect(geometry.content.y - geometry.imageColumn.y - geometry.imageColumn.h).toBeGreaterThanOrEqual(compact ? 12 : 16);
    await dlg.screenshot({ path: test.info().outputPath('dialog-' + kind + '.png') });
    if (page.viewportSize().width < 600) {
      await page.setViewportSize({ width: 320, height: 568 });
      const tabs = await dlg.locator('.an-capture-nav button').evaluateAll(nodes => nodes.map(button => {
        const b = button.getBoundingClientRect(), label = button.querySelector('.an-step-label'), l = label.getBoundingClientRect();
        return l.left >= b.left && l.right <= b.right && label.scrollWidth <= label.clientWidth + 1;
      }));
      expect(tabs).toEqual([true, true, true]);
    }
    expect(state.errors).toEqual([]);
  });

  test(`TC-F90-02: ${kind} erhält Werte und Bild beim Verschieben und Speichern`, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page); await page.goto(BASE + '/angebote.html');
    const dlg = await create(page, kind), rows = dlg.locator('.cms-ang-row');
    for (let n = 0; n < 2; n++) {
      await focusRow(rows.nth(n));
      if (kind === 'drinks') await fillDrink(rows.nth(n), n + 1);
      else {
        await showRowDetails(rows.nth(n));
        await rows.nth(n).locator('[data-f=produkt]').fill('Artikel ' + (n + 1));
        await rows.nth(n).locator('[data-f=preis]').fill('2,49');
        await rows.nth(n).locator('[data-f=artikelnummer]').fill('ART' + (n + 1));
      }
    }
    const first = rows.first(), originalName = await first.locator('[data-f=produkt]').inputValue();
    await focusRow(first); await first.getByRole('button', { name: 'Produktbild bearbeiten', exact: true }).click();
    await first.getByRole('button', { name: /Bild im Bestand suchen/ }).click();
    await expect(first.locator('.cms-bild-preview')).toBeVisible();
    const image = await first.locator('.cms-bild-preview').getAttribute('src');
    await first.getByRole('button', { name: 'Artikel nach unten verschieben', exact: true }).click();
    await expect(rows.nth(1).locator('[data-f=produkt]')).toHaveValue(originalName);
    await expect(rows.nth(1).locator('.cms-bild-preview')).toHaveAttribute('src', image);
    await focusRow(rows.nth(1));
    await rows.nth(1).getByRole('button', { name: 'Artikel nach oben verschieben', exact: true }).press('Enter');
    await expect(rows.first().locator('[data-f=produkt]')).toHaveValue(originalName);
    await expect(rows.first().locator('[data-row-up]')).toBeDisabled();
    await expect(rows.last().locator('[data-row-down]')).toBeDisabled();
    await expect(rows.first().locator('[data-row-title]')).toHaveText(originalName);
    await dlg.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.locator('.an-cms-workspace')).toBeVisible();
    expect(state.writes.at(-1).items[0].name).toBe(originalName);
    expect(state.writes.at(-1).items[0].image_id).toBeTruthy();
    expect(state.errors).toEqual([]);
  });
}

for (const [kind, w, h] of [['drinks', 320, 480], ['weekly', 320, 480], ['drinks', 390, 700], ['weekly', 390, 700]]) {
  test(`TC-F92-01: ${kind} ${w}x${h} - grosse Vorschau, Verlauf und alle Ausgabeziele am kurzen Handy`, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page);
    await page.setViewportSize({ width: w, height: h });
    await page.goto(BASE + '/angebote.html');
    await openPreview(page, kind, 2);
    await expect(page.locator('.an-phone-actions')).toBeVisible();
    await expect(page.locator('.an-phone-target-row')).toBeVisible();
    await expect(page.locator('.an-motiv-bar')).toBeHidden();
    await expect(page.locator('.an-motiv-dock')).toBeHidden();
    await expect(page.locator('[data-phone-history=undo]')).toBeVisible();
    await expect(page.locator('[data-phone-history=redo]')).toBeVisible();
    await expect(page.locator('[data-phone-save]')).toBeVisible();
    const header = await page.locator('#an-root>.an-toolbar').boundingBox();
    const targetRow = await page.locator('.an-phone-target-row').boundingBox();
    const workspace = await page.locator('.an-cms-workspace').boundingBox();
    expect(targetRow.y).toBeGreaterThan(header.y + header.height - 1);
    expect(workspace.height).toBeGreaterThan(200);
    await page.locator('.an-phone-zoom-toggle').click();
    await expect(page.locator('.an-cms-workspace')).toHaveClass(/an-phone-zoom-open/);
    const zoomLayout = await page.locator('.an-split-picture > .an-zoombar').evaluate(node => ({
      position: getComputedStyle(node).position,
      height: node.getBoundingClientRect().height
    }));
    expect(['static', 'sticky']).toContain(zoomLayout.position);
    expect(zoomLayout.height).toBeGreaterThanOrEqual(44);
    for (const target of ['sheet', 'single', 'scale', 'card']) {
      if (target === 'single') {
        /* Flyer-Auswahl im Kopf der Gestaltung wie im Mockup: wechselt das Ziel ohne Umweg ueber Ausgabe. */
        await choosePhoneTarget(page, target);
        await expect(page.locator('[data-phone-target-select]')).toHaveAttribute('data-target-value', target);
        await expect(page.locator('[data-action-target]')).toHaveValue(target);
      } else await setTarget(page, target);
      const canvas = await page.locator('.an-split-picture canvas:visible').first().boundingBox();
      expect(canvas.height, target).toBeGreaterThan(120);
      expect(await page.evaluate(() => ({ x: document.documentElement.scrollWidth > innerWidth, y: document.documentElement.scrollHeight > innerHeight })), target).toEqual({ x: false, y: false });
      await expect(page.locator('[data-phone-history=undo]'), target).toBeVisible();
      await expect(page.locator('[data-phone-history=redo]'), target).toBeVisible();
      await expect(page.locator('[data-phone-save]'), target).toBeVisible();
    }
    expect(state.errors).toEqual([]);
  });
}

test('TC-F93-01/02: Mobile Blatt folgt dem Mockup-Stil und behaelt Auswahlaktionen samt Historie', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 2);
  const writes = state.writes.length;
  const selection = page.locator('#an-selection-host .an-preview-selection');
  await expect(selection).toBeVisible();
  await expect(selection.locator('[data-preview-selection-count]')).toHaveText('1 Element ausgewählt');
  await expect(selection.locator('[data-preview-align=left]')).toHaveText('Links');
  await expect(selection.locator('[data-preview-align=center]')).toHaveText('Mittig');
  await expect(selection.locator('[data-preview-align=top]')).toHaveText('Oben');
  await expect(selection.locator('[data-preview-properties-for]')).toHaveAttribute('aria-label', /einstellen/);
  await expect(page.locator('[data-sheet-chip=template] svg')).toBeAttached();
  await expect(page.locator('[data-sheet-chip=background] svg')).toBeAttached();
  for (const [width, height] of [[320, 480], [390, 700]]) {
    await page.setViewportSize({ width, height });
    const sheetStyle = await page.locator('.an-cms-workspace>.an-cms-side.an-split-tools').evaluate(node => {
      const style = getComputedStyle(node);
      const actionStyle = getComputedStyle(node.querySelector('[data-preview-align=left]'));
      const chipStyle = getComputedStyle(node.querySelector('[data-sheet-chip=template]'));
      return {
        radius: style.borderTopLeftRadius,
        background: style.backgroundColor,
        actionBackground: actionStyle.backgroundColor,
        actionRadius: actionStyle.borderTopLeftRadius,
        chipBackground: chipStyle.backgroundColor,
        chipRadius: chipStyle.borderTopLeftRadius
      };
    });
    expect(sheetStyle).toEqual({
      radius: '22px',
      background: 'rgb(255, 255, 255)',
      actionBackground: 'rgb(255, 255, 255)',
      actionRadius: '11px',
      chipBackground: 'rgb(241, 245, 240)',
      chipRadius: '11px'
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.setViewportSize({ width: 390, height: 700 });
  await page.screenshot({ path: test.info().outputPath('mobile-mockup-auswahl.png') });
  await page.locator('[data-sheet-cycle]').click();
  await expect(page.locator('[data-preview-multi]')).toBeVisible();
  await page.locator('[data-preview-multi]').click();
  const checks = selection.locator('[data-preview-check]');
  await checks.nth(0).check();
  await checks.nth(1).check();
  await expect(selection.locator('[data-preview-align=left]')).toBeEnabled();
  await selection.locator('[data-preview-align=left]').click();
  await expect(page.locator('[data-phone-history=undo]')).toBeEnabled();
  expect(state.writes).toHaveLength(writes);
  expect(state.writes.at(-1).items.map(item => item.name)).toEqual(['Original 1', 'Original 2']);
  await page.locator('[data-phone-history=undo]').click();
  await expect(page.locator('[data-phone-history=redo]')).toBeEnabled();
  expect(state.errors).toEqual([]);
});

for (const kind of ['weekly', 'drinks']) {
  test(`TC-F93-07..11: ${kind} - kompakte Objekteigenschaften mit Symbolen und Originalfeldern`, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page);
    await page.setViewportSize({ width: 390, height: 700 });
    await page.goto(BASE + '/angebote.html');
    await openPreview(page, kind, 2, true);
    const writes = state.writes.length;
    const originalItems = structuredClone(state.writes.at(-1).items);
    const originalLayout = structuredClone(state.writes.at(-1).layout);
    await pickElement(page, kind, kind === 'weekly' ? 'Bezeichnung' : 'Artikelname');
    const picked = await page.locator(kind === 'weekly' ? '.an-weekly-tools [data-preview-element]' : '#an-select-element').inputValue();
    await page.locator(kind === 'weekly' ? '[data-preview-select="' + picked + '"]' : '[data-select="' + picked + '"]').first().click();
    const properties = page.locator('.an-object-inline:not([hidden])');
    const tools = properties.locator('.an-object-tools');
    await expect(page.locator('.an-cms-side > .an-task-fields')).toBeHidden();
    await expect(properties).toHaveAttribute('data-object-group', 'text');
    await expect(properties.locator('[data-object-title]')).toContainText(kind === 'weekly' ? 'Bezeichnung' : 'Artikelname');
    await expect(tools.getByRole('button')).toHaveText(['Größe', 'Schrift', 'Farbe', 'Mehr']);
    await expect(tools.locator('button svg')).toHaveCount(4);
    await expect(tools.locator('[data-object-tool=size]')).toHaveAttribute('aria-pressed', 'true');
    const originalFields = await properties.locator('[data-cms-config],[data-style]').evaluateAll(nodes =>
      nodes.map(node => node.dataset.cmsConfig || node.dataset.style).sort());
    for (const [width, height] of [[320, 480], [375, 667], [390, 700]]) {
      await page.setViewportSize({ width, height });
      await expect(tools).toBeVisible();
      const sheetBox = await properties.boundingBox(), toolsBox = await tools.boundingBox();
      expect(sheetBox.height).toBeLessThanOrEqual(height * .5 + 1);
      expect(Math.abs(sheetBox.y + sheetBox.height - toolsBox.y - toolsBox.height)).toBeLessThanOrEqual(2);
      await expect(page.locator('.an-motiv-sheet-head')).toBeHidden();
      await expect(properties.locator('[data-object-inline-close]')).toBeVisible();
      const box = await properties.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await properties.locator('[data-object-inline-close]').evaluate(node => {
        const r = node.getBoundingClientRect();
        if (!node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) throw new Error('Schließen wird verdeckt');
      });
      await page.screenshot({ path: test.info().outputPath(`${kind}-eigenschaften-${width}x${height}.png`) });
    }
    const scale = properties.locator('[data-object-scale]');
    const canvas = page.locator('#an-stage-canvas');
    await expect(scale).toBeInViewport({ ratio: 0.9 });
    await expect(scale).toHaveAttribute('min', '40');
    await expect(scale).toHaveAttribute('max', '180');
    await expect(scale).toHaveValue('100');
    const baselineCanvas = await canvas.evaluate(node => node.toDataURL());
    const setScale = async value => {
      await scale.evaluate((node, next) => {
        node.value = String(next);
        node.dispatchEvent(new Event('input', { bubbles: true }));
        node.dispatchEvent(new Event('change', { bubbles: true }));
      }, value);
      await expect(scale).toHaveValue(String(value));
    };
    await setScale(40);
    await expect.poll(() => canvas.evaluate(node => node.toDataURL())).not.toBe(baselineCanvas);
    await setScale(180);
    await expect.poll(() => canvas.evaluate(node => node.toDataURL())).not.toBe(baselineCanvas);
    await expect(page.locator('[data-phone-history=undo]')).toBeEnabled();
    await page.locator('[data-phone-history=undo]').click();
    await expect(properties.locator('[data-object-scale]')).toHaveValue('40');
    await expect(page.locator('[data-phone-history=redo]')).toBeEnabled();
    await page.locator('[data-phone-history=redo]').click();
    await expect(properties.locator('[data-object-scale]')).toHaveValue('180');
    await tools.locator('[data-object-tool=font]').click();
    await expect(properties.locator('[data-object-scale-field]')).toBeHidden();
    await expect(properties.locator('.an-object-quick-fields select').first()).toBeVisible();
    await properties.locator('.an-object-quick-fields select').first().selectOption('Georgia');
    await tools.locator('[data-object-tool=color]').click();
    const color = properties.locator('.an-object-quick-fields input[type=color]').first();
    await expect(color).toBeVisible();
    const beforeColor = await canvas.evaluate(node => node.toDataURL());
    const swatch = properties.getByRole('button', { name: 'Rot', exact: true });
    const swatchBox = await swatch.boundingBox();
    expect(swatchBox.width).toBeGreaterThanOrEqual(44);
    expect(swatchBox.height).toBeGreaterThanOrEqual(44);
    await swatch.click();
    await expect(swatch).toHaveAttribute('aria-pressed', 'true');
    await expect(color).toHaveValue('#a51d2d');
    await expect.poll(() => canvas.evaluate(node => node.toDataURL())).not.toBe(beforeColor);
    await tools.locator('[data-object-tool=more]').click();
    expect(await properties.locator('[data-cms-config],[data-style]').evaluateAll(nodes =>
      nodes.map(node => node.dataset.cmsConfig || node.dataset.style).sort())).toEqual(originalFields);
    await expect(properties.locator('[data-object-inline-reset]')).toBeVisible();
    for (const [width, height] of [[768, 1024], [686, 1095], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      await expect(tools).toBeHidden();
      await expect(page.locator('.an-cms-side > .an-task-fields')).toBeHidden();
      await expect(properties.locator('.an-object-all-fields [data-cms-config],.an-object-all-fields [data-style]').first()).toBeVisible();
      await expect(properties.locator('[data-object-range]:visible')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await page.setViewportSize({ width: 390, height: 700 });
    await expect(tools).toBeVisible();
    await properties.locator('[data-object-inline-close]').click();
    await expect(page.locator('[data-sheet-sub]')).not.toContainText('Marker:');
    for (const [element, group] of (kind === 'weekly'
      ? [['Produktbild', 'image'], ['Preis', 'price']]
      : [['Bild', 'image'], ['Preis', 'price']])) {
      await pickElement(page, kind, element);
      await page.locator('#an-selection-host [data-preview-properties-for]').click();
      await expect(properties).toHaveAttribute('data-object-group', group);
      await tools.locator('[data-object-tool=more]').click();
      await expect(properties.locator('.an-object-all-fields')).toBeVisible();
      await properties.locator('[data-object-inline-close]').click();
    }
    expect(state.writes).toHaveLength(writes);
    await page.locator('[data-phone-save]').click();
    await expect.poll(() => state.writes.length).toBe(writes + 1);
    expect(state.writes.at(-1).items).toEqual(originalItems);
    const saved = state.writes.at(-1).layout;
    if (kind === 'weekly') {
      expect(saved.cms.config.plakat_nameFont).toBe('Georgia');
      expect(saved.cms.config.plakat_nameColor).toBe('#a51d2d');
      expect(saved.cms.config.plakat_nameSize).toBe(originalLayout.cms.config.plakat_nameSize);
      expect(Object.values(saved.cms.plakat_article_overrides).some(override => override.nameScale === 180)).toBe(true);
    } else {
      expect(saved.font).toBe('Georgia');
      expect(saved.text_color).toBe('#a51d2d');
      expect(saved.name_size).toBe(originalLayout.name_size);
      expect(Object.values(saved.adjustments).some(adjustment => adjustment.scale === 1.8 && adjustment.base)).toBe(true);
    }
    const savedActionId = state.writes.at(-1).aktion_id;
    const reloaded = await page.evaluate(async () => {
      const response = await fetch('/api/angebote', { headers: { 'X-CMS-Auth': 'test-cms-session' } });
      return response.json();
    });
    expect(reloaded.data.find(row => row.dl_aktion_id === savedActionId).action_layout).toEqual(saved);
    expect(state.errors).toEqual([]);
  });
}

for (const [w, h] of [[375, 667], [320, 480]]) for (const kind of ['weekly', 'drinks']) test(`TC-F95-10: Auswahlblatt ist schlicht, passt auf den Schirm und listet Elemente nur im Mehrfachmodus (${kind} ${w}x${h})`, { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: w, height: h });
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, kind, 4, true);
  await pickElement(page, kind, kind === 'weekly' ? 'Produktbild' : 'Bild');
  await page.locator('[data-sheet-cycle]').click();
  const head = page.locator('.an-motiv-sheet-head');
  await expect(head.locator('.an-sheet-caret')).toHaveCount(0);
  await expect(head.locator('[data-sheet-sub]')).not.toContainText('Eigenschaften öffnen');
  await expect(head.locator('[data-sheet-close] svg')).toBeVisible();
  const geometry = await page.evaluate(() => {
    const side = document.querySelector('.an-cms-side.an-split-tools').getBoundingClientRect();
    const rows = Array.from(document.querySelectorAll('.an-selection-row')).filter(row => row.getBoundingClientRect().height > 0);
    const clip = (selector) => { const node = document.querySelector(selector); if (!node || !node.getClientRects().length) return null; const box = node.getBoundingClientRect(); return { left: box.left, right: box.right }; };
    return { vh: innerHeight, sideHeight: side.height, sideBottom: side.bottom, visibleRows: rows.length,
      lock: clip('#an-aspect-lock'), multi: clip('[data-preview-multi]'), overflow: document.documentElement.scrollWidth - innerWidth };
  });
  expect(geometry.sideHeight, JSON.stringify(geometry)).toBeLessThanOrEqual(geometry.vh * .5 + 1);
  expect(geometry.sideBottom).toBeLessThanOrEqual(geometry.vh + 1);
  expect(geometry.visibleRows, JSON.stringify(geometry)).toBe(0);
  expect(geometry.overflow).toBeLessThanOrEqual(0);
  for (const control of kind === 'weekly' ? [geometry.lock, geometry.multi] : [geometry.lock]) {
    expect(control, JSON.stringify(geometry)).not.toBeNull();
    expect(control.left).toBeGreaterThanOrEqual(0);
    expect(control.right).toBeLessThanOrEqual(w);
  }
  if (kind === 'weekly') {
    await page.locator('[data-preview-multi]').click();
    await expect(page.locator('.an-selection-row').first()).toBeVisible();
    const rowStyle = await page.locator('.an-selection-row').first().evaluate(row => ({ border: parseFloat(getComputedStyle(row).borderTopWidth), radius: parseFloat(getComputedStyle(row).borderTopLeftRadius) }));
    expect(rowStyle).toEqual({ border: 0, radius: 0 });
  }
  await head.locator('[data-sheet-close]').click();
  await expect(page.locator('.an-cms-workspace')).toHaveAttribute('data-sheet-rest', 'peek');
  expect(state.errors).toEqual([]);
});

test('TC-F95-07: Mehr-Eigenschaften bleiben im halben Blatt, kompakt und mit sichtbarer Werkzeugleiste', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 2, true);
  await expect(page.locator('[data-phone-history]')).toHaveText(['', '']);
  await expect(page.locator('[data-phone-history] svg')).toHaveCount(2);
  const pill = await page.evaluate(() => {
    const target = document.querySelector('.an-phone-target'), trigger = target.querySelector('[data-phone-target-select]');
    const outer = getComputedStyle(target), inner = getComputedStyle(trigger), box = trigger.getBoundingClientRect();
    return { outerBorder: parseFloat(outer.borderTopWidth), innerRadius: parseFloat(inner.borderTopLeftRadius), height: box.height };
  });
  expect(pill.outerBorder).toBe(0);
  expect(pill.innerRadius).toBeGreaterThanOrEqual(20);
  expect(pill.height).toBeGreaterThanOrEqual(44);
  const selection = page.locator('#an-selection-host .an-preview-selection');
  for (const [element, group] of [['Bezeichnung', 'text'], ['Preis', 'price']]) {
    await pickElement(page, 'weekly', element);
    await selection.locator('[data-preview-properties-for]').click();
    const properties = page.locator('.an-object-inline:not([hidden])');
    await expect(properties).toHaveAttribute('data-object-group', group);
    await properties.locator('[data-object-tool=more]').click();
    const overflowing = await properties.locator('.an-object-all-fields').evaluate(node => node.scrollHeight > node.clientHeight + 1);
    await expect(properties.locator('.an-object-scroll-hint')).toBeVisible({ visible: overflowing });
    const metrics = await page.evaluate(() => {
      const panel = document.querySelector('.an-object-inline:not([hidden])').getBoundingClientRect();
      const tools = document.querySelector('.an-object-inline:not([hidden]) .an-object-tools').getBoundingClientRect();
      const fields = Array.from(document.querySelectorAll('.an-object-inline:not([hidden]) .an-object-all-fields label:not([hidden]), .an-object-inline:not([hidden]) .an-price-panel .an-fields>label:not([hidden])'))
        .filter(field => field.querySelector('select,input[type=number]')).slice(0, 2).map(field => field.getBoundingClientRect());
      const control = document.querySelector('.an-object-inline:not([hidden]) select');
      return { vh: innerHeight, panel: panel.height, toolsBottom: tools.bottom, toolsHeight: tools.height,
        sameRow: Math.abs(fields[0].top - fields[1].top) <= 2 && fields[1].left - fields[0].left > 100,
        controlHeight: control.getBoundingClientRect().height, fontSize: parseFloat(getComputedStyle(control).fontSize) };
    });
    expect(metrics.toolsBottom, JSON.stringify(metrics)).toBeLessThanOrEqual(metrics.vh);
    expect(metrics.toolsHeight).toBeGreaterThanOrEqual(44);
    expect(metrics.panel, JSON.stringify(metrics)).toBeLessThanOrEqual(metrics.vh / 2);
    expect(metrics.sameRow, JSON.stringify(metrics)).toBe(true);
    expect(metrics.controlHeight).toBeGreaterThanOrEqual(40);
    expect(metrics.fontSize).toBeLessThanOrEqual(13);
    await page.screenshot({ path: test.info().outputPath('mehr-' + group + '-375x667.png') });
    await properties.locator('.an-object-all-fields').evaluate(node => { node.scrollTop = 140; });
    await page.screenshot({ path: test.info().outputPath('mehr-' + group + '-gescrollt-375x667.png') });
    await properties.locator('[data-object-inline-close]').click();
  }
  expect(state.errors).toEqual([]);
});

//PROBE-START
test('PROBE', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(BASE + '/angebote.html');
  await openPreview(page, 'weekly', 4, true);
  await page.locator('[data-sheet-cycle]').click();
  await page.waitForTimeout(800);
  console.log(JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[data-preview-multi]')].map(n => ({d:getComputedStyle(n).display, v:n.checkVisibility(), p:n.parentElement.className, r:JSON.stringify(n.getBoundingClientRect())})))));
  await page.screenshot({ path: 'probe-multi.png' });
});
//PROBE-END
