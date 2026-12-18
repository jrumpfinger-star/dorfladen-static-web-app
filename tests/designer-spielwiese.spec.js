// @ansichten: alle
const { test, expect } = require('@playwright/test');
const BASE = process.env.TEST_URL || 'http://127.0.0.1:8107';

async function setup(page) {
  const state = { errors: [], api: [], external: [] };
  page.on('pageerror', error => state.errors.push(error.message));
  await page.route('**/api/**', route => {
    state.api.push(route.request().url());
    return route.abort();
  });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (['http:', 'https:'].includes(url.protocol) && url.origin !== new URL(BASE).origin) {
      state.external.push(url.href);
      return route.abort();
    }
    return route.fallback();
  });
  await page.goto(BASE + '/designer-spielwiese.html');
  return state;
}

async function example(page, kind) {
  await page.locator('[data-example="' + kind + '"]').click();
  const frame = page.frameLocator('iframe[src$="example=' + kind + '"]');
  await expect(frame.locator('body')).toHaveAttribute('data-example-ready', kind);
  const root = frame.locator('#an-root');
  await expect(root.locator('.an-action-tool-tabs')).toBeVisible();
  return { frame, root, canvas: kind === 'weekly'
    ? root.locator('.an-weekly-surface canvas')
    : root.locator('#an-stage-canvas') };
}

async function pixels(canvas) {
  return canvas.evaluate(node => window.AngeboteModel.hash(node.toDataURL(), 24));
}

async function selected(root) {
  return root.locator('[data-preview-check]:checked').evaluateAll(nodes => nodes.map(node => node.dataset.previewCheck).sort());
}

function historyButton(root, which) {
  return root.locator('.an-phone-actions [data-phone-history=' + which + '], .an-motiv-bar [data-motiv-history='
    + which + '], .an-compact-actions [data-history=' + which + ']').locator('visible=true').first();
}

async function clickInExample(page, kind, locator) {
  await expect(locator).toBeVisible();
  await expect(locator).toBeEnabled();
  await locator.scrollIntoViewIfNeeded();
  const point = await locator.evaluate(node => {
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: innerWidth, height: innerHeight };
  });
  const frame = await page.locator('iframe[src$="example=' + kind + '"]').boundingBox();
  // Frame-Koordinaten in den äußeren, per CSS verkleinerten Bildschirmraum umrechnen.
  const x = frame.x + point.x * frame.width / point.width, y = frame.y + point.y * frame.height / point.height;
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

async function chooseImage(page, root, kind) {
  if (kind === 'weekly') {
    await clickInExample(page, kind, root.locator('[data-preview-select$=":img"]').first());
  } else {
    const id = await root.locator('#an-stage-canvas').evaluate(node => node._offerElements.find(element => element.type === 'image').id);
    await clickInExample(page, kind, root.locator('[data-select="' + id + '"]'));
  }
  await expect(root.locator('.an-object-inline:not([hidden])')).toHaveAttribute('data-object-group', 'image');
}

async function bounds(page, scale = 1) {
  const result = await page.evaluate(() => {
    const stage = document.querySelector('.playground-stage').getBoundingClientRect();
    const iframe = document.querySelector('iframe[aria-hidden="false"]').getBoundingClientRect();
    return { viewport: innerWidth, document: document.documentElement.scrollWidth,
      stage: { width: stage.width, height: stage.height },
      frame: { width: iframe.width, height: iframe.height, bottom: iframe.bottom,
        scale: Number(getComputedStyle(document.querySelector('iframe[aria-hidden="false"]')).zoom) },
      height: innerHeight,
      controlHeights: [...document.querySelectorAll('.playground-controls button,.playground-controls select')]
        .filter(node => node.getClientRects().length)
        .map(node => node.getBoundingClientRect().height) };
  });
  expect(result.document).toBeLessThanOrEqual(result.viewport);
  expect(Math.abs(result.frame.width - result.stage.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(result.frame.height - result.stage.height)).toBeLessThanOrEqual(1);
  expect(result.frame.bottom).toBeLessThanOrEqual(result.height + 1);
  expect(result.frame.scale).toBe(scale);
  for (const height of result.controlHeights) expect(height).toBeGreaterThanOrEqual(44);
}

for (const kind of ['weekly', 'drinks']) {
  test('TC-F4-01/02/03/05: echte Livebearbeitung und Maßstab (' + kind + ')', { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page);
    const { frame, root, canvas } = await example(page, kind);
    await expect(canvas).toBeVisible();
    const initialData = await frame.locator('body').evaluate(async () => (await window.AngeboteDataverse.load())[0].data);
    expect(initialData.items).toHaveLength(kind === 'weekly' ? 6 : 4);
    if (kind === 'drinks') {
      expect(initialData.items[0]).toMatchObject({ name: 'Mineralwasser', units: 12, volume_ml: 700, deposit_cents: 330 });
    }
    await chooseImage(page, root, kind);
    const slider = root.locator(kind === 'weekly' ? 'input[data-preview-width]' : '[data-element-prop=opacity]');
    await expect(slider).toBeVisible();
    const initialValue = await slider.inputValue();
    const selection = await selected(root);
    expect(selection).toHaveLength(1);
    const originalPixels = await pixels(canvas);
    let visibleMotif = 0;
    const mobile = page.viewportSize().width < 600;
    const scale = page.locator('#playground-scale');
    const reset = page.getByRole('button', { name: 'UI-Größe auf 100 % zurücksetzen' });
    if (mobile) {
      await expect(scale).toBeVisible();
      await expect(scale).toBeEnabled();
      await expect(reset).toBeVisible();
    } else {
      await expect(scale).toBeHidden();
      await expect(scale).toBeDisabled();
      await expect(scale).toHaveValue('1');
      await expect(reset).toBeHidden();
    }
    for (const factor of mobile ? ['1', '0.9', '0.8', '0.7'] : ['1']) {
      const history = {
        undo: await historyButton(root, 'undo').isEnabled(),
        redo: await historyButton(root, 'redo').isEnabled()
      };
      if (mobile) await scale.selectOption(factor);
      await bounds(page, Number(factor));
      await expect(slider).toBeVisible();
      await expect(slider).toHaveValue(initialValue);
      await expect.poll(() => pixels(canvas)).toBe(originalPixels);
      expect(await selected(root)).toEqual(selection);
      expect({
        undo: await historyButton(root, 'undo').isEnabled(),
        redo: await historyButton(root, 'redo').isEnabled()
      }).toEqual(history);
      const motif = await canvas.evaluate(node => {
        const c = node.getBoundingClientRect(), tools = document.querySelector('.an-cms-side.an-split-tools').getBoundingClientRect();
        return { visibleHeight: Math.max(0, Math.min(c.bottom, tools.top, innerHeight) - Math.max(c.top, 0)),
          documentWidth: document.documentElement.scrollWidth, viewport: innerWidth };
      });
      expect(motif.documentWidth).toBeLessThanOrEqual(motif.viewport + 1);
      visibleMotif = Math.max(visibleMotif, motif.visibleHeight);
      await slider.press('ArrowLeft');
      await expect(slider).not.toHaveValue(initialValue);
      const changedValue = await slider.inputValue();
      await expect.poll(() => pixels(canvas)).not.toBe(originalPixels);
      const changedPixels = await pixels(canvas);
      await clickInExample(page, kind, historyButton(root, 'undo'));
      if (kind === 'weekly') await chooseImage(page, root, kind);
      await expect(slider).toHaveValue(initialValue);
      await expect.poll(() => pixels(canvas)).toBe(originalPixels);
      await clickInExample(page, kind, historyButton(root, 'redo'));
      if (kind === 'weekly') await chooseImage(page, root, kind);
      await expect(slider).toHaveValue(changedValue);
      await expect.poll(() => pixels(canvas)).toBe(changedPixels);
      await clickInExample(page, kind, historyButton(root, 'undo'));
      if (kind === 'weekly') await chooseImage(page, root, kind);
      await expect(slider).toHaveValue(initialValue);
      await expect.poll(() => pixels(canvas)).toBe(originalPixels);
    }
    if (page.viewportSize().width === 375) expect(visibleMotif).toBeGreaterThan(100);
    if (mobile) await reset.click();
    await expect(scale).toHaveValue('1');
    const savedData = await frame.locator('body').evaluate(async () => (await window.AngeboteDataverse.load())[0].data);
    expect(savedData).toEqual(initialData);
    expect(state).toEqual({ errors: [], api: [], external: [] });
  });
}

test('TC-F4-01/04: flüchtiges Speichern, getrennte Beispiele und gesperrte Live-Zugriffe', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  const weekly = await example(page, 'weekly');
  await chooseImage(page, weekly.root, 'weekly');
  const slider = weekly.root.locator('input[data-preview-width]');
  const original = await slider.inputValue();
  await slider.press('ArrowLeft');
  const modified = await slider.inputValue();
  await clickInExample(page, 'weekly', weekly.root.locator('[data-phone-save], [data-motiv-save], #an-save').locator('visible=true').first());
  await expect(weekly.frame.locator('body')).toHaveAttribute('data-example-saves', '1');
  await expect(page.getByRole('status')).toContainText('Nur im Beispiel gespeichert');
  const saved = await weekly.frame.locator('body').evaluate(async () => (await window.AngeboteDataverse.load())[0].data);
  expect(Object.values(saved.layout.cms.plakat_article_overrides).some(value => value.imgWidth === Number(modified))).toBe(true);
  const drinks = await example(page, 'drinks');
  const beverage = await drinks.frame.locator('body').evaluate(async () => (await window.AngeboteDataverse.load())[0].data);
  expect(beverage.kind).toBe('drinks');
  expect(beverage.items).toHaveLength(4);
  await example(page, 'weekly');
  await chooseImage(page, weekly.root, 'weekly');
  await expect(slider).toHaveValue(modified);
  const isolation = await weekly.frame.locator('body').evaluate(async () => {
    let fetchBlocked = false;
    try { await fetch('/api/angebote?action=save', { method: 'POST', body: '{}' }); }
    catch (error) { fetchBlocked = /Spielwiese/.test(error.message); }
    let externalBlocked = false;
    try { await fetch('https://example.invalid/'); }
    catch (error) { externalBlocked = /Spielwiese/.test(error.message); }
    const xhrBlocked = await new Promise(resolve => {
      const xhr = new XMLHttpRequest();
      xhr.onload = () => resolve(false);
      xhr.onerror = () => resolve(true);
      xhr.open('POST', '/api/angebote?action=save');
      xhr.send('{}');
    });
    return { fetchBlocked, externalBlocked, xhrBlocked, local: Object.keys(localStorage), session: Object.keys(sessionStorage) };
  });
  expect(isolation).toEqual({ fetchBlocked: true, externalBlocked: true, xhrBlocked: true, local: [], session: [] });
  if (page.viewportSize().width < 600) await page.locator('#playground-scale').selectOption('0.7');
  await page.reload();
  await expect(page.locator('#playground-scale')).toHaveValue('1');
  const fresh = await example(page, 'weekly');
  await chooseImage(page, fresh.root, 'weekly');
  await expect(fresh.root.locator('input[data-preview-width]')).toHaveValue(original);
  expect(state).toEqual({ errors: [], api: [], external: [] });
});

test('TC-F4-05: zusätzliche schmale Layoutsimulation mit unverkleinerter Teststeuerung', { tag: '@ohne-layout' }, async ({ page }) => {
  await page.setViewportSize({ width: 300, height: 534 });
  const state = await setup(page);
  for (const kind of ['weekly', 'drinks']) {
    await example(page, kind);
    for (const factor of ['1', '0.9', '0.8', '0.7']) {
      await page.getByRole('combobox', { name: 'UI-Größe', exact: true }).selectOption(factor);
      await bounds(page, Number(factor));
    }
  }
  await page.getByRole('combobox', { name: 'UI-Größe', exact: true }).focus();
  await page.keyboard.press('Home');
  await expect(page.getByRole('combobox', { name: 'UI-Größe', exact: true })).toHaveValue('1');
  expect(state).toEqual({ errors: [], api: [], external: [] });
});

test('TC-F4-03/05: nur Smartphones, 599/600-Pixel-Grenze ohne Entwurfsverlust', { tag: '@ohne-layout' }, async ({ page }) => {
  await page.setViewportSize({ width: 599, height: 800 });
  const state = await setup(page);
  const scale = page.locator('#playground-scale');
  const reset = page.locator('#playground-reset');
  for (const kind of ['weekly', 'drinks']) {
    const { root, canvas } = await example(page, kind);
    await chooseImage(page, root, kind);
    const slider = root.locator(kind === 'weekly' ? 'input[data-preview-width]' : '[data-element-prop=opacity]');
    const initial = await slider.inputValue();
    const originalPixels = await pixels(canvas);
    await slider.press('ArrowLeft');
    const modified = await slider.inputValue();
    await expect.poll(() => pixels(canvas)).not.toBe(originalPixels);
    const modifiedPixels = await pixels(canvas), selection = await selected(root);
    await scale.selectOption('0.7');
    await bounds(page, 0.7);
    for (const width of [600, 599]) {
      await page.setViewportSize({ width, height: 800 });
      if (width === 600) {
        await expect(scale).toBeHidden();
        await expect(scale).toBeDisabled();
        await expect(reset).toBeHidden();
      } else {
        await expect(scale).toBeVisible();
        await expect(scale).toBeEnabled();
        await expect(reset).toBeVisible();
      }
      await expect(scale).toHaveValue('1');
      await bounds(page);
      await expect(slider).toBeVisible();
      await expect(slider).toHaveValue(modified);
      await expect.poll(() => pixels(canvas)).toBe(modifiedPixels);
      expect(await selected(root)).toEqual(selection);
      await expect(historyButton(root, 'undo')).toBeEnabled();
    }
    await clickInExample(page, kind, historyButton(root, 'undo'));
    if (kind === 'weekly') await chooseImage(page, root, kind);
    await expect(slider).toHaveValue(initial);
    await expect.poll(() => pixels(canvas)).toBe(originalPixels);
  }
  expect(state).toEqual({ errors: [], api: [], external: [] });
});
