const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const BASE = process.env.TEST_URL;

function model() {
  const context = { window: {}, structuredClone, crypto, Intl };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'static-site', 'js', 'angebote-modell.js'), 'utf8'), context);
  return context.window.AngeboteModel;
}
function defaults() {
  const M = model();
  return { version: 0, weekly: M.blank('weekly').layout, drinks: M.blank('drinks').layout };
}

async function offlineCms(page, design, config) {
  const state = { design: design || defaults(), writes: [], configWrites: [], config: config || {}, errors: [] };
  page.on('pageerror', (error) => state.errors.push(error.message));
  await page.addInitScript(() => { localStorage.setItem('cms_auth_token', 'waage-test'); localStorage.setItem('dl_cookies', '1'); });
  await page.route('**/*', async (route) => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== new URL(BASE).origin) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const json = (body) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/api/cms-auth') return json({ success: true, authenticated: true, token: 'waage-test' });
    if (url.pathname === '/api/track') return json({ success: true });
    if (url.pathname === '/api/cms-config') {
      if (request.method() === 'POST') {
        const body = request.postDataJSON(); state.configWrites.push(body); state.config[body.name] = body.wert;
        return json({ success: true });
      }
      return json({ success: true, data: state.config });
    }
    if (url.pathname === '/api/angebote-verwaltung') {
      if (request.method() === 'PUT') {
        state.design = request.postDataJSON().data; state.design.version++;
        state.writes.push(structuredClone(state.design));
      }
      return json({ success: true, design: state.design, actions: [] });
    }
    if (request.method() !== 'GET') throw new Error('Unexpected mocked write: ' + url.pathname);
    if (url.pathname === '/api/angebote-flyer') return json({ success: true, actions: [], homepage: {} });
    return json({ success: true, data: [], actions: [], groups: {} });
  });
  await page.goto(BASE + '/cms.html?tab=cfg');
  await page.evaluate(() => sessionStorage.setItem('cms_auth_ok', JSON.parse(document.getElementById('cms-pw-hash').textContent)));
  await page.reload();
  return state;
}
async function open(page, section, selector) {
  await page.evaluate((id) => { window.cmsTab('cfg'); window.cmsCfgSubTab('cfg-plakat'); window.cfgSwitchSection(id); }, section);
  const root = page.locator(selector);
  await expect(root.locator('.an-designer-settings')).toBeVisible();
  return root;
}
async function previewSize(root) {
  return root.locator('[data-design-preview] canvas').first().evaluate((canvas) => ({ w: canvas.width, h: canvas.height }));
}

test('TC-F7-01: genau ein Reiter Waage öffnet den Designer mit bestehender Größe', { tag: '@layout' }, async ({ page }) => {
  const state = await offlineCms(page);
  const nav = page.locator('#cms-cfg-plakat .cfg-section-nav');
  await expect(nav.locator('[data-id=sec-waage-large]')).toHaveText('Waage');
  await expect(nav.locator('[data-id=sec-waage-small]')).toHaveCount(0);
  const order = await nav.locator('.cfg-section-btn').evaluateAll((nodes) => nodes.map((node) => node.dataset.id));
  expect(order).toEqual(['sec-plakat', 'sec-flyer', 'sec-drinks', 'sec-drinks-single', 'sec-waage-large', 'sec-shared']);
  const large = await open(page, 'sec-waage-large', '#an-design-root-waage-large');
  expect((await previewSize(large)).w / (await previewSize(large)).h).toBeCloseTo(800 / 462, 2);
  await expect(large.locator('.an-density-choice')).toHaveCount(0);
  await page.evaluate(() => { window.cmsCfgSubTab('cfg-wp'); });
  await expect(page.locator('[data-id=wp-sec-waage-large]')).toHaveText('Waage');
  await expect(page.locator('[data-id=wp-sec-waage-small]')).toHaveCount(0);
  const geometry = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: innerWidth }));
  expect(geometry.scroll).toBeLessThanOrEqual(geometry.width);
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F7-03: Wochenplan-Waage behält Undo/Redo und bereinigt alte Profile erst beim Speichern', async ({ page }) => {
  const legacy = { small: { bg: '#445566' }, large: { bg: '#ffffff' } };
  const state = await offlineCms(page, undefined, { wp_waage_design: legacy });
  expect(state.configWrites).toEqual([]);
  for (const profile of ['large']) {
    const root = await openWeekWaage(page, profile);
    const color = root.locator('[data-wpw=bg]'), undo = root.getByRole('button', { name: 'Rückgängig', exact: true });
    const redo = root.getByRole('button', { name: 'Wiederholen', exact: true });
    await expect(color).toBeVisible();
    const original = await color.inputValue(), writes = state.configWrites.length;
    await expect(undo).toBeDisabled();
    await color.fill('#123456');
    await undo.click(); await expect(color).toHaveValue(original);
    await redo.click(); await expect(color).toHaveValue('#123456');
    expect(state.configWrites).toHaveLength(writes);
    await root.locator('[data-wpw-save]').click();
    await expect.poll(() => state.configWrites.length).toBe(writes + 1);
    const saved = structuredClone(state.config.wp_waage_design);
    await undo.click(); await expect(color).toHaveValue(original);
    expect(state.config.wp_waage_design).toEqual(saved);
    await redo.click(); await expect(color).toHaveValue('#123456');
    expect(state.configWrites).toHaveLength(writes + 1);
    await undo.click();
    await root.locator('[data-wpw-save]').click();
    await expect.poll(() => state.configWrites.length).toBe(writes + 2);
    expect(state.config.wp_waage_design[profile].bg).toBe(original);
    expect(state.config.wp_waage_design.small).toBeUndefined();
  }
  expect(state.errors).toEqual([]);
});

test('TC-F80-01/02: eigener Getränke-Einzelflyer-Standard startet A4, bleibt schreibfrei und isoliert', async ({ page }) => {
  const state = await offlineCms(page);
  const nav = page.locator('#cms-cfg-plakat .cfg-section-nav');
  await expect(nav.locator('[data-id=sec-drinks-single]')).toHaveText('Getränke-Einzelflyer');
  const root = await open(page, 'sec-drinks-single', '#an-design-root-drinks-single');
  const canvas = root.locator('[data-design-preview] canvas').first();
  await expect(canvas).toHaveAttribute('width', '800');
  await expect(canvas).toHaveAttribute('height', '1130');
  await expect(root.locator('[data-design-mode]')).toHaveCount(0);
  const geometry = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: innerWidth }));
  expect(geometry.scroll).toBeLessThanOrEqual(geometry.width);
  await expect(root.locator('[data-design-save]')).toBeVisible();
  expect(state.design.drinks_single).toBeUndefined();
  expect(state.writes).toEqual([]);

  const originalDrinks = structuredClone(state.design.drinks);
  const before = await canvas.evaluate((node) => node.toDataURL());
  await root.locator('input[data-style=background]').evaluate((input) => {
    input.value = '#112233';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect.poll(() => canvas.evaluate((node) => node.toDataURL())).not.toBe(before);
  const toolsTab = root.locator('[data-designer-tab="5"]');
  if (await toolsTab.isVisible()) await toolsTab.click();
  else await root.getByRole('combobox', { name: 'Gestaltungswerkzeuge', exact: true }).selectOption('5');
  const elements = root.locator('[data-preview-element]');
  await expect(elements.locator('option[value="single:0:description:0"]')).toHaveCount(1);
  await elements.selectOption('single:0:description:0');
  await root.locator('[data-preview-nudge="2,0"]').click();
  await expect(root.locator('[data-design-history=undo]')).toBeEnabled();
  await root.locator('[data-design-history=undo]').click();
  await expect(root.locator('[data-design-history=redo]')).toBeEnabled();
  await root.locator('[data-design-history=redo]').click();
  await root.locator('[data-design-save]').click();
  await expect.poll(() => state.writes.length).toBe(1);
  expect(state.design.drinks.background).toBe(originalDrinks.background);
  expect(state.design.drinks_single.background).toBe('#112233');
  expect(state.design.drinks_single.adjustments['single:0:description:0'].dx).toBe(2);

  const presetTab = root.locator('[data-designer-tab="4"]');
  if (await presetTab.isVisible()) await presetTab.click();
  else await root.getByRole('combobox', { name: 'Gestaltungswerkzeuge', exact: true }).selectOption('4');
  await root.locator('[data-preset-name]').fill('Sommer');
  await root.locator('[data-preset-add]').click();
  await root.locator('[data-design-save]').click();
  await expect.poll(() => state.writes.length).toBe(2);
  expect(state.design.drinks.background).toBe(originalDrinks.background);
  expect(state.design.drinks_single.background).toBe('#112233');
  expect(state.design.presets).toBeUndefined();
  expect(state.design.drinks_single_presets.map((entry) => entry.name)).toEqual(['Sommer']);

  await page.reload();
  const reopened = await open(page, 'sec-drinks-single', '#an-design-root-drinks-single');
  await expect(reopened.locator('input[data-style=background]')).toHaveValue('#112233');
  await expect(reopened.locator('[data-preset-select] option')).toHaveCount(2);
  expect(state.errors).toEqual([]);
});

test('TC-F2-01/F3-01: Änderung wirkt in der Vorschau; Speichern schreibt nur das eigene Profil', async ({ page }) => {
  const state = await offlineCms(page);
  const large = await open(page, 'sec-waage-large', '#an-design-root-waage-large');
  const before = await large.locator('[data-design-preview] canvas').first().evaluate((canvas) => canvas.toDataURL());
  const background = large.locator('input[data-style=background]');
  await background.evaluate((input) => { input.value = '#112233'; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); });
  await expect.poll(() => large.locator('[data-design-preview] canvas').first().evaluate((canvas) => canvas.toDataURL())).not.toBe(before);
  expect(state.writes).toEqual([]);
  await large.locator('[data-design-save]').click();
  await expect.poll(() => state.writes.length).toBe(1);
  expect(state.writes[0].scale_large.background).toBe('#112233');
  expect(state.writes[0].scale_small).toBeUndefined();
  await page.reload();
  const again = await open(page, 'sec-waage-large', '#an-design-root-waage-large');
  await expect(again.locator('input[data-style=background]')).toHaveValue('#112233');
  expect(state.errors).toEqual([]);
});

test('TC-F7-02: alte Kleinprofilstandards werden beim Laden ignoriert und beim Speichern entfernt', async ({ page }) => {
  const design = defaults();
  design.scale_small = structuredClone(design.drinks);
  design.scale_small.background = '#445566';
  const state = await offlineCms(page, design);
  expect(state.writes).toEqual([]);
  expect(state.design.scale_small.background).toBe('#445566');
  for (const [section, selector, color] of [['sec-waage-large', '#an-design-root-waage-large', '#112233']]) {
    const root = await open(page, section, selector);
    await root.locator('input[data-style=background]').evaluate((input, value) => {
      input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
    }, color);
    await root.locator('[data-design-save]').click();
    await expect.poll(() => state.writes.length).toBe(1);
  }
  const last = state.writes[0];
  expect(last.scale_large.background).toBe('#112233');
  expect(last.scale_small).toBeUndefined();
  expect(last.drinks.background).toBe(design.drinks.background);
  expect(state.errors).toEqual([]);
});

test('TC-F4-01: neue Aktionen übernehmen den Standard, bestehende Gestaltung bleibt', () => {
  const M = model();
  const standards = defaults();
  const large = M.clone(standards.drinks), small = M.clone(standards.drinks);
  large.background = '#112233'; small.background = '#445566'; small.template = 'classic';
  const fresh = M.blank('weekly', undefined, { large, small });
  expect(fresh.layout.target_styles.scale.background).toBe('#112233');
  expect(fresh.layout.target_styles.scale_small).toBeUndefined();
  expect(fresh.layout.background).toBe('#fffdf6');
  const plain = M.blank('weekly');
  expect(plain.layout.target_styles).toBeUndefined();
  const legacy = M.blank('drinks', standards.drinks, { large: undefined, small: undefined });
  expect(legacy.layout.target_styles).toBeUndefined();
});

test('TC-F80-02/03/05: Getränkestandard vererbt Stil, Anpassungen und alle Einzelflyerfelder nur auf single', () => {
  const M = model(), standard = M.clone(defaults().drinks);
  standard.background = '#112233';
  standard.adjustments = {
    'single:0:description:0': { dx: 12, dy: 8, scale: 1.1, rotation: 0 },
    'card:0:name:0': { dx: 2, dy: 0, scale: 1, rotation: 0 },
  };
  const fresh = M.blank('drinks', defaults().drinks);
  fresh.layout.adjustments = {
    'single:0:name:0': { dx: 4, dy: 0, scale: 1, rotation: 0 },
    'card:0:name:0': { dx: 6, dy: 0, scale: 1, rotation: 0 },
  };
  expect(M.inheritTargetStyle(fresh.layout, 'single', standard)).toBe(true);
  expect(fresh.layout.target_styles.single.background).toBe('#112233');
  expect(fresh.layout.adjustments).toEqual({
    'card:0:name:0': { dx: 6, dy: 0, scale: 1, rotation: 0 },
    'single:0:description:0': { dx: 12, dy: 8, scale: 1.1, rotation: 0 },
  });
  const item = M.item();
  Object.assign(item, { name: 'Testgetränk', price_cents: 999, packaging: 'Mehrweg', deposit_cents: 310,
    units: 20, volume_ml: 500, description: '' });
  fresh.items.push(item);
  M.applyTemplate(fresh);
  const single = fresh.layout.targets.single[0].elements.map((entry) => entry.type);
  for (const field of ['pack', 'deposit', 'base', 'old_price', 'discount', 'description']) expect(single).toContain(field);
  expect(fresh.layout.pages[0].background).not.toBe('#112233');
  expect(fresh.layout.target_styles.card).toBeUndefined();
  expect(fresh.layout.target_styles.scale).toBeUndefined();
  for (const template of ['modern-magazine', 'modern-mag-xl', 'half-red', 'tag-red', 'price-image']) {
    const candidate = M.blank('drinks', defaults().drinks);
    candidate.layout.template = template;
    candidate.items.push(Object.assign(M.item(), { name: 'Beispiel', price_cents: 999, description: '' }));
    M.applyTemplate(candidate);
    expect(candidate.layout.targets.single[0].elements.map((entry) => entry.type), template).toContain('description');
  }
});

test('TC-F7-01/02: nur das bestehende Waagenziel bleibt; alte Layoutzweige werden gezielt bereinigt', async ({ page }) => {
  await offlineCms(page);
  const { layout, scale } = await page.evaluate(() => {
    const M = window.AngeboteModel, data = M.blank('drinks');
    const item = M.item(); Object.assign(item, { name: 'Testgetränk', price_cents: 999, packaging: 'Mehrweg', deposit_cents: 310, units: 20, volume_ml: 500 });
    data.items.push(item);
    M.applyTemplate(data);
    const scale = structuredClone(data.layout.targets.scale);
    data.layout.targets.scale_small = [{ obsolete: true }];
    data.layout.target_styles = { scale_small: { background: '#112233' }, scale: { background: '#445566' } };
    data.layout.adjustments = { 'scale_small:0:name:0': { dx: 5 }, 'scale:0:name:0': { dx: 7 } };
    data.layout.design_origin = { schema: 1, targets: { scale_small: {}, scale: { background: '#445566' } } };
    data.layout.design_provenance = { schema: 1, targets: { scale_small: {}, scale: { snapshot: {
      targets: { scale_small: [], scale: [] }, adjustments: { 'scale_small:0:name:0': {} }
    } } } };
    M.ensureTargets(data);
    return { layout: data.layout, scale };
  });
  expect(scale[0].height).toBe(462);
  expect(layout.targets.scale_small).toBeUndefined();
  expect(layout.targets.scale).toEqual(scale);
  expect(layout.target_styles).toEqual({ scale: { background: '#445566' } });
  expect(layout.adjustments).toEqual({ 'scale:0:name:0': { dx: 7 } });
  expect(layout.design_origin.targets.scale_small).toBeUndefined();
  expect(layout.design_provenance.targets.scale_small).toBeUndefined();
  expect(layout.design_provenance.targets.scale.snapshot.targets).toEqual({ scale: [] });
  expect(layout.design_provenance.targets.scale.snapshot.adjustments).toEqual({});
});

async function openWeekWaage(page, profile) {
  await page.evaluate((id) => { window.cmsTab('cfg'); window.cmsCfgSubTab('cfg-wp'); window.wpCfgSwitchSection(id); }, 'wp-sec-waage-' + profile);
  const root = page.locator('#wp-sec-waage-' + profile);
  await expect(root.locator('.an-designer-workspace')).toBeVisible();
  const properties = root.getByRole('button', { name: 'Eigenschaften öffnen', exact: true });
  if (await properties.isVisible()) await properties.click();
  await expect(root.locator('[data-wpw=bg]')).toBeVisible();
  await expect.poll(() => root.locator('[data-wpw-img]').evaluate((img) => img.src.startsWith('blob:') && img.naturalWidth)).toBeGreaterThan(0);
  return root;
}

test('TC-F1-04/TC-F3-02: Wochenplan-Waage nutzt Angebote-Akkordeons ohne Eigenschaftsauswahl oder Schreibzugriff', async ({ page }, testInfo) => {
  const state = await offlineCms(page);
  const root = await openWeekWaage(page, 'large');
  await expect(root.locator('.an-designer-workspace')).toBeVisible();
  await expect(root.locator('.an-designer-tool-select')).toHaveCount(0);
  const groups = root.locator('details.an-desktop-group');
  await expect(groups.locator(':scope>summary')).toHaveText(['Farben', 'Schrift', 'Werkzeuge']);
  await expect(groups.locator(':scope>summary')).toHaveCount(3);
  const font = root.locator('details[data-designer-group="1"]');
  await font.locator(':scope>summary').click();
  await expect(root.locator('[data-wpw=font]')).toBeVisible();
  await expect(root.locator('[data-wpw=bg]')).toBeHidden();
  await expect(groups.locator('visible=true')).toHaveCount(3);
  await expect(root.locator('details.an-desktop-group[open]')).toHaveCount(1);
  await font.locator(':scope>summary').click();
  await expect(root.locator('details.an-desktop-group[open]')).toHaveCount(0);
  await root.locator('[data-designer-tab="0"]').click();
  await root.locator('[data-wpw=bg]').evaluate((input) => {
    input.value = '#102030';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await root.locator('details[data-designer-group="0"]>summary').click();
  await expect(root.locator('details.an-desktop-group[open]')).toHaveCount(0);
  await expect.poll(() => root.locator('[data-wpw-img]').evaluate((img) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
  await expect(root.locator('details.an-desktop-group[open]')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('wochenplan-waage-akkordeons.png') });
  expect(state.configWrites).toEqual([]);
  expect(state.errors).toEqual([]);
});
async function produced(page) {
  return page.evaluate(async (height) => {
    let captured;
    window.KWerbebilder = window.KWerbebilder || {};
    window.KWerbebilder.uebertragen = (options) => { captured = options; };
    window.cmsWaageWP();
    const files = await captured.erzeuge('dauer', () => {}, () => false, { w: 1600, h: height });
    const bitmap = await createImageBitmap(files[0].blob);
    const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext('2d'); context.drawImage(bitmap, 0, 0);
    return { w: bitmap.width, h: bitmap.height, corner: Array.from(context.getImageData(6, 6, 1, 1).data).slice(0, 3) };
  }, 924);
}

test('TC-F5-01: ohne gespeicherte Einstellung nutzt das Waagenbild die Vorlagenfarben', async ({ page }) => {
  const state = await offlineCms(page);
  const root = await openWeekWaage(page, 'large');
  const preview = await root.locator('[data-wpw-img]').evaluate((img) => ({ w: img.naturalWidth, h: img.naturalHeight }));
  expect(preview).toEqual({ w: 1600, h: 924 });
  const output = await produced(page, 'large');
  expect(output.w).toBe(1600);
  for (const channel of output.corner) expect(channel).toBeGreaterThanOrEqual(250);
  expect(state.configWrites).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F5-02: gespeicherte Farbe wirkt je Profil im Waagenbild; Speichern schreibt genau einen Schlüssel', async ({ page }) => {
  const state = await offlineCms(page);
  const root = await openWeekWaage(page, 'large');
  await root.locator('[data-wpw=bg]').evaluate((input) => {
    input.value = '#102030'; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(root.locator('[data-wpw-status]')).toContainText('noch nicht gespeichert');
  expect(state.configWrites).toEqual([]);
  await root.locator('[data-wpw-save]').click();
  await expect.poll(() => state.configWrites.length).toBe(1);
  expect(state.configWrites[0].name).toBe('wp_waage_design');
  expect(state.configWrites[0].wert.large.bg).toBe('#102030');
  expect(state.configWrites[0].wert.small).toBeUndefined();
  const large = await produced(page, 'large');
  expect(Math.abs(large.corner[0] - 16)).toBeLessThan(8);
  expect(Math.abs(large.corner[2] - 48)).toBeLessThan(8);
  expect(large.h).toBe(924);
  expect(state.errors).toEqual([]);
});

test('TC-F5-02: Schriftgröße und Schriftart verändern das Waagenbild', async ({ page }) => {
  await offlineCms(page);
  const root = await openWeekWaage(page, 'large');
  const bytes = () => root.locator('[data-wpw-img]').evaluate(async (img) => {
    const buffer = await (await fetch(img.src)).arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  });
  const before = await bytes();
  await root.locator('[data-wpw=fs]').evaluate((input) => { input.value = '18'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect.poll(bytes).not.toBe(before);
  const sized = await bytes();
  await root.locator('details[data-designer-group="1"]>summary').click();
  await root.locator('[data-wpw=font]').selectOption('Georgia');
  await expect.poll(bytes).not.toBe(sized);
  await expect(root.locator('[data-wpw-hint]')).toBeHidden();
});

test('TC-F4-03: Aktion im Querformat übernimmt den gespeicherten Waagen-Standard', async ({ page }) => {
  const design = defaults();
  const withStandard = model().clone(design.drinks);
  withStandard.background = '#102030'; design.scale_large = withStandard;
  await offlineCms(page, design);
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  await page.route((url) => url.pathname === '/api/angebote', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ success: true, data: [{
    dl_angeboteid: 'a0', dl_produkt: 'Apfelsaft', dl_details: '1 l', dl_preis: 2.49, dl_statt_preis: 2.99, dl_artikelnummer: '400000',
    dl_aktion_titel: 'Herbstwoche', dl_aktion_id: 'A1', dl_gueltig_von: '2026-10-26', dl_gueltig_bis: '2026-10-31', dl_sortierung: 0, dl_status: 101001 }] }) }));
  await page.route((url) => url.pathname === '/api/werbebilder', (route) => route.fulfill({ contentType: 'application/json',
    body: JSON.stringify([{ dl_artikelnummer: '400000', dl_bild_base64: png, source: 'sharepoint', name: '400000.png' }]) }));
  await page.reload();
  await page.waitForFunction(() => typeof window.cmsWaageAktion === 'function');
  await page.waitForTimeout(1500);
  const corner = await page.evaluate(async () => {
    let captured;
    window.KWerbebilder = window.KWerbebilder || {};
    window.KWerbebilder.uebertragen = (options) => { captured = options; };
    window.cmsWaageAktion('A1');
    const files = await captured.erzeuge('dauer', () => {}, () => false, { w: 1600, h: 924 });
    const bitmap = await createImageBitmap(files[0].blob);
    const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext('2d'); context.drawImage(bitmap, 0, 0);
    return Array.from(context.getImageData(6, 6, 1, 1).data).slice(0, 3);
  });
  expect(Math.abs(corner[0] - 16)).toBeLessThan(8);
  expect(Math.abs(corner[2] - 48)).toBeLessThan(8);
});
