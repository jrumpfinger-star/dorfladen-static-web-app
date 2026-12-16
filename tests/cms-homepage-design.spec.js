const { test, expect } = require('@playwright/test');
const BASE = process.env.TEST_URL;

async function offlineCms(page) {
  const state = { writes: [], blockedWrites: [], errors: [], config: { hp_design_config: { priColor: '#5ea88a', showTopbar: true } } };
  page.on('pageerror', (error) => state.errors.push(error.message));
  await page.addInitScript((origin) => {
    if (location.origin !== origin) return;
    localStorage.setItem('cms_auth_token', 'homepage-test');
    localStorage.setItem('dl_cookies', '1');
    localStorage.setItem('dl_hp_design_config', 'preview-sentinel');
    if (new URLSearchParams(location.search).get('cmsPreview') === '1') localStorage.setItem('dl-dark-allowed', 'theme-sentinel');
  }, new URL(BASE).origin);
  await page.route('**/*', async (route) => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== new URL(BASE).origin) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const json = (body, status) => route.fulfill({ status: status || 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/api/cms-auth') return json({ success: true, authenticated: true, token: 'homepage-test' });
    if (url.pathname === '/api/cms-config') {
      if (request.method() === 'POST') {
        const body = request.postDataJSON();
        state.writes.push(body);
        state.config[body.name] = body.wert;
        return json({ success: true });
      }
      return json({ success: true, data: state.config });
    }
    if (url.pathname === '/api/track') return json({ success: true });
    if (request.method() !== 'GET') {
      state.blockedWrites.push({ path: url.pathname, method: request.method() });
      return json({ success: false, error: 'Offline test blocks writes' }, 405);
    }
    return json({ success: true, data: [], items: [], actions: [], groups: {} });
  });
  await page.goto(BASE + '/cms.html?tab=cfg');
  await page.evaluate(() => sessionStorage.setItem('cms_auth_ok', JSON.parse(document.getElementById('cms-pw-hash').textContent)));
  await page.reload();
  await page.evaluate(() => window.cmsTab('cfg'));
  const root = page.locator('#cms-cfg-hp');
  await expect(root.locator('.an-designer-settings')).toBeVisible();
  const frame = root.locator('iframe.an-home-preview-frame');
  await expect(frame).toHaveAttribute('data-preview-ready', 'true', { timeout: 15000 });
  return { state, root, frame };
}

async function selectTool(root, index) {
  const group = root.locator(`details[data-designer-group="${index}"]`);
  if (!await group.evaluate((node) => node.open)) await group.locator(':scope>summary').click();
}

async function workspaceView(root, view) {
  await root.locator('[data-workspace-views]').click();
  await root.getByRole('combobox', { name: 'Arbeitsansicht', exact: true }).selectOption(view);
}

async function colorColumns(root) {
  return root.locator('[data-designer-panel="0"] .an-color-options').evaluate((body) => {
    const fields = Array.from(body.querySelectorAll('.hcfg-grad-row'));
    const top = fields[0].getBoundingClientRect().top;
    return fields.filter((field) => Math.abs(field.getBoundingClientRect().top - top) < 1).length;
  });
}

async function expectColorAlignment(root) {
  const rows = await root.locator('.an-color-option').evaluateAll((nodes) => nodes.map((node) => {
    const color = node.querySelector(':scope>.an-cfield>input').getBoundingClientRect();
    const caption = node.querySelector(':scope>.an-cfield>.an-cfield-lab').getBoundingClientRect();
    const label = node.querySelector(':scope>.an-gradchk');
    let toggle = null;
    if (label) {
      const box = label.querySelector('input').getBoundingClientRect(), text = document.createRange();
      text.selectNode([...label.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim()));
      toggle = {
        wrapped: label.getBoundingClientRect().top >= color.bottom - 1,
        x: box.left + box.width / 2, y: box.top + box.height / 2, text: text.getBoundingClientRect().left
      };
    }
    return {
      name: node.dataset.key, column: Math.round(node.getBoundingClientRect().left),
      x: color.left + color.width / 2, y: color.top + color.height / 2, text: caption.left, toggle
    };
  }));
  for (const row of rows) {
    const column = rows.find((other) => other.column === row.column);
    expect(Math.abs(row.x - column.x), row.name + ': Kontrollspalte').toBeLessThanOrEqual(1);
    expect(Math.abs(row.text - column.text), row.name + ': Textkante').toBeLessThanOrEqual(1);
    if (!row.toggle) continue;
    if (row.toggle.wrapped) {
      expect(Math.abs(row.x - row.toggle.x), row.name + ': Checkboxmitte').toBeLessThanOrEqual(1);
      expect(Math.abs(row.text - row.toggle.text), row.name + ': Verlaufsbeschriftung').toBeLessThanOrEqual(1);
    } else {
      expect(Math.abs(row.y - row.toggle.y), row.name + ': vertikale Zentrierung').toBeLessThanOrEqual(1);
    }
  }
  return rows.filter((row) => row.toggle?.wrapped).length;
}

test('TC-F2-02/TC-F3-02: Homepage nutzt Angebote-Akkordeons mit Bereichssprüngen statt Eigenschaftsauswahl', async ({ page }, testInfo) => {
  const { state, root } = await offlineCms(page);
  await workspaceView(root, 'inputs');
  const tabs = root.locator('.an-workspace-tabs');
  await expect(root.locator('.an-designer-tool-select')).toHaveCount(0);
  const buttons = tabs.getByRole('button');
  const labels = await buttons.allTextContents();
  expect(labels).toEqual(['Farben', 'Hero', 'Sichtbarkeit', 'Schrift und Form', 'Werkzeuge']);
  {
    const geometry = await buttons.evaluateAll((nodes) => nodes.map((node) => {
      const style = getComputedStyle(node), box = node.getBoundingClientRect();
      return {
        top: box.top, height: box.height, radius: parseFloat(style.borderRadius),
        border: parseFloat(style.borderTopWidth), font: parseFloat(style.fontSize),
        dot: getComputedStyle(node, '::before').content
      };
    }));
    expect(new Set(geometry.map((box) => Math.round(box.top))).size).toBe(1);
    for (const box of geometry) {
      expect(box.radius).toBeGreaterThanOrEqual(box.height / 2);
      expect(box.border).toBeGreaterThanOrEqual(1);
      expect(box.font).toBeGreaterThanOrEqual(testInfo.project.use.hasTouch ? 16 : 14);
      expect(['none', 'normal']).toContain(box.dot);
    }
    await buttons.first().focus();
    await buttons.first().press('ArrowRight');
    await expect(buttons.nth(1)).toBeFocused();
    await expect(buttons.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(root.locator('details[data-designer-group="1"]')).toHaveAttribute('open', '');
    await expect(root.locator('details[data-designer-group="0"]')).not.toHaveAttribute('open', '');
    await buttons.nth(1).press('End');
    await expect(buttons.last()).toBeFocused();
    await expect(root.locator('details[data-designer-group="4"]')).toHaveAttribute('open', '');
    await buttons.last().press('Home');
    await expect(buttons.first()).toBeFocused();
  }
  for (const button of await buttons.all()) {
    const panel = root.locator('#' + await button.getAttribute('aria-controls'));
    await expect(panel).toHaveAttribute('aria-labelledby', await button.getAttribute('id'));
  }
  await expect(root.locator('details.an-desktop-group[open]')).toHaveCount(1);
  for (const summary of await root.locator('details.an-desktop-group>summary').all()) await expect(summary).toBeVisible();
  await expect(root.locator('#hcfg-priColor')).toHaveValue('#5ea88a');
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F13-02: Sichtbarkeit nutzt die volle Gruppenbreite und ordnet sieben Schalter unter dem Kopf an', async ({ page }, testInfo) => {
  const { state, root } = await offlineCms(page);
  await workspaceView(root, 'inputs');
  await selectTool(root, 2);
  const panel = root.locator('[data-designer-panel="2"]');
  const group = panel.locator('details.an-choice-group');
  const fields = group.locator('.an-group-fields');
  const toggles = fields.getByRole('checkbox');
  await expect(toggles).toHaveCount(7);
  const geometry = await group.evaluate((node) => {
    const group = node.getBoundingClientRect(), panel = node.parentElement.getBoundingClientRect();
    const summary = node.querySelector('summary').getBoundingClientRect();
    const fields = node.querySelector('.an-group-fields'), body = fields.getBoundingClientRect();
    const rows = [...fields.querySelectorAll('label.an-chkrow')].map((row) => row.getBoundingClientRect());
    const settings = node.closest('.an-designer-settings'), style = getComputedStyle(settings);
    return {
      groupWidth: group.width, panelWidth: panel.width, summaryBottom: summary.bottom, bodyTop: body.top,
      width: settings.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      columns: rows.filter((row) => Math.abs(row.top - rows[0].top) < 1).length,
      overflow: fields.scrollWidth - fields.clientWidth
    };
  });
  expect(Math.abs(geometry.groupWidth - geometry.panelWidth)).toBeLessThanOrEqual(1);
  expect(geometry.bodyTop).toBeGreaterThanOrEqual(geometry.summaryBottom);
  expect(geometry.columns).toBe(geometry.width >= 900 ? 3 : geometry.width >= 560 ? 2 : 1);
  expect(geometry.overflow).toBeLessThanOrEqual(1);
  const touch = testInfo.project.use.hasTouch || testInfo.project.use.viewport.width < 600;
  for (const toggle of await toggles.all()) {
    await expect(toggle).toHaveAccessibleName(/\S/);
    const label = toggle.locator('..');
    expect((await label.boundingBox()).height).toBeGreaterThanOrEqual(touch ? 44 : 32);
    expect(await label.evaluate((node) => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(touch ? 16 : 14);
  }
  const clippedActions = await root.locator('.an-designer-save').evaluate((footer) => {
    const box = footer.getBoundingClientRect();
    return [...footer.querySelectorAll('button')].filter((button) => {
      if (!button.checkVisibility()) return false;
      const rect = button.getBoundingClientRect();
      return rect.left < box.left - 1 || rect.right > box.right + 1;
    }).map((button) => button.textContent.trim());
  });
  expect(clippedActions).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('homepage-sichtbarkeit.png') });
  await group.locator('summary').click();
  await expect(fields).toBeHidden();
  await group.locator('summary').click();
  await expect(toggles.last()).toBeVisible();
  await toggles.first().uncheck();
  await expect.poll(() => root.locator('iframe').evaluate((iframe) =>
    iframe.contentDocument.getElementById('hp-visibility-style').textContent
  )).toContain('#hp-topbar');
  expect(state.writes).toEqual([]);
  expect(state.blockedWrites).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F4-04: gemeinsame Farbakzente bleiben in Hell und Dunkel kontrastreich und bedienbar', async ({ page }, testInfo) => {
  const { state, root } = await offlineCms(page);
  await workspaceView(root, 'inputs');
  await selectTool(root, 2);
  const luminance = (color) => color.match(/[\d.]+/g).slice(0, 3).map(Number).map((value) => {
    const channel = value / 255;
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  }).reduce((sum, channel, index) => sum + channel * [.2126, .7152, .0722][index], 0);
  for (const theme of ['light', 'dark']) {
    await page.evaluate((theme) => { document.documentElement.dataset.theme = theme; }, theme);
    const colors = await page.locator('.an-design-header,#cms-cfg-hp details>summary,#cms-cfg-hp .an-workspace-tabs [aria-pressed=true]').evaluateAll((nodes) =>
      nodes.map((node) => {
        const style = getComputedStyle(node);
        const background = style.backgroundColor === 'rgba(0, 0, 0, 0)' ? getComputedStyle(node.parentElement).backgroundColor : style.backgroundColor;
        return { name: node.textContent.trim(), foreground: style.color, background };
      })
    );
    for (const color of colors) {
      const a = luminance(color.foreground), b = luminance(color.background);
      expect((Math.max(a, b) + .05) / (Math.min(a, b) + .05), theme + ': ' + color.name).toBeGreaterThanOrEqual(4.5);
    }
    const group = root.locator('[data-designer-panel="2"] details');
    await group.locator('summary').click();
    await expect(group.locator('.an-group-fields')).toBeHidden();
    await group.locator('summary').click();
    await expect(group.getByRole('checkbox').first()).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('homepage-farbakzente-' + theme + '.png') });
  }
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F4-02: Homepage-Farben sind kompakt, containerabhängig mehrspaltig und ohne Hexausgaben', async ({ page }, testInfo) => {
  const { state, root } = await offlineCms(page);
  await workspaceView(root, 'inputs');
  const colors = root.locator('[data-designer-panel="0"] .an-color-options');
  const containerWidth = await root.locator('.an-designer-settings').evaluate((settings) => {
    const style = getComputedStyle(settings);
    return settings.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  });
  const expectedColumns = containerWidth >= 720 ? 3 : containerWidth >= 440 ? 2 : 1;
  await expect.poll(() => colorColumns(root)).toBe(expectedColumns);
  expect((await colors.boundingBox()).height).toBeLessThanOrEqual(300);
  await expect(root.locator('.an-color-hex:visible')).toHaveCount(0);
  const touch = testInfo.project.use.hasTouch || testInfo.project.use.viewport.width < 600;
  for (const [key, name] of [
    ['priColor', 'Primärfarbe (Grün)'], ['priHover', 'Primärfarbe Hover'],
    ['accColor', 'Akzentfarbe (Rot)'], ['bgColor', 'Hintergrund'], ['textColor', 'Textfarbe']
  ]) {
    const input = colors.locator('#hcfg-' + key);
    await expect(input).toHaveAccessibleName(name);
    const geometry = await input.evaluate((element) => {
      const rect = element.getBoundingClientRect(), field = element.closest('.an-cfield');
      return {
        width: rect.width, height: rect.height, scroll: field.scrollWidth, client: field.clientWidth,
        font: parseFloat(getComputedStyle(field.querySelector('.an-cfield-lab')).fontSize)
      };
    });
    expect(geometry.width).toBeGreaterThanOrEqual(touch ? 44 : 32);
    expect(geometry.height).toBeGreaterThanOrEqual(touch ? 44 : 32);
    expect(geometry.scroll).toBeLessThanOrEqual(geometry.client + 1);
    expect(geometry.font).toBeGreaterThanOrEqual(touch ? 16 : 14);
  }
  await expectColorAlignment(root);
  await page.screenshot({ path: testInfo.outputPath('homepage-colors.png') });

  if (testInfo.project.use.viewport.width === 1280) {
    await workspaceView(root, 'split');
    const splitter = root.getByRole('separator', { name: 'Breite von Werkzeugen und Vorschau' });
    await splitter.press('Home');
    await expect.poll(() => colorColumns(root)).toBe(1);
    let width = await root.locator('.an-designer-settings').evaluate((node) => node.clientWidth);
    for (let step = 0; width < 500 && step < 20; step++) {
      await splitter.press('ArrowRight');
      width = await root.locator('.an-designer-settings').evaluate((node) => node.clientWidth);
    }
    await expect.poll(() => colorColumns(root)).toBe(2);
    expect(await expectColorAlignment(root)).toBe(4);
    await page.screenshot({ path: testInfo.outputPath('homepage-controls-ausgerichtet.png') });
    await splitter.press('End');
    await expect.poll(() => colorColumns(root)).toBe(2);
    await expect(root.locator('#hcfg-priColor')).toHaveValue('#5ea88a');
  }
  const geometry = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: innerWidth }));
  expect(geometry.scroll).toBeLessThanOrEqual(geometry.width);
  expect(state.writes).toEqual([]);
  expect(state.blockedWrites).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F4-03: kompakte Homepage-Verläufe behalten Felder, Vorschau und Speicherwerte', async ({ page }, testInfo) => {
  const { state, root, frame } = await offlineCms(page);
  await workspaceView(root, 'inputs');
  for (const key of ['priColor', 'priHover', 'accColor', 'bgColor']) {
    const row = root.locator('.hcfg-grad-row[data-key="' + key + '"]');
    const toggle = row.getByRole('checkbox');
    await toggle.check();
    await expect(row.locator('#hcfg-' + key + '2')).toBeVisible();
    await expect(row.locator('#hcfg-' + key + 'Dir')).toBeVisible();
    await expect(row.locator('#hcfg-' + key + 'Pct')).toBeVisible();
    const box = await toggle.locator('..').boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(
      testInfo.project.use.hasTouch || testInfo.project.use.viewport.width < 600 ? 44 : 32
    );
    if (key !== 'priColor') {
      await toggle.uncheck();
      await expect(row.locator('#hcfg-' + key + '2')).not.toBeVisible();
    }
  }
  const row = root.locator('.hcfg-grad-row[data-key="priColor"]');
  await expect(row.locator('#hcfg-priColor2')).toHaveAccessibleName('Primärfarbe (Grün) · Zweite Farbe');
  await row.locator('#hcfg-priColor2').evaluate((input) => {
    input.value = '#654321';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await row.getByRole('combobox', { name: 'Primärfarbe (Grün) · Richtung', exact: true }).selectOption('to right');
  await row.getByRole('slider', { name: 'Primärfarbe (Grün) · Farbstopp', exact: true }).fill('70');
  await expect.poll(() => frame.evaluate((iframe) =>
    iframe.contentDocument.getElementById('hp-grad-colors').textContent
  )).toContain('linear-gradient(to right, #5ea88a 0%, #5ea88a 70%, #654321 100%)');
  await expect(root.locator('.an-color-hex:visible')).toHaveCount(0);
  await row.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('homepage-gradient.png') });
  expect(state.writes).toEqual([]);
  await root.getByRole('button', { name: 'Farben speichern', exact: true }).click();
  await expect.poll(() => state.writes.length).toBe(1);
  expect(state.writes[0].name).toBe('hp_design_config');
  expect(state.writes[0].wert).toMatchObject({
    priColor: '#5ea88a', priColor_grad: true, priColor_c2: '#654321',
    priColor_dir: 'to right', priColor_pct: 70, priHover_grad: false, accColor_grad: false, bgColor_grad: false
  });
  expect(state.blockedWrites).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F12-01/F13-01/F14-01/TC-R9-01: globale Homepage-Gruppen steuern die schreibfreie Live-Vorschau', async ({ page }) => {
  const { state, root, frame } = await offlineCms(page);
  await expect(root.locator('details.an-choice-group')).toHaveCount(4);
  await expect(root.locator('.an-designer-tabs button')).toHaveCount(5);
  expect(await root.locator('.an-designer-settings input[id^="hcfg-"], .an-designer-settings select[id^="hcfg-"]').count()).toBe(28);

  const colors = root.locator('details.an-choice-group').first();
  await colors.locator('summary').click();
  await expect(colors).not.toHaveAttribute('open', '');
  await colors.locator('summary').click();
  await expect(colors).toHaveAttribute('open', '');

  await root.locator('#hcfg-priColor').evaluate((input) => {
    input.value = '#123456';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await selectTool(root, 1);
  await root.locator('#hcfg-heroOverlay').evaluate((input) => {
    input.value = '75';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await root.locator('#hcfg-heroFontSize').evaluate((input) => {
    input.value = '2.4';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await selectTool(root, 2);
  await root.locator('#hcfg-showTopbar').uncheck();
  await selectTool(root, 3);
  await root.locator('#hcfg-baseFontSize').evaluate((input) => {
    input.value = '18';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await root.locator('#hcfg-borderRadius').evaluate((input) => {
    input.value = '20';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

  await expect.poll(() => frame.evaluate((iframe) => ({
    colors: iframe.contentDocument.getElementById('hp-grad-colors').textContent,
    visibility: iframe.contentDocument.getElementById('hp-visibility-style').textContent,
    fontSize: iframe.contentWindow.getComputedStyle(iframe.contentDocument.documentElement).fontSize,
    hero: (() => {
      const css = iframe.contentDocument.getElementById('hero-overlay-style').textContent;
      return {
        overlay: css.includes('rgba(250,249,246,0.75)'),
        titleFont: css.includes('font-size:2.4rem!important')
      };
    })(),
    radius: iframe.contentDocument.getElementById('hp-grad-colors').textContent
  }))).toMatchObject({
    colors: expect.stringContaining('#123456'),
    visibility: expect.stringContaining('#hp-topbar'),
    fontSize: '18px',
    hero: { overlay: true, titleFont: true },
    radius: expect.stringContaining('--r:20px')
  });
  await selectTool(root, 2);
  await root.locator('#hcfg-showTopbar').check();
  await expect.poll(() => frame.evaluate((iframe) =>
    iframe.contentDocument.getElementById('hp-visibility-style').textContent
  )).not.toContain('#hp-topbar');
  expect(await page.evaluate(() => localStorage.getItem('dl_hp_design_config'))).toBe('preview-sentinel');
  expect(await page.evaluate(() => localStorage.getItem('dl-dark-allowed'))).toBe('theme-sentinel');
  expect(state.writes).toEqual([]);

  await selectTool(root, 4);
  await root.locator('[data-workspace-views]').click();
  await root.locator('select[aria-label="Arbeitsansicht"]').selectOption('split');
  const viewportOptions = [
    ['phone', 375, 667], ['tablet', 768, 1024], ['desktop', 1280, 800], ['portrait', 686, 1095]
  ];
  for (const [key, width, height] of viewportOptions) {
    await root.locator(`[data-home-preview-viewport="${key}"]`).click();
    await expect.poll(() => frame.evaluate((iframe) => ({
      width: iframe.contentWindow.innerWidth,
      height: iframe.contentWindow.innerHeight
    }))).toEqual({ width, height });
    await page.setViewportSize({ width, height });
    const geometry = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: innerWidth }));
    expect(geometry.scroll).toBeLessThanOrEqual(geometry.width);
    await expect(root.locator('.an-designer-settings')).toBeVisible();
  }
  expect(state.writes).toEqual([]);
  expect(state.blockedWrites).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F11-01/TC-R10-01: Standard speichern behält den hp_design_config-Speicherpfad', async ({ page }) => {
  const { state, root } = await offlineCms(page);
  await selectTool(root, 2);
  await root.locator('#hcfg-showTopbar').uncheck();
  await root.getByRole('button', { name: 'Sektionen speichern' }).click();
  await expect.poll(() => state.writes.length).toBe(1);
  expect(state.writes[0].name).toBe('hp_design_config');
  expect(state.writes[0].wert.showTopbar).toBe(false);
  expect(state.writes[0].wert.priColor).toBe('#5ea88a');
  await root.locator('[data-action="saveHPCfg"]').click();
  await expect.poll(() => state.writes.length).toBe(2);
  expect(state.writes[1].name).toBe('hp_design_config');
  expect(state.writes[1].wert.showTopbar).toBe(false);
  expect(state.errors).toEqual([]);
});

test('TC-F7-02: Homepage-Undo gilt vor und nach Speichern, Reset und erneutem Speichern', async ({ page }, testInfo) => {
  const { state, root, frame } = await offlineCms(page);
  const color = root.locator('#hcfg-priColor'), undo = root.getByRole('button', { name: 'Rückgängig', exact: true });
  const redo = root.getByRole('button', { name: 'Wiederholen', exact: true }), status = root.locator('[data-home-history-status]');
  const original = await color.inputValue();
  await expect(undo).toBeDisabled();
  await color.fill('#123456');
  await expect(undo).toBeEnabled();
  await undo.press('Control+z');
  await expect(color).toHaveValue(original);
  await expect(redo).toBeEnabled();
  await redo.click();
  await expect(color).toHaveValue('#123456');
  expect(state.writes).toEqual([]);
  await root.getByRole('button', { name: 'Farben speichern', exact: true }).click();
  await expect.poll(() => state.writes.length).toBe(1);
  await expect(status).toHaveText('Gespeichert');
  await undo.click();
  await expect(color).toHaveValue(original);
  await expect(status).toContainText('noch nicht gespeichert');
  expect(state.config.hp_design_config.priColor).toBe('#123456');
  await expect.poll(() => frame.evaluate((iframe) =>
    iframe.contentDocument.getElementById('hp-grad-colors').textContent
  )).toContain(original);
  await redo.click();
  await expect(color).toHaveValue('#123456');
  await expect(status).toHaveText('Gespeichert');
  await undo.click();
  await color.fill('#654321');
  await expect(redo).toBeDisabled();
  await root.locator('.an-designer-save [data-more-actions]').click();
  await root.locator('[data-action=resetHPCfg]').click();
  await expect.poll(() => state.writes.length).toBe(2);
  await expect(color).toHaveValue('#5ea88a');
  await undo.click();
  await expect(color).toHaveValue('#654321');
  expect(state.writes).toHaveLength(2);
  await root.getByRole('button', { name: 'Farben speichern', exact: true }).click();
  await expect.poll(() => state.writes.length).toBe(3);
  expect(state.writes[2].wert.priColor).toBe('#654321');
  await page.screenshot({ path: testInfo.outputPath('homepage-undo-nach-speichern.png') });
  expect(state.blockedWrites).toEqual([]);
  expect(state.errors).toEqual([]);
});
