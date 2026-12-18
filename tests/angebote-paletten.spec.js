const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const BASE = process.env.TEST_URL;

// Generate defaults from the production model, not a second hand-maintained flyer fixture.
function defaults() {
  const context = { window: {}, structuredClone, crypto, Intl };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'static-site', 'js', 'angebote-modell.js'), 'utf8'), context);
  return { version: 0, weekly: context.window.AngeboteModel.blank('weekly').layout,
    drinks: context.window.AngeboteModel.blank('drinks').layout };
}
async function offlineCms(page, visualContent = false) {
  const photo = visualContent ? 'data:image/jpeg;base64,' + fs.readFileSync(path.join(__dirname, '..', 'static-site', 'images', 'sortiment', 'orangen.jpg')).toString('base64') : '';
  const dishes = ['Kartoffelrösti mit Kräuterquark', 'Linseneintopf mit Gemüse', 'Ofengemüse mit Feta', 'Spinatknödel mit Parmesan', 'Fischfilet mit Kartoffelgratin'];
  const state = { design: defaults(), config: {}, writes: [], errors: [], imageReads: 0, weekReads: 0 };
  page.on('pageerror', (error) => state.errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:'))
      state.errors.push(message.location().url + ': ' + message.text());
  });
  await page.addInitScript((origin) => {
    if (location.origin !== origin) return;
    localStorage.setItem('cms_auth_token', 'palette-test'); localStorage.setItem('dl_cookies', '1');
  }, new URL(BASE).origin);
  await page.route('**/*', async (route) => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== new URL(BASE).origin) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const json = (body) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/api/track') return route.fulfill({ status: 204 });
    if (url.pathname === '/api/cms-auth') return json({ success: true, authenticated: true, token: 'palette-test' });
    if (url.pathname === '/api/cms-config') {
      if (request.method() === 'POST') { const body = request.postDataJSON(); state.writes.push(body); state.config[body.name] = body.wert; }
      return json({ success: true, data: state.config });
    }
    if (url.pathname === '/api/angebote-verwaltung') {
      if (request.method() === 'PUT') { state.design = request.postDataJSON().data; state.design.version++; state.writes.push(structuredClone(state.design)); }
      return json({ success: true, design: state.design, actions: [] });
    }
    if (url.pathname === '/api/angebote-flyer') return json({ success: true, actions: [], homepage: {} });
    if (request.method() !== 'GET' && url.pathname !== '/api/werbebilder') throw new Error('Unexpected mocked write: ' + url.pathname);
    if (visualContent && url.pathname === '/api/werbebilder') {
      state.imageReads++;
      return json([{ dl_artikelnummer: 'palette-orangen', dl_werbebildid: 'palette-photo', dl_bild_base64: photo }]);
    }
    if (visualContent && url.pathname === '/api/wochenplan') {
      state.weekReads++;
      return json({ success: true, data: dishes.map((dish, index) => ({ dl_wochenplanid: 'palette-day-' + index,
        dl_wochentag: 101000 + index, dl_gericht: dish, dl_preis: 7.5 + index / 2, dl_status: 101001 })) });
    }
    if (url.pathname === '/api/preisliste') return json({ groups: {} });
    if (url.pathname === '/api/roterpunkt') return json({ groups: {}, total: 0, generated: '' });
    if (url.pathname === '/api/angebote') return json({ success: true, data: [{ dl_angeboteid: 'palette',
      dl_aktion_id: 'palette', dl_produkt: 'Regionaler Apfelsaft', dl_preis: 2.49, dl_statt_preis: 2.99,
      dl_gueltig_von: '2000-01-01', dl_gueltig_bis: '2099-12-31',
      ...(visualContent ? { dl_produkt: 'Saftorangen · 1-kg-Netz', dl_artikelnummer: 'palette-orangen',
        image_key: 'palette-orangen', bild_data: photo, action_kind: 'drinks' } : {}) }] });
    return json({ success: true, data: [], actions: [] });
  });
  await page.goto(BASE + '/cms.html?tab=cfg&flyer=drinks');
  await page.evaluate(() => sessionStorage.setItem('cms_auth_ok', JSON.parse(document.getElementById('cms-pw-hash').textContent)));
  /* Das Getränkedesign holt Produktbilder im Hintergrund; ein sofortiges Neuladen
     bricht diese Fetches ab und erzeugt Scheinfehler in state.errors. */
  await page.waitForFunction(() => {
    const status = document.querySelector('[data-design-products]');
    return !status || !/werden geladen/.test(status.textContent || '');
  }, null, { timeout: 5000 }).catch(() => {});
  await page.waitForLoadState('networkidle');
  await page.reload();
  if (state.errors.length) throw new Error('CMS page errors: ' + state.errors.join(' | '));
  await expect(page.locator('#an-design-root [data-style=family]')).toHaveCount(10);
  if (visualContent) {
    await expect(page.locator('#an-design-root [data-design-products]')).toContainText('mit Produktbildern');
    await page.evaluate(() => window.cmsWeekJump(0));
    await expect(page.locator('#cms-wp-grid')).toContainText(dishes[0]);
    await expect.poll(() => state.weekReads).toBeGreaterThan(0);
  }
  return state;
}
async function tool(root, name, index) {
  const group = root.locator(`details[data-designer-group="${index}"]`);
  if (await group.count() && await group.locator(':scope>summary').isVisible()) {
    if (!await group.evaluate((node) => node.open)) await group.locator(':scope>summary').click();
    return;
  }
  const select = root.locator('.an-designer-tool-select');
  const objectNavigation = await root.locator('[data-workspace-panel]').count() > 0;
  const key = objectNavigation ? ['look', 'look', 'look', 'look', 'presets', 'elements'][index] : String(index);
  const caption = objectNavigation ? { look: 'Look', elements: 'Bearbeiten', presets: 'Vorlagen', view: 'Vorschauformat' }[key] : name;
  if (await select.isVisible()) await select.selectOption(key);
  else if (objectNavigation) {
    const tab = root.locator('.an-designer-tabs button').filter({ hasText: caption }).first();
    if (await tab.isVisible()) await tab.click();
  }
  else await root.getByRole('tab', { name: caption, exact: true }).click();
  if (await group.count() && !await group.evaluate(node => node.open)) await group.locator(':scope>summary').click();
}
async function designerArea(root, key) {
  const select = root.locator('.an-designer-tool-select');
  if (await select.isVisible()) await select.selectOption(key);
  else await root.locator('[data-workspace-key="' + key + '"]').click();
  await openSheet(root);
}
async function previewObjectId(root, pattern) {
  return root.locator('[data-preview-select]').evaluateAll((nodes, source) => {
    const matcher = new RegExp(source);
    const target = nodes.find(node => matcher.test(
      (node.getAttribute('aria-label') || '').replace(/^Vorschauelement auswählen:\s*/, '') + ' einstellen'
    ));
    return target ? target.dataset.previewSelect : '';
  }, pattern.source);
}
async function compareCanvasToBaseline(root, id, save) {
  return root.evaluate((node, args) => {
    const canvas = node.querySelector('[data-design-preview] canvas');
    const selected = Array.from(node.querySelectorAll('[data-preview-select]'))
      .find(button => button.dataset.previewSelect === args.id);
    if (!canvas || !selected) return { changed: 0, inside: 0, outside: 0 };
    const context = canvas.getContext('2d');
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const key = '__designBaseline_' + args.id;
    if (args.save) {
      window[key] = { width: canvas.width, height: canvas.height, data: new Uint8Array(image.data) };
      return { changed: 0, inside: 0, outside: 0 };
    }
    const baseline = window[key];
    if (!baseline || baseline.width !== canvas.width || baseline.height !== canvas.height)
      return { changed: 0, inside: 0, outside: 0 };
    const canvasRect = canvas.getBoundingClientRect(), box = selected.getBoundingClientRect();
    const left = (box.left - canvasRect.left) / canvasRect.width * canvas.width;
    const top = (box.top - canvasRect.top) / canvasRect.height * canvas.height;
    const right = (box.right - canvasRect.left) / canvasRect.width * canvas.width;
    const bottom = (box.bottom - canvasRect.top) / canvasRect.height * canvas.height;
    let changed = 0, inside = 0, outside = 0;
    for (let y = 0; y < canvas.height; y += 3) for (let x = 0; x < canvas.width; x += 3) {
      const offset = (y * canvas.width + x) * 4;
      if (Math.abs(image.data[offset] - baseline.data[offset]) < 8
        && Math.abs(image.data[offset + 1] - baseline.data[offset + 1]) < 8
        && Math.abs(image.data[offset + 2] - baseline.data[offset + 2]) < 8) continue;
      changed++;
      if (x >= left && x <= right && y >= top && y <= bottom) inside++; else outside++;
    }
    return { changed, inside, outside };
  }, { id, save });
}
async function openSheet(root) {
  const toggle = root.locator('[data-designer-sheet-toggle]');
  if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
}
async function selectEntry(root, id) {
  await openSheet(root);
  const panel = root.locator('.an-preview-selection');
  if (await panel.count()) {
    await panel.evaluate(node => { node.open = true; });
    const multiMode = panel.locator('[data-preview-multi]');
    if (await multiMode.count() && await multiMode.getAttribute('aria-pressed') !== 'true') await multiMode.click();
  }
  const entry = root.locator('[data-preview-check="' + id + '"]');
  await entry.check();
  const multiMode = panel.locator('[data-preview-multi]');
  if (await multiMode.count() && await multiMode.getAttribute('aria-pressed') === 'true') await multiMode.click();
}
async function openElementProperties(root, label) {
  if (await root.locator('[data-workspace-panel=elements]').count()) await tool(root, 'Werkzeuge', 5);
  const direct = await root.getAttribute('data-designer-navigation') === 'objects';
  const activeProperties = root.locator('.an-object-inline:not([hidden])');
  if (!direct && await activeProperties.isVisible()) await activeProperties.locator('[data-object-inline-close]').click();
  await openSheet(root);
  const panel = root.locator('.an-preview-selection');
  await panel.evaluate(node => { node.open = true; });
  const multiMode = panel.locator('[data-preview-multi]');
  if (await multiMode.count() && await multiMode.getAttribute('aria-pressed') !== 'true') await multiMode.click();
  const ids = await panel.locator('input:checked').evaluateAll(inputs => inputs.map(input => input.dataset.previewCheck));
  for (const id of ids) await panel.locator('[data-preview-check="' + id + '"]').uncheck();
  await panel.getByRole('checkbox', { name: label }).first().check();
  if (await multiMode.count() && await multiMode.getAttribute('aria-pressed') === 'true') await multiMode.click();
  if (direct) {
    await expect(root.locator('.an-object-inline:not([hidden])')).toBeVisible();
    await panel.locator(':scope>summary').click();
  } else await panel.locator('[data-preview-properties-for]').click();
}
async function closeElementProperties(root) {
  if (await root.getAttribute('data-designer-navigation') !== 'objects') {
    await root.locator('[data-object-inline-close]').click();
    return;
  }
  await openSheet(root);
  const panel = root.locator('.an-preview-selection');
  if (!await panel.evaluate(node => node.open)) await panel.locator(':scope>summary').click();
  const ids = await panel.locator('[data-preview-check]:checked').evaluateAll(nodes => nodes.map(node => node.dataset.previewCheck));
  for (const id of ids) await panel.locator('[data-preview-check="' + id + '"]').uncheck();
}
async function area(page, top, sub, selector) {
  await page.evaluate(({ top, sub }) => {
    window.cmsCfgSubTab(top);
    if (top === 'cfg-plakat') window.cfgSwitchSection(sub);
    if (top === 'cfg-wp') window.wpCfgSwitchSection(sub);
  }, { top, sub });
  const root = page.locator(selector);
  await expect(root.locator('.an-designer-settings')).toBeVisible();
  if (await root.getAttribute('data-designer-navigation') === 'objects') {
    await expect(root.locator('.an-preview-properties')).toHaveCount(1);
    await expect(root.locator('[data-preview-element] option').first()).toBeAttached();
  }
  return root;
}
async function pricePanel(root) {
  const ansicht = root.locator('.an-workspace-choices select');
  if (await ansicht.isVisible() && (await ansicht.inputValue()) !== 'split') {
    await ansicht.selectOption('split');
  }
  await tool(root, 'Weitere Gestaltung', 3);
  const panel = root.getByRole('region', { name: 'Preisschildgestaltung' });
  await expect(panel).toBeVisible();
  for (const group of ['old', 'pos']) await panel.locator('[data-price-settings=' + group + ']').evaluate(node => { node.open = true; });
  return panel;
}

for (const [section, selector] of [['sec-plakat', '#cfg-sec-plakat'], ['sec-flyer', '#cfg-sec-flyer'],
  ['sec-drinks', '#an-design-root'], ['sec-drinks-single', '#an-design-root-drinks-single'],
  ['sec-waage-large', '#an-design-root-waage-large'], ['sec-waage-small', '#an-design-root-waage-small']]) {
  test('TC-DR-F1-01/02 F2-01 F3-01: kompakte Bereiche und vollstaendige Elemente - ' + section, async ({ page }) => {
    const state = await offlineCms(page, true);
    const root = await area(page, 'cfg-plakat', section, selector);
    async function tab(key) {
      const select = root.locator('.an-designer-tool-select');
      if (await select.isVisible()) await select.selectOption(key);
      else await root.locator('[data-designer-key=' + key + ']').click();
      await expect(root.locator('[data-workspace-panel=' + key + ']')).toBeVisible();
    }
    const captions = ['Look', 'Vorlagen', 'Bearbeiten'];
    if (!['sec-plakat', 'sec-flyer'].includes(section)) captions.push('Sichtbarkeit');
    await expect(root.locator('[data-designer-tab]')).toHaveText(captions.concat('Vorschauformat'));
    await tab('view');
    await expect(root.locator('[data-workspace-panel=view] .an-preview-options')).toBeAttached();
    await tab('presets');
    await expect(root.locator('[data-action=cfgPresetSave],[data-preset-add]')).toBeVisible();
    await tab('elements');
    const entries = root.locator('[data-preview-properties-for]');
    await expect(entries).toHaveCount(0);
    const ids = await root.locator('[data-preview-element] option').evaluateAll(nodes => nodes.map(n => n.value).filter(Boolean));
    expect(await root.locator('[data-preview-check]').evaluateAll(nodes => nodes.map(n => n.dataset.previewCheck))).toEqual(ids);
    await expect(root.locator('[data-preview-element]')).toBeHidden();
    await openElementProperties(root, /(?:Produktbild|Bild)(?: · 1)?$/);
    await expect(root.locator('.an-object-inline[data-object-group=image]')).toBeVisible();
    await expect(root.locator('[data-workspace-panel]:visible')).toHaveAttribute('data-workspace-panel', 'elements');
    await root.locator('.an-object-inline .an-preview-properties>summary').click();
    const transform = root.locator('[data-preview-transform=left]');
    const transformBox = await transform.boundingBox();
    expect(transformBox.width).toBeLessThanOrEqual(80);
    const touch = await page.evaluate(() => matchMedia('(pointer:coarse)').matches || innerWidth < 600);
    expect(transformBox.height).toBeGreaterThanOrEqual(touch ? 44 : 32);
    const widths = root.locator('.an-object-inline input[data-preview-property=w]');
    if (await widths.isVisible()) {
      const height = root.locator('.an-object-inline [data-preview-property=h]');
      if (await height.isVisible()) {
        const w = await widths.boundingBox(), h = await height.boundingBox();
        const toolsWidth = await root.locator('.an-designer-settings').evaluate(node => node.clientWidth);
        if (Math.abs(w.y - h.y) < 3) expect(w.x + w.width).toBeLessThanOrEqual(h.x);
        expect(w.width).toBeLessThanOrEqual(Math.min(140, toolsWidth));
      }
    }
    await page.screenshot({ path: test.info().outputPath(section + '-kompakt.png') });
    await openElementProperties(root, /(?:^| )Preis(?: · 1)?$/);
    const frame = root.locator('.an-object-inline[data-object-group=price]');
    await expect(frame).toBeVisible();
    await expect(root.locator('[data-workspace-panel]:visible')).toHaveAttribute('data-workspace-panel', 'elements');
    await expect(frame.locator('[data-style=price_preset],[id$="-tagPreset"]')).toBeVisible();
    const cmsPresetLabel = frame.locator('label').filter({ has: frame.locator('[data-cms-config$=tagPreset]') });
    const cmsShapeLabel = frame.locator('label').filter({ has: frame.locator('[data-cms-config$=tagShape]') });
    if (await cmsPresetLabel.count()) await expect(cmsPresetLabel).toHaveText('Vorlage');
    if (await cmsShapeLabel.count()) await expect(cmsShapeLabel).toHaveText('Form');
    await openElementProperties(root, /(?:^| )Preis(?: · 1)?$/);
    await expect(frame).toBeVisible();
    await expect(frame.locator('.an-object-inline-head')).toBeInViewport({ ratio: .99 });
    const space = await root.evaluate(node => {
      const workspace = node.querySelector('.an-split'), picture = workspace.querySelector('.an-split-picture').getBoundingClientRect();
      const box = workspace.getBoundingClientRect(), mobile = workspace.classList.contains('an-split-mobile');
      return { mobile, share: mobile ? picture.height / box.height : picture.width / box.width,
        fields: node.querySelector('.an-designer-body').getBoundingClientRect().height / innerHeight };
    });
    if (space.mobile && page.viewportSize().width < 600) expect(space.fields).toBeGreaterThanOrEqual(.5);
    else {
      expect(space.share).toBeGreaterThanOrEqual(.35);
      expect(space.share).toBeLessThanOrEqual(.5);
    }
    const grid = await frame.locator('.an-object-all-fields').boundingBox();
    const body = await root.locator('.an-designer-body').boundingBox();
    const visibleFields = Math.max(0, Math.min(grid.y + grid.height, body.y + body.height) - Math.max(grid.y, body.y));
    expect(visibleFields).toBeGreaterThanOrEqual(80);
    const overlaps = await frame.locator('input,select').evaluateAll(nodes => {
      const controls = nodes.filter(n => n.checkVisibility()).map(n => ({ key: n.dataset.style || n.id, box: n.getBoundingClientRect() }));
      return controls.flatMap((a, i) => controls.slice(i + 1).filter(b =>
        Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left) > 1 &&
        Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top) > 1).map(b => [a.key, b.key]));
    });
    expect(overlaps).toEqual([]);
    await openElementProperties(root, /^Stattpreis(?: · 1)?$/);
    await expect(root.locator('.an-object-inline[data-object-group=old]')).toBeVisible();
    await openElementProperties(root, /(?:^| )Preis(?: · 1)?$/);
    await expect(frame.locator('[data-style=price_preset],[id$="-tagPreset"]')).toBeVisible();
    const overflow = await root.locator('.an-object-grid,.an-designer-body,.an-direct-tools,.an-element-dimensions').evaluateAll(nodes =>
      nodes.filter(node => node.checkVisibility() && node.scrollWidth > node.clientWidth + 1)
        .map(node => ({ class: node.className, width: node.clientWidth, content: node.scrollWidth })));
    expect(overflow).toEqual([]);
    await page.screenshot({ path: test.info().outputPath(section + '-preis.png') });
    await closeElementProperties(root);
    const inventory = await root.evaluate(node => window.AngeboteDesign.fieldInventory(node.matches('[data-designer]') ? node : node.querySelector('[data-designer]')));
    expect(inventory.missing).toEqual([]);
    await tab('look');
    const geometry = await root.evaluate(node => {
      const tabs = node.querySelector('.an-designer-tabs'), boxes = [...tabs.children].map(n => n.getBoundingClientRect());
      return { overflow: document.documentElement.scrollWidth - innerWidth, visible: !!tabs.getClientRects().length, tops: boxes.map(b => b.top) };
    });
    expect(geometry.overflow).toBeLessThanOrEqual(1);
    if (geometry.visible) {
      expect(new Set(geometry.tops).size).toBe(1);
      const look = root.locator('[data-designer-key=look]');
      await look.focus(); await look.press('ArrowRight');
      await expect(root.locator('[data-designer-key=presets]')).toBeFocused();
      await root.locator('[data-designer-key=presets]').press('End');
      await expect(root.locator('[data-workspace-panel=view]')).toBeVisible();
      await root.locator('[data-designer-key=view]').press('Home');
      await expect(look).toBeFocused();
    }
    await page.screenshot({ path: test.info().outputPath(section + '-navigation.png') });
    expect(state.writes).toEqual([]);
    expect(state.errors).toEqual([]);
  });
}

for (const [section, selector] of [['sec-drinks', '#an-design-root'], ['sec-drinks-single', '#an-design-root-drinks-single']]) {
  test('TC-F83-01/02/03: einheitliches Preisschild wirkt im Gesamtmotiv und bleibt gespeichert - ' + section, async ({ page }) => {
    const state = await offlineCms(page, true);
    let root = await area(page, 'cfg-plakat', section, selector);
    const panel = await pricePanel(root);
    await expect(panel.locator('[data-style=price_preset]')).toBeInViewport({ ratio: .99 });
    const preset = panel.locator('label.an-field:has(>[data-style=price_preset])');
    await expect(preset.locator(':scope > span')).toHaveText('Vorlage');
    await expect(preset.locator('select')).toHaveAttribute('aria-label', 'Preisschild-Farbvorlage');
    const baseGrid = await panel.locator('[data-price-group=base] .an-fields')
      .evaluate(node => ({ columns: getComputedStyle(node).gridTemplateColumns.trim().split(/\s+/).length, width: node.clientWidth }));
    expect(baseGrid.columns).toBeGreaterThanOrEqual(baseGrid.width >= 250 ? 2 : 1);
    if (test.info().project.name === 'mobile') expect(baseGrid.columns).toBeGreaterThanOrEqual(2);
    await page.screenshot({ path: test.info().outputPath('preisschild-einstieg.png') });
    await expect(root.locator('dialog[open]')).toHaveCount(0);
    await expect(root.getByText('Einzelne Preisschildfelder', { exact: true })).toHaveCount(0);
    const geometry = await root.evaluate(node => {
      const workspace = node.querySelector('.an-split').getBoundingClientRect();
      const picture = node.querySelector('.an-split-picture').getBoundingClientRect();
      const mobile = node.querySelector('.an-split').classList.contains('an-split-mobile');
      return { fraction: mobile ? picture.height / workspace.height : picture.width / workspace.width,
        bottom: picture.bottom, height: innerHeight, overflow: node.scrollWidth - node.clientWidth };
    });
    expect(geometry.fraction).toBeGreaterThanOrEqual(.35);
    expect(geometry.bottom).toBeLessThanOrEqual(geometry.height + 1);
    expect(geometry.overflow).toBeLessThanOrEqual(1);
    const ids = await panel.locator('[data-style]').evaluateAll(nodes => nodes.map(node => node.dataset.style));
    expect(new Set(ids).size).toBe(ids.length);
    expect(state.writes).toEqual([]);
    const pixels = () => root.locator('[data-design-preview] canvas').first().evaluate(node => node.toDataURL());
    async function change(key, value) {
      const old = /old_price|price_strike/.test(key);
      await openElementProperties(root, old ? /^Stattpreis(?: · 1)?$/ : /(?:^| )Preis(?: · 1)?$/);
      const input = panel.locator('[data-style="' + key + '"]'), before = await pixels();
      await input.focus();
      if (await input.evaluate(node => node.tagName === 'SELECT')) await input.selectOption(value);
      else {
        await input.evaluate((node, value) => { node.focus(); node.value = value; node.dispatchEvent(new Event('input', { bubbles: true })); }, value);
      }
      await expect.poll(pixels, { message: key + ' changes rendered pixels' }).not.toBe(before);
      await expect(input).toBeFocused();
    }
    await change('price_preset', 'green-rounded');
    await expect(panel.locator('[data-style=price_shape]')).toHaveValue('round');
    await change('price_background', '#e7bb44');
    await change('price_outline_color', '#aa1133');
    await change('color', '#173454');
    await change('price_shape', 'ellipse');
    await expect(panel.locator('[data-style="decoration.price_radius"]')).not.toBeVisible();
    await change('price_shape', 'round');
    await change('decoration.price_radius', '35');
    await change('decoration.price_skew', '15');
    await change('price_size', '30');
    await change('old_price_size', '70');
    await change('old_price_font', 'Georgia');
    await change('old_price_strike', 'none');
    await expect(panel.locator('[data-style=price_strike_color]')).not.toBeVisible();
    await change('old_price_strike', 'double');
    const before = await pixels();
    await change('old_price_color', '#bb1199');
    const after = await pixels();
    await root.locator('[data-design-history=undo]').click();
    await expect.poll(pixels).toBe(before);
    await root.locator('[data-design-history=redo]').click();
    await expect.poll(pixels).toBe(after);
    await page.screenshot({ path: test.info().outputPath('preisschild-einheitlich.png') });
    await root.locator('[data-design-save]').click();
    await expect.poll(() => state.writes.length).toBeGreaterThan(0);
    const saved = state.design[section === 'sec-drinks' ? 'drinks' : 'drinks_single'];
    expect(saved.decoration.price_bar_background).toBe(saved.price_background);
    expect(saved.decoration.price_bar_border).toBe(saved.price_outline_color);
    expect(saved.old_price_strike).toBe('double');
    await page.reload();
    root = await area(page, 'cfg-plakat', section, selector);
    const reloaded = await pricePanel(root);
    await expect(reloaded.locator('[data-style=price_background]')).toHaveValue('#e7bb44');
    await openElementProperties(root, /^Stattpreis(?: · 1)?$/);
    await expect(reloaded.locator('[data-style=old_price_font]')).toHaveValue('Georgia');
    await expect(reloaded.locator('[data-style=old_price_size]')).toHaveValue('70');
    expect(state.errors).toEqual([]);
  });
}

test('TC-F66-01: actual price-tag selects expose their full text and fit computed inner height', async ({ page }) => {
  await offlineCms(page);
  const root = page.locator('#an-design-root');
  await pricePanel(root);
  const controls = [
    ['select[data-style=price_shape]', 'explosion', 'Zacken'],
    ['select[data-style=old_price_strike]', 'single', 'Einfach durchgestrichen'],
    ['select[data-style=price_preset]', 'price-image', 'Rot/Gelb'],
  ];
  const measured = [];
  async function measureSelect(dialog, selector, value, expectedText) {
    const select = dialog.locator(selector);
    await expect(select).toHaveCount(1);
    await select.selectOption(value);
    const metrics = await select.evaluate((element) => {
      const style = getComputedStyle(element), rect = element.getBoundingClientRect();
      const px = (value) => parseFloat(value) || 0;
      const innerHeight = element.clientHeight - px(style.paddingTop) - px(style.paddingBottom);
      const textContext = document.createElement('canvas').getContext('2d');
      textContext.font = style.font;
      const textMetrics = textContext.measureText(element.selectedOptions[0].textContent);
      return { height: rect.height, clientHeight: element.clientHeight, innerHeight,
        textWidth: textMetrics.width, availableTextWidth: element.clientWidth - px(style.paddingLeft) - px(style.paddingRight) - 24,
        lineHeight: px(style.lineHeight), paddingTop: px(style.paddingTop), paddingBottom: px(style.paddingBottom),
        borderTop: px(style.borderTopWidth), borderBottom: px(style.borderBottomWidth),
        fontHeight: (textMetrics.fontBoundingBoxAscent || textMetrics.actualBoundingBoxAscent)
          + (textMetrics.fontBoundingBoxDescent || textMetrics.actualBoundingBoxDescent),
        appearance: style.appearance, webkitAppearance: style.webkitAppearance,
        targetHeight: matchMedia('(pointer:coarse),(max-width:559px)').matches ? 44 : 32,
        selectedText: element.selectedOptions[0].textContent };
    });
    expect(metrics.height, selector + ' has a visible native select').toBeGreaterThan(0);
    expect(metrics.lineHeight, selector + ' line-height fits its inner box').toBeLessThanOrEqual(metrics.innerHeight);
    expect(metrics.fontHeight, selector + ' glyphs fit the actual content box').toBeLessThanOrEqual(metrics.innerHeight);
    expect(metrics.textWidth, selector + ' selected text fits beside the dropdown arrow').toBeLessThanOrEqual(metrics.availableTextWidth);
    expect(metrics.height, selector + ' preserves its mouse/touch target').toBeGreaterThanOrEqual(metrics.targetHeight);
    expect(['auto', 'menulist']).toContain(metrics.appearance);
    expect(['menulist', 'auto']).toContain(metrics.webkitAppearance);
    expect(metrics.selectedText).toBe(expectedText);
    measured.push({ selector, metrics });
  }
  const priceDialog = root.locator('.an-price-panel');
  await expect(priceDialog).toBeVisible();
  for (const [selector, value, expectedText] of controls) await measureSelect(priceDialog, selector, value, expectedText);
  await measureSelect(priceDialog, 'select[data-style=old_price_font]', 'Arial', 'Arial');
  await page.screenshot({ path: test.info().outputPath('f66-select-text.png') });
  expect(measured).toHaveLength(4);
});

test('TC-F65-03: saved area standard is confirmed, isolated, undoable, and draft-only', async ({ page }) => {
  const state = await offlineCms(page);
  const standard = await page.evaluate(() => structuredClone(window.WochenangeboteRenderer.CFG_DEFAULTS));
  standard.plakat_nameSize = 27;
  standard.flyer_nameSize = 69;
  standard.imgRotation = 33;
  state.config.design_config = standard;
  const root = await area(page, 'cfg-plakat', 'sec-plakat', '#cfg-sec-plakat');
  const size = root.locator('#cfg-plakat-nameSize');
  const flyerSize = page.locator('#cfg-flyer-nameSize');
  const sharedRotation = page.locator('#cfg-imgRotation');
  const originalFlyerSize = await flyerSize.inputValue();
  const originalRotation = await sharedRotation.inputValue();
  await size.evaluate((element) => {
    element.focus();
    element.value = '31';
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(root.locator('[data-design-history=undo]')).toBeEnabled();
  await root.locator('[data-design-load-standard]').click();
  await expect(page.locator('.cms-confirm-overlay')).toBeVisible();
  await page.locator('.cms-confirm-btn-cancel').click();
  await expect(size).toHaveValue('31');
  await root.locator('[data-design-load-standard]').click();
  await page.locator('.cms-confirm-btn-ok').click();
  await expect(size).toHaveValue('27');
  await expect(flyerSize).toHaveValue(originalFlyerSize);
  await expect(sharedRotation).toHaveValue(originalRotation);
  await root.locator('[data-design-history=undo]').click();
  await expect(size).toHaveValue('31');
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F65-03: CMS provenance snapshots track effective target config and overrides without cross-target changes', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await offlineCms(page);
  state.config.design_config = { plakatTemplate:'classic-red', flyerTemplate:'modern-magazine',
    design_provenance:{ schema:1, targets:{
      plakat:{ name:'Markt historisch', snapshot:{ template:'classic-red', fields:{}, colors:{} } },
      flyer:{ name:'Waage historisch', snapshot:{ template:'modern-magazine', fields:{}, colors:{} } }
    } } };
  const result = await page.evaluate(async () => {
    const M=window.AngeboteModel, data=M.blank('weekly'), item=M.item();
    item.name='Saft'; item.price_cents=249; data.items.push(item);
    await M.adoptWeekly(data);
    const inherited=['sheet','card','single'].map((target) => M.designProvenanceState(data.layout,target));
    const initial=JSON.stringify(data.layout);
    M.designSnapshot(data.layout,'card');
    const immutable=initial===JSON.stringify(data.layout);
    M.cmsFor(data,'card',true).config.plakat_nameColor='#123456';
    const ownChanged=M.designProvenanceState(data.layout,'card').changed;
    const sheetUnchanged=!M.designProvenanceState(data.layout,'sheet').changed;
    M.setDesignProvenance(data.layout,'card','Kachel');
    M.cmsFor(data,'card').config.flyer_nameColor='#abcdef';
    const foreignUnchanged=!M.designProvenanceState(data.layout,'card').changed;
    M.cmsFor(data,'card').plakat_article_overrides.saft={nameScale:123};
    const overrideChanged=M.designProvenanceState(data.layout,'card').changed;
    M.setDesignProvenance(data.layout,'card','Kachel');
    const standard=M.clone(data.layout);
    M.cmsFor(data,'card').config.plakat_nameColor='#ffffff';
    M.inheritTargetStyle(data.layout,'card',standard);
    const adoptedUnchanged=!M.designProvenanceState(data.layout,'card').changed;
    const otherBefore=JSON.stringify(data.layout.design_provenance.targets.card);
    M.setDesignProvenance(data.layout,'sheet','Sammelflyer');
    const otherPreserved=otherBefore===JSON.stringify(data.layout.design_provenance.targets.card);
    return { inherited, immutable, ownChanged, sheetUnchanged, foreignUnchanged, overrideChanged, adoptedUnchanged, otherPreserved,
      savedName:M.savedCmsProvenance({design_provenance:{schema:1,targets:{plakat:{name:'Historisch',snapshot:{}}}}},'plakat').name };
  });
  expect(result.inherited.map((entry) => entry.name)).toEqual(['Markt historisch','Markt historisch','Waage historisch']);
  expect(result.inherited.every((entry) => entry.known && !entry.changed)).toBe(true);
  for (const key of ['immutable','ownChanged','sheetUnchanged','foreignUnchanged','overrideChanged','adoptedUnchanged','otherPreserved'])
    expect(result[key],key).toBe(true);
  expect(result.savedName).toBe('Historisch');
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F66-03: color, range, and number input previews immediately and remains undoable without change or blur', async ({ page }) => {
  const state = await offlineCms(page);
  const root = page.locator('#an-design-root');
  async function sendInput(selector, value) {
    const dialog = await pricePanel(root);
    const tools = dialog.locator('.an-object-tools');
    if (await tools.isVisible()) await tools.locator('[data-object-tool=' + (selector.includes('color') ? 'color' : 'size') + ']').click();
    const control = dialog.locator(selector);
    const before = await control.inputValue();
    const count = await root.locator('[data-style]').count();
    await control.evaluate((element, next) => {
      element.focus();
      element.value = next;
      element.dispatchEvent(new Event('input', { bubbles: true }));
    }, String(value));
    expect(await page.evaluate(() => document.activeElement.dataset.style)).toBe(selector.match(/data-style=["']?([^"'\]]+)/)[1]);
    expect(await root.locator('[data-style]').count()).toBe(count);
    await expect(control).toHaveValue(String(value));
    await expect(root.locator('[data-design-history=undo]')).toBeEnabled();
    await root.locator('[data-design-history=undo]').click();
    await expect(root.locator(selector)).toHaveValue(before);
  }
  await sendInput('[data-style=color]', '#123456');
  await sendInput('[data-style="decoration.price_scale"]', '125');

  await openElementProperties(root, /(?:^| )Artikelname(?: · 1)?$/);
  const inline = root.locator('.an-object-inline[data-object-group=text]');
  await expect(inline).toBeVisible();
  const number = inline.locator('[data-style=name_size]');
  await expect(number).toBeVisible();
  const numberBefore = await number.inputValue();
  const originalCount = await number.count();
  await number.evaluate((element) => {
    element.focus();
    element.value = '22';
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(await page.evaluate(() => document.activeElement.dataset.style)).toBe('name_size');
  expect(await inline.locator('[data-style=name_size]').count()).toBe(originalCount);
  await expect(number).toHaveValue('22');
  await expect(root.locator('[data-design-history=undo]')).toBeEnabled();
  await root.locator('[data-design-history=undo]').click();
  await expect(number).toHaveValue(numberBefore);
  expect(state.errors).toEqual([]);
});

test('TC-F66-05: responsive designer footer stays compact, readable, and touch-safe', async ({ page }) => {
  const state = await offlineCms(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(BASE + '/angebote.html?bestand=1');
  const root = page.locator('#an-root');
  await expect(root.getByRole('button', { name: '+ Getränkeaktion anlegen', exact: true })).toBeVisible();
  await root.getByRole('button', { name: '+ Getränkeaktion anlegen', exact: true }).click();
  await expect(root).toHaveClass(/an-task-editor/);
  await root.locator('#an-title').evaluate((element) => {
    element.focus();
    element.value += ' Live';
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const footer = root.locator('.an-action-footer');
  const status = footer.locator('#an-state');
  await expect(status).not.toBeEmpty();

  async function measure(width) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => footer.evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThan(0);
    return footer.evaluate((element) => {
      const box = (node) => {
        const rect = node.getBoundingClientRect();
        return { left:rect.left, right:rect.right, top:rect.top, bottom:rect.bottom, width:rect.width, height:rect.height };
      };
      const children = Array.from(element.children).filter((node) => {
        const style = getComputedStyle(node), rect = node.getBoundingClientRect();
        return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
      }).map((node) => ({ node, box:box(node), name:node.className || node.dataset.action || node.tagName }));
      const buttons = Array.from(element.querySelectorAll('button')).filter((button) => {
        const style = getComputedStyle(button), rect = button.getBoundingClientRect();
        return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
      }).map((button) => ({ name:button.getAttribute('aria-label') || button.textContent.trim(), ...box(button) }));
      const sorted = children.map((child) => child.box).sort((a,b) => a.top-b.top);
      let rows=0,rowBottom=-Infinity;
      for (const child of sorted) {
        if (child.top >= rowBottom) rows++;
        rowBottom=Math.max(rowBottom,child.bottom);
      }
      const overlaps = [];
      for (let i=0;i<buttons.length;i++) for (const other of buttons.slice(i+1)) {
        if (buttons[i].left < other.right && buttons[i].right > other.left
            && buttons[i].top < other.bottom && buttons[i].bottom > other.top)
          overlaps.push(buttons[i].name + '/' + other.name);
      }
      const coarse = matchMedia('(pointer:coarse),(max-width:559px)').matches;
      const stateNode = element.querySelector('#an-state'), stateBox = stateNode.getBoundingClientRect();
      const toolColumn = element.closest('.an-task-tools').getBoundingClientRect();
      const containerStyle=getComputedStyle(element.closest('.an-task-tools'));
      return { rows, width:element.getBoundingClientRect().width, toolWidth:toolColumn.width,
        flexWrap:getComputedStyle(element).flexWrap, containerType:containerStyle.containerType, containerName:containerStyle.containerName,
        statusWidth:stateBox.width, statusTop:Math.round(stateBox.top), statusHeight:stateBox.height,
        statusFullRow:stateBox.width >= element.getBoundingClientRect().width * .9,
        statusRowAlone:children.filter((child) => child.box.top < stateBox.bottom && child.box.bottom > stateBox.top)
          .every((child) => child.node === stateNode),
        overlaps, minimum:coarse?44:32, buttons };
    });
  }
  const wide = await measure(1440);
  expect(wide.toolWidth).toBeGreaterThanOrEqual(500);
  expect(wide.rows, JSON.stringify(wide)).toBeLessThanOrEqual(1);
  expect(wide.overlaps).toEqual([]);
  const narrow = await measure(390);
  expect(narrow.toolWidth).toBeLessThan(500);
  expect(narrow.rows).toBeLessThanOrEqual(2);
  expect(narrow.statusFullRow).toBe(true);
  expect(narrow.statusRowAlone).toBe(true);
  expect(narrow.overlaps).toEqual([]);
  if (narrow.minimum === 44) for (const button of narrow.buttons) {
    expect(button.height, button.name).toBeGreaterThanOrEqual(44);
    expect(button.width, button.name).toBeGreaterThanOrEqual(44);
  }
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F61-01/02/03: all legacy families retain exact colours; palettes change pixels, never geometry', { tag: '@ohne-layout' }, async ({ page }) => {
  await offlineCms(page);
  const result = await page.evaluate(async () => {
    const M = window.AngeboteModel, D = window.AngeboteDesign;
    const report = { legacy: [], palettes: [], xl: false, independent: false };
    const source = M.blank('drinks'), item = M.item();
    Object.assign(item, { name: 'Regionaler Apfelsaft', units: 6, volume_ml: 1000, packaging: 'Mehrweg',
      price_cents: 1249, old_price_cents: 1499, deposit_cents: 310 });
    source.items.push(item);
    const geometry = (data) => { M.applyTemplate(data); return data.layout.pages.flatMap((page) => page.elements.map((element) => {
      const { id, fill, ...rest } = element; return rest;
    })); };
    for (const [id] of M.templateOptions) {
      const data = M.clone(source); M.useTemplate(data.layout, id);
      data.layout.decoration = { background_gradient: true, background_color2: '#123456',
        background_direction: '135deg', background_pct: 37, image_gradient: true, image_color2: '#abcdef',
        image_direction: 'to right', image_pct: 63 };
      const before = M.effectiveColors(data.layout), loaded = JSON.stringify(data);
      M.paletteState(data.layout); M.familyOf(id); D.controls(data.layout);
      const unchanged = loaded === JSON.stringify(data);
      M.useStyle(data.layout, 'modern-magazine');
      report.legacy.push({ id, unchanged, equal: JSON.stringify(before) === JSON.stringify(M.effectiveColors(data.layout)) });
    }
    M.useTemplate(source.layout, 'modern-magazine');
    M.applyTemplate(source);
    const base = geometry(source), marker = source.layout.marker_palette;
    for (const palette of M.palettes) {
      const data = M.clone(source); await D.applyPalette(data.layout, palette.id); M.applyTemplate(data);
      const rendered = await M.render(data, 0, .3);
      report.palettes.push({ id: palette.id, same: JSON.stringify(base) === JSON.stringify(geometry(data)),
        marker: marker === data.layout.marker_palette, pixel: rendered.canvas.toDataURL() });
    }
    M.applyTemplate(source);
    const before = source.layout.pages[0].elements.find((el) => el.type === 'image').h;
    M.useStyle(source.layout, 'modern-mag-xl');
    M.applyTemplate(source);
    report.xl = source.layout.pages[0].elements.find((el) => el.type === 'image').h > before;
    const saved = JSON.stringify(source.layout);
    M.setTargetStyle(source.layout, 'card', (style) => M.assignColors(style, M.paletteColors(M.palettes[2])));
    const { target_styles, ...rest } = source.layout;
    report.independent = JSON.stringify(rest) === saved && !target_styles.single && !target_styles.scale;
    report.palettes = report.palettes.map(({ pixel, ...entry }) => ({ ...entry, pixel }));
    return report;
  });
  expect(result.legacy).toHaveLength(17);
  expect(result.legacy.every((entry) => entry.unchanged && entry.equal)).toBe(true);
  expect(result.palettes.every((entry) => entry.same && entry.marker)).toBe(true);
  expect(new Set(result.palettes.map((entry) => entry.pixel)).size).toBe(8);
  expect(result.xl).toBe(true); expect(result.independent).toBe(true);
});

test('TC-F61-04: every additional CMS colour role changes genuine poster and flyer pixels', { tag: '@ohne-layout' }, async ({ page }) => {
  await offlineCms(page);
  const result = await page.evaluate(async () => {
    const R = window.WochenangeboteRenderer, D = window.AngeboteDesign;
    const item = { key: 'apfelsaft', produkt: 'Regionaler Apfelsaft', details: 'Naturtrüb aus Streuobst',
      preis: 2.49, statt_preis: 2.99, image: '' };
    const action = { von: '2026-11-16', bis: '2026-11-25', items: [item] };
    const report = [];
    for (const kind of ['plakat','flyer']) {
      const base = structuredClone(R.CFG_DEFAULTS);
      base.plakatTemplate = base.flyerTemplate = 'modern-magazine';
      base.plakat_showTexture = base.flyer_showTexture = false;
      const renderer = R.create({ cfgGet: () => base, flyerArtOverrideGet: () => ({}), plakatArtOverrideGet: () => ({}) });
      async function render(config) {
        const canvas = kind === 'flyer' ? await renderer.generateEinzelflyer(item, action, config, { scale: .4 })
          : await new Promise((resolve) => renderer.drawAngebotPlakat(action, [item], [null], resolve, config, { scale: .4, returnCanvas: true }));
        const bytes = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))).join(',');
        return { digest, geometry: JSON.stringify(canvas._elMeta), w: canvas.width, h: canvas.height };
      }
      const original = await render(base);
      for (const key of ['headerBg','headerAccent','dateColor','dividerColor','priceBarBg','priceBarBorder',
        'stattColor','footerColor','vorratColor','priceTextColor','detailsTextColor']) {
        const config = structuredClone(base);
        D.applyCmsPaletteValues(config, kind, { [key]: '#ff00ff' });
        const changed = await render(config);
        report.push({ kind, key, pixels: changed.digest !== original.digest,
          geometry: changed.geometry === original.geometry && changed.w === original.w && changed.h === original.h });
      }
    }
    return report;
  });
  expect(result.filter((entry) => !entry.pixels || !entry.geometry)).toEqual([]);
});

test('TC-F60/61/63: six real designers, compact families, palette confirmation and persistent undo roundtrip', async ({ page }) => {
  const state = await offlineCms(page);
  let root = await area(page, 'cfg-plakat', 'sec-plakat', '#cfg-sec-plakat');
  await expect(root.locator('.an-family')).toHaveCount(6);
  await root.locator('.an-family:has([value=magazine])').click();
  await root.locator('[data-style=variant]').selectOption('xl');
  await expect(root.locator('#cfg-plakatTemplate')).toHaveValue('modern-mag-xl');
  await tool(root, 'Farben', 1);
  const color = root.locator('#cfg-tpl-plakat-titleColor'), before = await color.inputValue();
  await color.fill('#123456'); await color.dispatchEvent('input');
  await tool(root, 'Stil', 0);
  await root.locator('[data-offer-palette=teal]').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Eigene Farben ersetzen');
  await dialog.getByRole('button', { name: 'Abbrechen', exact: true }).click();
  await expect(color).toHaveValue('#123456');
  await root.locator('[data-offer-palette=teal]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Palette anwenden', exact: true }).click();
  await expect(color).toHaveValue('#155e75');
  await expect(root.locator('#cfg-plakatTemplate')).toHaveValue('modern-mag-xl');
  await root.locator('[data-design-history=undo]').click();
  await expect(color).toHaveValue('#123456');
  await root.locator('[data-design-history=redo]').click();
  await expect(color).toHaveValue('#155e75');
  await root.locator('[data-action=savePlakatCfg]').click();
  expect(state.writes.some((entry) => entry.name === 'design_config')).toBe(true);
  await page.screenshot({ path: test.info().outputPath('palette.png') });
  for (const [top, sub, selector, count] of [
    ['cfg-plakat', 'sec-flyer', '#cfg-sec-flyer', 6],
    ['cfg-plakat', 'sec-drinks', '#an-design-root', 10],
    ['cfg-wp', 'wp-sec-home', '#wp-sec-home', 7],
    ['cfg-wp', 'wp-sec-flyer', '#wp-sec-flyer', 7],
    ['cfg-hpang', '', '#cms-cfg-hpang', 0],
  ]) {
    root = await area(page, top, sub, selector);
    await expect(root.locator('.an-designer-tool-select')).toHaveCount(1);
    expect(await root.locator('input[id],select[id],input[data-style],select[data-style]').count()).toBeGreaterThan(5);
    if (count === 7) await expect(root.locator('.an-week-styles .cms-wp-preview')).toHaveCount(7);
    else if (count) await expect(root.locator('.an-family')).toHaveCount(count);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    if (count && count !== 7) {
      expect(await root.locator('.an-family svg').first().evaluate((node) => node.getBoundingClientRect().width)).toBeLessThanOrEqual(40);
    }
    if (test.info().project.name === 'tablet-hoch') await expect(root.locator('.an-designer-workspace')).not.toHaveClass(/an-split-mobile/);
    await page.screenshot({ path: test.info().outputPath((sub || 'homepage') + '.png') });
  }
  await page.reload();
  root = await area(page, 'cfg-plakat', 'sec-plakat', '#cfg-sec-plakat');
  await expect(root.locator('#cfg-plakatTemplate')).toHaveValue('modern-mag-xl');
  await expect(root.locator('#cfg-tpl-plakat-titleColor')).toHaveValue('#155e75');
  expect(before).not.toBe('#123456');
  expect(state.errors).toEqual([]);
});

test('TC-F61-03/04: weekly Web/print palettes keep gradients, black, controls and separate history', async ({ page }) => {
  const state = await offlineCms(page);
  let root = await area(page, 'cfg-wp', 'wp-sec-home', '#wp-sec-home');
  await tool(root, 'Farben', 1);
  const from = root.locator('#hcfg-wpTpl-home-wpHeaderFrom');
  await from.fill('#000000'); await from.dispatchEvent('input');
  await root.locator('#hcfg-wpTpl-home-wpHeaderTo').fill('#123456');
  await root.locator('#hcfg-wpTpl-home-wpHeaderDir').selectOption('to right');
  await tool(root, 'Stil', 0);
  await root.locator('#hcfg-wpHomeTemplate').selectOption('tafel');
  await expect(from).toHaveValue('#000000');
  await expect(root.locator('#hcfg-wpTpl-home-wpHeaderTo')).toHaveValue('#123456');
  await expect(root.locator('#hcfg-wpTpl-home-wpHeaderDir')).toHaveValue('to right');
  root = await area(page, 'cfg-wp', 'wp-sec-flyer', '#wp-sec-flyer');
  const printBefore = await root.locator('#hcfg-wpTpl-flyer-wpHeaderFrom').inputValue();
  await tool(root, 'Stil', 0);
  await root.locator('[data-offer-palette=purple]').click();
  if (await page.getByRole('dialog').isVisible()) await page.getByRole('dialog').getByRole('button', { name: 'Palette anwenden' }).click();
  await expect(root.locator('#hcfg-wpTpl-flyer-wpHeaderFrom')).toHaveValue('#ede9fe');
  await root.locator('[data-design-history=undo]').click();
  await expect(root.locator('#hcfg-wpTpl-flyer-wpHeaderFrom')).toHaveValue(printBefore);
  await root.locator('[data-design-history=redo]').click();
  await expect(root.locator('#hcfg-wpTpl-flyer-wpHeaderFrom')).toHaveValue('#ede9fe');
  await root.locator('[data-action=saveHPCfg]').click();
  expect(state.writes.some((entry) => entry.name === 'hp_design_config')).toBe(true);
  await page.reload();
  root = await area(page, 'cfg-wp', 'wp-sec-home', '#wp-sec-home');
  await expect(root.locator('#hcfg-wpHomeTemplate')).toHaveValue('tafel');
  await expect(root.locator('#hcfg-wpTpl-home-wpHeaderFrom')).toHaveValue('#000000');
  await expect(root.locator('#hcfg-wpTpl-home-wpHeaderTo')).toHaveValue('#123456');
  await expect(root.locator('#hcfg-wpTpl-home-wpHeaderDir')).toHaveValue('to right');
  root = await area(page, 'cfg-wp', 'wp-sec-flyer', '#wp-sec-flyer');
  await expect(root.locator('#hcfg-wpTpl-flyer-wpHeaderFrom')).toHaveValue('#ede9fe');
  expect(state.errors).toEqual([]);
});

test('TC-F60/61: CMS action adapter shares genuine families, palette roles and immutable reads', { tag: '@ohne-layout' }, async ({ page }) => {
  await offlineCms(page);
  const result = await page.evaluate(() => {
    const M = window.AngeboteModel, D = window.AngeboteDesign, R = window.WochenangeboteRenderer;
    const cfg = M.clone(R.CFG_DEFAULTS), layout = { cms: { config: cfg } }, before = JSON.stringify(layout);
    const host = document.createElement('div'); host.innerHTML = D.controls(layout);
    const sections = Array.from(host.querySelectorAll('[data-cms-section]')).map((section) => ({
      families: section.querySelectorAll('[data-cms-family]').length,
      palettes: section.querySelectorAll('[data-cms-palette]').length,
      legacy: section.querySelector('[data-cms-config$=Template]').closest('[hidden]') !== null,
      options: section.querySelector('[data-cms-config$=Template]').options.length,
    }));
    const unchanged = before === JSON.stringify(layout);
    cfg.plakat_tagShape = 'price-image';
    const values = D.cmsPaletteValues(M.palettes[2].colors, cfg, 'plakat');
    cfg.tplColors = { 'plakat:classic-red': { bgColor_grad: true, bgColor_dir: '135deg', bgColor_pct: 37 },
      'flyer:classic-red': { headerBg: '#123456' } };
    const sourceEntry = cfg.tplColors['plakat:classic-red'];
    const untouched = structuredClone(cfg);
    D.applyCmsPaletteValues(cfg, 'plakat', { ...values, density: 4, priceTextColor: '#123456' });
    const colourKeys = new Set(['tplColors','plakat_decoBgColor','plakat_decoTitleColor','plakat_decoFooterColor','plakat_nameColor','plakat_vorratColor']);
    const sameOtherFields = Object.keys(untouched).every((key) => colourKeys.has(key) || JSON.stringify(cfg[key]) === JSON.stringify(untouched[key]));
    return { sections, unchanged,
      values, own: D.cmsPaletteState({ ...cfg, plakat_nameColor: '#123456' }, 'plakat').custom,
      sameOtherFields, gradient: cfg.tplColors['plakat:classic-red'].bgColor_dir,
      other: JSON.stringify(cfg.tplColors['flyer:classic-red']) === JSON.stringify(untouched.tplColors['flyer:classic-red']),
      price: cfg.plakat_priceImageColor === untouched.plakat_priceImageColor,
      sourceEntry: Object.keys(sourceEntry).length, geometryInjected: Object.hasOwn(cfg, 'density') };
  });
  expect(result.sections).toEqual(Array(2).fill({ families: 6, palettes: 8, legacy: true, options: 9 }));
  expect(result.values).toMatchObject({ headerBg: '#cffafe', titleColor: '#155e75', dateColor: '#38635c', detailsTextColor: '#38635c' });
  for (const key of ['priceBarBg','priceBarBorder','priceTextColor','stattColor']) expect(result.values).not.toHaveProperty(key);
  expect(result.unchanged).toBe(true);
  expect(result.own).toBe(true);
  expect(result.sameOtherFields && result.other && result.price).toBe(true);
  expect(result.gradient).toBe('135deg');
  expect(result.sourceEntry).toBe(3);
  expect(result.geometryInjected).toBe(false);
});

test('TC-F13-05/F60: inactive family enlargement preserves genuine global and free designer drafts', async ({ page }) => {
  const state = await offlineCms(page);
  await page.evaluate(() => {
    window.__f13OriginalToBlob = HTMLCanvasElement.prototype.toBlob;
    // Reproduce Chromium deferring idle PNG encoding indefinitely.
    HTMLCanvasElement.prototype.toBlob = function () {};
  });
  for (const [sub, selector] of [['sec-plakat','#cfg-sec-plakat'], ['sec-flyer','#cfg-sec-flyer']]) {
    const root = await area(page, 'cfg-plakat', sub, selector);
    const template = root.locator('select[id$=Template]'), before = await template.inputValue();
    await expect(root.locator('.an-family-option>.an-family-zoom')).toHaveCount(6);
    await root.getByRole('button', { name: 'Magazin vergrößern', exact: true }).click();
    await expect(page.locator('#cms-share-img')).toBeVisible();
    await expect(page.locator('#cms-share-img')).toHaveJSProperty('complete', true);
    await page.locator('#cms-modal-wrap button[data-action=closeModal]').last().click();
    await expect(template).toHaveValue(before);
    await expect(root.locator('[data-design-history=undo]')).toBeDisabled();
  }
  await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = window.__f13OriginalToBlob; delete window.__f13OriginalToBlob; });
  const root = await area(page, 'cfg-plakat', 'sec-drinks', '#an-design-root');
  await expect(root.locator('.an-family-option>.an-family-zoom')).toHaveCount(10);
  const before = await root.locator('[data-style=family]:checked').inputValue();
  await root.getByRole('button', { name: 'Minimal vergrößern', exact: true }).click();
  await expect(page.locator('dialog.an-viewer canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Schließen', exact: true }).click();
  await expect(root.locator('[data-style=family]:checked')).toHaveValue(before);
  await expect(root.locator('[data-design-history=undo]')).toBeDisabled();
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F61-03: unchanged legacy CMS designs do not acquire optional colour overrides', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await offlineCms(page);
  const original = await page.evaluate(() => structuredClone(window.WochenangeboteRenderer.CFG_DEFAULTS));
  const templates = await page.evaluate(() => window.AngeboteModel.cmsTemplateOptions.map(([id]) => id));
  for (const id of templates) {
    state.config.design_config = { ...structuredClone(original), plakatTemplate: id, flyerTemplate: id };
    const writes = state.writes.length;
    await page.reload();
    const root = await area(page, 'cfg-plakat', 'sec-plakat', '#cfg-sec-plakat');
    expect(state.writes).toHaveLength(writes);
    await root.locator('[data-action=savePlakatCfg]').click();
    await expect.poll(() => state.writes.length).toBe(writes + 1);
    const saved = state.config.design_config;
    for (const kind of ['plakat','flyer']) {
      expect(saved[kind + 'Template']).toBe(id);
      for (const role of ['headerBg','headerAccent','dateColor','dividerColor','priceBarBg','priceBarBorder',
        'stattColor','footerColor','vorratColor','priceTextColor','detailsTextColor'])
        expect(saved.tplColors[kind + ':' + id], kind + '/' + id + '/' + role).not.toHaveProperty(role);
    }
  }
  expect(state.errors).toEqual([]);
});

test('TC-F13/V08/V24: initial photo-backed flyer and narrow preview toolbar need no field changes', { tag: '@ohne-layout' }, async ({ page }) => {
  for (const [view, width, height] of [['mobile', 375, 667], ['landscape', 686, 432]]) {
    await page.setViewportSize({ width, height });
    const state = await offlineCms(page, true);
    for (const [sub, selector, target] of [
      ['sec-plakat', '#cfg-sec-plakat', 'plakat'], ['sec-flyer', '#cfg-sec-flyer', 'flyer'],
    ]) {
      const root = await area(page, 'cfg-plakat', sub, selector);
      await expect(root.locator('#cfg-live-preview-' + target + ' canvas').first()).toBeVisible();
      await page.screenshot({ path: test.info().outputPath(`V08-${view}-${target}.png`) });
    }
    const homepage = await area(page, 'cfg-hpang', '', '#cms-cfg-hpang');
    await expect(homepage.locator('.an-hp-card')).toHaveCount(1);
    const problems = await homepage.locator('.an-zoombar').evaluate((toolbar) => {
      const controls = Array.from(toolbar.children).map((node) => ({ box:node.getBoundingClientRect(), text:node.textContent }));
      const failures = [];
      for (let i = 0; i < controls.length; i++) {
        const a = controls[i];
        for (const b of controls.slice(i + 1)) {
          if (a.box.left < b.box.right && a.box.right > b.box.left && a.box.top < b.box.bottom && a.box.bottom > b.box.top) failures.push(a.text + '/' + b.text);
        }
      }
      return failures;
    });
    expect(problems, view + ': zoom controls must not overlap').toEqual([]);
    await page.screenshot({ path: test.info().outputPath(`V08-${view}-homepage.png`) });
    expect(state.writes).toEqual([]);
    expect(state.errors).toEqual([]);
  }
});

test('TC-F60: family names and icons select separately from their enlargement hit targets', async ({ page }) => {
  const state = await offlineCms(page), hits = [];
  for (const kind of ['plakat', 'flyer']) {
    const root = await area(page, 'cfg-plakat', 'sec-' + kind, '#cfg-sec-' + kind);
    const name = root.getByText('Magazin', { exact:true });
    const hit = await name.evaluate((name) => {
      const box = name.getBoundingClientRect(), card = name.closest('.an-family-option');
      const target = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      const zoom = card.querySelector('.an-family-zoom').getBoundingClientRect(), icon = card.querySelector('.an-family>span>svg').getBoundingClientRect();
      return { dpr:devicePixelRatio, card:card.getBoundingClientRect().width, label:name.closest('label').getBoundingClientRect().width,
        name:box.width, nameTop:box.top, zoomBottom:zoom.bottom, iconRight:icon.right, zoomLeft:zoom.left,
        minimum:matchMedia('(pointer:coarse),(max-width:599px)').matches ? 44 : 32,
        zoomAtName:!!target.closest('.an-family-zoom'), actualTarget:target.outerHTML.slice(0,200) };
    });
    hits.push({ kind,...hit });
    expect(hit.zoomAtName, JSON.stringify(hit)).toBe(false);
    expect(hit.nameTop).toBeGreaterThanOrEqual(hit.zoomBottom);
    expect(hit.iconRight).toBeLessThanOrEqual(hit.zoomLeft);
    await name.click();
    await expect(root.locator('[data-style=family][value=magazine]')).toBeChecked();
    await expect(page.locator('#cms-share-img')).toHaveCount(0);
    await root.locator('.an-family:has([data-style=family][value=minimal])>span>svg').click();
    await expect(root.locator('[data-style=family][value=minimal]')).toBeChecked();
    const before = await root.locator('select[id$=Template]').inputValue();
    const zoom = root.getByRole('button', { name:'Magazin vergrößern', exact:true });
    const box = await zoom.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(hit.minimum - .01);
    await zoom.click();
    await expect(page.locator('#cms-share-img')).toBeVisible();
    await page.locator('#cms-modal-wrap button[data-action=closeModal]').last().click();
    await expect(root.locator('select[id$=Template]')).toHaveValue(before);
    await page.screenshot({ path:test.info().outputPath(`familien-${kind}-hit.png`) });
  }
  const file = test.info().outputPath('familien-hitbereiche.json');
  fs.writeFileSync(file, JSON.stringify(hits, null, 2));
  await test.info().attach('familien-hitbereiche', { path:file, contentType:'application/json' });
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F44: phone preview handles compensate cumulative scaling without shrinking their hit areas', { tag: '@ohne-layout' }, async ({ page }) => {
  await page.setViewportSize({ width:375, height:667 });
  const state = await offlineCms(page, true), measurements = [];
  for (const kind of ['plakat', 'flyer']) {
    const root = await area(page, 'cfg-plakat', 'sec-' + kind, '#cfg-sec-' + kind);
    await tool(root, 'Werkzeuge', 5);
    await selectEntry(root, 'img');
    await openElementProperties(root, /(?:Produktbild|Bild)(?: · 1)?$/);
    await root.locator('.an-object-inline .an-preview-properties>summary').click();
    const canvas = root.locator('.an-designer-preview canvas:visible');
    const before = await canvas.evaluate((node) => node._elMeta.find((entry) => entry.ovKey === 'img').w);
    await root.locator('[data-preview-transform=larger]').click();
    await expect.poll(() => canvas.evaluate((node) => node._elMeta.find((entry) => entry.ovKey === 'img').w)).toBeGreaterThan(before);
    /* Telefon: Drehen/Skalieren liegt in den Objekteigenschaften, die Werkzeugleiste entfaellt (Styleguide) */
    const transform = root.locator('[data-preview-transform=right]');
    if (await transform.isVisible()) await transform.click();
    /* Beim Neuaufbau der Vorschau ist der Griff kurzzeitig vom Dokument gelöst;
       die Messung wartet deshalb auf den dauerhaft angehängten, sichtbaren Griff. */
    let measurement = null;
    for (let attempt = 0; attempt < 25 && !measurement; attempt++) {
      await page.waitForTimeout(150);
      measurement = await root.evaluate((section) => {
        const handle = Array.from(section.querySelectorAll('.an-rotate-handle'))
          .find((node) => node.closest('[data-designer]') && node.getBoundingClientRect().width > 0);
        if (!handle) return null;
        const style = getComputedStyle(handle), transforms = [];
        let scale = 1;
        for (let node = handle.parentElement; node; node = node.parentElement) {
          const transform = getComputedStyle(node).transform;
          if (transform !== 'none') {
            const matrix = new DOMMatrixReadOnly(transform), value = Math.hypot(matrix.a, matrix.b);
            transforms.push({ element: node.className, transform, scale: value }); scale *= value;
          }
        }
        return { kind: handle.closest('[data-designer]').dataset.designer, finePointer: matchMedia('(pointer:fine)').matches,
          hit: style.getPropertyValue('--an-handle-hit'), compensation: style.getPropertyValue('--an-handle-scale'),
          cssWidth: parseFloat(style.width), screenWidth: handle.getBoundingClientRect().width, cumulativeScale: scale, transforms };
      }).catch(() => null);
    }
    expect(measurement, 'Griff der Vorschau nicht messbar gefunden').toBeTruthy();
    measurements.push(measurement);
    expect(measurement.screenWidth, JSON.stringify(measurement)).toBeGreaterThanOrEqual(43.99);
    expect(measurement.cssWidth * measurement.cumulativeScale).toBeCloseTo(measurement.screenWidth, 2);
  }
  const file = test.info().outputPath('TC-F44-griffskalierung.json');
  fs.writeFileSync(file, JSON.stringify(measurements, null, 2));
  await test.info().attach('TC-F44-griffskalierung', { path:file, contentType:'application/json' });
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F61/V24: original weekly Web and print render independently', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await offlineCms(page, true);
  async function image(selector) {
    const img = page.locator(selector + ' img');
    await expect(img).toBeVisible();
    await expect.poll(() => img.evaluate((node) => node.complete && node.naturalWidth > 200)).toBe(true);
    const result = await img.evaluate(async (node) => ({ src:node.src, width:node.naturalWidth, height:node.naturalHeight,
      bytes:Array.from(new Uint8Array(await (await fetch(node.src)).arrayBuffer())) }));
    return { ...result, hash:crypto.createHash('sha256').update(Buffer.from(result.bytes)).digest('hex') };
  }
  await area(page, 'cfg-wp', 'wp-sec-home', '#wp-sec-home');
  const web = await image('#wp-home-live-preview');
  const printRoot = await area(page, 'cfg-wp', 'wp-sec-flyer', '#wp-sec-flyer');
  const print = await image('#wp-flyer-live-preview');
  await expect(page.locator('#hcfg-wpHomeTemplate')).toHaveValue('classic-red');
  await expect(printRoot.locator('#hcfg-wpFlyerTemplate')).toHaveValue('classic-red');
  expect(print.hash, 'original identical defaults intentionally produce identical pixels').toBe(web.hash);
  await printRoot.locator('#hcfg-wpFlyerTemplate').selectOption('zeitung');
  await expect(page.locator('#wp-flyer-live-preview img')).not.toHaveAttribute('src', print.src);
  const newspaper = await image('#wp-flyer-live-preview');
  expect(newspaper.height, 'print must use its selected original newspaper layout').not.toBe(web.height);
  expect(newspaper.hash).not.toBe(web.hash);
  fs.writeFileSync(test.info().outputPath('wochenplan-druck-zeitung.png'), Buffer.from(newspaper.bytes));
  await page.screenshot({ path:test.info().outputPath('wochenplan-druck-designer.png') });
  await area(page, 'cfg-wp', 'wp-sec-home', '#wp-sec-home');
  await expect(page.locator('#hcfg-wpHomeTemplate')).toHaveValue('classic-red');
  const webAgain = await image('#wp-home-live-preview');
  expect(webAgain.hash, 'moving the shared viewport must retain the independent Web renderer result').toBe(web.hash);
  fs.writeFileSync(test.info().outputPath('wochenplan-web-klassisch.png'), Buffer.from(webAgain.bytes));
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F60/63: visual reference matrix of all six global designers at six screen sizes', { tag: '@ohne-layout' }, async ({ browser }) => {
  test.setTimeout(240000);
  const issues = [];
  for (const [name, width, height, touch] of [
    ['desktop',1280,800,false], ['mobile',375,667,false], ['ipad-mini',768,1024,false],
    ['tablet-hoch',686,1095,true], ['small',320,568,true], ['landscape',686,432,true],
  ].filter(([name]) => !process.env.PALETTE_SCREEN || name === process.env.PALETTE_SCREEN)) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, serviceWorkers: 'block' });
    const state = await offlineCms(page, true);
    for (const [top, sub, selector, slug] of [
      ['cfg-plakat','sec-plakat','#cfg-sec-plakat','plakat'],
      ['cfg-plakat','sec-flyer','#cfg-sec-flyer','flyer'],
      ['cfg-plakat','sec-drinks','#an-design-root','drinks'],
      ['cfg-wp','wp-sec-home','#wp-sec-home','wochenplan-web'],
      ['cfg-wp','wp-sec-flyer','#wp-sec-flyer','wochenplan-druck'],
      ['cfg-hpang','','#cms-cfg-hpang','homepage'],
    ]) {
      const root = await area(page, top, sub, selector);
      if (slug.startsWith('wochenplan-')) {
        const preview = page.locator(slug === 'wochenplan-web' ? '#wp-home-live-preview img' : '#wp-flyer-live-preview img');
        await expect(preview).toBeVisible();
        await expect.poll(() => preview.evaluate((image) => image.complete && image.naturalWidth > 200)).toBe(true);
      }
      const select = root.locator('.an-designer-tool-select');
      const count = await select.locator('option').count();
      for (let index = 0; index < count; index++) {
        await tool(root, await select.locator('option').nth(index).textContent(), index);
        await root.locator('.an-designer-body').evaluate((node) => { node.scrollTop = 0; });
        const problems = await root.locator('.an-designer-settings').evaluate((settings) => {
          const result = [], box = settings.getBoundingClientRect(), body = settings.querySelector('.an-designer-body');
          if (body.scrollWidth > body.clientWidth + 2) {
            const edge = body.getBoundingClientRect().left + body.clientWidth;
            result.push('horizontal settings overflow (' + body.scrollWidth + '/' + body.clientWidth + '): ' + Array.from(body.querySelectorAll('*')).filter((node) =>
              node.checkVisibility() && node.getBoundingClientRect().width && (node.getBoundingClientRect().right > edge + 1 || node.scrollWidth > node.clientWidth + 2)
            ).slice(0, 7).map((node) => node.id || node.className || node.tagName).join(', '));
          }
          for (const control of settings.querySelectorAll('input,select,button')) {
            const rect = control.getBoundingClientRect();
            if (!rect.width || !rect.height || !control.checkVisibility() || control.type === 'radio' || control.closest('[popover]')) continue;
            if (rect.left < box.left - 2 || rect.right > box.right + 2) result.push('clipped: ' + (control.id || control.getAttribute('aria-label') || control.textContent.trim()));
          }
          const save = settings.querySelector('.an-designer-save').getBoundingClientRect();
          if (save.top < 0 || save.bottom > innerHeight + 1) result.push('save outside viewport');
          if (body.clientHeight < 60) result.push('settings body shorter than 60px: ' + body.clientHeight);
          if (document.documentElement.scrollWidth > innerWidth + 1) result.push('page overflow');
          for (const svg of settings.querySelectorAll('.an-family svg')) {
            if (svg.getBoundingClientRect().width > 40) result.push('oversized family icon');
          }
          return result;
        });
        issues.push(...problems.map((problem) => `${name}/${slug}/${index}: ${problem}`));
        await page.screenshot({ path: test.info().outputPath(`${name}-${slug}-${index}.png`) });
      }
      if (slug === 'homepage') await expect(root.locator('#hpang-preview .an-hp-card')).toHaveCount(1);
    }
    expect(state.writes, name + ': opening and switching must not persist anything').toEqual([]);
    expect(state.imageReads, name + ': product photographs came from the offline image API').toBeGreaterThan(0);
    expect(state.errors, name).toEqual([]);
    await page.close();
  }
  expect(issues).toEqual([]);
});

test('TC-F7-03: alle Designer behalten schreibfreies Undo und Redo nach Speichern', async ({ page }) => {
  test.setTimeout(120000);
  const state = await offlineCms(page);
  const areas = [
    ['cfg-plakat', 'sec-plakat', '#cfg-sec-plakat', 1, '[data-action=savePlakatCfg]'],
    ['cfg-plakat', 'sec-flyer', '#cfg-sec-flyer', 1, '[data-action=savePlakatCfg]'],
    ['cfg-plakat', 'sec-drinks', '#an-design-root', 1, '[data-design-save]'],
    ['cfg-plakat', 'sec-drinks-single', '#an-design-root-drinks-single', 1, '[data-design-save]'],
    ['cfg-plakat', 'sec-waage-large', '#an-design-root-waage-large', 1, '[data-design-save]'],
    ['cfg-plakat', 'sec-waage-small', '#an-design-root-waage-small', 1, '[data-design-save]'],
    ['cfg-wp', 'wp-sec-home', '#wp-sec-home', 1, '[data-action=saveHPCfg]'],
    ['cfg-wp', 'wp-sec-flyer', '#wp-sec-flyer', 1, '[data-action=saveHPCfg]'],
    ['cfg-hpang', '', '#cms-cfg-hpang', 0, '[data-action=hpangSave]'],
    ['cfg-plakat', 'sec-shared', '#cfg-sec-shared', null, '[data-action=savePlakatCfg]']
  ];
  for (const [top, sub, selector, index, save] of areas) {
    const root = index === null ? page.locator(selector) : await area(page, top, sub, selector);
    if (index === null) await page.evaluate(() => { window.cmsCfgSubTab('cfg-plakat'); window.cfgSwitchSection('sec-shared'); });
    else await tool(root, 'Farben', index);
    const first = root.locator('input[type=color]:visible').first();
    const identity = await first.evaluate((input) => ({ id: input.id, style: input.dataset.style }));
    const color = root.locator(identity.id ? '#' + identity.id : 'input[data-style="' + identity.style + '"]');
    const original = await color.inputValue(), next = original === '#123456' ? '#654321' : '#123456';
    const undo = root.getByRole('button', { name: 'Rückgängig', exact: true });
    const redo = root.getByRole('button', { name: 'Wiederholen', exact: true });
    const writes = state.writes.length;
    await color.fill(next);
    await undo.click(); await expect(color, selector).toHaveValue(original);
    await redo.click(); await expect(color, selector).toHaveValue(next);
    expect(state.writes, selector).toHaveLength(writes);
    await root.locator(save).first().click();
    await expect.poll(() => state.writes.length, { message: selector }).toBe(writes + 1);
    await undo.click(); await expect(color, selector).toHaveValue(original);
    await redo.click(); await expect(color, selector).toHaveValue(next);
    expect(state.writes, selector).toHaveLength(writes + 1);
  }
  const shared = page.locator('#cfg-sec-shared'), sharedColor = shared.locator('#cfg-leafColor');
  const previous = await sharedColor.inputValue(), writes = state.writes.length;
  await sharedColor.fill('#456789');
  const flyer = await area(page, 'cfg-plakat', 'sec-flyer', '#cfg-sec-flyer');
  await pricePanel(flyer);
  const font = flyer.locator('#cfg-priceFontFlyer');
  const changedFont = String(Number(await font.inputValue()) + 1);
  await font.evaluate((input, value) => {
    input.value = value; input.dispatchEvent(new Event('input', { bubbles: true }));
  }, changedFont);
  await page.evaluate(() => window.cfgSwitchSection('sec-shared'));
  await shared.getByRole('button', { name: 'Rückgängig', exact: true }).click();
  await expect(sharedColor).toHaveValue(previous);
  await expect(font).toHaveValue(changedFont);
  await shared.getByRole('button', { name: 'Wiederholen', exact: true }).click();
  await expect(sharedColor).toHaveValue('#456789');
  await expect(font).toHaveValue(changedFont);
  expect(state.writes).toHaveLength(writes);
  expect(state.errors).toEqual([]);
});

test('TC-F4-06: Preisschild-Gruppen haben bündige Labels, Werte und vollständig lesbare Farben', async ({ page }, testInfo) => {
  const state = await offlineCms(page);
  for (const [sub, selector, slug] of [
    ['sec-plakat', '#cfg-sec-plakat', 'plakat'],
    ['sec-flyer', '#cfg-sec-flyer', 'flyer'],
    ['sec-drinks', '#an-design-root', 'drinks']
  ]) {
    const root = await area(page, 'cfg-plakat', sub, selector);
    const inventory = () => root.locator('input,select,textarea').evaluateAll((nodes) =>
      nodes.map((node) => [node.tagName, node.id, node.dataset.style, node.dataset.cmsConfig].join(':')).sort()
    );
    const before = await inventory(), panel = await pricePanel(root);
    await expect(panel).toBeVisible();
    expect(await inventory(), slug + ': Feldinventur').toEqual(before);
    const geometry = await panel.evaluate((panel) => {
      const failures = [];
      for (const row of panel.querySelectorAll('label.an-srow')) {
        if (!row.checkVisibility()) continue;
        const caption = row.querySelector(':scope>.an-srow-lab');
        const output = row.querySelector(':scope>.an-srow-value,:scope>output');
        const input = row.querySelector(':scope>.an-srow-slider>input');
        if (!caption || !output || !input) { failures.push(row.outerHTML.slice(0, 500)); continue; }
        const a = caption.getBoundingClientRect(), b = output.getBoundingClientRect(), c = input.getBoundingClientRect();
        if (Math.abs(a.left - c.left) > 1 || Math.abs(b.right - c.right) > 1
            || Math.abs(a.top - b.top) > 1 || c.top < Math.max(a.bottom, b.bottom) - 1) {
          failures.push({ label: caption.textContent, caption: a.toJSON(), output: b.toJSON(), input: c.toJSON() });
        }
      }
      const fields = [...panel.querySelectorAll('.an-fields>label')].filter((field) => field.checkVisibility());
      const widths = fields.map((field) => ({ width: field.getBoundingClientRect().width, grid: field.parentElement.clientWidth }));
      const labels = fields.flatMap((field) => [...field.querySelectorAll(':scope>.an-cfield-lab,:scope>.an-srow-lab,:scope>span:first-child:not(.an-srow-slider)')])
        .map((label) => ({ text: label.textContent, font: parseFloat(getComputedStyle(label).fontSize),
          ellipsis: getComputedStyle(label).textOverflow, overflow: label.scrollWidth - label.clientWidth }));
      return { failures, widths, labels, overflow: panel.scrollWidth - panel.clientWidth };
    });
    expect(geometry.failures, slug).toEqual([]);
    expect(geometry.overflow, slug).toBeLessThanOrEqual(1);
    for (const width of geometry.widths) expect(width.width, slug).toBeGreaterThanOrEqual(Math.min(220, width.grid) - 1);
    for (const label of geometry.labels) {
      expect(label.font, slug + ': ' + label.text).toBeGreaterThanOrEqual(testInfo.project.use.hasTouch || testInfo.project.use.viewport.width < 600 ? 16 : 14);
      expect(label.ellipsis, slug + ': ' + label.text).not.toBe('ellipsis');
      expect(label.overflow, slug + ': ' + label.text).toBeLessThanOrEqual(1);
    }
    await page.screenshot({ path: testInfo.outputPath(slug + '-preisschild-strukturiert.png') });
  }
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F5-03 TC-F5-04 TC-F5-05: direkter Vorschauklick öffnet das passende Objekt-Akkordeon in sechs Designern', async ({ page }) => {
  test.setTimeout(240000);
  const state = await offlineCms(page, true);
  for (const [sub, selector] of [
    ['sec-plakat', '#cfg-sec-plakat'], ['sec-flyer', '#cfg-sec-flyer'], ['sec-drinks', '#an-design-root'],
    ['sec-drinks-single', '#an-design-root-drinks-single'], ['sec-waage-large', '#an-design-root-waage-large'],
    ['sec-waage-small', '#an-design-root-waage-small']
  ]) {
    const root = await area(page, 'cfg-plakat', sub, selector);
    const categories = [
      [/(?:Produktbild|Bild)(?: · 1)? einstellen$/, 'image'],
      [/(?:Bezeichnung(?: und Zusatztext)?|Artikelname|Name)(?: · 1)? einstellen$/, 'text'],
      [/(?:^| )Preis(?: · 1)? einstellen$/, 'price'],
      [/Stattpreis(?: · 1)? einstellen$/, 'old'],
      [/Ersparnis.?[Mm]arker(?: · 1)? einstellen$/, 'marker']
    ];
    for (const [name, group] of (sub === 'sec-plakat' ? categories : categories.slice(0, 1))) {
      await tool(root, 'Werkzeuge', 5);
      const navigationRadius = await root.locator('.an-designer-tabs button').first().evaluate(node =>
        Number.parseFloat(getComputedStyle(node).borderTopLeftRadius));
      expect(navigationRadius, sub + ': eckige Bereichsnavigation').toBeLessThanOrEqual(10);
      const id = await previewObjectId(root, name);
      expect(id, sub + ': Vorschauobjekt für ' + name).not.toBe('');
      const object = root.locator('[data-preview-select="' + id + '"]:visible').first();
      if (group === 'image') await object.click();
      else await object.press('Enter');
      const panel = root.locator('.an-object-inline:not([hidden])');
      await expect(panel).toBeVisible();
      await expect(root.locator('[data-workspace-panel=elements] .an-object-inline:not([hidden])')).toBeVisible();
      await expect(panel).toHaveAttribute('data-object-group', group);
      if (page.viewportSize().width >= 640) {
        const baseGroups = await panel.locator('details[data-desktop-property]:not([hidden])').count();
        await expect(panel.locator('details[data-desktop-property]:not([hidden])[open]')).toHaveCount(baseGroups ? 1 : 0);
        await expect(panel.locator('.an-object-tools')).toBeHidden();
      }
      const geometry = panel.locator('.an-preview-properties');
      await expect(geometry).toHaveCount(1);
      await expect(panel.locator('[data-desktop-property=position]')).toHaveCount(0);
      await expect(geometry).toBeVisible();
      await expect(geometry).not.toHaveAttribute('open', '');
      await expect(geometry.locator(':scope>summary')).toHaveText('Position und Größe');
      await expect(panel.locator('[data-object-title]')).toHaveCount(1);
      await expect(panel.locator('.an-object-base-heading')).toHaveCount(0);
      await expect(panel.getByText('Ausgewähltes Element', { exact: false })).toHaveCount(0);
      await expect(geometry.locator('input').first()).toBeHidden();
      await expect(root.locator('[data-preview-transform=right]')).toBeHidden();
      await geometry.locator(':scope>summary').press('Enter');
      await root.locator('[data-preview-select="' + id + '"]:visible').first().press('Enter');
      await expect(geometry).not.toHaveAttribute('open', '');
      await geometry.locator(':scope>summary').click();
      const field = key => panel.locator('[data-preview-property=' + key + ']');
      const canvas = root.locator('.an-split-picture canvas:visible').first();
      const value = key => canvas.evaluate((node, args) =>
        node._offerElements.find(entry => entry.id === args.id)[args.key], { id, key });
      const scale = Number(await field('scale').inputValue()), nextScale = Math.round(scale * .95 * 100) / 100;
      await field('scale').fill(String(nextScale));
      await expect.poll(() => value('scalePercent'), { message: sub + '/' + id + ': Skalierung' }).toBeCloseTo(nextScale, 1);
      const rotation = Number(await field('rotation').inputValue()), nextRotation = ((rotation + 7 + 540) % 360) - 180;
      await expect(field('rotation')).toBeVisible();
      await field('rotation').fill(String(nextRotation));
      await expect.poll(() => value('rotation'), { message: sub + '/' + id + ': Drehung' }).toBeCloseTo(nextRotation, 1);
      const rotationRange = geometry.locator('[data-preview-property-range=rotation]');
      await expect(rotationRange).toHaveValue(String(nextRotation));
      await rotationRange.focus();
      await rotationRange.press('ArrowRight');
      await rotationRange.press('Tab');
      const nudgedRotation = Math.round((nextRotation + .01) * 100) / 100;
      await expect.poll(() => value('rotation')).toBeCloseTo(nudgedRotation, 3);
      await expect(field('rotation')).toHaveValue(String(nudgedRotation));
      await root.locator('[data-design-history=undo]').click();
      await expect(rotationRange).toHaveValue(String(nextRotation));
      await root.locator('[data-design-history=undo]').click();
      await expect.poll(async () => Number(await field('rotation').inputValue())).toBeCloseTo(rotation, 1);
      await root.locator('[data-design-history=redo]').click();
      await expect.poll(async () => Number(await field('rotation').inputValue())).toBeCloseTo(nextRotation, 1);
      await expect(geometry).toHaveAttribute('open', '');
      const x = await value('x');
      await geometry.locator('[data-preview-nudge="2,0"]').click();
      await expect.poll(() => value('x')).toBeCloseTo(x + 2, 1);
      await root.locator('[data-design-history=undo]').click();
      await expect.poll(() => value('x')).toBeCloseTo(x, 1);
      const lock = geometry.locator('[data-preview-lock]');
      if (await lock.isVisible()) {
        await lock.click();
        await expect(geometry.locator('[data-preview-lock-hint]')).toContainText('Fest:');
        await lock.click();
        await expect(geometry.locator('[data-preview-lock-hint]')).toContainText('Aus:');
      }
    }
  }
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F4-07 TC-F5-03: Objektwerte sind in allen Designern kompakt und containerabhängig bedienbar', async ({ page }, testInfo) => {
  test.setTimeout(120000);
  const state = await offlineCms(page, true);
  for (const [sub, selector] of [
    ['sec-plakat', '#cfg-sec-plakat'], ['sec-flyer', '#cfg-sec-flyer'], ['sec-drinks', '#an-design-root'],
    ['sec-drinks-single', '#an-design-root-drinks-single'], ['sec-waage-large', '#an-design-root-waage-large'],
    ['sec-waage-small', '#an-design-root-waage-small']
  ]) {
    const root = await area(page, 'cfg-plakat', sub, selector);
    await tool(root, 'Werkzeuge', 5);
    const id = await previewObjectId(root, /(?:Produktbild|Bild)(?: · 1)? einstellen$/);
    expect(id, sub + ': Vorschauobjekt für Bild').not.toBe('');
    await root.locator('[data-preview-select="' + id + '"]:visible').first().click();
    const panel = root.locator('.an-object-inline:not([hidden])');
    await expect(panel).toBeVisible();
    await expect(panel).toHaveAttribute('data-object-group', 'image');
    await panel.locator('.an-preview-properties>summary').click();
    const rotation = panel.locator('[data-preview-property=rotation]');
    await expect(rotation).toBeVisible();
    const next = Number(await rotation.inputValue()) + 8;
    await rotation.fill(String(next));
    await expect.poll(async () => root.locator('.an-split-picture canvas:visible').first().evaluate((node, id) =>
      node._offerElements.find(entry => entry.id === id).rotation, id)).toBeCloseTo(next, 1);
    async function compact() {
      return panel.evaluate((node) => {
        const content = node.querySelector('.an-desktop-property-fields,.an-object-quick-fields,.an-preview-properties-grid');
        const touch = matchMedia('(pointer:coarse)').matches || innerWidth < 600;
        const inputs = [...node.querySelectorAll('[data-preview-property]:not([disabled])')].filter(input => input.checkVisibility());
        const issues = inputs.flatMap(input => {
          const label = input.closest('label'), box = input.getBoundingClientRect(), text = label.querySelector('span');
          const fieldGroup = label.closest('.an-desktop-property-fields,.an-object-quick-fields,.an-preview-properties-grid') || content;
          const bounds = fieldGroup.getBoundingClientRect();
          const caption = text.getBoundingClientRect(), labelBox = label.getBoundingClientRect(), gap = box.top - caption.bottom, errors = [];
          if (box.left < bounds.left - 1 || box.right > bounds.right + 1 || box.width > 140.1) errors.push('Breite');
          if (touch) {
            if (labelBox.height < 44 || box.height < 44 || parseFloat(getComputedStyle(text).fontSize) < 16) errors.push('Touchmaß');
          } else if (Math.abs(box.left - caption.left) > 1 || gap < 0 || gap > 8
            || box.height < 32 || parseFloat(getComputedStyle(text).fontSize) < 14) errors.push('Mausmaß');
          return errors.map(error => input.dataset.previewProperty + ': ' + error);
        });
        if (!inputs.length) issues.push('Keine sichtbare Eigenschaft');
        const scroll = node.closest('.an-object-grid');
        if (scroll && /auto|scroll/.test(getComputedStyle(scroll).overflowY) && scroll.scrollHeight > scroll.clientHeight + 1) issues.push('Zusätzlicher Scrollbereich');
        return issues;
      });
    }
    expect(await compact(), sub).toEqual([]);
    const handle = root.locator('.an-split-handle');
    if (await handle.isVisible()) {
      for (const key of ['Home', 'End']) {
        await handle.press(key);
        await expect.poll(compact, { message: sub + ': Splitter ' + key }).toEqual([]);
      }
    }
    await page.screenshot({ path: testInfo.outputPath(sub + '-kompakte-objektwerte.png') });
  }
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F5-09: Elementsichtbarkeit bleibt je Designvorgabe getrennt und über Speichern erhalten', async ({ page }, testInfo) => {
  test.setTimeout(180000);
  page.setDefaultTimeout(10000);
  const state = await offlineCms(page, true);
  for (const [section, selector, kind] of [
    ['sec-drinks', '#an-design-root', 'drinks'],
    ['sec-drinks-single', '#an-design-root-drinks-single', 'drinks_single'],
    ['sec-waage-large', '#an-design-root-waage-large', 'scale_large'],
    ['sec-waage-small', '#an-design-root-waage-small', 'scale_small']
  ]) {
    let root = await area(page, 'cfg-plakat', section, selector);
    await tool(root, 'Werkzeuge', 5);
    let selection = root.locator('.an-preview-selection');
    let image = selection.getByRole('checkbox', { name: /^Produktbild/ }).first();
    const id = await image.getAttribute('data-preview-check');
    image = selection.locator('[data-preview-check="' + id + '"]');
    const row = () => root.locator('[data-visibility-id="' + id + '"]');
    const count = await selection.locator('[data-preview-check]').count();
    const pixels = () => root.locator('.an-stage>canvas').evaluate(canvas => canvas.toDataURL());
    const before = await pixels();
    const geometry = await root.locator('.an-stage>canvas').evaluate((canvas, id) => {
      const { x, y, w, h, rotation } = canvas._offerElements.find(entry => entry.id === id);
      return { x, y, w, h, rotation };
    }, id);
    await image.check();
    await expect(root.locator('.an-object-inline:not([hidden])')).toBeVisible();
    await expect(selection.locator('[data-preview-visibility]')).toHaveCount(0);
    await designerArea(root, 'visibility');
    await expect(root.locator('[data-workspace-panel=visibility] input')).toHaveCount(0);
    expect(await root.locator('.an-preview-visibility h3').first().evaluate(node => parseFloat(getComputedStyle(node).fontSize)))
      .toBeGreaterThanOrEqual(16);
    const otherId = await root.locator('[data-preview-visibility]').evaluateAll((nodes, selected) =>
      nodes.find(node => node.dataset.previewVisibility !== selected).dataset.previewVisibility, id);
    const otherButton = root.locator('[data-preview-visibility="' + otherId + '"]');
    await otherButton.click();
    await expect(root.locator('[data-workspace-panel=visibility]')).toBeVisible();
    await expect(image).toBeChecked();
    await otherButton.click();
    await row().getByRole('button', { name: /^Ausblenden:/ }).click();
    await expect(image).toHaveCount(0);
    await expect(root.locator('[data-preview-select="' + id + '"]')).toHaveCount(0);
    await expect(root.locator('.an-object-inline:not([hidden])')).toHaveCount(0);
    await expect(selection.locator('[data-preview-check]')).toHaveCount(count - 1);
    await expect(root.locator('[data-workspace-panel=visibility]')).toBeVisible();
    await expect.poll(pixels).not.toBe(before);
    await root.locator('[data-design-history=undo]').click();
    await expect(image).toHaveCount(1);
    await expect(root.locator('[data-workspace-panel=visibility]')).toBeVisible();
    await expect(root.locator('[data-preview-select="' + id + '"]')).toHaveCount(1);
    await expect.poll(pixels).toBe(before);
    await root.locator('[data-design-history=redo]').click();
    await expect(image).toHaveCount(0);
    await expect(root.locator('[data-workspace-panel=visibility]')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(section + '-element-ausgeblendet.png') });
    expect(await row().getByRole('button').evaluate(button => {
      const r = button.getBoundingClientRect();
      return r.width >= 44 && r.height >= 44;
    })).toBe(true);
    const others = structuredClone(Object.fromEntries(['weekly', 'drinks', 'drinks_single', 'scale_large', 'scale_small', 'homepage']
      .filter(key => key !== kind && state.design[key]).map(key => [key, state.design[key]])));
    const writes = state.writes.length;
    await root.locator('[data-design-save]').click();
    await expect.poll(() => state.writes.length).toBe(writes + 1);
    expect(state.design[kind].adjustments[id].hidden).toBe(true);
    for (const [key, design] of Object.entries(others)) expect(state.design[key]).toEqual(design);
    await page.reload();
    root = await area(page, 'cfg-plakat', section, selector);
    await designerArea(root, 'visibility');
    selection = root.locator('.an-preview-selection');
    image = selection.locator('[data-preview-check="' + id + '"]');
    await expect(image).toHaveCount(0);
    await expect(root.locator('[data-preview-select="' + id + '"]')).toHaveCount(0);
    await row().getByRole('button', { name: /^Einblenden:/ }).click();
    await expect(image).toHaveCount(1);
    await expect(root.locator('[data-workspace-panel=visibility]')).toBeVisible();
    await expect(root.locator('[data-preview-select="' + id + '"]')).toHaveCount(1);
    expect(await root.locator('.an-stage>canvas').evaluate((canvas, id) => {
      const { x, y, w, h, rotation } = canvas._offerElements.find(entry => entry.id === id);
      return { x, y, w, h, rotation };
    }, id)).toEqual(geometry);
    await expect.poll(pixels).toBe(before);
    expect(state.writes.length).toBe(writes + 1);
    await root.locator('[data-design-save]').click();
    await expect.poll(() => state.writes.length).toBe(writes + 2);
    expect(state.design[kind].adjustments[id].hidden).toBe(false);
  }
  expect(state.errors).toEqual([]);
});

test('TC-F5-11: Grafikflächen ändern nur sich selbst und Sichtbarkeitszeilen markieren ihr Objekt', async ({ page }) => {
  test.setTimeout(180000);
  const state = await offlineCms(page, true);
  const root = await area(page, 'cfg-plakat', 'sec-drinks', '#an-design-root');
  await designerArea(root, 'elements');
  const id = await previewObjectId(root, /^Grafikfläche 2 · Artikel 1 einstellen$/);
  expect(id).toBeTruthy();
  await openElementProperties(root, /^Grafikfläche 2 · Artikel 1$/);
  const panel = root.locator('.an-object-inline:not([hidden])');
  const color = panel.locator('[data-preview-object-property=fill]');
  const shape = panel.locator('[data-preview-object-property=shape]');
  await expect(color).toBeVisible();
  await expect(shape).toBeVisible();
  await expect(panel.locator('[data-style=card_background],[data-style=price_background]')).toHaveCount(0);
  await compareCanvasToBaseline(root, id, true);
  await color.fill('#ff00aa');
  await expect.poll(async () => (await compareCanvasToBaseline(root, id, false)).inside).toBeGreaterThan(0);
  expect((await compareCanvasToBaseline(root, id, false)).outside).toBe(0);
  await compareCanvasToBaseline(root, id, true);
  await shape.selectOption('ellipse');
  await expect.poll(async () => (await compareCanvasToBaseline(root, id, false)).inside).toBeGreaterThan(0);
  expect((await compareCanvasToBaseline(root, id, false)).outside).toBe(0);
  await root.locator('[data-design-save]').click();
  await expect.poll(() => state.design.drinks.adjustments[id] && state.design.drinks.adjustments[id].shape).toBe('ellipse');
  expect(state.design.drinks.adjustments[id].fill).toBe('#ff00aa');
  await designerArea(root, 'visibility');
  const row = root.locator('.an-visibility-row[data-preview-hidden=false]').first();
  await row.locator('.an-visibility-name').click();
  await expect(row).toHaveClass(/an-visibility-focused/);
  await expect(root.locator('[data-visibility-focus]')).toHaveAttribute('data-visibility-focus', await row.getAttribute('data-visibility-id'));
  await root.locator('[data-preview-visibility]').first().click();
  await expect(root.locator('[data-visibility-focus]')).toHaveCount(1);
  expect(state.writes).toHaveLength(1);
  expect(state.errors).toEqual([]);
});

test('TC-F5-12: Textgröße wird am einzelnen Textobjekt gespeichert und gerendert', async ({ page }) => {
  test.setTimeout(240000);
  const state = await offlineCms(page, true);
  const changes = [];
  for (const [section, selector, textTypes] of [
    ['sec-drinks', '#an-design-root', ['Artikelname', 'Gebinde', 'Pfand', 'Literpreis']],
    ['sec-drinks-single', '#an-design-root-drinks-single', ['Beschreibung']]
  ]) {
    const designKey = section === 'sec-drinks-single' ? 'drinks_single' : 'drinks';
    const root = await area(page, 'cfg-plakat', section, selector);
    await designerArea(root, 'elements');
    for (const label of textTypes) {
      const id = await previewObjectId(root, new RegExp('^' + label + ' · 1 einstellen$'));
      expect(id, label + ' muss als eigenes Vorschauobjekt auswählbar sein').toBeTruthy();
      await openElementProperties(root, new RegExp('^' + label + ' · 1$'));
      const panel = root.locator('.an-object-inline:not([hidden])');
      const input = panel.locator('[data-preview-object-property=font_size]');
      await expect(input).toBeVisible();
      await expect(panel.locator('[data-style=name_size],[data-style=details_size]')).toHaveCount(0);
      await expect(panel.locator('.an-object-group-scope')).toContainText('Schriftart und Textfarbe gelten für alle Texte dieser Vorgabe.');
      const oldSize = Number(await input.inputValue());
      const nextSize = oldSize <= 94 ? oldSize + 5 : oldSize - 5;
      await compareCanvasToBaseline(root, id, true);
      await input.fill(String(nextSize));
      await input.press('Tab');
      await expect.poll(async () => {
        const difference = await compareCanvasToBaseline(root, id, false);
        return label === 'Beschreibung' ? difference.changed : difference.inside;
      }, { message: label + ' muss sichtbare Pixel ändern' }).toBeGreaterThan(0);
      changes.push({ id, size: nextSize, designKey });
      await closeElementProperties(root);
    }
    await root.locator('[data-design-save]').click();
    const latest = changes[changes.length - 1];
    await expect.poll(() => state.design[designKey] && state.design[designKey].adjustments
      && state.design[designKey].adjustments[latest.id] && state.design[designKey].adjustments[latest.id].font_size)
      .toBe(latest.size);
  }
  for (const change of changes) expect(state.design[change.designKey].adjustments[change.id].font_size).toBe(change.size);
  expect(state.errors).toEqual([]);
});

test('TC-F5-13: direkte Bereichsreiter auf jeder Werkzeugbreite', { tag: '@layout' }, async ({ page }, testInfo) => {
  test.setTimeout(180000);
  const state = await offlineCms(page);
  const before = JSON.stringify(state.design);
  for (const [section, selector] of [
    ['sec-plakat', '#cfg-sec-plakat'], ['sec-flyer', '#cfg-sec-flyer'],
    ['sec-drinks', '#an-design-root'], ['sec-drinks-single', '#an-design-root-drinks-single'],
    ['sec-waage-large', '#an-design-root-waage-large'], ['sec-waage-small', '#an-design-root-waage-small']
  ]) {
    const root = await area(page, 'cfg-plakat', section, selector);
    await openSheet(root);
    const inventory = await root.evaluate(node => window.AngeboteDesign.fieldInventory(node).after.map(field => field.key).sort());
    const tabs = root.locator('.an-designer-tabs');
    await expect(root.locator('.an-designer-tool-select')).toBeHidden();
    await expect(tabs).toBeVisible();
    const labels = ['Look', 'Vorlagen', 'Bearbeiten'];
    if (!['sec-plakat', 'sec-flyer'].includes(section)) labels.push('Sichtbarkeit');
    labels.push('Vorschauformat');
    await expect(tabs.getByRole('tab')).toHaveText(labels);
    for (const label of labels) {
      const tab = tabs.getByRole('tab', { name: label, exact: true });
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      await expect(root.locator('[data-workspace-panel]:visible')).toHaveCount(1);
      await expect(root.locator('[data-workspace-panel]:visible')).toHaveAttribute('id', await tab.getAttribute('aria-controls'));
      const metrics = await tab.evaluate(node => ({
        height: node.getBoundingClientRect().height,
        font: parseFloat(getComputedStyle(node).fontSize),
        clipped: node.scrollWidth > node.clientWidth + 1
      }));
      expect(metrics.height).toBeGreaterThanOrEqual(44);
      expect(metrics.font).toBeGreaterThanOrEqual(page.viewportSize().width < 600 ? 16 : 14);
      expect(metrics.clipped).toBe(false);
    }
    await tabs.getByRole('tab', { name: 'Look', exact: true }).focus();
    for (const [key, label] of [['ArrowRight', 'Vorlagen'], ['End', 'Vorschauformat'], ['Home', 'Look'], ['ArrowLeft', 'Vorschauformat']]) {
      await page.keyboard.press(key);
      const tab = tabs.getByRole('tab', { name: label, exact: true });
      await expect(tab).toBeFocused();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      await expect(tab).toBeInViewport();
    }
    const layout = await root.evaluate(node => {
      const tabs = node.querySelector('.an-designer-tabs');
      const settings = node.querySelector('.an-designer-settings');
      return { rows: new Set([...tabs.children].map(tab => tab.getBoundingClientRect().top)).size,
        aboveFields: tabs.getBoundingClientRect().bottom <= node.querySelector('.an-designer-body').getBoundingClientRect().top + 1,
        overflow: settings.scrollWidth - settings.clientWidth };
    });
    expect(layout.rows).toBe(1);
    expect(layout.aboveFields).toBe(true);
    expect(layout.overflow).toBeLessThanOrEqual(1);
    const sheetToggle = root.locator('[data-designer-sheet-toggle]');
    if (await sheetToggle.isVisible()) {
      const strip = await tabs.boundingBox(), toggle = await sheetToggle.boundingBox();
      expect(strip.x + strip.width).toBeLessThanOrEqual(toggle.x + 1);
    }
    expect(await root.evaluate(node => window.AngeboteDesign.fieldInventory(node).after.map(field => field.key).sort())).toEqual(inventory);
    await page.screenshot({ path: testInfo.outputPath(section + '-bereichsreiter.png') });
  }
  expect(JSON.stringify(state.design)).toBe(before);
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F5-10: klare Preisgruppen behalten Bedienzustand und getrennte Bereichsnavigation', async ({ page }, testInfo) => {
  test.setTimeout(180000);
  const state = await offlineCms(page, true);
  for (const [section, selector] of [
    ['sec-plakat', '#cfg-sec-plakat'], ['sec-flyer', '#cfg-sec-flyer'],
    ['sec-drinks', '#an-design-root'], ['sec-drinks-single', '#an-design-root-drinks-single'],
    ['sec-waage-large', '#an-design-root-waage-large'], ['sec-waage-small', '#an-design-root-waage-small']
  ]) {
    const root = await area(page, 'cfg-plakat', section, selector);
    await openElementProperties(root, /(?:^| )Preis(?: · 1)?$/);
    const panel = root.locator('.an-object-inline:not([hidden])');
    const form = panel.locator('[data-desktop-property=object]');
    const appearance = panel.locator('[data-desktop-property=appearance]');
    const geometry = panel.locator('.an-preview-properties');
    await expect(form.locator(':scope>summary')).toHaveText('Vorlage und Form');
    await expect(appearance.locator(':scope>summary')).toHaveText('Farben und Schriftgröße');
    const sheetToggle = root.locator('[data-designer-sheet-toggle]');
    if (await sheetToggle.isVisible()) await expect(sheetToggle).toHaveAccessibleName('Arbeitsbereich einklappen');
    expect(await appearance.locator(':scope>summary').evaluate(node => parseFloat(getComputedStyle(node).fontSize)))
      .toBeGreaterThanOrEqual(testInfo.project.use.hasTouch || page.viewportSize().width < 600 ? 16 : 14);
    await expect(geometry).not.toHaveAttribute('open', '');
    expect(await geometry.evaluate(node => !!(node.previousElementSibling && node.previousElementSibling.classList.contains('an-object-all-fields')))).toBe(true);
    await expect(panel.locator('.an-object-base-heading')).toHaveCount(0);
    await expect(panel.locator('.an-price-panel:visible')).toHaveCount(0);
    await appearance.locator(':scope>summary').click();
    await expect(form).not.toHaveAttribute('open', '');
    await expect(appearance.locator('input[type=color]').first()).toBeVisible();
    const size = appearance.locator('input[type=range]:visible').first();
    const original = await size.inputValue();
    await size.focus(); await size.press('ArrowRight'); await size.press('Tab');
    await expect(size).not.toHaveValue(original);
    await expect(appearance).toHaveAttribute('open', '');
    await root.locator('[data-design-history=undo]').click();
    await expect(size).toHaveValue(original);
    await expect(appearance).toHaveAttribute('open', '');
    await appearance.locator(':scope>summary').click();
    await root.locator('[data-design-history=redo]').click();
    await expect(appearance).not.toHaveAttribute('open', '');
    await expect(form).not.toHaveAttribute('open', '');
    await appearance.locator(':scope>summary').click();
    await expect(root.locator('.an-designer-tool-select')).toBeHidden();
    await expect(root.locator('.an-designer-tabs')).toBeVisible();
    await expect(root.getByRole('tab', { name: 'Bearbeiten', exact: true })).toHaveAttribute('aria-selected', 'true');
    const workingArea = await root.evaluate(node => {
      const tools = node.querySelector('.an-designer-settings').getBoundingClientRect();
      const fields = node.querySelector('.an-designer-body').getBoundingClientRect();
      const height = Math.max(0, Math.min(fields.bottom, tools.bottom, innerHeight) - Math.max(fields.top, tools.top, 0));
      return { viewport: height / innerHeight, tools: height / tools.height };
    });
    expect(workingArea.viewport, section + ': nutzbarer Feldbereich im Fenster').toBeGreaterThanOrEqual(.5);
    expect(workingArea.tools, section + ': nutzbarer Feldbereich in der Werkzeugspalte').toBeGreaterThanOrEqual(.5);
    await page.screenshot({ path: testInfo.outputPath(section + '-geordnete-preisgruppen.png') });
    await designerArea(root, 'look');
    await designerArea(root, 'elements');
    await expect(appearance).toHaveAttribute('open', '');
    const inventory = await root.evaluate(node => window.AngeboteDesign.fieldInventory(node));
    expect(inventory.missing, section).toEqual([]);
    expect(await root.locator('.an-designer-settings').evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  }
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F5-09: Renderer blendet Zusatztext und Preisbestandteile aus und schützt Pflichtfeldprüfung', async ({ page }) => {
  await offlineCms(page);
  const result = await page.evaluate(async () => {
    const M = window.AngeboteModel;
    const data = M.blank('drinks');
    data.valid_from = '2026-01-01'; data.valid_to = '2026-12-31';
    const item = M.item();
    Object.assign(item, { name: 'Sichtbarkeitstest', description: 'SICHTBARERZUSATZ', price_cents: 1249,
      old_price_cents: 1499, units: 20, volume_ml: 500, packaging: 'Mehrweg', deposit_cents: 310 });
    data.items.push(item);
    data.layout.price_preset = 'green-rounded';
    M.applyTemplate(data);
    async function text() {
      const output = [], original = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
        if (this.canvas.width === 800 && this.canvas.height === 1130) output.push(String(value));
        return original.call(this, value, ...args);
      };
      try { await M.renderTarget(data, 'single', item.id, 1); }
      finally { CanvasRenderingContext2D.prototype.fillText = original; }
      return output.join(' ');
    }
    const before = await text();
    const entries = data.layout.targets.single[0].elements;
    for (const type of ['description', 'old_price']) {
      const entry = entries.find(entry => entry.type === type);
      M.updateAdjustment(data.layout, M.adjustmentKey(data, 'single', entry, entries), { hidden: true });
    }
    M.applyTargetStyleToAll(data, 'single');
    const after = await text();
    const target = data.layout.targets.single[0].elements;
    const price = target.find(entry => entry.type === 'price');
    M.updateAdjustment(data.layout, M.adjustmentKey(data, 'single', price, target), { hidden: true });
    M.applyTargetStyleToAll(data, 'single');
    return { before, after, noPrice: await text(),
      issues: M.dataIssues(data).filter(issue => issue.target === 'single' && issue.field === 'price'),
      sheetUnaffected: data.layout.pages[0].elements.filter(entry => ['description', 'old_price', 'price'].includes(entry.type)).every(entry => !entry.hidden) };
  });
  expect(result.before).toContain('SICHTBARERZUSATZ');
  expect(result.before).toContain('14,99');
  expect(result.after).not.toContain('SICHTBARERZUSATZ');
  expect(result.after).not.toContain('14,99');
  expect(result.after).toContain('12,49');
  expect(result.noPrice).not.toContain('12,49');
  expect(result.issues).not.toHaveLength(0);
  expect(result.sheetUnaffected).toBe(true);
});

test('TC-F5-15: Sichtbarkeit nutzt kompakte zugängliche Augen und die verfügbare Breite', { tag: '@layout' }, async ({ page }, testInfo) => {
  const state = await offlineCms(page, true);
  const root = await area(page, 'cfg-plakat', 'sec-drinks', '#an-design-root');
  await designerArea(root, 'visibility');
  const image = root.locator('.an-visibility-row').filter({ hasText: 'Produktbild' }).first();
  const button = image.locator('button'), original = await button.getAttribute('aria-label');
  await expect(button.locator('svg[aria-hidden=true]')).toHaveCount(1);
  await expect(button).toHaveText('');
  await expect(button).toHaveAttribute('title', 'Ausblenden');
  await button.click();
  await expect(button).toHaveAttribute('title', 'Einblenden');
  await expect(button).toHaveAccessibleName(original.replace('Ausblenden:', 'Einblenden:'));
  await button.click();
  async function checkRows() {
    return root.locator('.an-preview-visibility').evaluate(panel => {
      const errors = [], touch = matchMedia('(pointer:coarse)').matches || innerWidth < 600;
      for (const list of panel.querySelectorAll('[data-visibility-group]>div')) {
        const bounds = list.getBoundingClientRect();
        if (bounds.width >= 432 && getComputedStyle(list).gridTemplateColumns.split(' ').length < 2) errors.push('Breite nicht genutzt');
        for (const row of list.children) {
          const box = row.getBoundingClientRect(), name = row.querySelector('.an-visibility-name>span');
          const action = row.querySelector('button');
          if (box.left < bounds.left - 1 || box.right > bounds.right + 1 || row.scrollWidth > row.clientWidth + 1) errors.push('Zeilenüberlauf');
          if (parseFloat(getComputedStyle(name).fontSize) < (touch ? 16 : 14)) errors.push('Elementname zu klein');
          if (parseFloat(getComputedStyle(row.querySelector('small')).fontSize) < 13) errors.push('Status zu klein');
          if (action && action.getBoundingClientRect().height < (touch ? 44 : 32)) errors.push('Trefferhöhe zu klein');
        }
      }
      return errors;
    });
  }
  await expect.poll(checkRows).toEqual([]);
  const splitter = root.locator('.an-split-handle');
  if (await splitter.isVisible()) {
    await splitter.press('End'); await expect.poll(checkRows).toEqual([]);
    await splitter.press('Home'); await expect.poll(checkRows).toEqual([]);
  }
  await page.screenshot({ path: testInfo.outputPath('kompakte-sichtbarkeit.png') });
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F5-07 TC-F5-08: Einzelwahl zeigt direkt Eigenschaften und die Elementauswahl bleibt unabhängig bedienbar', async ({ page }, testInfo) => {
  test.setTimeout(180000);
  page.setDefaultTimeout(10000);
  const state = await offlineCms(page, true);
  for (const [section, selector] of [
    ['sec-plakat', '#cfg-sec-plakat'], ['sec-flyer', '#cfg-sec-flyer'],
    ['sec-drinks', '#an-design-root'], ['sec-drinks-single', '#an-design-root-drinks-single'],
    ['sec-waage-large', '#an-design-root-waage-large'], ['sec-waage-small', '#an-design-root-waage-small']
  ]) {
    const root = await area(page, 'cfg-plakat', section, selector);
    await tool(root, 'Werkzeuge', 5);
    const selection = root.locator('.an-preview-selection');
    const properties = root.locator('.an-object-inline:not([hidden])');
    const undo = root.locator('[data-design-history=undo]');
    await expect(properties).toHaveCount(0);
    await expect(selection.locator('[data-preview-properties-for]')).toHaveCount(0);
    await expect(undo).toBeDisabled();
    const boxes = selection.locator('[data-preview-check]');
    await expect(selection).not.toHaveAttribute('open', '');
    await selection.locator(':scope>summary').click();
    await boxes.nth(0).check();
    await expect(properties).toBeVisible();
    await expect(properties.locator('[data-object-inline-close]')).toHaveCount(0);
    await selection.locator(':scope>summary').click();
    await expect(boxes.nth(1)).toBeHidden();
    await expect(properties).toBeVisible();
    await selection.locator(':scope>summary').click();
    await boxes.nth(1).check();
    await expect(properties).toHaveCount(0);
    await expect(selection.locator('[data-preview-alignment]')).toBeVisible();
    await boxes.nth(1).uncheck();
    await expect(properties).toBeVisible();
    await designerArea(root, 'look');
    await expect(properties).toHaveCount(0);
    await designerArea(root, 'elements');
    await expect(properties).toBeVisible();
    await expect(boxes.nth(0)).toBeChecked();
    await selection.locator(':scope>summary').click();
    await page.screenshot({ path: testInfo.outputPath(section + '-direkter-inspector.png') });
    await selection.locator(':scope>summary').click();
    await boxes.nth(0).uncheck();
    await expect(properties).toHaveCount(0);
    await expect(boxes.nth(1)).toBeVisible();
    await expect(undo).toBeDisabled();
    const shape = selection.getByRole('checkbox', { name: /^Grafikfläche 1 · Artikel 1$/ });
    if (await shape.count()) {
      await shape.check();
      await expect(properties).toHaveAttribute('data-object-group', 'shape');
      await expect(properties.locator('[data-style=font],[data-style=text_color],[data-style=name_size],[data-style=detail_size]')).toHaveCount(0);
      await selection.locator(':scope>summary').click();
      await properties.locator('.an-preview-properties>summary').click();
      const x = properties.locator('[data-preview-property=x]');
      const original = Number(await x.inputValue());
      await x.fill(String(original + 5));
      await x.press('Tab');
      await undo.click();
      await expect.poll(async () => Number(await x.inputValue())).toBeCloseTo(original, 2);
      await page.screenshot({ path: testInfo.outputPath(section + '-grafikflaeche-ohne-schrift.png') });
      await openElementProperties(root, /Artikelname/);
      await expect(properties.locator('[data-style=font]')).toBeVisible();
    }
  }
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F2-04 TC-F4-08: Bereiche zeigen nur passende Gruppen und Objektcontrols bleiben bedienbar', async ({ page }, testInfo) => {
  test.setTimeout(180000);
  const state = await offlineCms(page, true);
  for (const [section, selector] of [['sec-plakat', '#cfg-sec-plakat'], ['sec-drinks', '#an-design-root']]) {
    const root = await area(page, 'cfg-plakat', section, selector);
    const inventory = () => root.locator('input:not([data-object-range],[data-object-scale]),select,textarea').evaluateAll(nodes =>
      nodes.map(node => [node.id, node.dataset.style, node.dataset.cmsConfig, node.dataset.previewProperty].join(':')).sort());
    const before = await inventory();
    const tab = key => root.locator('[role=tab][data-workspace-key=' + key + ']');
    await designerArea(root, 'elements');
    await expect(root.locator('[data-workspace-panel=elements]')).toBeVisible();
    await expect(root.locator('.an-object-inline:not([hidden])')).toHaveCount(0);
    await expect(root.locator('[data-workspace-panel=elements] [data-designer-group]')).toHaveCount(0);
    await expect(root.locator('.an-preview-selection')).not.toHaveAttribute('open', '');
    await root.locator('.an-preview-selection>summary').click();
    await expect(root.locator('[data-preview-check]').first()).toBeVisible();
    await designerArea(root, 'look');
    await expect(root.locator('[data-workspace-panel=elements]')).toBeHidden();
    await expect(root.locator('[data-designer-group="0"]>summary')).toBeVisible();
    await designerArea(root, 'presets');
    await expect(root.locator('.an-own-presets')).toBeVisible();
    await designerArea(root, 'view');
    await expect(root.locator('[data-workspace-panel=view]')).toBeVisible();
    await expect(root.locator('[data-workspace-panel=look]')).toBeHidden();
    for (const [pattern, group] of [[/(?:Produktbild|Bild)(?: · 1)? einstellen$/, 'image'], [/Stattpreis(?: · 1)? einstellen$/, 'old']]) {
      const id = await previewObjectId(root, pattern);
      await root.locator('[data-preview-select="' + id + '"]:visible').first().click();
      const panel = root.locator('.an-object-inline:not([hidden])');
      await expect(tab('elements')).toHaveAttribute('aria-selected', 'true');
      await expect(panel).toHaveAttribute('data-object-group', group);
      await expect(panel.locator('.an-preview-properties')).not.toHaveAttribute('open', '');
      const more = panel.locator('[data-object-tool=more]');
      if (await more.isVisible()) await more.click();
      const issues = await panel.evaluate(node => {
        const issues = [];
        for (const row of node.querySelectorAll('label.an-srow')) {
          if (!row.checkVisibility()) continue;
          const caption = row.querySelector(':scope>.an-srow-lab');
          const output = row.querySelector(':scope>output,:scope>.an-srow-value');
          const input = row.querySelector('.an-srow-slider input[type=range]');
          if (!caption || !output || !input) { issues.push('Unvollständige Sliderzeile: ' + row.textContent); continue; }
          const a = caption.getBoundingClientRect(), b = output.getBoundingClientRect(), c = input.getBoundingClientRect();
          if (c.width < 80 || c.top < Math.max(a.bottom, b.bottom) - 1
            || Math.abs(a.left - c.left) > 1 || Math.abs(b.right - c.right) > 1
            || a.right > b.left + 1) issues.push('Sliderachsen: ' + caption.textContent);
        }
        for (const row of node.querySelectorAll('label.an-cfield,label.an-chkrow')) {
          if (!row.checkVisibility()) continue;
          const input = row.querySelector(':scope>input'), label = row.querySelector(':scope>.an-cfield-lab');
          if (!input) continue;
          const a = input.getBoundingClientRect(), r = row.getBoundingClientRect();
          if (a.top < r.top - 1 || a.bottom > r.bottom + 1) issues.push('Control außerhalb seiner Zeile: ' + row.textContent);
          if (label) {
            const b = label.getBoundingClientRect();
            if (b.left < a.right - 1 || Math.abs((a.top + a.bottom - b.top - b.bottom) / 2) > 1)
              issues.push({ label: label.textContent, input: a.toJSON(), text: b.toJSON(), row: r.toJSON(),
                display: getComputedStyle(row).display, direction: getComputedStyle(row).flexDirection });
          }
        }
        return issues;
      });
      expect(issues, section + '/' + group).toEqual([]);
      const range = panel.locator('input[type=range]:visible').first();
      if (await range.count()) {
        const original = Number(await range.inputValue());
        await range.focus();
        await range.press('ArrowRight');
        await expect.poll(async () => Number(await range.inputValue())).not.toBe(original);
        await range.press('Tab');
        await root.locator('[data-design-history=undo]').click();
        await expect.poll(async () => Number(await range.inputValue())).toBe(original);
      }
      const color = panel.locator('input[type=color]:visible').first();
      if (await color.count()) await color.click({ trial: true });
      await page.screenshot({ path: testInfo.outputPath(section + '-' + group + '-objektcontrols.png') });
      await designerArea(root, 'look');
      await expect(panel).toBeHidden();
      await expect(root.locator('[data-workspace-panel=elements]')).toBeHidden();
      await designerArea(root, 'elements');
      await expect(root.locator('.an-object-inline:not([hidden])')).toBeVisible();
      await expect(root.locator('[data-preview-check="' + id + '"]')).toBeChecked();
      expect(await inventory()).toEqual(before);
    }
    await designerArea(root, 'look');
    const choice = root.locator('.an-designer-tool-select');
    if (await choice.isVisible()) {
      await expect(choice).toHaveAccessibleName('Gestaltungsbereich');
      await choice.focus(); await choice.press('ArrowDown'); await choice.press('Enter');
    } else {
      await tab('look').focus(); await page.keyboard.press('ArrowRight');
    }
    await expect(tab('presets')).toHaveAttribute('aria-selected', 'true');
  }
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F4-07: weitere Designer behalten einen nutzbaren Feldbereich ohne verschachteltes Scrollen', async ({ page }, testInfo) => {
  test.setTimeout(120000);
  const state = await offlineCms(page, true);
  for (const [top, sub, selector] of [
    ['cfg-wp', 'wp-sec-home', '#wp-sec-home'], ['cfg-wp', 'wp-sec-flyer', '#wp-sec-flyer'],
    ['cfg-wp', 'wp-sec-waage-large', '#wp-sec-waage-large'], ['cfg-wp', 'wp-sec-waage-small', '#wp-sec-waage-small'],
    ['cfg-hpang', '', '#cms-cfg-hpang'], ['cfg-hp', '', '#cms-cfg-hp']
  ]) {
    const root = await area(page, top, sub, selector), settings = root.locator('.an-designer-settings');
    const body = settings.locator('.an-designer-body'), footer = settings.locator(':scope>.an-designer-save');
    const groups = body.locator('details[data-designer-group]');
    for (let index = 0; index < await groups.count(); index++) {
      const group = groups.nth(index);
      if (!await group.evaluate(node => node.open)) await group.locator(':scope>summary').click();
      const controls = group.locator('input:visible,select:visible,textarea:visible');
      if (await controls.count()) {
        await controls.first().click({ trial: true });
        await controls.last().click({ trial: true });
        const scrolls = await controls.last().evaluate((node, id) => {
          let count = 0;
          for (let parent = node.parentElement; parent && parent.id !== id; parent = parent.parentElement) {
            if (/auto|scroll/.test(getComputedStyle(parent).overflowY) && parent.scrollHeight > parent.clientHeight + 1) count++;
          }
          return count;
        }, await root.getAttribute('id'));
        expect(scrolls, selector + ': nur ein Feld-Scrollbereich').toBeLessThanOrEqual(1);
      }
      const visibleHeight = await body.evaluate(node => {
        const box = node.getBoundingClientRect(), footer = node.parentElement.querySelector(':scope>.an-designer-save').getBoundingClientRect();
        return Math.min(box.bottom, footer.top, innerHeight) - Math.max(box.top, 0);
      });
      expect(visibleHeight, selector + ': erreichbare Feldzeile').toBeGreaterThanOrEqual(44);
      await expect(footer, selector + ': sichtbare Speicheraktionen').toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), selector).toBeLessThanOrEqual(1);
    }
    const first = groups.first();
    if (!await first.evaluate(node => node.open)) await first.locator(':scope>summary').click();
    await first.locator(':scope>summary').scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath((sub || top) + '-kompakter-feldbereich.png') });
  }
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F5-02: Stattpreis und Marker zeigen nur eigene Eigenschaften ohne Feldverlust TC-F5-06', async ({ page }, testInfo) => {
  test.setTimeout(120000);
  const state = await offlineCms(page);
  for (const [sub, selector, slug] of [
    ['sec-plakat', '#cfg-sec-plakat', 'plakat'],
    ['sec-flyer', '#cfg-sec-flyer', 'flyer'],
    ['sec-drinks', '#an-design-root', 'drinks']
  ]) {
    const root = await area(page, 'cfg-plakat', sub, selector);
    const inventory = () => root.locator('input,select,textarea').evaluateAll((nodes) =>
      nodes.map((node) => [node.tagName, node.id, node.dataset.style, node.dataset.cmsConfig].join(':')).sort()
    );
    const before = await inventory();
    await tool(root, 'Werkzeuge', 5);
    await openElementProperties(root, /Stattpreis(?: · 1)?$/);
    const panel = root.locator('.an-object-inline[data-object-group=old]');
    await expect(panel).toBeVisible();
    await expect(panel.locator('input:visible,select:visible').first(), slug + ': erreichbare Eingabe').toBeInViewport();
    await expect(panel.locator('[data-price-group=base]')).toBeHidden();
    const visibleKeys = await panel.locator('input:visible:not([data-preview-property]),select:visible').evaluateAll((nodes) =>
      nodes.map((node) => node.dataset.style || node.dataset.cmsConfig || node.id)
    );
    expect(visibleKeys.length, slug).toBeGreaterThan(0);
    expect(visibleKeys.filter((key) => !/old_price|priceOld|priceStrike|price_strike|statt/i.test(key)), slug).toEqual([]);
    const oldColor = root.locator('input[data-style=old_price_color],input[id$=-priceOldColor]');
    const original = await oldColor.inputValue();
    const canvas = root.locator('.an-split-picture canvas:visible').first();
    await expect(canvas).toBeVisible();
    const pixels = () => canvas.evaluate((node) => node.toDataURL());
    const originalPixels = await pixels();
    await oldColor.fill('#c0007f');
    await expect.poll(pixels, { message: slug + ': Stattpreis-Vorschau' }).not.toBe(originalPixels);
    await root.locator('[data-design-history=undo]').click();
    await expect(oldColor, slug).toHaveValue(original);
    await root.locator('[data-design-history=redo]').click();
    await expect(oldColor, slug).toHaveValue('#c0007f');
    await tool(root, 'Werkzeuge', 5);
    await openElementProperties(root, /Stattpreis(?: · 1)?$/);
    await expect(panel.locator('input:visible,select:visible').first(), slug + ': erneutes Öffnen').toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath(slug + '-stattpreis-eigenschaften.png') });
    await closeElementProperties(root);
    expect(await inventory(), slug + ': nach Schließen').toEqual(before);
    await pricePanel(root);
    await expect(root.locator('.an-price-panel [data-price-group=base]')).toBeVisible();
    await tool(root, 'Werkzeuge', 5);
    await openElementProperties(root, /Ersparnis.?[Mm]arker(?: · 1)?$/);
    const marker = root.locator('.an-object-inline[data-object-group=marker]');
    await expect(marker).toBeVisible();
    await expect(marker.locator('[data-price-group=base]')).toBeHidden();
    await expect(marker.locator('[data-price-settings=old]')).toBeHidden();
    const markerFields = marker.locator('[data-price-group=marker]');
    if (await marker.getAttribute('class').then(value => value.includes('an-object-desktop'))) {
      await expect(marker.locator('[data-desktop-property=object] [data-price-group=marker]')).toBeVisible();
      await marker.locator('[data-desktop-property=object]>summary').click();
      await expect(markerFields.locator('.an-marker-picker').first()).toBeHidden();
      await marker.locator('[data-desktop-property=object]>summary').click();
    }
    for (const key of ['marker_type', 'marker_palette']) {
      const control = markerFields.locator(key === 'marker_type'
        ? 'select[data-style=marker_type],select[id$=-savingsMarkerType]'
        : 'select[data-style=marker_palette],select[id$=-savingsPalette]');
      await expect(control).toBeHidden();
      const markerFor = await control.evaluate(node => node.id || node.dataset.style);
      const picker = markerFields.locator('[data-marker-for="' + markerFor + '"]');
      await expect(picker).toHaveCount(1);
      await expect(picker).toBeVisible();
      const options = await control.locator('option').evaluateAll(nodes => nodes.map(node => node.value));
      expect(await picker.locator('[data-marker-choice]').evaluateAll(nodes => nodes.map(node => node.dataset.markerChoice))).toEqual(options);
      const original = await control.inputValue(), next = options.find(value => value && value !== original);
      await picker.locator('[data-marker-choice="' + next + '"]').click();
      await expect(control).toHaveValue(next);
      await expect(picker.locator('[data-marker-choice="' + next + '"]')).toHaveAttribute('aria-pressed', 'true');
      await root.locator('[data-design-history=undo]').click();
      await expect(control).toHaveValue(original);
      await root.locator('[data-design-history=redo]').click();
      await expect(control).toHaveValue(next);
      await expect(marker.locator('.an-marker-picker')).toHaveCount(2);
    }
    await openElementProperties(root, /Ersparnis.?[Mm]arker(?: · 1)?$/);
    await expect(marker.locator('.an-marker-picker')).toHaveCount(2);
    await page.screenshot({ path: testInfo.outputPath(slug + '-marker-property-gruppe.png') });
    await tool(root, 'Werkzeuge', 5);
    await openElementProperties(root, /Stattpreis(?: · 1)?$/);
    await expect(oldColor, slug).toBeVisible();
    await expect(oldColor, slug).toHaveValue('#c0007f');
    expect(await inventory(), slug + ': nach Gruppenwechseln').toEqual(before);
    await closeElementProperties(root);
  }
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F5-02: Stattpreis-Reset begrenzt Herkunft und Werte auf die eigene Untergruppe', { tag: '@ohne-layout' }, () => {
  const context = { window: {}, structuredClone, crypto, Intl };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'static-site', 'js', 'angebote-modell.js'), 'utf8'), context);
  const model = context.window.AngeboteModel, data = model.blank('drinks');
  model.ensureTargets(data);
  data.layout.target_styles = { card: {} };
  model.rememberDesign(data, 'card');
  const original = model.objectValues(data, 'card');
  const style = data.layout.target_styles.card;
  Object.assign(style, { price_background: '#123456', old_price_color: '#c0007f',
    price_strike_color: '#654321', old_price_size: 125, marker_scale: 129 });
  expect(model.originStatus(data, 'card', 'old')).toBe('Individuell angepasst');
  model.resetObject(data, 'card', 'old');
  const restored = model.objectValues(data, 'card');
  expect(restored.old_price_color).toBe(original.old_price_color);
  expect(restored.price_strike_color).toBe(original.price_strike_color);
  expect(style.old_price_size).toBeUndefined();
  expect(restored.price_background).toBe('#123456');
  expect(restored.marker_scale).toBe(129);
  expect(model.originStatus(data, 'card', 'old')).toBe('Aus Vorlage');
  expect(model.originStatus(data, 'card', 'marker')).toBe('Individuell angepasst');
  model.resetObject(data, 'card', 'marker');
  expect(model.objectValues(data, 'card').marker_scale).toBe(original.marker_scale);
  expect(model.objectValues(data, 'card').price_background).toBe('#123456');
  expect(model.originStatus(data, 'card', 'marker')).toBe('Aus Vorlage');
});

test('TC-F60/63 TC-F83-01: compact controls, readable colours and inline price history', async ({ page }) => {
  test.setTimeout(120000);
  const state = await offlineCms(page);
  const prompts = [];
  page.on('dialog', async (dialog) => { prompts.push(dialog.type()); await dialog.dismiss(); });
  const areas = [
    ['cfg-plakat','sec-plakat','#cfg-sec-plakat','plakat'],
    ['cfg-plakat','sec-flyer','#cfg-sec-flyer','flyer'],
    ['cfg-plakat','sec-drinks','#an-design-root','drinks'],
    ['cfg-wp','wp-sec-home','#wp-sec-home','web'],
    ['cfg-wp','wp-sec-flyer','#wp-sec-flyer','druck'],
    ['cfg-hpang','','#cms-cfg-hpang','homepage'],
  ];
  for (const [top, sub, selector, slug] of areas) {
    const root = await area(page, top, sub, selector);
    const metrics = await root.evaluate((root) => {
      const settings = root.querySelector('.an-designer-settings'), tabs = settings.querySelector('.an-designer-tabs');
      const palette = settings.querySelector('.an-palette-grid'), save = settings.querySelector('.an-designer-save>.an-primary,.an-designer-save>[data-action=savePlakatCfg],.an-designer-save>[data-action=saveHPCfg],.an-designer-save>[data-action=hpangSave]');
      const rect = save.getBoundingClientRect(), footer = save.parentElement.getBoundingClientRect();
      const text = document.createRange(), style = getComputedStyle(save);
      text.selectNodeContents(save);
      const labelWidth = text.getBoundingClientRect().width + parseFloat(style.paddingLeft)
        + parseFloat(style.paddingRight) + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
      const tabRects = [...tabs.children].map((node) => node.getBoundingClientRect());
      const motif = root.querySelector('.an-split-picture').getBoundingClientRect();
      return {
        tabs: tabs.checkVisibility(), columns: new Set(tabRects.map((rect) => rect.left)).size,
        rows: new Set(tabRects.map((rect) => rect.top)).size,
        tabOverflow: tabs.scrollWidth - tabs.clientWidth,
        select: !!settings.querySelector('.an-designer-tool-select'),
        tabCount: tabs.children.length,
        palette: palette && getComputedStyle(palette).gridTemplateColumns.split(' ').length,
        saveCompact: rect.width <= Math.max(footer.width * .65, labelWidth) + 2 && Math.abs(footer.right - rect.right) < 14,
        mobile: innerWidth < 600, motif: motif.height >= 110 && motif.bottom <= innerHeight,
      };
    });
    expect(metrics.tabs !== metrics.select, slug + ': tabs or complete selection').toBe(true);
    if (metrics.tabs) expect([metrics.columns, metrics.rows], slug).toEqual([metrics.tabCount, 1]);
    if (metrics.palette) expect(metrics.palette, slug).toBe(2);
    expect(metrics.saveCompact, slug).toBe(true);
    if (metrics.mobile) expect(metrics.motif, slug).toBe(true);
    await tool(root, 'Farben', slug === 'homepage' ? 0 : 1);
    const badLabels = await root.locator('.an-cfield').evaluateAll((fields) => fields.filter((field) => {
      if (!field.checkVisibility()) return false;
      const label = field.querySelector('.an-cfield-lab'), rect = label?.getBoundingClientRect();
      return !rect || rect.width < 35 || label.scrollHeight > label.clientHeight + 1 || field.querySelectorAll('.an-color-hex').length !== 0;
    }).map((field) => field.textContent.trim()));
    expect(badLabels, slug).toEqual([]);
    if (['plakat','flyer','drinks'].includes(slug)) {
      await expect(root.locator('.an-background-group')).toHaveCount(2);
      const dialog = await pricePanel(root);
      await expect(dialog).toBeVisible();
      const colors = dialog.locator('input[type=color]');
      expect(await colors.count(), slug).toBeGreaterThan(2);
      const duplicates = await colors.evaluateAll((inputs) => inputs.map((input) =>
        input.closest('label').querySelectorAll('output').length));
      /* Mockup: im Preisschild-Panel steht kein Hex-Text; der Code bleibt als Quickinfo. */
      expect(duplicates.every((count) => count === 0), slug).toBe(true);
      const before = await colors.first().inputValue();
      await colors.first().fill('#123456'); await colors.first().dispatchEvent('input');
      await expect(colors.first()).toHaveAttribute('title', '#123456');
      await page.screenshot({ path: test.info().outputPath(slug + '-preisschild.png') });
      await root.locator('[data-design-history=undo]').click();
      await expect(dialog.locator('input[type=color]').first()).toHaveValue(before);
      await tool(root, 'Weitere Gestaltung', 3);
      await openElementProperties(root, /Ersparnis.?[Mm]arker(?: · 1)?$/);
      const select = root.locator('select[data-style=marker_type],select[id$=-savingsMarkerType]');
      const original = await select.inputValue();
      const picker = root.locator('.an-marker-picker:has([data-marker-choice=badge])');
      await picker.locator('[data-marker-choice=badge]').click();
      await expect(select).toHaveValue('badge');
      await root.locator('[data-design-history=undo]').click();
      await expect(select).toHaveValue(original);
    }
    if (slug !== 'homepage') {
      await tool(root, 'Eigene Vorlagen', 4);
      await expect(root.locator('.an-own-presets')).toBeVisible();
      expect(await root.locator('.an-own-presets').evaluate((node) => node.tagName)).toBe('SECTION');
      const name = root.locator('[data-global-preset-name]');
      if (await name.count()) {
        await name.fill('Referenz ' + slug);
        await root.locator('[data-action=cfgPresetSave],[data-action=wpPresetSave]').click();
        await expect(root.getByText('Referenz ' + slug, { exact: true })).toBeVisible();
        await expect(name).toHaveValue('');
      }
    }
    const workspace = root.locator('.an-designer-workspace');
    for (const mode of ['inputs','picture','split']) {
      await root.locator('[data-workspace-views]:visible').click();
      await root.locator('.an-workspace-choices select').selectOption(mode);
      await expect(workspace).toHaveAttribute('data-workspace-view', mode);
      if (mode !== 'picture') await expect(root.locator('.an-designer-settings')).toBeVisible();
      if (mode !== 'inputs') await expect(root.locator('.an-split-picture')).toBeVisible();
      if (mode !== 'picture') await expect(root.locator('.an-workspace-tabs')).toBeVisible();
    }
    const offset = await root.locator('.an-split-picture').evaluate((preview) =>
      preview.querySelector('.an-designer-frame').getBoundingClientRect().top - preview.querySelector('.an-zoombar').getBoundingClientRect().bottom);
    expect(offset, slug + ': motif is top aligned').toBeGreaterThanOrEqual(0);
    expect(offset, slug + ': no blank region above motif').toBeLessThan(18);
  }
  if (page.viewportSize().width < 600) {
    await expect(page.locator('.an-design-header #cmsneu-menue-btn')).toBeVisible();
    await page.evaluate(() => {
      const item = [...document.querySelectorAll('.an-design-locations .an-loc-item')].find((item) => /gemeinsam|allgemein/i.test(item.textContent));
      item.click();
    });
    await expect(page.locator('.cmsneu-kopf #cmsneu-menue-btn')).toBeVisible();
  }
  expect(state.writes.filter((write) => !/_presets$/.test(write.name))).toEqual([]);
  expect(prompts).toEqual([]);
  expect(state.errors).toEqual([]);
});

for (const [section, selector] of [
  ['sec-drinks', '#an-design-root'],
  ['sec-drinks-single', '#an-design-root-drinks-single'],
]) {
  test('TC-F78-05: Text- und Bildgriff erhalten Groessen im ' + section, async ({ page }) => {
    const state = await offlineCms(page);
    let root = await area(page, 'cfg-plakat', section, selector);
    const view = () => root.locator('.an-workspace-choices select');
    async function setView(mode) {
      if (!(await view().isVisible())) await root.locator('[data-workspace-views]').click();
      await view().selectOption(mode);
    }
    await setView('split');
    await tool(root, 'Werkzeuge', 5);
    const picker = root.locator('[data-preview-element]');
    const nameId = await picker.locator('option').evaluateAll(options => options.find(o => /:name:/.test(o.value)).value);
    const imageId = await picker.locator('option').evaluateAll(options => options.find(o => /:image:/.test(o.value)).value);
    async function geometry(id) {
      return root.locator('[data-preview-select]').evaluateAll((nodes, id) => {
        const node = nodes.find(n => n.dataset.previewSelect === id);
        return { w: parseFloat(node.style.width), h: parseFloat(node.style.height) };
      }, id);
    }
    async function drag(id) {
      await tool(root, 'Werkzeuge', 5);
      await selectEntry(root, id);
      if (page.viewportSize().width < 600) await setView('picture');
      await root.locator('.an-hit-layer [data-preview-width=left]').click({ trial: true });
      await root.locator('.an-hit-layer [data-preview-width=right]').click({ trial: true });
      const handle = root.locator('[data-preview-resize]');
      await handle.click({ trial: true });
      const box = await handle.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 - 45, box.y + box.height / 2, { steps: 5 });
      await page.mouse.up();
      if (page.viewportSize().width < 600) await setView('inputs');
    }
    const nameBefore = await geometry(nameId), imageBefore = await geometry(imageId);
    await drag(nameId);
    await expect.poll(async () => (await geometry(nameId)).w).toBeLessThan(nameBefore.w * .95);
    const nameAfter = await geometry(nameId);
    expect(nameAfter.h).toBeCloseTo(nameBefore.h, 3);
    await drag(imageId);
    await expect.poll(async () => (await geometry(imageId)).w).toBeLessThan(imageBefore.w * .95);
    const imageAfter = await geometry(imageId);
    expect(imageAfter.h).toBeCloseTo(imageBefore.h, 3);
    await root.locator('[data-design-history=undo]').click();
    await expect.poll(async () => (await geometry(imageId)).w).toBeCloseTo(imageBefore.w, 3);
    await root.locator('[data-design-history=redo]').click();
    await expect.poll(async () => (await geometry(imageId)).w).toBeCloseTo(imageAfter.w, 3);
    const priceId = await picker.locator('option').evaluateAll(options => options.find(o => /:price:/.test(o.value)).value);
    const priceBefore = await geometry(priceId);
    await selectEntry(root, priceId);
    const widthInput = root.getByRole('spinbutton', { name: 'Elementbreite (%)', exact: true });
    await widthInput.fill('80'); await widthInput.dispatchEvent('change');
    await expect.poll(async () => (await geometry(priceId)).w).toBeCloseTo(priceBefore.w * .8, 3);
    expect((await geometry(priceId)).h).toBeCloseTo(priceBefore.h, 3);
    const heightInput = root.getByRole('spinbutton', { name: 'Elementhöhe (%)', exact: true });
    const canvasHash = () => root.locator('[data-design-preview] canvas').first().evaluate(c => c.toDataURL().length + ':' + c.toDataURL().slice(-200));
    const hashBefore = await canvasHash();
    await heightInput.fill('70'); await heightInput.dispatchEvent('change');
    await expect.poll(async () => (await geometry(priceId)).h).toBeCloseTo(priceBefore.h * .7, 3);
    await expect.poll(canvasHash).not.toBe(hashBefore);
    expect((await geometry(priceId)).w).toBeCloseTo(priceBefore.w * .8, 3);
    await root.locator('[data-design-save]').click();
    await expect.poll(() => state.writes.length).toBeGreaterThan(0);
    await page.reload();
    root = await area(page, 'cfg-plakat', section, selector);
    await expect.poll(async () => (await geometry(nameId)).w).toBeCloseTo(nameAfter.w, 3);
    await expect.poll(async () => (await geometry(imageId)).w).toBeCloseTo(imageAfter.w, 3);
    expect(state.errors).toEqual([]);
  });

  test('TC-F78-06: Schrifteinstellungen aus der Motivansicht im ' + section, async ({ page }) => {
    const state = await offlineCms(page);
    const root = await area(page, 'cfg-plakat', section, selector);
    await tool(root, 'Werkzeuge', 5);
    const picker = root.locator('[data-preview-element]');
    const nameId = await picker.locator('option').evaluateAll(options => options.find(o => /:name:/.test(o.value)).value);
    await selectEntry(root, nameId);
    const view = root.locator('.an-workspace-choices select');
    if (!(await view.isVisible())) await root.locator('[data-workspace-views]').click();
    await view.selectOption('picture');
    const canvas = root.locator('[data-design-preview] .an-stage>canvas');
    const pixels = await canvas.evaluate(node => node.toDataURL());
    const inline = root.locator('.an-object-inline[data-object-group=text]');
    /* Eigenschaften öffnen jetzt als Inline-Blatt statt Dialog; Werte greifen sofort. */
    const oeffnen = async () => {
      await root.locator('[data-preview-select="' + nameId + '"]').click();
      await expect(inline).toBeVisible();
    };
    await oeffnen();
    const mobileTools = inline.locator('.an-object-tools');
    if (await mobileTools.isVisible()) await mobileTools.locator('[data-object-tool=font]').click();
    await inline.locator('[data-style=font]').selectOption('Georgia');
    await expect.poll(() => canvas.evaluate(node => node.toDataURL())).not.toBe(pixels);
    if (await mobileTools.isVisible()) await mobileTools.locator('[data-object-tool=size]').click();
    await inline.locator('[data-style=name_size]').fill('40');
    await inline.locator('[data-style=name_size]').dispatchEvent('change');
    await expect.poll(() => canvas.evaluate(node => node.toDataURL())).not.toBe(pixels);
    await closeElementProperties(root);
    await expect(inline).toBeHidden();
    const inputs = root.locator('.an-workspace-choices select');
    if (!(await inputs.isVisible())) await root.locator('[data-workspace-views]').click();
    await inputs.selectOption('inputs');
    await root.locator('[data-design-save]').click();
    const kind = section === 'sec-drinks' ? 'drinks' : 'drinks_single';
    await expect.poll(() => state.design[kind].font).toBe('Georgia');
    expect(state.design[kind].name_size).toBe(40);
    expect(state.errors).toEqual([]);
  });

  test('TC-F81-05: kompakte Auswahl, Griff-Umschaltklick und einseitige Designvorschau im ' + section, async ({ page }) => {
    await page.addInitScript(() => {
      const texts = new WeakMap(), fill = CanvasRenderingContext2D.prototype.fillText;
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      window.previewTexts = texts;
      CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
        const calls = texts.get(this.canvas) || []; calls.push(String(text)); texts.set(this.canvas, calls);
        return fill.call(this, text, ...args);
      };
      CanvasRenderingContext2D.prototype.drawImage = function (source, ...args) {
        if (texts.has(source)) texts.set(this.canvas, [...(texts.get(this.canvas) || []), ...texts.get(source)]);
        return draw.call(this, source, ...args);
      };
    });
    const state = await offlineCms(page);
    const root = await area(page, 'cfg-plakat', section, selector);
    await tool(root, 'Werkzeuge', 5);
    const panel = root.locator('.an-preview-selection');
    const ids = await root.locator('[data-preview-check]').evaluateAll(inputs =>
      ['image', 'price', 'name'].map(type => inputs.find(input => input.dataset.previewCheck.includes(':' + type + ':')).dataset.previewCheck));
    await expect(panel.locator('[data-preview-properties-for]')).toHaveCount(0);
    await expect(panel.locator('[data-preview-multi]')).toHaveCount(0);
    await openElementProperties(root, /(?:Produktbild|Bild)(?: · 1)?$/);
    await expect(root.locator('.an-object-inline')).toBeVisible();
    const sheetToggle = root.locator('[data-designer-sheet-toggle]');
    if (page.viewportSize().width < 600 && await sheetToggle.isVisible()) {
      await sheetToggle.click();
      await expect(root.locator('.an-designer-body')).toBeHidden();
      await expect(root.locator('.an-designer-settings')).toHaveAttribute('data-sheet-rest', 'peek');
      await sheetToggle.click();
      await expect(root.locator('.an-designer-body')).toBeVisible();
      await expect(root.locator('.an-object-inline')).toBeVisible();
    }
    await expect(root.locator('.an-object-inline [data-object-multi]')).toHaveCount(0);
    await closeElementProperties(root);
    const hit = id => root.locator('[data-preview-select="' + id + '"]');
    const touch = await page.evaluate(() => navigator.maxTouchPoints > 0);
    async function tap(id) {
      if (!touch) return hit(id).click();
      await hit(id).scrollIntoViewIfNeeded();
      const box = await hit(id).boundingBox();
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    }
    await tap(ids[0]);
    await expect(root.locator('.an-object-inline:not([hidden])')).toBeVisible();
    await closeElementProperties(root);
    for (const checked of await panel.locator('input:checked').evaluateAll(nodes => nodes.map(node => node.dataset.previewCheck))) {
      await panel.locator('[data-preview-check="' + checked + '"]').uncheck();
    }
    await panel.locator('[data-preview-check="' + ids[0] + '"]').check();
    await panel.locator('[data-preview-check="' + ids[1] + '"]').check();
    await expect(root.locator('.an-hit-layer .an-selected')).toHaveCount(2);
    await expect(root.locator('.an-object-inline')).toBeHidden();
    await expect(panel.locator('[data-preview-selection-count]')).toHaveText('2 Elemente ausgewählt');
    await expect(panel.locator('[data-preview-properties-for]')).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath('f96-mehrfachauswahl.png') });
    const geometry = () => root.locator('.an-stage>canvas').evaluate((canvas, ids) =>
      ids.slice(0, 2).map(id => {
        const element = canvas._offerElements.find(e => e.id === id);
        return { x: element.x, y: element.y, w: element.w, h: element.h };
      }), ids);
    const beforeDrag = await geometry();
    await hit(ids[0]).scrollIntoViewIfNeeded();
    const image = await hit(ids[0]).boundingBox();
    const x = image.x + image.width / 2, y = image.y + image.height / 2;
    if (touch) {
      const session = await page.context().newCDPSession(page);
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await page.waitForTimeout(650);
      await expect(root.locator('[role=menu]')).toBeHidden();
      for (let n = 1; n <= 4; n++) await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: [{ x: x + 10 * n / 4, y: y + 6 * n / 4 }]
      });
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await session.detach();
    } else {
      await page.mouse.move(x, y); await page.mouse.down();
      await page.mouse.move(x + 10, y + 6, { steps: 4 }); await page.mouse.up();
    }
    await expect.poll(async () => (await geometry())[0].x).toBeGreaterThan(beforeDrag[0].x + .1);
    const afterDrag = await geometry();
    expect(afterDrag[1].x - beforeDrag[1].x).toBeCloseTo(afterDrag[0].x - beforeDrag[0].x, 3);
    expect(afterDrag[1].y - beforeDrag[1].y, JSON.stringify({ beforeDrag, afterDrag })).toBeCloseTo(afterDrag[0].y - beforeDrag[0].y, 3);
    await page.screenshot({ path: test.info().outputPath('f96-gruppenverschiebung.png') });
    await expect(root.locator('.an-hit-layer .an-selected')).toHaveCount(2);
    const alignmentGroup = panel.locator('[data-preview-alignment]');
    await expect(alignmentGroup).toBeVisible();
    await expect(alignmentGroup.locator('summary')).toHaveText('Gemeinsam ausrichten');
    const alignment = panel.locator('[data-preview-align=left]');
    await expect(alignment).toBeVisible();
    const positions = await panel.evaluate(node => ({
      actions: node.querySelector('.an-element-actions').getBoundingClientRect().bottom,
      list: node.querySelector('[data-preview-selection-list]').getBoundingClientRect().top,
      height: node.querySelector('[data-preview-selection-list]').clientHeight
    }));
    expect(positions.actions).toBeLessThan(positions.list);
    /* Telefon: die Liste waechst mit dem Blatt (max. 50 %) und scrollt dort, kein eigener 160-px-Rahmen */
    if (page.viewportSize().width >= 600) expect(positions.height).toBeLessThanOrEqual(160);
    await alignment.click();
    await expect.poll(() => root.locator('.an-stage>canvas').evaluate((canvas, ids) => {
      const elements = ids.slice(0, 2).map(id => canvas._offerElements.find(e => e.id === id));
      return Math.abs(elements[0].x - elements[1].x);
    }, ids)).toBeLessThan(.02);
    const handle = root.locator('[data-preview-move="' + ids[0] + '"]');
    await handle.scrollIntoViewIfNeeded();
    const box = await handle.boundingBox();
    await page.keyboard.down('Shift');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down(); await page.waitForTimeout(250); await page.mouse.up();
    await page.keyboard.up('Shift');
    await expect(root.locator('.an-hit-layer .an-selected')).toHaveCount(1);
    await panel.locator('[data-preview-check="' + ids[0] + '"]').check();
    await expect(root.locator('.an-hit-layer .an-selected')).toHaveCount(2);
    const texts = await root.locator('.an-stage>canvas').evaluate(canvas => window.previewTexts.get(canvas));
    expect(texts).toContain('Preise inkl. MwSt., zzgl. angegebenem Pfand. Nur solange der Vorrat reicht.');
    expect(texts.filter(text => /^Seite\s+\d/.test(text))).toEqual([]);
    expect(state.errors).toEqual([]);
  });

  test('TC-F81-01/02: Mehrfachauswahl, Ausrichten, Verteilen und Historie im ' + section, async ({ page }, testInfo) => {
    const state = await offlineCms(page);
    let root = await area(page, 'cfg-plakat', section, selector);
    await tool(root, 'Werkzeuge', 5);
    const picker = root.locator('[data-preview-element]');
    const ids = await picker.locator('option').evaluateAll(options =>
      ['name', 'image', 'price'].map(type => options.find(o => o.value.includes(':' + type + ':')).value));
    await selectEntry(root, ids[0]);
    await tool(root, 'Werkzeuge', 5);
    /* Telefon: Drehen/Skalieren liegt in den Objekteigenschaften, die Werkzeugleiste entfaellt (Styleguide) */
    const transform = root.locator('[data-preview-transform=right]');
    if (await transform.isVisible()) await transform.click();
    const view = root.locator('.an-workspace-choices select');
    if (!(await view.isVisible())) await root.locator('[data-workspace-views]').click();
    await view.selectOption('split');
    const panel = root.locator('.an-preview-selection');
    await panel.evaluate(node => { node.open = true; });
    await expect(panel.locator('[data-preview-align=left]')).toBeDisabled();
    await expect(panel.locator('[data-preview-multi]')).toHaveCount(0);
    for (const id of ids) await panel.locator('input[data-preview-check="' + id + '"]').check();
    await expect(root.locator('.an-hit-layer .an-selected')).toHaveCount(3);
    await panel.evaluate(node => { node.open = false; });
    await page.locator('[data-zoom-in]:visible').first().click();
    await page.locator('[data-zoom-in]:visible').first().click();
    const hit = id => root.locator('[data-preview-select="' + id + '"]');
    if (testInfo.project.name !== 'mobile' && !(await page.evaluate(() => navigator.maxTouchPoints > 0))) {
      await hit(ids[2]).click();
      await expect(root.locator('.an-hit-layer .an-selected')).toHaveCount(1);
      await hit(ids[1]).click();
      await hit(ids[0]).click({ modifiers: ['Shift'] });
      await expect(root.locator('.an-hit-layer .an-selected')).toHaveCount(2);
      await hit(ids[2]).click({ modifiers: ['Control'] });
      await expect(root.locator('.an-hit-layer .an-selected')).toHaveCount(3);
      await hit(ids[2]).click({ modifiers: ['Control'] });
      await expect(root.locator('.an-hit-layer .an-selected')).toHaveCount(2);
      await hit(ids[2]).click({ modifiers: ['Control'] });
      await expect(root.locator('.an-hit-layer .an-selected')).toHaveCount(3);
    } else {
      await expect(root.locator('.an-hit-layer .an-selected')).toHaveCount(3);
    }
    await openSheet(root);
    await panel.evaluate(node => { node.open = true; });
    async function boxes() {
      return root.locator('[data-design-preview] .an-stage>canvas').evaluate((canvas, ids) => ids.map(id => {
        const e = canvas._offerElements.find(e => e.id === id), angle = e.rotation * Math.PI / 180;
        const w = Math.abs(Math.cos(angle)) * e.w + Math.abs(Math.sin(angle)) * e.h;
        const h = Math.abs(Math.sin(angle)) * e.w + Math.abs(Math.cos(angle)) * e.h;
        return { id, x: e.x + (e.w - w) / 2, y: e.y + (e.h - h) / 2, w, h };
      }), ids);
    }
    const before = await boxes();
    {
      const sheetToggle = root.locator('[data-designer-sheet-toggle]');
      const expandAfterDrag = await sheetToggle.isVisible() && await sheetToggle.getAttribute('aria-expanded') === 'true';
      if (expandAfterDrag) await sheetToggle.click();
      const targetButton = hit(ids[2]);
      await targetButton.scrollIntoViewIfNeeded();
      const target = await targetButton.boundingBox(), cx = target.x + target.width * .75, cy = target.y + target.height * .75;
      await page.mouse.move(cx, cy); await page.mouse.down();
      await page.waitForTimeout(650);
      await expect(root.locator('[role=menu]')).toBeHidden();
      await page.mouse.move(cx + 30, cy + 20, { steps: 6 }); await page.mouse.up();
      await expect.poll(async () => (await boxes()).some((box, i) =>
        Math.abs(box.x - before[i].x) > 1 || Math.abs(box.y - before[i].y) > 1)).toBe(true);
      const moved = await boxes();
      for (let i = 1; i < moved.length; i++) {
        expect(moved[i].x - before[i].x).toBeCloseTo(moved[0].x - before[0].x, 3);
        expect(moved[i].y - before[i].y).toBeCloseTo(moved[0].y - before[0].y, 3);
      }
      await expect(root.locator('.an-hit-layer .an-selected')).toHaveCount(3);
      if (expandAfterDrag) await openSheet(root);
      await root.locator('[data-design-history=undo]').click();
      await expect.poll(boxes).toEqual(before);
    }
    for (const action of ['left', 'center', 'right', 'top', 'middle', 'bottom', 'distribute-x', 'distribute-y']) {
      await panel.locator('[data-preview-align=' + action + ']').click();
      await expect.poll(async () => {
        const current = await boxes();
        const horizontal = ['left', 'center', 'right', 'distribute-x'].includes(action);
        const axis = horizontal ? 'x' : 'y', size = horizontal ? 'w' : 'h';
        if (action.startsWith('distribute')) {
          current.sort((a, b) => a[axis] - b[axis]);
          const gaps = current.slice(1).map((box, i) => box[axis] - current[i][axis] - current[i][size]);
          return Math.abs(gaps[0] - gaps[1]);
        }
        const values = current.map(box => box[axis] + (['center', 'middle'].includes(action) ? box[size] / 2 : ['right', 'bottom'].includes(action) ? box[size] : 0));
        return Math.max(...values) - Math.min(...values);
      }, { message: action }).toBeLessThan(.02);
      const aligned = await boxes();
      for (let i = 0; i < ids.length; i++) {
        expect(aligned[i].w).toBeCloseTo(before[i].w, 3);
        expect(aligned[i].h).toBeCloseTo(before[i].h, 3);
      }
      await root.locator('[data-design-history=undo]').click();
      await expect.poll(boxes).toEqual(before);
      await root.locator('[data-design-history=redo]').click();
      await expect.poll(boxes).toEqual(aligned);
      await root.locator('[data-design-history=undo]').click();
      await expect.poll(boxes).toEqual(before);
    }
    await panel.locator('[data-preview-align=left]').click();
    await expect.poll(async () => {
      const current = await boxes(); return Math.max(...current.map(e => e.x)) - Math.min(...current.map(e => e.x));
    }).toBeLessThan(.02);
    const saved = await boxes();
    if (!(await view.isVisible())) await root.locator('[data-workspace-views]').click();
    await view.selectOption('inputs');
    await root.locator('[data-design-save]').click();
    await expect.poll(() => state.writes.length).toBeGreaterThan(0);
    await page.reload();
    root = await area(page, 'cfg-plakat', section, selector);
    await expect.poll(boxes).toEqual(saved);
    expect(state.errors).toEqual([]);
  });

  test('TC-F82-02/03: Vorschau bekommt mindestens die halbe Arbeitsflaeche im ' + section, async ({ page }) => {
    const state = await offlineCms(page);
    const root = await area(page, 'cfg-plakat', section, selector);
    const workspace = root.locator('.an-designer-workspace');
    const fraction = () => workspace.evaluate(node => {
      const box = node.querySelector(':scope>.an-split-picture').getBoundingClientRect();
      return node.classList.contains('an-split-mobile')
        ? (Math.min(box.bottom, innerHeight) - Math.max(box.top, 0)) / innerHeight
        : (Math.min(box.right, innerWidth) - Math.max(box.left, 0)) / node.clientWidth;
    });
    /* Mobil liegt das Blatt (max. 50 %) ueber dem Motivbereich; das Motiv wird in den freien Rest eingepasst. */
    const needed = () => workspace.evaluate(node => node.classList.contains('an-split-mobile') ? .3 : .5);
    for (const [name, index] of [['Stil', 0], ['Feinabstimmung', 2], ['Werkzeuge', 5]]) {
      await tool(root, name, index);
      await expect.poll(async () => (await fraction()) >= (await needed())).toBe(true);
      const before = await workspace.locator(':scope>.an-split-picture').boundingBox();
      await root.locator('.an-designer-body').evaluate(node => { node.scrollTop = node.scrollHeight; });
      expect(await workspace.locator(':scope>.an-split-picture').boundingBox()).toEqual(before);
    }
    const separator = workspace.getByRole('separator');
    if (await separator.isVisible()) {
      await separator.press('End');
      const before = await fraction();
      await separator.press('Home');
      await expect.poll(fraction).toBeGreaterThan(before);
      await separator.press('End');
      await expect.poll(fraction).toBeGreaterThanOrEqual(.5);
    }
    expect(state.writes).toEqual([]);
    expect(state.errors).toEqual([]);
  });

  test('TC-F78-07: Auswahl in der Vorschau zeigt passende Formatierungswerkzeuge im ' + section, async ({ page }) => {
    const state = await offlineCms(page);
    const root = await area(page, 'cfg-plakat', section, selector);
    const view = root.locator('.an-workspace-choices select');
    if (!(await view.isVisible())) await root.locator('[data-workspace-views]').click();
    await view.selectOption('split');
    await page.locator('[data-zoom-in]:visible').first().click();
    await page.locator('[data-zoom-in]:visible').first().click();
    await tool(root, 'Stil', 0);
    const canvas = root.locator('[data-design-preview] .an-stage>canvas');
    const ids = await canvas.evaluate(canvas => ['name', 'image', 'price'].map(type =>
      canvas._offerElements.find(entry => entry.type === type).id));
    for (let index = 0; index < ids.length; index++) {
      await root.locator('[data-preview-select="' + ids[index] + '"]').click();
      await expect(root.locator('[data-designer-tab][aria-selected=true]')).toHaveText('Elemente');
      if (index === 0) {
        await expect(root.locator('[data-style=font]')).toBeVisible();
        await expect(root.locator('[data-style=name_size]')).toBeVisible();
      }
      else if (index === 2) await expect(root.locator('.an-object-inline[data-object-group=price]')).toBeVisible();
      else await expect(root.locator('.an-object-inline[data-object-group=image]')).toBeVisible();
    }
    expect(state.writes).toEqual([]);
    expect(state.errors).toEqual([]);
  });
}

test('TC-F78-01: Textfeldgriff aendert die Breite; Zahl, Historie und Standard bleiben erhalten', async ({ page }) => {
  const state = await offlineCms(page);
  let root = await area(page, 'cfg-plakat', 'sec-plakat', '#cfg-sec-plakat');
  const view = root.locator('.an-workspace-choices select');
  const setView = async mode => {
    if (!(await view.isVisible())) await root.locator('[data-workspace-views]').click();
    await view.selectOption(mode);
  };
  await setView('split');
  await tool(root, 'Werkzeuge', 5);
  await selectEntry(root, 'name');
  if (page.viewportSize().width < 600) await setView('picture');
  const canvas = root.locator('[data-cfg-inline=plakat] canvas');
  const meta = () => canvas.evaluate(node => node._elMeta.find(entry => entry.ovKey === 'name'));
  const before = await meta(), pixels = await canvas.evaluate(node => node.toDataURL());
  const handle = root.getByRole('button', { name: 'Textfeldbreite ziehen', exact: true });
  await handle.click({ trial: true });
  let dragGeometry;
  await expect.poll(async () => {
    dragGeometry = await root.evaluate(section => {
      const handle = section.querySelector('[data-preview-resize=name]');
      if (!handle || !handle.getBoundingClientRect().width) return null;
      return { box: handle.getBoundingClientRect().toJSON(), stage: handle.closest('.an-stage').getBoundingClientRect().toJSON() };
    });
    return dragGeometry;
  }).not.toBeNull();
  const { box, stage } = dragGeometry;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const travel = before.w * stage.width / 794 * .35;
  if (test.info().project.use.hasTouch) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let step = 1; step <= 5; step++) await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: x - travel * step / 5, y }],
    });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x - travel, y, { steps: 5 }); await page.mouse.up();
  }
  await expect.poll(async () => (await meta()).w).toBeLessThan(before.w * .8);
  await expect.poll(async () => (await meta()).h).toBeGreaterThan(before.h);
  await expect.poll(() => canvas.evaluate(node => node.toDataURL())).not.toBe(pixels);
  if (page.viewportSize().width < 600) await setView('inputs');
  await tool(root, 'Werkzeuge', 5);
  await openElementProperties(root, /(?:Artikelname|Produktname|Name|Bezeichnung)(?: · 1)?$/);
  await root.locator('.an-object-inline .an-preview-properties>summary').click();
  const input = root.locator('.an-object-inline [data-preview-property=w]');
  await expect(input).toBeVisible();
  await input.fill(String(before.w * 1.4)); await input.dispatchEvent('change');
  await expect.poll(async () => (await meta()).w).toBeCloseTo(before.w * 1.4, 3);
  await root.locator('[data-design-history=undo]').click();
  await expect.poll(async () => (await meta()).w).toBeLessThan(before.w * .8);
  await root.locator('[data-design-history=redo]').click();
  await expect.poll(async () => (await meta()).w).toBeCloseTo(before.w * 1.4, 3);
  await root.locator('[data-preview-transform=right]').click();
  await expect.poll(() => canvas.evaluate(node =>
    node._offerElements.find(entry => entry.ovKey === 'name').rotation)).toBe(15);
  if (page.viewportSize().width < 600) await setView('picture');
  await handle.click({ trial: true });
  const rotatedBox = await handle.boundingBox();
  const rotatedStage = await root.locator('[data-cfg-inline=plakat] .an-stage').boundingBox();
  const rx = rotatedBox.x + rotatedBox.width / 2, ry = rotatedBox.y + rotatedBox.height / 2;
  const distance = before.w * 1.4 * rotatedStage.width / 794 * .1, angle = Math.PI / 12;
  await page.mouse.move(rx, ry); await page.mouse.down();
  await page.mouse.move(rx + distance * Math.cos(angle), ry + distance * Math.sin(angle), { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await meta()).w).toBeCloseTo(before.w * 1.54, 1);
  if (page.viewportSize().width < 600) await setView('inputs');
  await root.locator('[data-design-history=undo]').click();
  await expect.poll(async () => (await meta()).w).toBeCloseTo(before.w * 1.4, 3);
  expect(state.writes).toEqual([]);
  await root.locator('button:visible', { hasText: 'Als Standard speichern' }).click();
  await expect.poll(() => state.config.design_config?.plakat_inline?.nameWidth).toBeCloseTo(140, 4);
  expect(state.config.design_config.plakat_nameSize).toBe(0);
  expect(state.config.design_config.plakat_nameWeight).toBe('900');
  await page.reload();
  root = await area(page, 'cfg-plakat', 'sec-plakat', '#cfg-sec-plakat');
  await tool(root, 'Werkzeuge', 5);
  await selectEntry(root, 'name');
  await expect.poll(async () => (await meta()).w).toBeCloseTo(before.w * 1.4, 3);
  await tool(root, 'Werkzeuge', 5);
  await openElementProperties(root, /(?:Artikelname|Produktname|Name|Bezeichnung)(?: · 1)?$/);
  await root.locator('.an-object-inline .an-preview-properties>summary').click();
  await expect.poll(async () => Number(await input.inputValue())).toBeCloseTo(before.w * 1.4, 2);
  await page.screenshot({ path: test.info().outputPath('textfeldbreite-plakat.png') });
  expect(state.errors).toEqual([]);
});

test('TC-F66-14: Schriftstaerke von Bezeichnung und Zusatztext ist getrennt einstellbar, wird gespeichert und veraendert das Bild', async ({ page }, testInfo) => {
  const state = await offlineCms(page);
  const root = await area(page, 'cfg-plakat', 'sec-plakat', '#cfg-sec-plakat');
  await tool(root, 'Feinabstimmung', 2);
  const name = root.locator('#cfg-plakat-nameWeight'), details = root.locator('#cfg-plakat-detailsWeight');
  await expect(name).toBeVisible(); await expect(details).toBeVisible();
  await expect(name).toHaveValue('900'); await expect(details).toHaveValue('600');
  const picture = () => page.evaluate(() => [...document.querySelectorAll('canvas')].map((canvas) => canvas.toDataURL().length).join(','));
  const before = await picture();
  await name.selectOption('400');
  await expect.poll(picture).not.toBe(before);
  const afterName = await picture();
  await details.selectOption('900');
  await expect.poll(picture).not.toBe(afterName);
  const rows = await root.locator('#cfg-plakat-nameFont, #cfg-plakat-nameSize, #cfg-plakat-nameWeight, #cfg-plakat-detailsWeight').evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().left)));
  expect(new Set(rows).size, 'gleiche Spalte: ' + rows).toBe(1);
  await page.screenshot({ path: testInfo.outputPath('feinabstimmung-ausrichtung.png') });
  await root.locator('button:visible', { hasText: 'Als Standard speichern' }).click();
  await expect.poll(() => state.config.design_config?.plakat_nameWeight).toBe('400');
  expect(state.config.design_config.plakat_detailsWeight).toBe('900');
  expect(state.errors).toEqual([]);
});

test('TC-F66-13: Mit geladener Vorlage speichert Speichern nur die Vorlage; der Standard laesst sich getrennt setzen und laden', async ({ page }) => {
  const state = await offlineCms(page);
  const root = await area(page, 'cfg-plakat', 'sec-plakat', '#cfg-sec-plakat');
  await tool(root, 'Eigene Vorlagen', 4);
  await root.locator('[data-global-preset-name]').fill('Vorlage A');
  await root.locator('[data-action=cfgPresetSave]').click();
  await expect(root.getByText('Vorlage A', { exact: true })).toBeVisible();
  await expect(root.locator('.an-design-context [data-save-hint]')).toContainText('nur die Vorlage „Vorlage A“');
  await expect(root.locator('[data-design-save-standard]')).toBeVisible();
  await root.locator('[data-action=cfgPresetLoad]').first().click();
  await tool(root, 'Farben', 1);
  const color = root.locator('#cfg-plakat-decoBgColor');
  const original = await color.inputValue();
  await color.fill('#123456'); await color.dispatchEvent('input'); await color.dispatchEvent('change');
  await root.locator('button:visible', { hasText: /^Vorlage speichern$/ }).click();
  await expect.poll(() => state.config.design_presets?.plakat?.[0]?.data?.plakat_decoBgColor).toBe('#123456');
  expect(state.config.design_presets.plakat).toHaveLength(1);
  expect(state.config.design_config?.plakat_decoBgColor).not.toBe('#123456');
  await root.locator('[data-design-save-standard]').click();
  await expect.poll(() => state.config.design_config?.plakat_decoBgColor).toBe('#123456');
  await color.fill('#654321'); await color.dispatchEvent('input'); await color.dispatchEvent('change');
  const signature = () => page.evaluate(() => [...document.querySelectorAll('#cfg-sec-plakat canvas, #cms-cfg-plakat canvas')].map((canvas) => canvas.toDataURL().length).join(','));
  await expect.poll(signature).not.toBe('');
  await page.waitForTimeout(1200);
  const beforeLoad = await signature();
  await root.locator('[data-design-load-standard]').click();
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await expect(color).toHaveValue('#123456');
  await expect.poll(signature, { message: 'Vorschau aktualisiert sich nach Standard laden' }).not.toBe(beforeLoad);
  await expect(root.locator('[data-design-save-standard]')).toBeHidden();
  await root.locator('button:visible', { hasText: 'Als Standard speichern' }).first().click();
  await tool(root, 'Eigene Vorlagen', 4);
  await root.locator('[data-global-preset-name]').fill('Vorlage A');
  await root.locator('[data-action=cfgPresetSave]').click();
  await page.getByRole('button', { name: 'Vorlage ersetzen', exact: true }).click();
  await expect.poll(() => state.config.design_presets.plakat.length).toBe(1);
  await expect(root.getByText('Vorlage A', { exact: true })).toHaveCount(1);
  expect(original).not.toBe('#123456');
  expect(state.errors).toEqual([]);
});

test('TC-F66-06: saved own templates survive a reload for Plakat and Wochenplan', async ({ page }) => {
  const state = await offlineCms(page);
  for (const [top, sub, selector, slug, key] of [
    ['cfg-plakat', 'sec-plakat', '#cfg-sec-plakat', 'plakat', 'design_presets'],
    ['cfg-wp', 'wp-sec-home', '#wp-sec-home', 'wp', 'wp_design_presets'],
  ]) {
    let root = await area(page, top, sub, selector);
    await tool(root, 'Eigene Vorlagen', 4);
    await root.locator('[data-global-preset-name]').fill('Dauerhaft <b>' + slug + '</b>');
    await root.locator('[data-action=cfgPresetSave],[data-action=wpPresetSave]').click();
    await expect(root.getByText('Dauerhaft <b>' + slug + '</b>', { exact: true })).toBeVisible();
    await expect.poll(() => state.config[key] && JSON.stringify(state.config[key])).toContain('Dauerhaft');
    await page.reload();
    root = await area(page, top, sub, selector);
    await tool(root, 'Eigene Vorlagen', 4);
    await expect(root.getByText('Dauerhaft <b>' + slug + '</b>', { exact: true })).toBeVisible();
    await expect(root.locator('.an-own-presets b')).toHaveCount(0);
  }
  expect(state.errors).toEqual([]);
});

function expectedFieldDataKey(field, kind) {
  const sourceId = /^DOM#(.+)$/.exec(field.source);
  if (sourceId) {
    const id = sourceId[1];
    let match = /^cfg-tpl-(plakat|flyer)-(.+)$/.exec(id);
    if (match) return `design_config.tplColors[${match[1]}:template].${match[2]}`;
    match = /^hcfg-wpTpl-(home|flyer)-(.+)$/.exec(id);
    if (match) return `hp_design_config.wpTplColors[${match[1]}:template].${match[2]}`;
    if (id.startsWith('hpang-')) return `design.homepage.${id.slice(6)}`;
    if (id.startsWith('hcfg-')) return `hp_design_config.${id.slice(5)}`;
    if (/^cfg-lp-/.test(id)) return 'UI only · preview';
    if (/^cfg-(plakat|flyer)-/.test(id)) return `design_config.${id.slice(4).replace('-', '_')}`;
    if (id.startsWith('cfg-')) return `design_config.${id.slice(4)}`;
  }
  const gradient = /^gradient\.([^.]*)\.(.+)$/.exec(field.key);
  if (gradient) return `design_config.tplColors[${gradient[1]}:template].${gradient[2]}_grad`;
  const style = /^\[data-style=([^\]]+)\]$/.exec(field.source);
  if (style) return `design.${kind}.${['family', 'variant'].includes(style[1]) ? 'template' : style[1]}`;
  if (field.key === 'ui.preset.name' || field.key === 'ui.preset.selected') return '';
  throw new Error(`Unmapped field source: ${field.source}`);
}

test('GF102: every original global design field retains its data key and reachable owner', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await offlineCms(page), report = [];
  for (const [top, sub, selector, saveHandler, tests] of [
    ['cfg-plakat','sec-plakat','#cfg-sec-plakat','savePlakatCfg → design_config',['TC-F61-03','TC-F61-04','TC-F60/61/63']],
    ['cfg-plakat','sec-flyer','#cfg-sec-flyer','savePlakatCfg → design_config',['TC-F61-03','TC-F61-04','TC-F60/61/63']],
    ['cfg-plakat','sec-drinks','#an-design-root','data-design-save → PUT /api/angebote-verwaltung?view=design',['TC-F61-01/02/03','TC-F60/61/63']],
    ['cfg-wp','wp-sec-home','#wp-sec-home','saveHPCfg → hp_design_config',['TC-F61-03/04','TC-F60/63']],
    ['cfg-wp','wp-sec-flyer','#wp-sec-flyer','saveHPCfg → hp_design_config',['TC-F61-03/04','TC-F60/63']],
    ['cfg-hpang','','#cms-cfg-hpang','hpangSave → PUT /api/angebote-verwaltung?view=design',['TC-F60/61/63','TC-F60/63']],
  ]) {
    const root = await area(page, top, sub, selector);
    const inventory = await root.evaluate((root) => window.AngeboteDesign.fieldInventory(root));
    expect(inventory.before.length, selector).toBeGreaterThan(10);
    expect(inventory.missing, selector).toEqual([]);
    expect(inventory.after.filter((field) => !field.tab), selector + ': all fields have a tab owner').toEqual([]);
    for (const field of inventory.after) {
      expect(field.dataKey, `${selector}: ${field.key}`).toBe(expectedFieldDataKey(field, inventory.kind));
    }
    report.push({ ...inventory, saveHandler, tests });
  }
  const filename = test.info().outputPath('GF102-feldinventur.json');
  fs.writeFileSync(filename, JSON.stringify(report, null, 2));
  await test.info().attach('GF102-feldinventur', { path: filename, contentType: 'application/json' });
  const redundant = await page.evaluate(() => {
    const M = window.AngeboteModel, root = document.createElement('div'), layout = M.blank('drinks').layout;
    M.useTemplate(layout, 'modern-mag-xl'); root.innerHTML = window.AngeboteDesign.controls(layout);
    return { extra:root.querySelectorAll('.an-family-enlarge').length, zooms:root.querySelectorAll('.an-family-zoom').length,
      xl:root.querySelector('.an-family-option:has([value=magazine]) .an-family-zoom').dataset.templateEnlarge };
  });
  expect(redundant).toEqual({ extra:0, zooms:10, xl:'modern-mag-xl' });
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F13-01/F14-01: homepage visibility payload persists and hero settings apply', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await offlineCms(page);
  await page.evaluate(() => window.cmsCfgSubTab('cfg-hp'));
  const root = page.locator('#cms-cfg-hp');
  await expect(root.locator('#hcfg-heroOverlay')).toHaveValue('50');
  await root.evaluate((node) => {
    const set = (id, value) => {
      const input = node.querySelector('#' + id);
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    set('hcfg-priColor', '#123456');
    set('hcfg-priColor2', '#abcdef');
    set('hcfg-priColorDir', 'to right');
    set('hcfg-priColorPct', '63');
    set('hcfg-heroOverlay', '63');
    set('hcfg-heroFontSize', '2.4');
    const topbar = node.querySelector('#hcfg-showTopbar');
    topbar.checked = false;
    topbar.dispatchEvent(new Event('change', { bubbles: true }));
    const gradient = node.querySelector('.hcfg-grad-toggle[data-key=priColor]');
    gradient.checked = true;
    gradient.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await root.locator('[data-action=saveHPCfg]').click();
  await expect.poll(() => state.writes.some((entry) => entry.name === 'hp_design_config')).toBe(true);

  const payload = state.writes.find((entry) => entry.name === 'hp_design_config').wert;
  expect(payload.heroOverlay).toBe(63);
  expect(payload.heroFontSize).toBe(2.4);
  expect(payload.showTopbar).toBe(false);
  expect(payload.priColor_grad).toBe(true);
  expect(payload.priColor_c2).toBe('#abcdef');
  expect(payload.priColor_dir).toBe('to right');
  expect(payload.priColor_pct).toBe(63);
  expect(payload.wpTplColors['home:classic-red']).toMatchObject({
    wpHeaderFrom: '#5ea88a', wpHeaderTo: '#4a8e73', wpHeaderDir: '135deg',
    wpDishColor: '#1a1a1a', wpPriceColor: '#2d7a5e', wpStripeColor: '#f0f7f0',
    wpDayColor: '#5ea88a', wpDayBg: '#e8f5e9', wpBgColor: '#ffffff',
  });
  expect(payload.wpTplColors['flyer:classic-red']).toMatchObject({
    wpHeaderFrom: '#5ea88a', wpHeaderTo: '#4a8e73', wpHeaderDir: '135deg',
    wpDishColor: '#1a1a1a', wpPriceColor: '#2d7a5e', wpStripeColor: '#f0f7f0',
    wpDayColor: '#5ea88a', wpDayBg: '#e8f5e9', wpBgColor: '#ffffff',
  });
  expect(state.errors).toEqual([]);
  await page.goto(BASE + '/');
  await expect.poll(() => page.locator('#hero-overlay-style').count()).toBe(1);
  const heroCss = await page.locator('#hero-overlay-style').textContent();
  expect(heroCss).toContain('rgba(250,249,246,0.63)');
  expect(heroCss).toContain('font-size:2.4rem');
});

test('TC-F4-01: homepage offer control families immediately update the customer preview', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await offlineCms(page);
  const root = await area(page, 'cfg-hpang', '', '#cms-cfg-hpang');
  const preview = root.locator('#hpang-preview');
  const card = preview.locator('.an-hp-card').first();
  await expect(card).toBeVisible();

  await tool(root, 'Farben', 0);
  await root.locator('#hpang-cardBg').fill('#eeddcc');
  await expect.poll(() => card.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe('rgb(238, 221, 204)');
  await root.locator('#hpang-nameColor').fill('#203040');
  await expect.poll(() => card.locator('.ang-name').evaluate((node) => getComputedStyle(node).color)).toBe('rgb(32, 48, 64)');
  await root.locator('#hpang-headerBg').fill('#345678');
  await expect.poll(() => preview.locator('.ang-header').evaluate((node) => getComputedStyle(node).backgroundColor)).toBe('rgb(52, 86, 120)');

  await tool(root, 'Preis-Tag', 1);
  await root.locator('#hpang-tagBg').fill('#884422');
  await expect.poll(() => card.locator('.an-hp-price').evaluate((node) => getComputedStyle(node).backgroundColor)).toBe('rgb(136, 68, 34)');
  await root.locator('#hpang-tagText').fill('#112233');
  await expect.poll(() => card.locator('.an-hp-price').evaluate((node) => getComputedStyle(node).color)).toBe('rgb(17, 34, 51)');
  await root.locator('#hpang-tagRadius').fill('14');
  await expect.poll(() => card.locator('.an-hp-price').evaluate((node) => getComputedStyle(node).borderRadius)).toBe('14px');
  const originalTransform = await card.locator('.an-hp-price').evaluate((node) => getComputedStyle(node).transform);
  await root.locator('#hpang-tagSkew').fill('8');
  await expect.poll(() => card.locator('.an-hp-price').evaluate((node) => getComputedStyle(node).transform)).not.toBe(originalTransform);

  await tool(root, 'Layout', 2);
  await root.locator('#hpang-cardRadius').fill('18');
  await expect.poll(() => card.evaluate((node) => getComputedStyle(node).borderRadius)).toBe('18px');
  await root.locator('#hpang-imgSize').fill('110');
  await expect.poll(() => card.locator('.an-hp-image').evaluate((node) => getComputedStyle(node).height)).toBe('110px');
  await root.locator('#hpang-showLeaf').check();
  await root.locator('#hpang-showBasket').check();
  await expect(preview).toHaveClass(/an-hp-leaves/);
  await expect(preview).toHaveClass(/an-hp-baskets/);
  await expect.poll(() => card.locator('.an-hp-leaf').evaluate((node) => getComputedStyle(node).display)).toBe('block');
  await expect.poll(() => card.locator('.an-hp-basket').evaluate((node) => getComputedStyle(node).display)).toBe('block');
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F9-01/03: beide Wochenplan-Vorschauen aktualisieren sich immer automatisch ohne manuelle Steuerelemente', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await offlineCms(page);
  for (const target of [
    { kind: 'home', section: 'wp-sec-home', selector: '#wp-sec-home', color: '#ff00ff' },
    { kind: 'flyer', section: 'wp-sec-flyer', selector: '#wp-sec-flyer', color: '#00cc88' },
  ]) {
    const root = await area(page, 'cfg-wp', target.section, target.selector);
    const image = root.locator('#wp-' + target.kind + '-live-preview img');
    const digest = () => image.evaluate(async (node) => {
      await node.decode();
      const bytes = await (await fetch(node.src)).arrayBuffer();
      const value = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      return Array.from(value).map((part) => part.toString(16).padStart(2, '0')).join('');
    });

    await expect(root.locator('[id^="cfg-live-auto"],#wp-lp-refresh-btn')).toHaveCount(0);
    await expect(image).toBeVisible();
    const before = await digest();
    await root.locator('#hcfg-wpTpl-' + target.kind + '-wpDishColor').evaluate((input, color) => {
      input.value = color;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, target.color);
    await expect.poll(digest).not.toBe(before);
    await tool(root, 'Werkzeuge', 5);
    await expect(root.getByRole('button', { name: /Aktualisieren/ })).toHaveCount(0);
    await expect(root.getByRole('checkbox', { name: 'Auto', exact: true })).toHaveCount(0);
  }
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F9-02: changing a flyer template color auto-updates the flyer preview', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await offlineCms(page);
  const root = await area(page, 'cfg-wp', 'wp-sec-flyer', '#wp-sec-flyer');
  const image = root.locator('#wp-flyer-live-preview img');
  const digest = () => image.evaluate(async (node) => {
    await node.decode();
    const bytes = await (await fetch(node.src)).arrayBuffer();
    const value = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return Array.from(value).map((part) => part.toString(16).padStart(2, '0')).join('');
  });
  await expect(image).toBeVisible();
  const before = await digest();
  await root.locator('#hcfg-wpTpl-flyer-wpDishColor').evaluate((input) => {
    input.value = '#00cc88';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect.poll(digest).not.toBe(before);
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F9-03: Plakat und Einzelflyer reagieren ohne Aktualisieren und Auto-Schalter auf input', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await offlineCms(page);
  for (const kind of ['plakat', 'flyer']) {
    const root = await area(page, 'cfg-plakat', 'sec-' + kind, '#cfg-sec-' + kind);
    await expect(root.locator('[id^="cfg-live-auto"],#cfg-lp-refresh-btn')).toHaveCount(0);
    const canvas = root.locator('[data-cfg-inline="' + kind + '"] canvas').first();
    await expect(canvas).toBeVisible();
    const pixels = () => canvas.evaluate((node) => node.toDataURL());
    const before = await pixels();
    await root.locator('#cfg-' + kind + '-decoBgColor').evaluate((input) => {
      input.value = '#ff00ff';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect.poll(pixels).not.toBe(before);
    await tool(root, 'Werkzeuge', 5);
    await expect(root.getByRole('button', { name: /Aktualisieren/ })).toHaveCount(0);
    await expect(root.getByRole('checkbox', { name: 'Auto', exact: true })).toHaveCount(0);
  }
  await area(page, 'cfg-plakat', 'sec-plakat', '#cfg-sec-plakat');
  await expect(page.locator('#cfg-plakat-decoBgColor')).toHaveValue('#ff00ff');
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F9-03: nach einem Renderfehler bleibt ein gezielter Wiederholungsversuch möglich', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await offlineCms(page);
  for (const kind of ['plakat', 'flyer']) {
    const root = await area(page, 'cfg-plakat', 'sec-' + kind, '#cfg-sec-' + kind);
    const canvas = root.locator('[data-cfg-inline="' + kind + '"] canvas').first();
    await expect(canvas).toBeVisible();
    await page.evaluate(() => {
      const original = window.__previewContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (...args) {
        if (args[0] === '2d' && this.width === 794 && this.height === 1123) {
          throw new Error('fixture-preview-render-failure');
        }
        return original.apply(this, args);
      };
    });
    await root.locator('#cfg-' + kind + '-decoBgColor').evaluate((input) => {
      input.value = '#ff00ff';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const alert = root.getByRole('alert');
    await expect(alert).toContainText('Vorschau konnte nicht geladen werden');
    await page.evaluate(() => {
      HTMLCanvasElement.prototype.getContext = window.__previewContext;
      delete window.__previewContext;
    });
    await alert.getByRole('button', { name: 'Erneut versuchen', exact: true }).click();
    await expect(alert).toHaveCount(0);
    await expect(canvas).toBeVisible();
    await expect(root.locator('#cfg-' + kind + '-decoBgColor')).toHaveValue('#ff00ff');
  }
  expect(state.writes).toEqual([]);
  expect(state.errors.length).toBeGreaterThanOrEqual(2);
  expect(state.errors.every((message) => message.includes('fixture-preview-render-failure'))).toBe(true);
});

test('TC-AEA-F2-02: Design-Bereich teilt Werkzeuge und Vorschau standardmaessig mit rund 40 % Vorschau', async ({ page }) => {
  await offlineCms(page);
  const root = await area(page, 'cfg-plakat', 'sec-plakat', '#cfg-sec-plakat');
  const workspace = root.locator('.an-designer-workspace');
  await expect(workspace).toHaveAttribute('data-workspace-view', 'split');
  const tools = await root.locator('.an-split-tools').boundingBox(), picture = await root.locator('.an-split-picture').boundingBox();
  const mobile = await workspace.evaluate((node) => node.classList.contains('an-split-mobile'));
  const share = mobile ? picture.height / (tools.height + picture.height) : picture.width / (tools.width + picture.width);
  expect(share).toBeGreaterThan(.36); expect(share).toBeLessThanOrEqual(mobile ? .401 : Math.max(.401, 262 / (tools.width + picture.width)));
});

for (const [section, selector] of [['sec-plakat', '#cfg-sec-plakat'], ['sec-flyer', '#cfg-sec-flyer']]) {
  test('TC-F78-08: Klick aufs Motiv �ffnet die Eigenschaften im ' + section, async ({ page }) => {
    const state = await offlineCms(page, true);
    const root = await area(page, 'cfg-plakat', section, selector);
    /* Menschliche Klickdauer: zwischen Dr�cken und Loslassen baut die Vorschau ihre Ebene neu auf. */
    const click = async (id) => {
      const target = root.locator('[data-preview-select="' + id + '"]').locator('visible=true').first();
      await target.scrollIntoViewIfNeeded();
      const point = await target.evaluate((node, id) => {
        const box = node.getBoundingClientRect();
        for (const y of [.2, .5, .8]) for (const x of [.2, .5, .8]) {
          const point = { x: box.left + box.width * x, y: box.top + box.height * y };
          if (document.elementFromPoint(point.x, point.y)?.closest('[data-preview-select]')?.dataset.previewSelect === id) return point;
        }
        return null;
      }, id);
      expect(point, 'visible click area for ' + id).not.toBeNull();
      await page.mouse.move(point.x, point.y);
      await page.mouse.down(); await page.waitForTimeout(250); await page.mouse.up();
    };
    await click('name');
    await expect(root.locator('.an-object-inline[data-object-group=text]')).toBeVisible();
    await click('img');
    await expect(root.locator('.an-object-inline[data-object-group=image]')).toBeVisible();
    await click('price');
    await expect(root.locator('.an-object-inline[data-object-group=price]')).toBeVisible();
    const selection = root.locator('.an-preview-selection');
    for (const id of ['discount', 'old_price']) {
      await closeElementProperties(root);
      await selection.evaluate(node => { node.open = true; });
      const ids = await selection.locator('input:checked').evaluateAll(inputs => inputs.map(input => input.dataset.previewCheck));
      for (const selectedId of ids) await selection.locator('[data-preview-check="' + selectedId + '"]').uncheck();
      await selection.locator('[data-preview-check="' + id + '"]').check();
      await selection.locator(':scope>summary').click();
      const group = id === 'discount' ? 'marker' : 'old';
      const frame = root.locator('.an-object-inline[data-object-group=' + group + ']');
      await expect(frame).toBeVisible();
      const mobileTools = frame.locator('.an-object-tools');
      const mobile = await mobileTools.isVisible();
      if (mobile) await mobileTools.locator('[data-object-tool=more]').click();
      await expect(frame.locator('input:visible,select:visible,.an-marker-picker button:visible').first()).toBeVisible();
      if (id === 'discount') {
        await expect(frame.locator('.an-marker-picker').first()).toBeVisible();
        if (mobile) await expect(mobileTools.locator('[data-object-tool=more]')).toBeFocused();
        else await frame.locator('.an-marker-picker button').first().click({ trial: true });
      }
    }
    expect(state.errors).toEqual([]);
  });
}

for (const [section, selector] of [['sec-plakat', '#cfg-sec-plakat'], ['sec-flyer', '#cfg-sec-flyer'], ['sec-drinks', '#cfg-sec-drinks']]) {
  test('TC-F78-09: Keine leeren Ueberschriften in den Reitern im ' + section, async ({ page }) => {
    await offlineCms(page, true);
    const root = await area(page, 'cfg-plakat', section, selector);
    const tabs = root.locator('[data-designer-tab]');
    const empty = [];
    for (let index = 0; index < await tabs.count(); index++) {
      await tabs.nth(index).click();
      empty.push(...await root.evaluate((node, tab) => {
        const shown = (el) => el.getClientRects().length > 0 && !el.closest('[hidden]');
        const heads = [...node.querySelectorAll('.cms-card-header,legend,.an-settings-heading,h3,h4')].filter(shown);
        return heads.filter((head) => {
          const box = head.matches('.cms-card-header') ? head.parentElement : head.matches('legend') ? head.parentElement : null;
          const controls = box ? [...box.querySelectorAll('input,select,textarea,button')] : [];
          if (box) return !controls.some(shown);
          let next = head.nextElementSibling;
          while (next && !next.matches('.an-settings-heading,h3,h4')) {
            if (shown(next) && (next.matches('input,select,textarea,button') || next.querySelector('input,select,textarea,button'))) return false;
            next = next.nextElementSibling;
          }
          return true;
        }).map((head) => tab + ': ' + head.textContent.trim());
      }, index));
    }
    expect(empty).toEqual([]);
    await expect(root.locator('.an-marker-legacy:visible')).toHaveCount(0);
  });
}
