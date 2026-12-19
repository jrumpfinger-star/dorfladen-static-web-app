const { test, expect } = require('@playwright/test');
const crypto = require('crypto');

const BASE = process.env.TEST_URL || 'http://127.0.0.1:8817';
const NOW = '2026-11-18';
const PHOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6hywAAAAASUVORK5CYII=', 'base64');
const copy = (value) => structuredClone(value);
const uid = () => crypto.randomBytes(16).toString('hex');
const hash = (value, n) => crypto.createHash('sha256').update(value).digest('hex').slice(0, n);
const ORIGINAL_TEMPLATES = [
  'classic-red', 'minimal-clean', 'dark-modern', 'organic-market', 'bold-poster',
  'modern-magazine', 'modern-mag-fresh', 'modern-mag-bold', 'modern-mag-xl',
];

async function captureNotice(page) {
  await page.evaluate(() => {
    const original = CanvasRenderingContext2D.prototype.fillText;
    window.noticeCalls = new WeakMap();
    window.periodBottom = new WeakMap();
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
      if (String(text).startsWith('Gültig ')) {
        const box = this.measureText(text), matrix = this.getTransform();
        window.periodBottom.set(this.canvas, (y + box.actualBoundingBoxDescent) * matrix.d + matrix.f);
      }
      if (String(text).startsWith('Preise inkl. MwSt.')) {
        const box = this.measureText(text), matrix = this.getTransform();
        const pixel = this.getImageData(0, this.canvas.height - 1, 1, 1).data;
        const color = this.fillStyle.slice(1).match(/../g).map(v => parseInt(v, 16));
        const luminance = rgb => rgb.slice(0, 3).map(v => {
          v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
        }).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
        const bg = luminance(Array.from(pixel)), ink = luminance(color);
        const calls = window.noticeCalls.get(this.canvas) || [];
        calls.push({ text, fontSize: Number(this.font.match(/([\d.]+)px/)[1]), alpha: this.globalAlpha,
          left: (x - box.width / 2) * matrix.a, right: (x + box.width / 2) * matrix.a,
          top: (y - box.actualBoundingBoxAscent) * matrix.d,
          bottom: (y + box.actualBoundingBoxDescent) * matrix.d,
          contrast: (Math.max(bg, ink) + .05) / (Math.min(bg, ink) + .05) });
        window.noticeCalls.set(this.canvas, calls);
      }
      return original.call(this, text, x, y, ...rest);
    };
  });
}

function checkNotices(rows) {
  for (const row of rows) {
    expect(row.calls, row.name).toHaveLength(1);
    const call = row.calls[0];
    expect(call.text, row.name).toBe('Preise inkl. MwSt., zzgl. angegebenem Pfand. Nur solange der Vorrat reicht.');
    expect(call.fontSize, row.name).toBeGreaterThanOrEqual(9);
    expect(call.alpha, row.name).toBe(1);
    expect(call.left, row.name).toBeGreaterThanOrEqual(0);
    expect(call.right, row.name).toBeLessThanOrEqual(row.width);
    expect(call.top, row.name).toBeGreaterThanOrEqual(0);
    expect(call.bottom, row.name).toBeLessThanOrEqual(row.height);
    expect(call.contrast, row.name).toBeGreaterThanOrEqual(4.5);
    if (row.periodBottom !== undefined) expect(row.periodBottom, row.name + ': date does not overlap notice').toBeLessThanOrEqual(call.top);
  }
}

test('TC-F84-01: Druckhinweise bleiben in allen nativen Vorlagen und Altlayouts erhalten', async ({ page }) => {
  await setup(page);
  await captureNotice(page);
  const rows = await page.evaluate(async () => {
    const M = window.AngeboteModel, rows = [];
    for (const kind of ['drinks', 'weekly']) for (const [template] of M.templateOptions) {
      const data = M.blank(kind); data.layout.template = template;
      const item = Object.assign(M.item(), { name: 'Testartikel', price_cents: 249,
        units: 6, volume_ml: 500, deposit_free: true });
      data.items = [item]; M.applyTemplate(data);
      const footer = data.layout.pages[0].elements.find(e => e.type === 'footer');
      footer.hidden = true; footer.y = 9000;
      data.layout.mode = 'free';
      for (const target of ['sheet', 'card', 'single', 'scale']) {
        if (target !== 'sheet') data.layout.targets[target][0].elements.push(M.el('footer', 0, 9000, 200, 20));
        const { canvas } = target === 'sheet' ? await M.render(data, 0, .3)
          : await M.renderTarget(data, target, item.id, .3);
        rows.push({ name: kind + '/' + template + '/' + target, width: canvas.width,
          height: canvas.height, calls: window.noticeCalls.get(canvas) || [], periodBottom: window.periodBottom.get(canvas) });
      }
    }
    return rows;
  });
  checkNotices(rows);
});

test('TC-F84-02: CMS-Originale und beschnittene Angebotskarten enthalten beide Druckhinweise', async ({ page }) => {
  await setup(page);
  await captureNotice(page);
  const rows = await page.evaluate(async templates => {
    const M = window.AngeboteModel, R = window.WochenangeboteRenderer, rows = [];
    const data = M.blank('weekly');
    data.items = [Object.assign(M.item(), { name: 'Testartikel', price_cents: 249 })];
    await M.adoptWeekly(data);
    for (const template of templates) {
      const cfg = data.layout.cms.config;
      cfg.plakatTemplate = template; cfg.flyerTemplate = template;
      cfg.plakat_showTexture = false; cfg.flyer_showTexture = false;
      const renderer = R.create({ cfgGet: () => cfg, logo: '/Logo-sm-64.png',
        flyerArtOverrideGet: () => null, plakatArtOverrideGet: () => null });
      const item = { produkt: 'Testartikel', preis: 2.49 }, action = { items: [item] };
      const canvases = [
        await renderer.generateEinzelflyer(item, action, cfg, { scale: .3 }),
        await new Promise(resolve => renderer.drawAngebotPlakat(action, [item], [null], resolve, cfg, { scale: .3, returnCanvas: true })),
        (await M.renderTarget(data, 'card', data.items[0].id, .3)).canvas
      ];
      canvases.forEach((canvas, index) => rows.push({ name: template + '/' + index,
        width: canvas.width, height: canvas.height, calls: window.noticeCalls.get(canvas) || [] }));
    }
    return rows;
  }, ORIGINAL_TEMPLATES);
  checkNotices(rows);
});

test('TC-F84-03: Pflichttext passt mit lesbarem Kontrast in das skalierte PNG', async ({ page }) => {
  await setup(page);
  await captureNotice(page);
  const result = await page.evaluate(async () => {
    const rows = [];
    let pngEqual = false;
    for (const [width, height, background, color, scale] of [
      [420, 480, '#ffffff', '#ffffff', 1], [800, 280, '#000000', '#000000', 2],
      [794, 1123, '#00ff88', '#00ff88', 1]
    ]) {
      const canvas = document.createElement('canvas');
      canvas.width = width * scale; canvas.height = height * scale;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ff0000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.rotate(.4); ctx.globalAlpha = .02;
      ctx.globalCompositeOperation = 'destination-out';
      window.WochenangeboteRenderer.drawOfferNotice(ctx, width, height, { background, color });
      rows.push({ name: width + '/' + scale, width: canvas.width, height: canvas.height,
        calls: window.noticeCalls.get(canvas) || [] });
      if (height === 280) {
        const image = new Image();
        await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = canvas.toDataURL('image/png'); });
        const decoded = document.createElement('canvas'); decoded.width = image.width; decoded.height = image.height;
        const copy = decoded.getContext('2d'); copy.drawImage(image, 0, 0);
        const y = canvas.height - 28;
        const before = ctx.getImageData(0, y, canvas.width, 28).data;
        const after = copy.getImageData(0, y, canvas.width, 28).data;
        pngEqual = before.every((v, i) => v === after[i]);
      }
    }
    return { rows, pngEqual };
  });
  checkNotices(result.rows);
  expect(result.pngEqual).toBe(true);
});

const rectsOverlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('TC-F84-04: Seitennummern erscheinen nur in mehrseitigen Ausgaben', async ({ page }) => {
  await setup(page);
  await captureNotice(page);
  const rows = await page.evaluate(async () => {
    const M = window.AngeboteModel, rows = [], calls = new WeakMap();
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (String(text).startsWith('Seite ')) {
        const texts = calls.get(this.canvas) || [];
        texts.push(text); calls.set(this.canvas, texts);
      }
      return original.call(this, text, ...args);
    };
    const data = M.blank('drinks');
    data.items = [Object.assign(M.item(), { name: 'Testartikel', price_cents: 249,
      units: 6, volume_ml: 500, deposit_free: true })];
    M.applyTemplate(data);
    async function capture(target, index) {
      const { canvas } = target === 'sheet' ? await M.render(data, index, .3)
        : await M.renderTarget(data, target, data.items[0].id, .3);
      rows.push({ name: target + '/' + data.layout.pages.length + '/' + index,
        width: canvas.width, height: canvas.height, calls: window.noticeCalls.get(canvas) || [],
        numbers: calls.get(canvas) || [] });
    }
    await capture('sheet', 0);
    data.layout.mode = 'free';
    data.layout.pages.push(structuredClone(data.layout.pages[0]));
    await capture('sheet', 0); await capture('sheet', 1);
    await capture('single', 0);
    return rows;
  });
  checkNotices(rows);
  expect(rows.map(row => row.numbers)).toEqual([[], ['Seite 1 / 2'], ['Seite 2 / 2'], []]);
});

test('TC-F87-01/04: neue und gespeicherte Vierer folgen Bild und sichtbarem Text', async ({ page }) => {
  await setup(page);
  const result = await page.evaluate(async () => {
    const M = window.AngeboteModel, rows = [];
    const original = CanvasRenderingContext2D.prototype.fillText;
    let calls = [];
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
      const m = this.getTransform(), bounds = this.measureText(text);
      calls.push({ text: String(text), x: x * m.a + m.e, y: y * m.d + m.f,
        top: (y - bounds.actualBoundingBoxAscent) * m.d + m.f,
        bottom: (y + bounds.actualBoundingBoxDescent) * m.d + m.f });
      return original.call(this, text, x, y, ...rest);
    };
    try {
      for (const template of ['land', 'classic']) for (const description of ['', 'Regional genießen']) {
        for (const legacy of [false, true]) {
          const data = M.blank('drinks'); data.layout.template = template;
          data.title = 'Getränkeangebote KW 51/52';
          data.items = Array.from({ length: 5 }, () => Object.assign(M.item(), {
            name: 'AUGUSTINER HELL 20X0,5l', description, units: 20, volume_ml: 500,
            packaging: 'Mehrweg', price_cents: 1699, old_price_cents: 2099, deposit_cents: 310 }));
          M.applyTemplate(data);
          const items = JSON.stringify(data.items), targets = JSON.stringify(data.layout.targets);
          if (legacy) {
            delete data.layout.decoration.tile_separation;
            data.layout.pages.forEach(p => {
              p.elements = p.elements.filter(e => !(e.type === 'shape' && e.item_id && e.h === 6));
              data.items.forEach(item => {
                const card = p.elements.find(e => e.item_id === item.id && e.type === 'shape');
                if (!card) return;
                const old = { name: [148, 18, 185, 100], image: [14, 14, 122, 160],
                  pack: [148, 130, 185, 55], description: [16, 200, 317, 50],
                  price: [24, 260, 205, 70], old_price: [236, 269, 96, 42],
                  deposit: [18, 354, 313, 24], base: [18, 380, 313, 24] };
                p.elements.forEach(e => { if (e.item_id === item.id && old[e.type]) {
                  const [x, y, w, h] = old[e.type]; Object.assign(e, { x: card.x + x, y: card.y + y, w, h });
                } });
              });
            });
          }
          // Public output must also repair old sheets without an editor load.
          calls = [];
          const { canvas } = await M.render(data, 0, 1);
          const cards = data.layout.pages[0].elements.filter(e => e.item_id && e.type === 'shape' && e.w === 349);
          const gaps = cards.map(card => {
            const own = calls.filter(c => c.x >= card.x && c.x < card.x + card.w && c.y >= card.y && c.y < card.y + card.h);
            const visible = own.filter(c => c.text && !c.text.includes('€') && !c.text.endsWith('%') && c.text !== 'Produktbild');
            const price = own.find(c => c.text === '16,99 €');
            const image = data.layout.pages[0].elements.find(e => e.item_id === card.item_id && e.type === 'image');
            return price.top - Math.max(image.y + image.h, ...visible.map(c => c.bottom));
          });
          const pixels = canvas.getContext('2d');
          const priceBands = cards.map(card => {
            const own = data.layout.pages[0].elements.filter(e => e.item_id === card.item_id);
            const image = own.find(e => e.type === 'image'), price = own.find(e => e.type === 'price');
            const at = (x, y) => [...pixels.getImageData(Math.floor(x), Math.floor(y), 1, 1).data].slice(0, 3);
            return { imageWidth: image.w, imageHeight: image.h,
              band: at(card.x + card.w - 30, price.y - 2), card: at(card.x + card.w - 30, card.y + card.h - 30) };
          });
          const positions = JSON.stringify(data.layout.pages);
          M.ensureTargets(data);
          rows.push({ template, description, legacy, gaps, priceBands, separated: data.layout.decoration.tile_separation,
            bars: cards.map(c => data.layout.pages[0].elements.some(e => e.item_id === c.item_id && e.type === 'shape' && e.h === 6)),
            stable: positions === JSON.stringify(data.layout.pages), itemsKept: items === JSON.stringify(data.items),
            targetsKept: targets === JSON.stringify(data.layout.targets), width: canvas.width, height: canvas.height,
            pages: data.layout.pages.length });
          if (template === 'land' && !description && legacy) {
            canvas.id = 'verified-drink-sheet'; document.body.replaceChildren(canvas);
          }
        }
      }
    } finally { CanvasRenderingContext2D.prototype.fillText = original; }
    return rows;
  });
  for (const row of result) {
    expect(row.separated, JSON.stringify(row)).toBe(true);
    expect(row.bars).toEqual([true, true, true, true]);
    expect(row.stable).toBe(true); expect(row.itemsKept).toBe(true); expect(row.targetsKept).toBe(true);
    expect(row).toMatchObject({ width: 794, height: 1123, pages: 2 });
    for (const gap of row.gaps) { expect(gap).toBeGreaterThanOrEqual(0); expect(gap, JSON.stringify(row)).toBeLessThanOrEqual(40); }
    for (const band of row.priceBands) {
      expect(band.imageWidth).toBeGreaterThanOrEqual(150); expect(band.imageHeight).toBeGreaterThanOrEqual(160);
      expect(band.band).not.toEqual(band.card);
    }
  }
  await page.locator('#verified-drink-sheet').screenshot({ path: test.info().outputPath('getraenke-vierer.png') });
});

test('TC-F87-05: freie Anordnung und explizite Abgrenzung bleiben erhalten', async ({ page }) => {
  await setup(page);
  const result = await page.evaluate(async () => {
    const M = window.AngeboteModel, rows = [];
    for (const free of [true, false]) {
      const data = M.blank('drinks'); data.items = [Object.assign(M.item(), { name: 'Individuell', price_cents: 249 })];
      if (!free) data.layout.decoration = { tile_separation: false };
      M.applyTemplate(data);
      if (free) { data.layout.mode = 'free'; delete data.layout.decoration.tile_separation; data.layout.pages[0].elements[0].x = 123; }
      const before = JSON.stringify(data);
      M.ensureTargets(data); await M.render(data, 0, 1);
      rows.push(before === JSON.stringify(data));
    }
    return rows;
  });
  expect(result).toEqual([true, true]);
});

test('TC-F87-01: vier Getränkekacheln nutzen die Viertelseite ohne Lücke zwischen Text und Preis', async ({ page }) => {
  await setup(page);
  const tiles = await page.evaluate(() => {
    const M = window.AngeboteModel, data = M.blank('drinks');
    data.layout.template = 'land'; data.layout.density = 4;
    data.items = [0, 1, 2, 3].map(n => Object.assign(M.item(), { name: n === 1 ? 'Augustiner Edelstoff Export Dunkel 20x0,5l' : 'Getränk ' + n, description: 'Regional',
      price_cents: 1699, old_price_cents: 2099, units: 20, volume_ml: 500, packaging: 'Mehrweg', deposit_cents: 310 }));
    M.applyTemplate(data);
    const elements = data.layout.pages[0].elements;
    return data.items.map(item => {
      const own = elements.filter(e => e.item_id === item.id), rect = ({ x, y, w, h }) => ({ x, y, w, h });
      const byType = {};
      own.filter(e => e.type !== 'shape' && e.type !== 'discount').forEach(e => { byType[e.type] = rect(e); });
      return { card: rect(own.find(e => e.type === 'shape')), parts: byType,
        bars: own.filter(e => e.type === 'shape' && e.h === 6).length };
    });
  });
  expect(tiles).toHaveLength(4);
  for (const [a, b] of [[0, 1], [2, 3]]) {
    for (const part of ['image', 'price', 'old_price', 'deposit', 'base']) {
      const first = tiles[a].parts[part], second = tiles[b].parts[part];
      expect(first.y - tiles[a].card.y, part + ' gleich hoch in der Reihe').toBeCloseTo(second.y - tiles[b].card.y, 5);
      expect(first.h, part + ' gleich groß in der Reihe').toBeCloseTo(second.h, 5);
    }
  }
  for (const tile of tiles) {
    expect(tile.bars).toBe(1);
    const { name, pack, description, price, image } = tile.parts;
    const lastContent = Math.max(...[name, pack, description, image].map(box => box.y + box.h));
    expect(price.y - lastContent, 'Preis folgt Bild und Beschreibung').toBeLessThanOrEqual(40);
    expect(image.w).toBeGreaterThanOrEqual(150); expect(image.h).toBeGreaterThanOrEqual(160);
    const parts = Object.entries(tile.parts);
    expect(parts.map(([type]) => type).sort()).toEqual(['base', 'deposit', 'description', 'image', 'name', 'old_price', 'pack', 'price']);
    for (const [type, box] of parts) {
      expect(box.x, type).toBeGreaterThanOrEqual(tile.card.x);
      expect(box.y, type).toBeGreaterThanOrEqual(tile.card.y);
      expect(box.x + box.w, type).toBeLessThanOrEqual(tile.card.x + tile.card.w);
      expect(box.y + box.h, type).toBeLessThanOrEqual(tile.card.y + tile.card.h);
    }
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      expect(rectsOverlap(parts[i][1], parts[j][1]), parts[i][0] + ' überlappt ' + parts[j][0]).toBe(false);
    }
  }
});

test('TC-F87-06: fehlendes Artikelbild blockiert die Vorschau nicht und zeigt einen Platzhalter', async ({ page }) => {
  await setup(page);
  await page.route('**/api/werbebilder*', route => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  const result = await page.evaluate(async () => {
    const M = window.AngeboteModel, data = M.blank('drinks');
    data.layout.template = 'land'; data.layout.density = 4;
    data.items = [0, 1].map(n => Object.assign(M.item(), { name: 'Getränk ' + n, price_cents: 1699, units: 20, volume_ml: 500,
      packaging: 'Mehrweg', deposit_cents: 310, image_id: 'cms:fehlt-' + n }));
    M.applyTemplate(data); M.ensureTargets(data);
    const { canvas } = await M.render(data, 0, .3);
    return { width: canvas.width };
  });
  expect(result.width).toBeGreaterThan(100);
});

test('TC-F87-02/03: Kachelabgrenzung nur im Sammelflyer, A4-Seite bleibt vier Kacheln groß', async ({ page }) => {
  await setup(page);
  const result = await page.evaluate(async () => {
    const M = window.AngeboteModel;
    function build(separation) {
      const data = M.blank('drinks'); data.layout.template = 'land'; data.layout.density = 4;
      data.items = Array.from({ length: 5 }, (_, n) => Object.assign(M.item(), { name: 'Getränk ' + n, price_cents: 1699,
        units: 20, volume_ml: 500, packaging: 'Mehrweg', deposit_cents: 310 }));
      data.layout.decoration = { tile_separation: separation };
      M.applyTemplate(data); return data;
    }
    const shade = (canvas, x, y) => { const p = canvas.getContext('2d').getImageData(x, y, 1, 1).data; return p[0] + p[1] + p[2]; };
    const out = {};
    for (const separation of [true, false]) {
      const data = build(separation), { canvas } = await M.render(data, 0, 1);
      const card = data.layout.pages[0].elements.find(e => e.type === 'shape' && e.item_id === data.items[0].id);
      out['sheet' + separation] = { below: shade(canvas, card.x + 175, card.y + card.h + 4), far: shade(canvas, 20, card.y + card.h + 4),
        width: canvas.width, height: canvas.height, pages: data.layout.pages.length };
      const single = await M.renderTarget(data, 'single', data.items[0].id, 1);
      const singleCard = data.layout.targets.single[0].elements.find(e => e.type === 'shape' && e.item_id === data.items[0].id);
      out['single' + separation] = { beside: shade(single.canvas, singleCard.x + singleCard.w + 4, singleCard.y + 500),
        far: shade(single.canvas, 10, singleCard.y + 500) };
    }
    return out;
  });
  expect(result.sheettrue.far - result.sheettrue.below, 'Schatten unter der Kachel').toBeGreaterThan(12);
  expect(result.sheetfalse.far - result.sheetfalse.below, 'ohne Abgrenzung kein Schatten').toBeLessThan(4);
  expect(result.singletrue.beside).toBe(result.singletrue.far);
  expect(result.sheettrue).toMatchObject({ width: 794, height: 1123, pages: 2 });
  expect(Math.abs(result.sheettrue.width / result.sheettrue.height - 210 / 297)).toBeLessThan(.005);
});

function jpegSize(buf) {
  for (let i = 2; i < buf.length;) {
    if (buf[i] !== 255) { i++; continue; }
    const marker = buf[i + 1];
    if (marker >= 192 && marker <= 207 && ![196, 200, 204].includes(marker)) {
      return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
    }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  throw new Error('Kein JPEG');
}

async function setup(page, options = {}) {
  const layout = { mode: 'template', template: 'land', density: 4, color: '#bb421e', background: '#fffdf6',
    font: 'Arial', title_color: '#234c38', text_color: '#24362d', card_background: '#ffffff',
    price_background: '#ffffff', price_shape: 'rect', name_size: 24, price_size: 58,
    details_size: 17, image_rotation: 0, image_scale: 100, pages: [] };
  const state = {
    config: { namespace: 'preview-test', scale_scope: hash('preview-test', 6), scale_enabled: !!options.send },
    catalog: [{ artikelnummer: 'ART2001', strichcode: '4001234567890', bezeichnung: 'Unser Testgetränk',
      menge: '20x0,50 l', vk: 14.99, angebot_statt: 14.99, uvp: null }],
    missingImageKeys: new Set(), failImageLookup: false,
    cmsDesign: { design_config: { flyer_decoTitleColor: '#0066aa', flyer_decoBgColor: '#fff9ed', priceFontFlyer: 62 } },
    actions: new Map(), published: new Map(), images: new Map(), log: [], errors: [], failSave: false, failRead: false,
    design: { version: 0, weekly: copy(layout), drinks: copy(layout) }, scale: { dauer: [], vollbild: [] },
    bridge: { bekannt: true, online: false, ok: true, vor_s: 200, initialisiert: true, ist: [] },
  };
  if (options.loggedOut) state.loginReply = new Promise((resolve) => { state.finishLogin = resolve; });
  await page.clock.install({ time: new Date(NOW + 'T12:00:00Z') });
  await page.addInitScript((loggedOut) => {
    if (window !== window.top) return;
    if (!loggedOut) localStorage.setItem('cms_auth_token', 'test-auth');
    localStorage.setItem('dl_cookies', '1');
    window.print = () => { window.__printCalled = (window.__printCalled || 0) + 1; };
  }, !!options.loggedOut);
  page.on('pageerror', (error) => state.errors.push(error.message));
  await page.context().route('**/*', (route) => {
    if (new URL(route.request().url()).origin !== new URL(BASE).origin) return route.abort();
    return route.fallback();
  });
  await page.context().route('**/api/**', async (route) => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname, method = req.method();
    const entry = { path, method, params: Object.fromEntries(url.searchParams), token: req.headers()['x-cms-auth'] };
    state.log.push(entry);
    const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    const fail = (status, error) => json({ success: false, error }, status);
    if (path === '/api/cms-config') return state.failCmsDesign ? fail(503, 'Vorlagen nicht verfügbar')
      : json({ success: true, data: { feature_flags: { kiosk_getraenke: true, kiosk_werbebilder: true }, ...state.cmsDesign } });
    if (path === '/api/cms-auth') {
      if (method === 'GET') return entry.token === 'test-auth'
        ? json({ authenticated: true }) : json({ authenticated: false }, 401);
      if (state.loginReply) await state.loginReply;
      if (req.postDataJSON().password !== 'test-cms-password') return fail(401, 'invalid password');
      return state.failLogin ? fail(503, 'Die CMS-Anmeldung ist gerade nicht erreichbar.') : json({ success: true, token: 'test-auth' });
    }
    if (path === '/api/angebote') return state.failOffers ? fail(503, 'Angebote nicht erreichbar') : json({ success: true, data: state.emptyOffers ? [] : [{
      dl_angeboteid: 'legacy-one', dl_produkt: 'Bisheriges Wochenangebot', dl_preis: 2.49, dl_statt_preis: 2.99,
      dl_aktion_id: 'legacy-action', dl_gueltig_von: '2026-11-15', dl_gueltig_bis: '2026-11-21',
      dl_artikelnummer: options.legacyArticleNumber || '',
    }, ...(state.previewOffers || [])] });
    if (path === '/api/preisliste') return json({ groups: { Getränke: state.catalog } });
    if (path === '/api/werbebilder' && method === 'GET' && options.legacyArticleNumber) {
      return json([{ dl_artikelnummer: options.legacyArticleNumber,
        dl_bild_base64: 'data:image/png;base64,' + (state.previewImage || PHOTO).toString('base64') }]);
    }
    if (path === '/api/werbebilder' && method === 'POST') {
      if (!req.postDataJSON().articles) {
        entry.body = req.postDataJSON();
        expect(entry.token).toBe('test-auth');
        return state.failMasterUpload ? fail(503, 'Das Produktbild konnte nicht gespeichert werden.')
          : json({ success: true, id: uid() });
      }
      entry.read_only_lookup = true;
      const { articles } = req.postDataJSON();
      entry.articles = articles;
      if (state.failImageLookup) return fail(503, 'Die Bildsuche ist gerade nicht erreichbar.');
      return json(articles.filter((a) => a.artikelnummer && !state.missingImageKeys.has(a.artikelnummer)).flatMap((article) => [{ dl_artikelnummer: article.artikelnummer, dl_bild_base64: '' }, { dl_artikelnummer: article.artikelnummer,
        dl_bild_base64: 'data:image/png;base64,' + (state.previewImage || PHOTO).toString('base64') }]));
    }
    if (path === '/api/getraenke-artikel') return fail(410, 'Der Bestellkatalog ist für Angebotsflyer nicht vorgesehen.');
    if (path === '/api/angebote-flyer' && url.searchParams.get('view') === 'homepage') return state.failRead || state.failHomepage
      ? fail(503, 'Die Gestaltung ist gerade nicht erreichbar.') : json({ success: true, homepage: state.design.homepage || {} });
    if (path === '/api/angebote-flyer') return state.failRead ? fail(503, 'Die Angebote sind gerade nicht erreichbar.')
      : json({ success: true, actions: [...state.published.values()].filter((a) => a.data.valid_from <= NOW && a.data.valid_to >= NOW) });
    if (path.startsWith('/api/angebote-bilder')) {
      if (method === 'POST') {
        expect(entry.token).toBe('test-auth');
        const id = uid(); state.images.set(id, req.postDataBuffer()); entry.image_id = id;
        return json({ success: true, image_id: id }, 201);
      }
      const id = path.split('/').pop();
      if (options.privateImages && entry.token !== 'test-auth') return fail(401, 'Bitte zuerst anmelden.');
      return state.images.has(id) ? route.fulfill({ contentType: 'image/png', body: state.images.get(id) }) : fail(404, 'Bild nicht verfügbar');
    }
    if (path.startsWith('/api/angebote-verwaltung')) {
      if (options.loggedOut && entry.token !== 'test-auth') return fail(401, 'Bitte zuerst anmelden.');
      expect(entry.token).toBe('test-auth');
      if (method === 'GET' && state.failRead) return fail(503, 'Die Angebote sind gerade nicht erreichbar.');
      if (url.searchParams.get('view') === 'design') {
        if (method === 'GET') return json({ success: true, design: state.design, config: state.config });
        const body = req.postDataJSON(); entry.body = body;
        if (body.version !== state.design.version) return fail(409, 'Die Designstandards wurden inzwischen geändert. Bitte neu laden.');
        state.design = { ...copy(body.data), version: body.version + 1 };
        return json({ success: true, design: state.design });
      }
      const id = path.split('/')[3], action = id && state.actions.get(id);
      if (method === 'GET') return json({ success: true, ...(id ? { action } : { actions: [...state.actions.values()] }), config: state.config });
      const body = req.postDataJSON(); entry.body = body;
      if (state.failSave) return fail(409, 'Das Angebot wurde inzwischen geändert. Bitte neu öffnen, bevor du es erneut speicherst.');
      if (url.searchParams.get('action') === 'delete') {
        if (body.version !== action.version) return fail(409, 'Das Angebot wurde inzwischen geändert. Bitte neu öffnen.');
        state.actions.delete(id); state.published.delete(id);
        return json({ success: true });
      }
      let head;
      if (!id) {
        head = { id: uid(), draft: copy(body.data), version: 1, published_revision: null, published_summary: null };
      } else if (url.searchParams.get('action') === 'duplicate') {
        head = { id: uid(), draft: { ...copy(action.draft), title: action.draft.title + ' (Kopie)' },
          version: 1, published_revision: null, published_summary: null };
      } else {
        if (action.version !== body.version) return fail(409, 'Das Angebot wurde inzwischen geändert. Bitte neu öffnen.');
        head = copy(action); head.version++;
        if (url.searchParams.get('action') === 'publish') {
          head.published_revision = uid(); head.published_summary = copy(head.draft);
          state.published.set(id, { id, revision: head.published_revision, data: copy(head.draft) });
        } else head.draft = copy(body.data);
      }
      state.actions.set(head.id, copy(head));
      return json({ success: true, action: head, config: state.config });
    }
    if (path === '/api/waage-werbebilder') {
      const art = entry.params.art, name = entry.params.name;
      if (method === 'GET' && name) return route.fulfill({ contentType: 'image/png', body: PHOTO });
      if (method === 'GET') return json({ success: true, bilder: state.scale[art], bruecke: state.bridge });
      if (method === 'POST') {
        entry.dimensions = jpegSize(req.postDataBuffer());
        const etag = uid(); state.scale[art].push({ name, etag, status: 'wartet', groesse: req.postDataBuffer().length });
        return json({ success: true, name, etag });
      }
      if (method === 'DELETE') {
        state.scale[art] = state.scale[art].filter((b) => b.name !== name);
        return json({ success: true });
      }
    }
    return json({ success: true, data: [], value: [], groups: [], artikel: [], gruppen: [], bestellungen: [], kunden: [], tage: [] });
  });
  if (!options.loggedOut) {
    await page.goto(BASE + '/angebote.html?bestand=1');
    await expect(page.getByRole('button', { name: '+ Getränkeaktion anlegen' })).toBeVisible();
  }
  return state;
}

async function seed(page, state, { kind = 'drinks', count = 1, publish = false, title = 'Unsere Getränkeangebote', origin = false } = {}) {
  const data = await page.evaluate(({ kind, count, title, origin }) => {
    const M = window.AngeboteModel, data = M.blank(kind);
    data.title = title; data.valid_from = '2026-11-16'; data.valid_to = '2026-11-25';
    for (let n = 0; n < count; n++) {
      const item = M.item();
      Object.assign(item, { name: n ? 'Weiteres Getränk ' + (n + 1) : 'Ein langer, gut lesbarer Getränkename aus unserer Region',
        article_number: 'KA40015-' + n, description: 'Regional genießen', units: 20, volume_ml: 500,
        packaging: 'Mehrweg', price_cents: 1249, old_price_cents: 1499, deposit_cents: 310 });
      data.items.push(item);
    }
    M.applyTemplate(data); if (origin) M.rememberDesign(data); return data;
  }, { kind, count, title, origin });
  const head = { id: uid(), version: 1, draft: data, published_revision: publish ? uid() : null, published_summary: publish ? copy(data) : null };
  state.actions.set(head.id, head);
  if (publish) state.published.set(head.id, { id: head.id, revision: head.published_revision, data: copy(data) });
  return head;
}

async function editSeed(page, state, options) {
  const head = await seed(page, state, options);
  await page.reload();
  await page.locator('[data-open="' + head.id + '"]').click();
  await expect(page.locator('#an-save')).toBeEnabled();
  return head;
}

async function saveDraft(page) {
  await page.locator('#an-save:visible,[data-motiv-save]:visible').first().click();
  await expect(page.locator('#an-root')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('#an-state')).toContainText('Entwurf gespeichert');
}

/* Im Ausgabe-Modus steckt die Freigabe hinter „Mehr" in der
   Vorschauleiste (die alte Seitenleiste ist dort ausgeblendet). */
async function outputAction(page, selector) {
  const more = page.locator('.an-output-bar details.an-output-more');
  await more.evaluate((node) => { node.open = true; });
  await more.locator(selector).click();
}

async function customerView(page) {
  await page.goto(BASE + '/index.html');
  const mobile = page.viewportSize().width <= 768;
  if (mobile) await page.locator('.mob-action[onclick*="offers"]').click();
  const grid = page.locator(mobile ? '#mob-ang-grid' : '#ang-grid');
  return { grid, shell: grid.locator('..') };
}

async function cms(page, tab = 'cfg&flyer=drinks') {
  await page.goto(BASE + '/cms.html?tab=' + tab);
  await page.evaluate(() => sessionStorage.setItem('cms_auth_ok', JSON.parse(document.getElementById('cms-pw-hash').textContent)));
  await page.reload();
}

async function designTab(page, id) {
  const trigger = page.locator('.an-design-location-btn');
  if (await trigger.isVisible()) {
    await trigger.click();
    const popup = page.locator('.an-design-locations').locator('visible=true').first();
    const items = popup.locator('.an-loc-item[data-value="' + id + '"], [data-value$="/' + id + '"], [data-value^="' + id + '/"]');
    await items.first().click();
  } else await page.locator('[data-id="' + id + '"]').click();
}

async function designerTool(root, index) {
  const accordion = root.locator(`details[data-designer-group="${index === 'tools' ? 5 : index}"]`);
  if (await accordion.count()) {
    if (!await accordion.evaluate((node) => node.open)) await accordion.locator(':scope>summary').click();
    return;
  }
  /* Vier kompakte Reiter: die alten Werkzeuge-Indizes landen auf Look/Elemente/Vorlagen. */
  const select = root.locator('.an-designer-tool-select,select[aria-label=Gestaltungswerkzeuge]').first();
  const values = await select.locator('option').evaluateAll(options => options.map(option => option.value));
  expect(values.length).toBeGreaterThan(0);
  const objectNavigation = values.includes('look');
  const numeric = index === 'tools' ? 5 : index;
  const requested = objectNavigation
    ? ['look', 'look', 'elements', 'elements', 'presets', 'elements'][numeric]
    : String(numeric);
  const key = values.includes(requested) ? requested : values[Math.min(Number(numeric), values.length - 1)];
  const caption = await select.locator('option').nth(values.indexOf(key)).textContent();
  // Auf schmalen Viewports erscheint das Werkzeuge-Select erst mit dem Layout (ResizeObserver);
  // bis dahin ist auch der Reiter-Button versteckt. Auf eines von beiden warten.
  await expect(select.or(root.getByRole('tab', { name: caption, exact: true })).locator('visible=true').first()).toBeVisible({ timeout: 15000 });
  if (await select.isVisible()) await select.selectOption(key);
  else await root.getByRole('tab', { name: caption, exact: true }).click();
}

async function inlinePrice(root) {
  /* Vier Reiter: das Preisschild öffnet sich über „Preis einstellen“ in der Elementliste. */
  const frame = root.locator('.an-object-inline[data-priced]');
  if (await frame.count() && await frame.isVisible()) return frame;
  await selectPriceProperties(root);
  await expect(frame).toBeVisible();
  const panel = frame.locator('.an-price-panel');
  for (const group of ['old', 'pos']) await panel.locator('[data-price-settings=' + group + ']').evaluate(node => { node.open = true; });
  return frame;
}

async function selectPriceProperties(root) {
  const list = root.locator('.an-preview-selection').first();
  await list.evaluate(node => { node.open = true; });
  const checkbox = list.getByRole('checkbox', { name: /(?:^| )Preis(?: · 1)?$/ }).first();
  await checkbox.check();
  const id = await checkbox.getAttribute('data-preview-check');
  const ids = await list.locator('input:checked').evaluateAll(inputs => inputs.map(input => input.dataset.previewCheck));
  for (const other of ids.filter(other => other !== id)) await list.locator('[data-preview-check="' + other + '"]').uncheck();
  await list.locator('[data-preview-properties-for]').click();
}

async function workspaceView(root, mode) {
  const select = root.locator('[aria-label=Arbeitsansicht]');
  /* Der Designer wird erst mit dem Layout messbar; ohne Größe läuft die
     Ansichtswahl ins Leere (versteckter Knopf, Select in der falschen Leiste). */
  await expect.poll(() => root.evaluate((node) => node.clientWidth), { timeout: 15000 }).toBeGreaterThan(0);
  await expect(select.or(root.locator('[data-workspace-views]')).locator('visible=true').first()).toBeVisible({ timeout: 15000 });
  const visibleBefore = await select.isVisible();
  if (!visibleBefore) await root.locator('[data-workspace-views]:visible').click();
  if (!(await select.isVisible())) {
    /* Einzelfall nach dem Speichern: der Popover öffnet beim Klick nicht
       (Browser-Timing um die eingefrorene Uhr). Der Ausweichweg setzt die
       Ansicht über denselben change-Handler wie die Auswahl im Popover. */
    await select.evaluate((node, value) => { node.value = value; node.dispatchEvent(new Event('change', { bubbles: true })); }, mode);
    return;
  }
  await select.selectOption(mode);
}

async function chooseFamily(root, name) {
  const radio = root.getByRole('radio', { name, exact: true });
  await radio.locator('..').click({ position: { x: 4, y: 4 } });
  await expect(radio).toBeChecked();
}

// Unter ~612 px stehen Eingaben und Motiv als getrennte Arbeitsansichten; breiter ist es ein No-op.
async function phoneView(page, mode) {
  const split = page.locator('.an-split-mobile').first();
  if (!(await split.count())) return;
  await workspaceView(split, mode);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
}

async function openDetails(details) {
  if (await details.evaluate((node) => node.tagName === 'DETAILS' && !node.open)) await details.locator(':scope > summary').click();
}
// Mindestgröße von Bedienflächen: 32 px bei Maus ab 600 px, sonst 44 px (docs/ui-designstandard.md 4.3).
const hit = (page) => page.viewportSize().width >= 600 && !test.info().project.use.hasTouch ? 32 : 44;

// Gestaltungswerte stehen hinter Zusammenfassungen: Feld ggf. im zugehörigen Objektfenster ändern und übernehmen.
async function setField(page, root, locator, value) {
  const act = async () => {
    if (await locator.evaluate((node) => node.tagName) === 'SELECT') await locator.selectOption(value);
    else if (await locator.evaluate((node) => node.type) === 'checkbox') await locator.setChecked(!!value);
    else if (await locator.evaluate((node) => node.type) === 'range') await locator.evaluate((n, v) => {
      n.value = String(v);
      n.dispatchEvent(new Event('input', { bubbles: true }));
      n.dispatchEvent(new Event('change', { bubbles: true }));
    }, value);
    else { await locator.fill(String(value)); await locator.dispatchEvent('change'); }
  };
  if (await locator.isVisible()) { await act(); return; }
  const key = await locator.evaluate((node) => node.dataset.style || node.dataset.cmsConfig || node.id || '');
  const group = await page.evaluate((name) => window.AngeboteModel.propertyGroup(name), key);
  const toolSelect = root.locator('select[aria-label="Gestaltungswerkzeuge"]');
  const previousTool = await toolSelect.count() ? await toolSelect.inputValue() : null;
  if (!group) {
    const ownerTab = await locator.evaluate(node => {
      const panel = node.closest('[role=tabpanel]');
      const tab = panel && document.querySelector('[role=tab][aria-controls="' + panel.id + '"]');
      return tab && tab.dataset.designerTab;
    });
    expect(ownerTab, 'Das Feld besitzt einen erreichbaren Werkzeugreiter: ' + key).toBeTruthy();
    await designerTool(root, ownerTab);
    for (const details of (await locator.locator('xpath=ancestor::details').all()).reverse()) await openDetails(details);
    await act();
    if (previousTool !== null) await designerTool(root, previousTool);
    return;
  }
  if (!(await root.locator('[data-object-properties=' + group + ']').isVisible()) && previousTool !== null) await designerTool(root, 'tools');
  await root.locator('[data-object-properties=' + group + ']').click();
  await act();
  await root.locator('dialog.an-object-dialog[open]').getByRole('button', { name: 'Übernehmen', exact: true }).click();
  if (previousTool !== null) await designerTool(root, previousTool);
}

async function noOverflow(page, selector = 'html') {
  const size = await page.locator(selector).evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
  expect(size.scroll).toBeLessThanOrEqual(size.client + 1);
}

test('Kundenangebote: filigrane Semibold-Schrift für Namen, Preise und Rabatt', async ({ page }) => {
  await setup(page);
  const { grid } = await customerView(page);
  const card = grid.locator('.an-legacy').first();
  await expect(card).toBeVisible();
  for (const selector of ['.ang-name', '.an-hp-price', '.an-hp-discount']) {
    await expect(card.locator(selector)).toHaveCSS('font-weight', '600');
  }
  await expect(card.locator('.ang-name')).toHaveCSS('font-family', /sans-serif/);
  const name = await card.locator('.ang-name').evaluate((el) => ({
    width: el.clientWidth, height: el.clientHeight, scrollWidth: el.scrollWidth, scrollHeight: el.scrollHeight,
  }));
  expect(name.scrollWidth).toBeLessThanOrEqual(name.width + 1);
  expect(name.scrollHeight).toBeLessThanOrEqual(name.height + 1);
  await noOverflow(page);
});

for (const failLogin of [false, true]) {
  test(`TC-F9-01/F4-01: erster CMS-Login ${failLogin ? 'meldet Serverfehler und erlaubt erneute Anmeldung' : 'wartet vor geschütztem Designabruf'}`, async ({ page }) => {
    const state = await setup(page, { loggedOut: true });
    state.failLogin = failLogin;
    const password = 'test-cms-password';
    try {
      await page.goto(BASE + '/cms.html?tab=cfg&flyer=drinks');
      await expect(page.locator('#cms-login-btn')).toBeEnabled();
      await page.locator('#cms-login-pw').fill(password);
      await page.locator('#cms-login-btn').click();
      const root = page.locator('#an-design-root');
      await expect(page.locator('#cms-login-status')).toContainText('CMS-Anmeldung wird abgeschlossen');
      await expect(page.locator('#cms-app')).toBeHidden();
      expect(state.log.filter((r) => r.path.startsWith('/api/angebote-verwaltung'))).toHaveLength(0);
      await expect(page.getByText('Admin-Anmeldung', { exact: true })).toHaveCount(0);
      state.finishLogin();
      if (failLogin) {
        await expect(page.locator('#cms-login-err')).toContainText('CMS-Anmeldung ist gerade nicht erreichbar');
        await expect(page.locator('#cms-login-btn')).toBeEnabled();
        await expect(page.getByText('Admin-Anmeldung', { exact: true })).toHaveCount(0);
        state.failLogin = false;
        await page.locator('#cms-login-pw').fill(password);
        await page.locator('#cms-login-btn').click();
      }
      await expect(root.getByRole('heading', { name: 'Getränkeflyer-Design' })).toBeVisible();
      expect(state.log.filter((r) => r.path === '/api/cms-auth' && r.method === 'POST')).toHaveLength(failLogin ? 2 : 1);
      await expect(page.locator('#cms-login-pw')).toHaveValue('');
      await expect(page.getByText('Admin-Anmeldung', { exact: true })).toHaveCount(0);
      expect(state.errors).toEqual([]);
    } finally { state.finishLogin(); }
  });
}

test('TC-F9-01: Serversitzung gilt ohne lokalen Merker auch nach Seitenwechsel', async ({ page }) => {
  const state = await setup(page);
  await page.goto(BASE + '/cms.html?tab=cfg&flyer=drinks');
  await expect(page.getByRole('heading', { name: 'Getränkeflyer-Design' })).toBeVisible();
  await expect(page.locator('#cms-login')).toBeHidden();
  await page.goto(BASE + '/angebote.html?bestand=1');
  await expect(page.getByRole('button', { name: '+ Getränkeaktion anlegen' })).toBeVisible();
  await page.goto(BASE + '/cms.html?tab=cfg&flyer=drinks');
  await expect(page.getByRole('heading', { name: 'Getränkeflyer-Design' })).toBeVisible();
  expect(state.log.filter((r) => r.path === '/api/cms-auth' && r.method === 'GET')).toHaveLength(2);
  expect(state.log.filter((r) => r.path === '/api/cms-auth' && r.method === 'POST')).toHaveLength(0);
  await expect(page.getByText('Admin-Anmeldung', { exact: true })).toHaveCount(0);
  expect(state.errors).toEqual([]);
});

test('TC-H07: Handy-Eigenschaften nutzen den Platz ohne die 50-Prozent-Grenze zu überschreiten', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  for (const context of ['designer', 'offer']) {
    await cms(page, context === 'offer' ? 'ang' : 'cfg&flyer=drinks');
    if (context === 'offer') {
      await page.locator('[data-preview-action]').first().click();
      await page.getByRole('button', { name: 'Gestaltung', exact: true }).click();
    }
    const root = page.locator(context === 'designer' ? '[data-designer=drinks]' : '#an-root');
    for (const viewport of [{ width: 375, height: 667 }, { width: 320, height: 480 }]) {
      await page.setViewportSize(viewport);
      await root.getByRole('button', { name: /^Vorschauelement auswählen: Preis ·/ }).first()
        .evaluate(button => button.click());
      await expect(root.locator('.an-object-inline:not([hidden])')).toBeVisible();
      const sheet = root.locator(context === 'designer' ? '.an-designer-settings' : '.an-cms-side.an-split-tools');
      const box = await sheet.boundingBox();
      expect(box.height, context + ': ' + viewport.width).toBeLessThanOrEqual(viewport.height * .5 + 1);
      const workspace = await sheet.locator('..').boundingBox();
      if (workspace.height >= viewport.height * .5 + 16)
        expect(box.height, context + ': volle halbe Fensterhöhe').toBeGreaterThanOrEqual(viewport.height * .5 - 1);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
      const save = context === 'designer' ? root.locator('[data-design-save]')
        : root.getByRole('button', { name: 'Speichern', exact: true }).first();
      await expect(save).toBeVisible();
      const saveBox = await save.boundingBox();
      expect(saveBox.y + saveBox.height).toBeLessThanOrEqual(box.y + box.height);
      if (context === 'designer') {
        const body = sheet.locator('.an-designer-body');
        const geometry = await sheet.evaluate(node => ({
          root: node.closest('[data-designer]').dataset,
          children: Array.from(node.children).map(child => ({
            class: child.className, height: child.getBoundingClientRect().height,
            display: getComputedStyle(child).display, wrap: getComputedStyle(child).flexWrap,
            width: child.clientWidth,
          })),
        }));
        expect((await body.boundingBox()).height, JSON.stringify(geometry)).toBeGreaterThanOrEqual(box.height * .5);
        expect(geometry.children.find(child => child.class.includes('an-designer-save')).height).toBeLessThanOrEqual(52);
        if (viewport.height === 667) expect(await body.evaluate(node => node.scrollHeight - node.clientHeight),
          viewport.width + ': ' + JSON.stringify(geometry)).toBeLessThanOrEqual(1);
      }
      await page.screenshot({ path: test.info().outputPath(context + '-' + viewport.width + '-eigenschaften.png') });
      await root.evaluate(node => node._objectProperties.close(false));
    }
  }
  expect(state.errors).toEqual([]);
});

test('TC-F9-01: lokaler Merker allein öffnet keine unvollständige CMS-Sitzung', async ({ page }) => {
  const state = await setup(page, { loggedOut: true });
  try {
    await cms(page);
    await expect(page.locator('#cms-login')).toBeVisible();
    await expect(page.locator('#cms-app')).toBeHidden();
    await expect(page.getByText('Admin-Anmeldung', { exact: true })).toHaveCount(0);
    expect(state.log.filter((r) => r.path.startsWith('/api/angebote-verwaltung'))).toHaveLength(0);
  } finally { state.finishLogin(); }
});

test('TC-F9-01: abgelehntes Token und falsches Passwort bleiben in derselben Anmeldung', async ({ page }) => {
  const state = await setup(page, { loggedOut: true });
  state.finishLogin();
  await page.addInitScript(() => localStorage.setItem('cms_auth_token', 'expired'));
  await page.goto(BASE + '/cms.html?tab=cfg&flyer=drinks');
  await expect(page.locator('#cms-login-btn')).toBeEnabled();
  await page.locator('#cms-login-pw').fill('wrong-password');
  await page.locator('#cms-login-btn').click();
  await expect(page.locator('#cms-login-err')).toContainText('Passwort stimmt nicht');
  await expect(page.getByText('Admin-Anmeldung', { exact: true })).toHaveCount(0);
  await expect(page.locator('#cms-app')).toBeHidden();
  expect(state.log.filter((r) => r.path.startsWith('/api/angebote-verwaltung'))).toHaveLength(0);
  await page.locator('#cms-login-pw').fill('test-cms-password');
  await page.locator('#cms-login-btn').click();
  await expect(page.getByRole('heading', { name: 'Getränkeflyer-Design' })).toBeVisible();
  expect(state.log.filter((r) => r.path === '/api/cms-auth' && r.method === 'GET')).toHaveLength(1);
  expect(state.log.filter((r) => r.path === '/api/cms-auth' && r.method === 'POST')).toHaveLength(2);
  expect(state.errors).toEqual([]);
});

test('TC-F13-02..03: alle Vorlagen rendern lesbar mit Original-Logo, beiden Arten und 4/6 Artikeln', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await setup(page);
  const results = await page.evaluate(async () => {
    const M = window.AngeboteModel, results = [];
    const intersects = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > .5
      && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > .5;
    for (const [id] of M.templateOptions) for (const kind of ['weekly', 'drinks']) for (const density of [4, 6]) {
      const data = M.blank(kind);
      M.useTemplate(data.layout, id); data.layout.density = density;
      for (let n = 0; n <= density; n++) {
        const it = M.item();
        Object.assign(it, { name: 'Ein langer, gut lesbarer Getränkename aus unserer Region',
          description: 'Regional genießen', price_cents: 1249, old_price_cents: 1499,
          units: 20, volume_ml: 500, packaging: 'Mehrweg', deposit_cents: 310 });
        data.items.push(it);
      }
      M.applyTemplate(data); M.validate(data);
      const errors = [], layouts = [...data.layout.pages];
      for (let n = 0; n < data.layout.pages.length; n++) {
        errors.push(...(await M.render(data, n, .3)).errors);
        const logo = data.layout.pages[n].elements.filter((e) => e.type === 'logo');
        if (logo.length !== 1) errors.push('Logo fehlt auf Seite ' + n);
        else if (data.layout.pages[n].elements.some((e) => ['title', 'period', 'brand'].includes(e.type) && intersects(logo[0], e))) errors.push('Logo überlagert Kopf');
      }
      for (const target of ['card', 'single', 'scale']) {
        const layout = data.layout.targets[target][0];
        layouts.push(layout);
        const logos = layout.elements.filter((e) => e.type === 'logo').length;
        if (logos !== (target === 'card' ? 0 : 1)) errors.push('Falsche Logoanzahl: ' + target);
        errors.push(...(await M.renderTarget(data, target, data.items[0].id, .4)).errors);
      }
      for (const layout of layouts) {
        const fields = layout.elements.filter((e) => !e.hidden && ['name', 'price', 'old_price', 'pack', 'deposit', 'base'].includes(e.type));
        for (let a = 0; a < fields.length; a++) for (let b = a + 1; b < fields.length; b++) {
          if (fields[a].item_id === fields[b].item_id && intersects(fields[a], fields[b])) errors.push(fields[a].type + '/' + fields[b].type + ' überlagert');
        }
      }
      results.push({ id, kind, density, pages: data.layout.pages.length, errors,
        background: data.layout.background,
        image: data.layout.pages[0].elements.find((e) => e.type === 'image') });
    }
    return results;
  });
  expect(results).toHaveLength(68);
  expect(results.filter((result) => result.errors.length)).toEqual([]);
  expect(results.every((result) => result.pages === 2)).toBe(true);
  const first = (id) => results.find((result) => result.id === id);
  expect(first('classic-red').background).toBe('#f4f1ea');
  expect(first('dark-modern').background).toBe('#0f172a');
  expect(first('modern-mag-fresh').background).toBe('#e8f6f8');
  expect(first('modern-magazine').image.w).toBeGreaterThan(first('classic-red').image.w);
  expect(first('modern-mag-xl').image.h).toBeGreaterThan(first('modern-magazine').image.h);
  const savings = await page.evaluate(() => [[139, 165], [1249, 1499], [0, 100], [100, 100], [200, 100], [9999, 10000], [100, null]]
    .map(([price_cents, old_price_cents]) => window.AngeboteModel.savings({ price_cents, old_price_cents })));
  expect(savings).toEqual([16, 17, null, null, null, null, null]);
  expect(state.errors).toEqual([]);
});

test('TC-F13-01/03..04: Logo bearbeiten und Vorlage nur auf das gewählte Ziel anwenden', async ({ page }) => {
  const state = await setup(page), head = await editSeed(page, state, { count: 2 });
  const original = copy(head.draft), logo = original.layout.pages[0].elements.find((e) => e.type === 'logo');
  await page.getByRole('button', { name: '2 · Frei gestalten' }).click();
  await page.locator('[data-layout-target=sheet]').click();
  await page.locator('#an-select-element').selectOption(logo.id);
  await page.locator('[data-element-prop=x]').fill('500');
  await page.locator('[data-element-prop=x]').dispatchEvent('change');
  await page.locator('[data-element-prop=rotation][type=number]').fill('5');
  await page.locator('[data-element-prop=rotation][type=number]').dispatchEvent('change');
  await saveDraft(page);
  await page.reload();
  await page.locator('[data-open="' + head.id + '"]').click();
  await page.getByRole('button', { name: '2 · Frei gestalten' }).click();
  await page.locator('[data-layout-target=sheet]').click();
  await page.locator('#an-select-element').selectOption(logo.id);
  await expect(page.locator('[data-element-prop=x]')).toHaveValue('500');
  await expect(page.locator('[data-element-prop=rotation][type=number]')).toHaveValue('5');
  const preserved = copy(state.actions.get(head.id).draft);
  await page.locator('[data-layout-target=card]').click();
  await templatePanel(page);
  await page.locator('label.an-family').filter({ has: page.locator('input[data-style=family][value=magazine]') }).click();
  await saveDraft(page);
  const changed = state.actions.get(head.id).draft;
  expect(changed.layout.pages).toEqual(preserved.layout.pages);
  expect(changed.layout.targets.single).toEqual(preserved.layout.targets.single);
  expect(changed.layout.targets.scale).toEqual(preserved.layout.targets.scale);
  expect(changed.layout.template).toBe(preserved.layout.template);
  expect(changed.layout.target_styles.card.template).toBe('modern-magazine');
  for (const card of changed.layout.targets.card) {
    expect(card.background).toBe(preserved.layout.targets.card.find(entry => entry.item_id === card.item_id).background);
    expect(card.elements.find((e) => e.type === 'image').w).toBe(372);
  }
  const output = await page.evaluate(async (data) => {
    const M = window.AngeboteModel, pages = await M.preflight(data);
    const isolated = M.clone(data);
    isolated.layout.pages = [{ background: '#ffffff', elements: [M.el('logo', 100, 100, 200, 100)] }];
    const rendered = (await M.render(isolated, 0, 1)).canvas;
    const logo = await M.image('logo'), expected = document.createElement('canvas');
    expected.width = rendered.width; expected.height = rendered.height;
    const ctx = expected.getContext('2d'); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, expected.width, expected.height);
    const ratio = Math.min(200 / logo.width, 100 / logo.height);
    ctx.drawImage(logo, 100 + (200 - logo.width * ratio) / 2, 100 + (100 - logo.height * ratio) / 2, logo.width * ratio, logo.height * ratio);
    const actual = rendered.getContext('2d').getImageData(100, 100, 200, 100).data;
    const pixels = ctx.getImageData(100, 100, 200, 100).data;
    const scale = (await M.scaleImages(data, 'flyer', { w: 1600, h: 924 }))[0];
    return { logo: [logo.width, logo.height], pixels: {
      different: actual.reduce((count, value, i) => count + (value !== pixels[i] ? 1 : 0), 0),
      maxDifference: actual.reduce((max, value, i) => Math.max(max, Math.abs(value - pixels[i])), 0),
    },
      pages: pages.length, scale: scale.toDataURL('image/jpeg').slice(0, 23) };
  }, changed);
  expect(output.logo[0]).toBeGreaterThanOrEqual(1000);
  expect(output.logo[1]).toBeGreaterThanOrEqual(300);
  expect(output).toMatchObject({ pixels: { different: 0, maxDifference: 0 }, pages: 1, scale: 'data:image/jpeg;base64,' });
  await noOverflow(page);
  expect(state.errors).toEqual([]);
});

test('TC-F13-03: Logo-Ladefehler verhindert unvollständiges Rendern und ist wiederholbar', async ({ page }) => {
  const state = await setup(page);
  let blocked = true;
  await page.route('**/images/dorfladen-logo.png', (route) => blocked
    ? route.fulfill({ status: 503, body: '' }) : route.fallback());
  const failed = await page.evaluate(async () => {
    const M = window.AngeboteModel, data = M.blank('weekly'); M.applyTemplate(data);
    try { await M.render(data, 0, 1); return ''; }
    catch (error) { return error.userMessage; }
  });
  expect(failed).toContain('Dorfladen-Logo konnte nicht geladen');
  blocked = false;
  const recovered = await page.evaluate(async () => {
    const M = window.AngeboteModel, data = M.blank('weekly'); M.applyTemplate(data);
    const output = await M.render(data, 0, 1);
    return { errors: output.errors, png: output.canvas.toDataURL().slice(0, 22) };
  });
  expect(recovered).toEqual({ errors: [], png: 'data:image/png;base64,' });
  expect(state.errors).toEqual([]);
});

for (const cmsMode of [true, false]) {
  test(`TC-F13-05: große Vorlagenvorschau ohne Übernahme im ${cmsMode ? 'CMS' : 'Aktionseditor'}`, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page), head = await seed(page, state, { count: 2 });
    if (cmsMode) await cms(page);
    else {
      await page.reload(); await page.locator('[data-open="' + head.id + '"]').click();
      await page.getByRole('button', { name: '2 · Frei gestalten' }).click();
      await templatePanel(page);
    }
    const host = page.locator(cmsMode ? '#an-design-root' : '#an-step-design');
    await expect(host.locator('[data-style=family]')).toHaveCount(10);
    const stored = copy(cmsMode ? state.design : state.actions.get(head.id));
    const writes = state.log.filter((r) => !['GET', 'HEAD', 'OPTIONS'].includes(r.method)).length;
    await host.getByRole('button', { name: 'Landladen vergrößern', exact: true }).click();
    let dialog = page.getByRole('dialog', { name: 'Vorlagenvorschau · Landladen', exact: true });
    await expect(dialog.locator('canvas')).toHaveAttribute('width', '1588');
    await expect(dialog.locator('canvas')).toHaveAttribute('height', '2246');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    const enlarge = host.getByRole('button', { name: 'Kantig vergrößern', exact: true });
    if (test.info().project.use.hasTouch) await enlarge.tap();
    else { await enlarge.focus(); await page.keyboard.press('Enter'); }
    dialog = page.getByRole('dialog', { name: 'Vorlagenvorschau · Klassisch', exact: true });
    await expect(dialog.locator('canvas')).toBeVisible();
    await dialog.getByRole('button', { name: '100 %', exact: true }).click();
    await expect(dialog.locator('output')).toHaveText('100 %');
    expect(await dialog.locator('canvas').evaluate((c) => c.getBoundingClientRect().width)).toBeCloseTo(794, 0);
    await dialog.getByRole('button', { name: 'Vorschau vergrößern', exact: true }).click();
    await expect(dialog.locator('output')).toHaveText('125 %');
    await dialog.getByRole('button', { name: 'Vorschau verkleinern', exact: true }).click();
    await expect(dialog.locator('output')).toHaveText('100 %');
    await dialog.getByRole('button', { name: 'Einpassen', exact: true }).click();
    const fits = await dialog.locator('.an-viewer-scroll').evaluate((s) => s.querySelector('.an-viewer-page').getBoundingClientRect().width <= s.clientWidth);
    expect(fits).toBe(true);
    await noOverflow(page);
    await page.screenshot({ path: test.info().outputPath('grosse-vorlagenvorschau.png') });
    await dialog.getByRole('button', { name: 'Schließen', exact: true }).click();
    await expect(dialog).toHaveCount(0); await expect(enlarge).toBeFocused();
    await expect(host.locator('input[data-style=template][value=land]')).toBeChecked();
    expect(cmsMode ? state.design : state.actions.get(head.id)).toEqual(stored);
    expect(state.log.filter((r) => !['GET', 'HEAD', 'OPTIONS'].includes(r.method)).length).toBe(writes);
    expect(state.errors).toEqual([]);
    await page.evaluate(() => {
      const model = window.AngeboteModel, render = model.render;
      model.render = async (...args) => {
        if (args[2] === 2) {
          model.render = render;
          throw model.problem('Die große Vorlagenvorschau konnte nicht geladen werden.');
        }
        return render(...args);
      };
    });
    await enlarge.click();
    const error = page.locator('dialog.an-dialog');
    await expect(error).toContainText('Die große Vorlagenvorschau konnte nicht geladen werden.');
    await expect(page.locator('dialog.an-viewer')).toHaveCount(0);
    await error.getByRole('button', { name: 'Schließen', exact: true }).click();
    await expect(enlarge).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.style.overflow)).not.toBe('hidden');
    await enlarge.click();
    await expect(page.locator('dialog.an-viewer canvas')).toBeVisible();
    await page.keyboard.press('Escape');
  });
}

for (const cmsMode of [true, false]) {
  test(`TC-F10-01..04: Layoutkacheln, Tastatur und Ausgabevorschauen im ${cmsMode ? 'CMS' : 'Aktionseditor'}`, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page), head = await seed(page, state, { count: 7 });
    if (cmsMode) await cms(page);
    else {
      await page.reload();
      await page.locator('[data-open="' + head.id + '"]').click();
      expect(state.errors).toEqual([]);
      await expect(page.locator('dialog[open]')).toHaveCount(0);
      await page.getByRole('button', { name: '2 · Frei gestalten' }).click();
      await page.locator('[data-layout-target=sheet]').click();
      await templatePanel(page);
    }
    const host = page.locator(cmsMode ? '#an-design-root' : '#an-step-design');
    await expect(host.locator('[data-style=family]')).toHaveCount(10);
    await expect(host.locator('[data-style=template]')).toHaveCount(17);
    await expect(host.locator('select[data-style=template],select[data-style=density]')).toHaveCount(0);
    const originalColors = [await host.getByLabel('Angebots-/Preisfarbe').inputValue(), await host.getByLabel('Flyer-Hintergrund', { exact: true }).inputValue()];
    const families = await host.locator('[data-style=family]').evaluateAll(nodes => nodes.map(node => node.value));
    for (const id of families) {
      await host.locator('label.an-family').filter({ has: page.locator('input[data-style=family][value="' + id + '"]') }).click();
      await expect(host.getByLabel('Angebots-/Preisfarbe')).toHaveValue(originalColors[0]);
      await expect(host.getByLabel('Flyer-Hintergrund', { exact: true })).toHaveValue(originalColors[1]);
    }
    const classic = host.getByRole('radio', { name: /Kantig/ });
    await host.locator('label.an-family:has(input[data-style=family][value=square])').click();
    await expect(classic).toBeChecked();
    await classic.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(host.getByRole('radio', { name: /Landladen/ })).toBeChecked();
    await page.keyboard.press('ArrowRight');
    await expect(classic).toBeChecked();
    await host.locator('label.an-choice:has(input[data-style=density][value="6"])').click();
    for (const group of await host.locator('.an-choice-group:visible').filter({ has: page.locator('input[type=radio]') }).all()) {
      await expect(group.locator('input[type=radio]:checked')).toHaveCount(1);
      const rect = await group.locator('.an-family,.an-choice').first().boundingBox();
      expect(rect.height).toBeGreaterThanOrEqual(page.viewportSize().width >= 600 && !test.info().project.use.hasTouch ? 32 : 44);
    }
    await expect(host.getByLabel('Schrift', { exact: true })).toBeAttached();
    await expect(host.getByLabel('Angebots-/Preisfarbe')).toBeAttached();
    if (cmsMode) await designerTool(host, 1);
    await host.getByLabel('Flyer-Hintergrund', { exact: true }).fill('#fff0df');
    await host.getByLabel('Flyer-Hintergrund', { exact: true }).dispatchEvent('change');
    await expect.poll(() => host.locator('[data-template-preview=classic] canvas').evaluate((canvas) =>
      Array.from(canvas.getContext('2d').getImageData(1, 1, 1, 1).data))).toEqual([255, 240, 223, 255]);
    if (cmsMode) {
      await designerTool(host, 'tools');
      await expect(host.locator('[data-object-properties=image]')).toBeVisible();
    } else await expect(host.locator('.an-fine:not(.an-more-design)').first()).toHaveAttribute('open', '');
    await expect(host.getByLabel('Produktbild · Drehung in Grad')).toBeAttached();
    const clippedLabels = await host.locator('.an-field > span').evaluateAll((labels) => labels.filter((label) => {
      const bounds = label.parentElement.getBoundingClientRect(), range = document.createRange();
      range.selectNodeContents(label);
      return [...range.getClientRects()].some((rect) => rect.width && (rect.left < bounds.left - 1 || rect.right > bounds.right + 1));
    }).map((label) => label.textContent));
    if (clippedLabels.length) {
      const dump = await host.locator('.an-field > span').evaluateAll((labels) => labels.filter((label) => {
        const bounds = label.parentElement.getBoundingClientRect(), range = document.createRange();
        range.selectNodeContents(label);
        return [...range.getClientRects()].some((rect) => rect.width && (rect.left < bounds.left - 1 || rect.right > bounds.right + 1));
      }).map((label) => {
        const r = document.createRange(); r.selectNodeContents(label);
        const b = label.parentElement.getBoundingClientRect();
        return { html: label.parentElement.outerHTML.slice(0, 400), cls: label.className,
          spanRect: JSON.parse(JSON.stringify(label.getBoundingClientRect())),
          bounds: { left: Math.round(b.left), right: Math.round(b.right), width: Math.round(b.width) },
          rects: [...r.getClientRects()].map((x) => ({ left: Math.round(x.left), right: Math.round(x.right), w: Math.round(x.width) })) };
      }));
      console.log('CLIPPED-DUMP ' + JSON.stringify(dump, null, 1));
    }
    expect(clippedLabels).toEqual([]);
    if (cmsMode) {
      await host.locator('[data-design-save]').click();
      await expect(host.locator('[data-design-status]')).toContainText('Designstandards gespeichert');
      expect(state.design.drinks).toMatchObject({ template: 'classic', density: 6 });
    } else {
      await saveDraft(page);
      expect(state.actions.get(head.id).draft.layout).toMatchObject({ template: 'classic', density: 6 });
    }
    const stored = copy(cmsMode ? state.design : state.actions.get(head.id));
    const attribute = cmsMode ? 'data-design-mode' : 'data-editor-mode';
    if (cmsMode) await designerTool(host, 'tools');
    // Die reine Ausgabe zeigt nur das Motiv; die Ausgabevorschauen (Handy/Kiosk, Waage) liegen in der Gestaltung.
    await workspaceView(cmsMode ? page.locator('[data-designer=drinks]') : page.locator('#an-root'), 'split');
    // Im Aktionseditor ersetzt die Formatwahl der reinen Ausgabe (Homepage/Kiosk, Waage) die früheren Vorschauschalter.
    for (const mode of cmsMode ? ['cards', 'scale-large', 'paper'] : []) {
      const button = page.locator('[' + attribute + '="' + mode + '"]');
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      const preview = page.locator(cmsMode ? '[data-design-preview]' : mode === 'paper' ? '#an-stage' : '#an-other-preview');
      await expect(preview.locator(!cmsMode && mode === 'cards' ? '.an-product' : 'canvas').first()).toBeVisible();
      if (mode === 'cards') {
        await expect.poll(() => preview.locator('canvas').first().evaluate((canvas) =>
          canvas.getContext('2d').getImageData(0, 0, 1, 1).data[3])).toBe(255);
      }
      if (!cmsMode) await expect(page.locator('#an-stage')).toBeVisible({ visible: mode === 'paper' });
      expect(cmsMode ? state.design : state.actions.get(head.id)).toEqual(stored);
    }
    if (!cmsMode) {
      await page.getByRole('button', { name: '2 · Frei gestalten' }).click();
      await templatePanel(page);
    }
    if (cmsMode) await designerTool(host, 0);
    await noOverflow(page, cmsMode ? '#an-design-root' : 'html');
    await page.screenshot({ path: test.info().outputPath('layout-auswahl.png'), fullPage: true });
    await host.locator('.an-choice-group').first().screenshot({ path: test.info().outputPath('stil-kacheln.png') });
    await page.reload();
    if (!cmsMode) {
      await page.locator('[data-open="' + head.id + '"]').click();
      await page.getByRole('button', { name: '2 · Frei gestalten' }).click();
      await page.locator('[data-layout-target=sheet]').click();
      await templatePanel(page);
    }
    await expect(host.getByRole('radio', { name: /Kantig/ })).toBeChecked();
    await expect(host.getByRole('radio', { name: /6 · kompakt/ })).toBeChecked();
    expect(state.errors).toEqual([]);
  });
}

test('TC-F1-01/F7-01..03/F9-01..03: echter CMS-Reiter, kopierte Standards und Kiosk-Einstieg', async ({ page }) => {
  const state = await setup(page);
  const head = await seed(page, state);
  const original = copy(head.draft);
  await cms(page);
  await expect(page.locator('#an-design-root').getByRole('heading', { name: 'Getränkeflyer-Design' })).toBeVisible();
  await expect(page.locator('#cfg-offer-legacy-save')).toBeHidden();
  await setField(page, page.locator('#an-design-root'), page.locator('#an-design-root [data-style=color]'), '#0066aa');
  await page.locator('[data-design-save]').click();
  await expect(page.locator('[data-design-status]')).toContainText('Designstandards gespeichert');
  expect(state.actions.get(head.id).draft).toEqual(original);
  await designerTool(page.locator('#an-design-root'), 'tools');
  await workspaceView(page.locator('[data-designer=drinks]'), 'split');
  for (const mode of ['cards', 'scale-large', 'paper']) {
    await page.locator('[data-design-mode="' + mode + '"]').click();
    await expect(page.locator('[data-design-preview] canvas')).toBeVisible();
  }
  await noOverflow(page, '#an-design-root');
  await page.screenshot({ path: test.info().outputPath('design-editor.png') });
  await designTab(page, 'sec-flyer');
  await expect(page.locator('#cfg-sec-flyer')).toBeVisible();
  await expect(page.locator('#cfg-offer-legacy-save')).toBeVisible();
  await designTab(page, 'sec-plakat');
  await expect(page.locator('#cfg-sec-plakat')).toBeVisible();
  await designTab(page, 'sec-shared');
  await expect(page.locator('#cfg-sec-shared')).toBeVisible();
  await cms(page, 'ang');
  await expect(page.locator('#an-root').getByRole('button', { name: '+ Sonderaktion', exact: true })).toBeVisible();
  await expect(page.locator('#an-root').getByRole('button', { name: '+ Getränkeaktion', exact: true })).toBeVisible();
  await page.goto(BASE + '/angebote.html?bestand=1');
  await page.getByRole('button', { name: '+ Getränkeaktion anlegen' }).click();
  await saveDraft(page);
  expect([...state.actions.values()].at(-1).draft.layout.color).toBe('#0066aa');
  await page.goto(BASE + '/kiosk.html?bestand=1');
  await page.locator('.k-tab[data-tab=angebote]').click();
  await expect(page).toHaveURL(/kiosk\.html/);
  await expect(page.locator('#panel-angebote')).toBeVisible();
  expect(state.log.filter((r) => r.method !== 'GET' && r.path !== '/api/track' && !r.path.startsWith('/api/angebote-') && !r.read_only_lookup)).toEqual([]);
});

test('TC-F16-01/04: CMS-Vorschau direkt bearbeiten, Standards speichern und Vorlage ausdrücklich zurücksetzen', async ({ page }) => {
  const state = await setup(page), existing = await seed(page, state);
  const before = copy(existing);
  await cms(page);
  const host = page.locator('[data-design-preview]'), tools = page.locator('#an-design-root .an-direct-tools');
  await workspaceView(page.locator('[data-designer=drinks]'), 'split');
  await expect(host.locator('canvas')).toBeVisible();
  await designerTool(page.locator('#an-design-root'), 'tools');
  await tools.locator('[data-preview-element]').selectOption('sheet:0:image:0');
  await tools.getByRole('button', { name: 'Vorschauelement nach rechts drehen', exact: true }).click();
  await tools.getByRole('button', { name: 'Vorschauelement vergrößern', exact: true }).click();
  /* F72: Touch verschiebt nur am Griff, nicht am Element selbst. */
  const hit = host.locator('[data-preview-move]'), box = await hit.boundingBox();
  await hit.dispatchEvent('pointerdown', { pointerId: 71, pointerType: 'touch', button: 0, clientX: box.x + 5, clientY: box.y + 5 });
  await page.dispatchEvent('body', 'pointermove', { pointerId: 71, pointerType: 'touch', clientX: box.x + 20, clientY: box.y + 15 });
  await page.dispatchEvent('body', 'pointerup', { pointerId: 71, pointerType: 'touch' });
  await designerTool(page.locator('#an-design-root'), 2);
  await page.locator('#an-design-root').getByRole('button', { name: 'Herz', exact: true }).click();
  await page.locator('#an-design-root').getByRole('button', { name: 'Ozean Blau', exact: true }).click();
  await page.locator('[data-style=marker_scale]').evaluate((n) => {
    n.value = '140';
    n.dispatchEvent(new Event('input', { bubbles: true }));
    n.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.locator('[data-design-save]').click();
  await expect(page.locator('[data-design-status]')).toContainText('gespeichert');
  expect(state.design.drinks.adjustments['sheet:0:image:0']).toMatchObject({ rotation: 15, scale: 1.1 });
  expect(state.design.drinks.adjustments['sheet:0:image:0'].dx).toBeGreaterThan(0);
  expect(state.design.drinks.marker_type).toBe('heart');
  expect(state.actions.get(existing.id)).toEqual(before);
  const saved = copy(state.design);
  await page.goto(BASE + '/angebote.html?bestand=1');
  await page.getByRole('button', { name: '+ Getränkeaktion anlegen' }).click();
  await saveDraft(page);
  expect([...state.actions.values()].at(-1).draft.layout.adjustments).toEqual(saved.drinks.adjustments);
  await cms(page);
  await expect(page.locator('[data-style=marker_type]')).toHaveValue('heart');
  await page.locator('[data-designer=drinks] [data-more-actions]').click();
  await page.locator('[data-design-reset]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Vorschau zurücksetzen', exact: true }).click();
  await expect(page.locator('[data-style=marker_type]')).toHaveValue('starburst');
  expect(state.design).toEqual(saved);
  await page.locator('[data-design-save]').click();
  await expect(page.locator('[data-design-status]')).toContainText('gespeichert');
  expect(state.design.drinks.adjustments || {}).toEqual({});
  expect(state.design.drinks.marker_scale).toBe(100);
  await noOverflow(page, '#an-design-root');
  await page.screenshot({ path: test.info().outputPath('bearbeitbare-designvorschau.png') });
  expect(state.errors).toEqual([]);
});

for (const density of [4, 6]) {
  test(`TC-F33-01: nur Musterkachel bearbeiten und alle ${density} Kacheln synchronisieren`, async ({ page }) => {
    test.setTimeout(120000);
    const state = await setup(page);
    state.design.drinks.density = density;
    const existing = await seed(page, state), before = copy(existing);
    await cms(page);
    await designerTool(page.locator('#an-design-root'), 'tools');
    await workspaceView(page.locator('[data-designer=drinks]'), 'split');
    await expect(page.getByRole('button', { name: /Hinweis: Nur die erste Kachel ist als Musterkachel bearbeitbar/ })).toBeVisible();
    const host = page.locator('[data-design-preview]'), tools = page.locator('#an-design-root .an-direct-tools');
    for (const [mode, target] of [['paper', 'sheet'], ['cards', 'card'], ['scale-large', 'scale']]) {
      await page.locator('[data-design-mode="' + mode + '"]').click();
      const select = tools.locator('[data-preview-element]'), imageId = target + ':0:image:0';
      await expect(select.locator('option[value="' + imageId + '"]')).toHaveCount(1);
      if (mode === 'paper') await expect(select.locator('option[value="sheet:page:title:0"]')).toHaveCount(1);
      expect(await select.locator('option').evaluateAll((options) =>
        options.map((option) => option.value).filter((value) => /:[1-5]:/.test(value)))).toEqual([]);
      expect(await host.locator('[data-preview-select]').evaluateAll((nodes) =>
        nodes.map((node) => node.dataset.previewSelect).filter((value) => /:[1-5]:/.test(value)))).toEqual([]);
      await select.selectOption(imageId);
      const image = host.locator('[data-preview-select="' + imageId + '"]');
      const rotation = await image.evaluate((node) => node.style.transform);
      await tools.getByRole('button', { name: 'Vorschauelement nach rechts drehen', exact: true }).click();
      await expect.poll(() => image.evaluate((node) => node.style.transform)).not.toBe(rotation);
      const width = await image.evaluate((node) => parseFloat(node.style.width));
      await tools.getByRole('button', { name: 'Vorschauelement verkleinern', exact: true }).click();
      await expect.poll(() => image.evaluate((node) => parseFloat(node.style.width))).toBeLessThan(width);
      const imageY = await image.evaluate((node) => parseFloat(node.style.top));
      await tools.getByRole('button', { name: 'Vorschauelement nach unten', exact: true }).click();
      await expect.poll(() => image.evaluate((node) => parseFloat(node.style.top))).toBeGreaterThan(imageY);
      await select.selectOption(target + ':0:price:0');
      const price = host.locator('[data-preview-select="' + target + ':0:price:0"]');
      const y = await price.evaluate((node) => parseFloat(node.style.top));
      await host.locator('.an-stage').focus();
      await page.keyboard.press('ArrowDown');
      await expect.poll(() => price.evaluate((node) => parseFloat(node.style.top))).toBeGreaterThan(y);
    }
    await page.locator('[data-design-save]').click();
    await expect(page.locator('[data-design-status]')).toContainText('Designstandards gespeichert');
    expect(state.actions.get(existing.id)).toEqual(before);
    const saved = copy(state.design.drinks);
    for (const target of ['sheet', 'card', 'scale']) {
      for (let slot = 1; slot < density; slot++) {
        for (const type of ['image', 'price']) {
          expect(saved.adjustments[`${target}:${slot}:${type}:0`]).toEqual(saved.adjustments[`${target}:0:${type}:0`]);
        }
      }
    }
    expect(Object.keys(saved.adjustments).some((key) => key.startsWith('single:'))).toBe(false);
    await cms(page);
    await workspaceView(page.locator('[data-designer=drinks]'), 'split');
    await expect(host.locator('canvas')).toBeVisible();
    await page.locator('[data-design-save]').click();
    await expect(page.locator('[data-design-status]')).toContainText('Designstandards gespeichert');
    expect(state.design.drinks.adjustments).toEqual(saved.adjustments);
    const geometries = await page.evaluate(({ layout, count }) => {
      const M = window.AngeboteModel;
      function build(adjustments) {
        const data = M.blank('drinks', { ...layout, adjustments, pages: [], targets: { card: [], single: [], scale: [] } });
        for (let n = 0; n < count; n++) {
          data.items.push(Object.assign(M.item(), { name: 'Beispiel ' + n, price_cents: 1249, old_price_cents: 1499,
            units: 20, volume_ml: 500, packaging: 'Mehrweg', deposit_cents: 310 }));
        }
        M.applyTemplate(data);
        const groups = { sheet: data.layout.pages.flatMap((entry) => entry.elements) };
        for (const target of ['card', 'single', 'scale']) groups[target] = data.layout.targets[target].flatMap((entry) => entry.elements);
        return Object.fromEntries(Object.entries(groups).map(([target, elements]) => [target, elements
          .filter((element) => element.item_id && ['image', 'price'].includes(element.type))
          .map(({ type, x, y, w, h, rotation }) => ({ type, x, y, w, h, rotation }))]));
      }
      return { changed: build(layout.adjustments), original: build({}) };
    }, { layout: saved, count: density + 2 });
    for (const target of ['sheet', 'card', 'scale']) {
      for (const type of ['image', 'price']) {
        const changed = geometries.changed[target].filter((entry) => entry.type === type);
        const original = geometries.original[target].filter((entry) => entry.type === type);
        expect(changed).toHaveLength(density + 2);
        const deltas = changed.map((entry, index) => ({
          dx: entry.x + entry.w / 2 - original[index].x - original[index].w / 2,
          dy: entry.y + entry.h / 2 - original[index].y - original[index].h / 2,
          scale: entry.w / original[index].w, rotation: entry.rotation - original[index].rotation,
        }));
        for (const delta of deltas) for (const key of ['dx', 'dy', 'scale', 'rotation']) {
          expect(delta[key]).toBeCloseTo(deltas[0][key], 5);
        }
        if (type === 'image') {
          expect(deltas[0].rotation).toBeGreaterThan(0);
          expect(deltas[0].scale).toBeLessThan(1);
          expect(deltas[0].dy).toBeGreaterThan(0);
        } else expect(deltas[0].dy).toBeGreaterThan(0);
      }
    }
    expect(geometries.changed.single).toEqual(geometries.original.single);
    await noOverflow(page, '#an-design-root');
    expect(state.errors).toEqual([]);
  });
}

test('TC-F33-02: alte Einzelanpassungen vereinheitlichen und von vier auf sechs Kacheln wechseln', async ({ page }) => {
  const state = await setup(page);
  const master = { dx: 4, dy: 3, scale: 1.05, rotation: 15 };
  state.design.drinks.adjustments = {
    'sheet:0:image:0': copy(master),
    'sheet:1:image:0': { dx: 100, dy: 70, scale: 1.8, rotation: 90 },
    'sheet:2:price:0': { dx: 80, dy: 0, scale: 1, rotation: 30 },
    'card:1:image:0': { dx: 60, dy: 0, scale: 1, rotation: 45 },
    'sheet:page:title:0': { dx: 2, dy: 0, scale: 1, rotation: 0 },
  };
  const original = copy(state.design);
  await cms(page);
  const host = page.locator('[data-design-preview]');
  await workspaceView(page.locator('[data-designer=drinks]'), 'split');
  await expect(host.locator('canvas')).toBeVisible();
  await expect(host.locator('[data-preview-select="sheet:0:image:0"]')).toHaveCSS('transform', /matrix/);
  expect(state.design).toEqual(original);
  await page.locator('#an-design-root').getByRole('radio', { name: /6 · kompakt/ }).check();
  await page.locator('[data-design-save]').click();
  await expect(page.locator('[data-design-status]')).toContainText('Designstandards gespeichert');
  for (let slot = 0; slot < 6; slot++) expect(state.design.drinks.adjustments[`sheet:${slot}:image:0`]).toEqual(master);
  expect(state.design.drinks.adjustments['sheet:2:price:0']).toBeUndefined();
  expect(state.design.drinks.adjustments['card:1:image:0']).toBeUndefined();
  expect(state.design.drinks.adjustments['sheet:page:title:0']).toEqual(original.drinks.adjustments['sheet:page:title:0']);
  expect(state.design.weekly).toEqual(original.weekly);
  await page.locator('#an-design-root').getByRole('radio', { name: /4 · großzügig/ }).check();
  await page.locator('[data-design-save]').click();
  await expect.poll(() => state.design.drinks.density).toBe(4);
  expect(state.design.drinks.adjustments['sheet:4:image:0']).toBeUndefined();
  expect(state.design.drinks.adjustments['sheet:5:image:0']).toBeUndefined();
  expect(state.errors).toEqual([]);
});

test('TC-F34-01: Preisbild auswählen, fünf Farben einstellen und Standards erneut laden', async ({ page }) => {
  const state = await setup(page);
  await cms(page);
  const root = page.locator('#an-design-root');
  const colors = {
    color: ['#ed1c24', '#1234aa'], price_background: ['#fff000', '#aaff22'],
    price_outline_color: ['#ffffff', '#ddccff'], old_price_color: ['#000000', '#112233'],
    price_strike_color: ['#ed1c24', '#ff44aa'],
  };
  await designerTool(root, 'tools');
  await root.locator('[data-object-properties=price]').click();
  const dialog = await inlinePrice(root);
  await dialog.locator('[data-style=price_preset]').selectOption('price-image');
  await expect(dialog.getByText('Stattpreis-Streifen', { exact: true })).toBeVisible();
  for (const [key, [initial, custom]] of Object.entries(colors)) {
    const control = dialog.locator('[data-style="' + key + '"]');
    await expect(control).toBeVisible();
    await expect(control).toHaveValue(initial);
    await control.fill(custom); await control.dispatchEvent('change');
  }
  await root.locator('[data-design-save]').click();
  await expect(root.locator('[data-design-status]')).toContainText('Designstandards gespeichert');
  expect(state.design.drinks.price_preset).toBe('price-image');
  for (const [key, [, custom]] of Object.entries(colors)) expect(state.design.drinks[key]).toBe(custom);
  await cms(page);
  await expect(root.locator('[data-style=price_preset]')).toHaveValue('price-image');
  for (const [key, [, custom]] of Object.entries(colors)) await expect(root.locator('[data-style="' + key + '"]')).toHaveValue(custom);
  await designerTool(root, 'tools');
  await workspaceView(page.locator('[data-designer=drinks]'), 'split');
  for (const mode of ['cards', 'scale-large', 'paper']) {
    await root.locator('[data-design-mode="' + mode + '"]').click();
    await expect(root.locator('[data-design-preview] canvas')).toBeVisible();
    await expect(root.locator('[data-preview-element] option[value*=":0:old_price:"]')).toHaveCount(0);
  }
  await root.locator('[data-design-preview]').screenshot({ path: test.info().outputPath('preisbild-konfiguriert.png') });
  await noOverflow(page, '#an-design-root');
  expect(state.errors).toEqual([]);
});

test('TC-F35-01/02: zusätzliche Gestaltung und eigene Vorlagen bleiben gespeichert', async ({ page }) => {
  test.setTimeout(240000);
  const state = await setup(page);
  await cms(page);
  const root = page.locator('#an-design-root');
  await designerTool(root, 3);
  const options = { show_leaf: true, show_bag: true, show_texture: true, leaf_color: '#123456',
    leaf_size: 26, border_width: 4, border_color: '#112233', card_border_width: 3, card_border_color: '#223344',
    details_color: '#334455', footer_color: '#445566', vorrat_color: '#556677', background_gradient: true,
    background_color2: '#ddbb99', background_direction: 'to right', background_pct: 35, image_background: '#bbddff',
    image_gradient: true, image_color2: '#aabbcc', image_direction: '135deg', image_pct: 65,
    price_radius: 12, price_skew: 8, price_scale: 85, image_width_pct: 45, image_dx: 3, image_dy: 4, price_dx: -3, price_dy: 5 };
  for (const [key, value] of Object.entries(options)) {
    await setField(page, root, root.locator('[data-style="decoration.' + key + '"]'), value);
  }
  await setField(page, root, root.locator('[data-style=price_shape]'), 'ticket');
  await designerTool(root, 4);
  await openDetails(root.locator('.an-own-presets'));
  await root.locator('[data-preset-name]').fill('Sommer <img src=x>');
  await root.locator('[data-preset-add]').click();
  await root.locator('[data-design-save-standard]').click();
  await expect(root.locator('[data-design-status]')).toContainText('Designstandards gespeichert');
  expect(state.design.drinks.decoration).toEqual(options);
  expect(state.design.presets[0].name).toBe('Sommer <img src=x>');
  await cms(page);
  await designerTool(root, 4);
  await openDetails(root.locator('.an-own-presets'));
  await root.locator('[data-preset-select]').selectOption('0');
  await root.locator('[data-preset-load]').click();
  await expect(root.locator('[data-style=price_shape]')).toHaveValue('ticket');
  expect(await root.locator('[data-preview-element] option[value*=":1:"]').count()).toBe(0);
  await designerTool(root, 4);
  await root.locator('[data-preset-delete]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Abbrechen', exact: true }).click();
  await expect(root.locator('[data-preset-select] option')).toHaveCount(2);
  await root.locator('[data-preset-delete]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Vorlage löschen', exact: true }).click();
  await expect(root.locator('[data-preset-select] option')).toHaveCount(1);
  await root.locator('[data-more-actions]').click();
  await root.locator('[data-design-discard]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Änderungen verwerfen', exact: true }).click();
  await expect(root.locator('[data-preset-select] option')).toHaveCount(2);
  await designerTool(root, 4);
  await openDetails(root.locator('.an-own-presets'));
  await root.locator('[data-preset-select]').selectOption('0');
  await root.locator('[data-preset-delete]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Vorlage löschen', exact: true }).click();
  await root.locator('[data-design-save]').click();
  await expect(root.locator('[data-design-status]')).toContainText('Designstandards gespeichert');
  await cms(page);
  await expect(root.locator('[data-preset-select] option')).toHaveCount(1);
  await noOverflow(page, '#an-design-root');
  expect(state.errors).toEqual([]);
});

test('TC-F35-01: neue Dekoration zeichnet sichtbar ohne sachfremde Positionsänderung', { tag: '@ohne-layout' }, async ({ page }) => {
  await setup(page); await cms(page);
  const result = await page.evaluate(async () => {
    const M = window.AngeboteModel;
    async function draw(decoration) {
      const data = M.blank('drinks');
      data.layout.price_background = '#eebb77';
      data.items.push(Object.assign(M.item(), { name: 'Test', price_cents: 1249, units: 20, volume_ml: 500, packaging: 'Mehrweg', deposit_cents: 310 }));
      if (decoration) data.layout.decoration = decoration;
      M.applyTemplate(data);
      const { canvas } = await M.render(data, 0, 1);
      const bytes = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let hash = 0; for (let i = 0; i < bytes.length; i++) hash = (hash * 31 + bytes[i]) >>> 0;
      return { hash, geometry: data.layout.pages[0].elements.map(({ type, x, y, w, h }) => ({ type, x, y, w, h })) };
    }
    const plain = await draw();
    const cases = [
      { show_leaf: true }, { show_bag: true }, { show_texture: true },
      { border_width: 6, border_color: '#ff00ff' }, { card_border_width: 5, card_border_color: '#ff00ff' },
      { details_color: '#ff00ff' }, { footer_color: '#ff00ff' }, { vorrat_color: '#ff00ff' },
      { background_gradient: true, background_color2: '#ff00ff', background_direction: 'to right', background_pct: 35 },
      { image_background: '#ff00ff' }, { image_gradient: true, image_color2: '#ff00ff' },
      { price_radius: 20, price_skew: 15 }, { price_scale: 70 }, { image_width_pct: 35, image_dy: 8 }
    ];
    const changed = [];
    for (const decoration of cases) changed.push({ decoration, ...(await draw(decoration)) });
    return { plain, changed };
  });
  for (const entry of result.changed) expect(entry.hash, JSON.stringify(entry.decoration)).not.toBe(result.plain.hash);
  expect(result.changed[0].geometry).toEqual(result.plain.geometry);
});

test('TC-F36-01/02: zentraler Homepage-Designer wirkt in Kundensitzung, Flyer bleiben erhalten', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  const action = await seed(page, state, { count: 2 });
  const imageId = uid(); state.images.set(imageId, PHOTO); action.draft.items[0].image_id = imageId;
  action.draft.items[1].price_cents = 12345678;
  action.draft.items[1].old_price_cents = 23456789;
  state.published.set(action.id, { id: action.id, data: copy(action.draft) });
  await cms(page);
  await designTab(page, 'cfg-hpang');
  await expect(page.locator('#hpang-preview .an-hp-card')).toHaveCount(3);
  await page.locator('#hpang-cardBg').fill('#eeddcc');
  await page.locator('#hpang-cardBg').dispatchEvent('input');
  await designerTool(page.locator('#cms-cfg-hpang'), 2);
  await page.locator('#hpang-imgSize').fill('110');
  await page.locator('#hpang-imgSize').dispatchEvent('input');
  await page.locator('[data-action=hpangSave]').click();
  await expect.poll(() => state.design.homepage?.cardBg).toBe('#eeddcc');
  expect(state.actions.get(action.id)).toEqual(action);
  const { grid, shell } = await customerView(page);
  await expect(grid.locator('.an-hp-card.an-product')).toHaveCount(action.draft.items.length);
  await expect(grid.locator('canvas')).toHaveCount(0);
  await expect(grid.locator('.an-product img')).toHaveCount(1);
  await expect.poll(() => grid.locator('.an-product img').evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(grid.locator('.an-product img')).toHaveCSS('filter', 'none');
  await expect(grid.locator('.an-hp-card').first()).toHaveCSS('background-color', 'rgb(238, 221, 204)');
  await expect(grid).toContainText('Pfand');
  await expect(grid).toContainText('1 l =');
  const font = await grid.locator('h3').last().evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
  expect(font).toBeLessThanOrEqual(14);
  const overflow = await grid.locator('.an-hp-card').evaluateAll((cards) => cards.some((card) => card.scrollWidth > card.clientWidth + 1));
  expect(overflow).toBe(false);
  const columns = await grid.locator('.an-group-body').first().evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(' ').length);
  expect(columns).toBeGreaterThanOrEqual(2);
  if (page.viewportSize().width === 375) {
    expect((await shell.locator('[data-offer-flyer]').boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  await noOverflow(page);
  await grid.screenshot({ path: test.info().outputPath('homepage-kompakt.png') });
  await shell.locator('[data-offer-flyer]').click();
  await expect(page.getByRole('dialog', { name: 'Original-Angebotsflyer' }).locator('canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Flyer schließen' }).click();
  await expect(shell.locator('[data-offer-flyer]')).toBeFocused();
});

test('TC-F36-04: Homepage-Konfigurations- und Bildfehler sind erneut ladbar', async ({ page }) => {
  const state = await setup(page);
  const action = await seed(page, state, { publish: true });
  const id = uid();
  state.published.get(action.id).data.items[0].image_id = id;
  state.failHomepage = true;
  const { grid } = await customerView(page);
  await expect(grid.getByRole('alert')).toBeVisible();
  state.failHomepage = false;
  await grid.getByRole('button', { name: 'Erneut laden' }).click();
  await expect(grid.locator('.an-product')).toContainText('Bild nicht verfügbar');
  state.images.set(id, PHOTO);
  await grid.locator('.an-product').getByRole('button', { name: 'Erneut laden' }).click();
  await expect(grid.locator('.an-product img')).toHaveCount(1);
  await expect.poll(() => grid.locator('.an-product img').evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
});

test('TC-F36-04: HP-Speicherkonflikt erhält Eingaben, Verwerfen und Reset schreiben nicht', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await setup(page);
  await cms(page); await designTab(page, 'cfg-hpang');
  await expect(page.locator('#hpang-preview .an-hp-card')).toHaveCount(1);
  await page.locator('#hpang-cardBg').fill('#112233');
  state.design.version++;
  await page.locator('[data-action=hpangSave]').click();
  await expect(page.getByRole('dialog')).toContainText('inzwischen geändert');
  await expect(page.locator('#hpang-cardBg')).toHaveValue('#112233');
  expect(state.design.homepage).toBeUndefined();
  await page.getByRole('dialog').getByRole('button', { name: 'Schließen', exact: true }).click();
  await page.locator('[data-designer=homepage] [data-more-actions]').click();
  await page.locator('[data-action=hpangRevert]').click();
  await expect(page.locator('#hpang-cardBg')).toHaveValue('#ffffff');
  await page.locator('[data-designer=homepage] [data-more-actions]').click();
  await page.locator('[data-action=hpangReset]').click();
  expect(state.log.filter((entry) => entry.method === 'PUT')).toHaveLength(1);
});

test('TC-F34-02: Preisbild rendert echte Beträge, Kontur und optionalen durchgestrichenen Stattpreis', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await setup(page);
  await cms(page);
  await expect(page.locator('[data-design-preview] canvas')).toBeVisible();
  const result = await page.evaluate(async () => {
    const M = window.AngeboteModel, proto = CanvasRenderingContext2D.prototype;
    const originals = { fillText: proto.fillText, strokeText: proto.strokeText, stroke: proto.stroke };
    let calls = [];
    proto.fillText = function (value, x, y, ...rest) {
      const box = this.measureText(value), matrix = this.getTransform();
      const top = matrix.transformPoint({ x: x - box.actualBoundingBoxLeft, y: y - box.actualBoundingBoxAscent });
      const bottom = matrix.transformPoint({ x: x + box.actualBoundingBoxRight, y: y + box.actualBoundingBoxDescent });
      calls.push({ kind: 'text', value, color: this.fillStyle, font: this.font, top: top.y, bottom: bottom.y, left: top.x, right: bottom.x });
      return originals.fillText.call(this, value, x, y, ...rest);
    };
    proto.strokeText = function (value, ...args) {
      calls.push({ kind: 'outline', value, color: this.strokeStyle });
      return originals.strokeText.call(this, value, ...args);
    };
    proto.stroke = function (...args) {
      calls.push({ kind: 'line', color: this.strokeStyle });
      return originals.stroke.call(this, ...args);
    };
    const output = [];
    try {
      for (const [price, old] of [[99, null], [299, 549], [1299, 1299], [1234567, 2345678], [299, 199]]) {
        const layout = M.blank('drinks').layout; M.useTemplate(layout, 'price-image');
        Object.assign(layout, { color: '#1234aa', price_background: '#aaff22', price_outline_color: '#ddccff',
          old_price_color: '#112233', price_strike_color: '#ff44aa' });
        const data = M.blank('drinks', layout); data.title = 'Test';
        for (let n = 0; n < 4; n++) data.items.push(Object.assign(M.item(), {
          name: 'Artikel', price_cents: price, old_price_cents: old,
          units: 20, volume_ml: 500, packaging: 'Mehrweg', deposit_cents: 310,
        }));
        M.applyTemplate(data);
        for (const target of ['sheet', 'card', 'single', 'scale']) {
          calls = [];
          const rendered = target === 'sheet' ? await M.render(data, 0, 1)
            : await M.renderTarget(data, target, data.items[0].id, 1);
          const elements = target === 'sheet' ? data.layout.pages[0].elements : data.layout.targets[target][0].elements;
          const priceFields = elements.filter((entry) => entry.type === 'price' && !entry.hidden);
          const ctx = rendered.canvas.getContext('2d'), pixels = ctx.getImageData(0, 0, rendered.canvas.width, rendered.canvas.height).data;
          let bandPixels = 0;
          for (let n = 0; n < pixels.length; n += 4) if (pixels[n] === 170 && pixels[n + 1] === 255 && pixels[n + 2] === 34) bandPixels++;
          output.push({ price, old, target, calls: [...calls], fields: priceFields,
            visibleOldFields: elements.filter((entry) => entry.type === 'old_price' && !entry.hidden).length,
            bandPixels, errors: rendered.errors });
        }
      }
    } finally { Object.assign(proto, originals); }
    return output;
  });
  for (const entry of result) {
    const count = entry.target === 'sheet' ? 4 : 1, euro = Math.floor(entry.price / 100) + '.', cents = String(entry.price % 100).padStart(2, '0');
    const main = entry.calls.filter((call) => call.kind === 'text' && call.value === euro && call.color === '#1234aa');
    const fraction = entry.calls.filter((call) => call.kind === 'text' && call.value === cents && call.color === '#1234aa');
    expect(main).toHaveLength(count); expect(fraction).toHaveLength(count);
    expect(entry.calls.filter((call) => call.kind === 'outline' && call.color === '#ddccff')).toHaveLength(count * 2);
    const comparison = entry.old > entry.price;
    expect(entry.calls.filter((call) => call.kind === 'text' && call.color === '#112233')).toHaveLength(comparison ? count : 0);
    expect(entry.calls.filter((call) => call.kind === 'line' && call.color === '#ff44aa')).toHaveLength(comparison ? count : 0);
    expect(entry.bandPixels > 0).toBe(comparison);
    expect(entry.visibleOldFields).toBe(0);
    for (let i = 0; i < count; i++) {
      expect(main[i].font).toContain('Anton');
      expect(fraction[i].font).toContain('Anton');
      expect(parseFloat(fraction[i].font.match(/[\d.]+px/)[0])).toBeLessThan(parseFloat(main[i].font.match(/[\d.]+px/)[0]));
      expect(fraction[i].bottom).toBeLessThan(main[i].bottom);
      for (const text of [main[i], fraction[i]]) {
        expect(text.left).toBeGreaterThanOrEqual(entry.fields[i].x - 1);
        expect(text.right).toBeLessThanOrEqual(entry.fields[i].x + entry.fields[i].w + 1);
        expect(text.top).toBeGreaterThanOrEqual(entry.fields[i].y - 1);
        expect(text.bottom).toBeLessThanOrEqual(entry.fields[i].y + entry.fields[i].h + 1);
      }
    }
    expect(entry.errors).toEqual([]);
  }
  expect(state.errors).toEqual([]);
});

test('TC-F16-02: Original-Wochenvorschau mit Bild-/Preis-Drehung, Skalierung und Touch-Verschieben am Griff', async ({ page }) => {
  const state = await setup(page), head = await editSeed(page, state, { kind: 'weekly' });
  await page.locator('[data-step=design]').first().click(); await templatePanel(page); await page.locator('#an-defaults').click();
  await page.getByRole('dialog').getByRole('button', { name: 'CMS-Vorlage übernehmen', exact: true }).click();
  await page.locator('[data-editor-panel-tab=element]').click();
  await workspaceView(page.locator('#an-root'), 'split');
  const host = page.locator('.an-weekly-surface'), tools = page.locator('#an-inspector .an-weekly-tools');
  const imageId = await tools.locator('option', { hasText: 'Produktbild' }).first().getAttribute('value');
  await tools.locator('select').first().selectOption(imageId);
  await tools.getByRole('button', { name: 'Vorschauelement nach rechts drehen', exact: true }).click();
  await tools.getByRole('button', { name: 'Vorschauelement vergrößern', exact: true }).click();
  const hit = host.locator('[data-preview-move]'), box = await hit.boundingBox();
  await hit.dispatchEvent('pointerdown', { pointerId: 72, pointerType: 'touch', button: 0, clientX: box.x + 5, clientY: box.y + 5 });
  await page.dispatchEvent('body', 'pointermove', { pointerId: 72, pointerType: 'touch', clientX: box.x + 15, clientY: box.y + 12 });
  await page.dispatchEvent('body', 'pointerup', { pointerId: 72, pointerType: 'touch' });
  const priceId = await tools.locator('option', { hasText: /^Preis/ }).first().getAttribute('value');
  await tools.locator('select').first().selectOption(priceId);
  await tools.getByRole('button', { name: 'Vorschauelement nach rechts drehen', exact: true }).click();
  await tools.getByRole('button', { name: 'Vorschauelement vergrößern', exact: true }).click();
  const handle = host.locator('[data-preview-resize]'), handleBox = await handle.boundingBox();
  await handle.dispatchEvent('pointerdown', { pointerId: 73, pointerType: 'touch', button: 0, clientX: handleBox.x + 10, clientY: handleBox.y + 10 });
  await page.dispatchEvent('body', 'pointermove', { pointerId: 73, pointerType: 'touch', clientX: handleBox.x + 18, clientY: handleBox.y + 18 });
  await page.dispatchEvent('body', 'pointerup', { pointerId: 73, pointerType: 'touch' });
  await saveDraft(page);
  const overrides = Object.values(state.actions.get(head.id).draft.layout.cms.plakat_article_overrides)[0];
  expect(overrides.imgRot).toBe(-15); expect(overrides.imgScale).toBeCloseTo(110);
  expect(overrides.imgDx).toBeGreaterThan(0); expect(overrides.imgDy).toBeGreaterThan(0);
  expect(overrides.priceRot).toBe(15); expect(overrides.priceScale).toBeGreaterThan(110);
  await page.reload(); await page.locator('[data-open="' + head.id + '"]').click();
  await stepTab(page, 'design');
  await workspaceView(page.locator('#an-root'), 'split');
  await expect(page.locator('.an-weekly-surface canvas')).toBeVisible();
  await noOverflow(page);
  expect(state.errors).toEqual([]);
});

test('TC-F7-03: Angebotseditor behält Undo und Redo nach Speicherung einer Aktion', async ({ page }) => {
  const state = await setup(page);
  const head = await seed(page, state, { kind: 'drinks' });
  await openEditor(page, head);
  const root = page.locator('#an-root');
  await stepTab(page, 'design'); await selectActionTarget(root, 'card'); await templatePanel(page);
  const color = root.locator('.an-price-panel [data-style=price_background]');
  await expect(color).toBeVisible();
  const original = await color.inputValue();
  await color.fill('#123456');
  await saveDraft(page);
  const saved = structuredClone(state.actions.get(head.id).draft);
  const writes = state.log.filter((entry) => entry.method === 'PUT').length;
  const undo = root.locator('[data-history=undo]:visible,[data-motiv-history=undo]:visible').first();
  const redo = root.locator('[data-history=redo]:visible,[data-motiv-history=redo]:visible').first();
  await undo.click();
  await expect(root.locator('#an-style-controls [data-style=price_background]')).toHaveValue(original);
  expect(state.actions.get(head.id).draft).toEqual(saved);
  await redo.click();
  await expect(root.locator('#an-style-controls [data-style=price_background]')).toHaveValue('#123456');
  expect(state.log.filter((entry) => entry.method === 'PUT')).toHaveLength(writes);
  await undo.click();
  await saveDraft(page);
  if (!(await root.locator('[data-more-actions]').isVisible())) await workspaceView(root, 'inputs');
  await root.locator('[data-more-actions]').click();
  await root.locator('#an-reload-saved').click();
  await expect(redo).toBeEnabled();
  await redo.click();
  await expect(root.locator('#an-style-controls [data-style=price_background]')).toHaveValue('#123456');
  expect(state.log.filter((entry) => entry.method === 'PUT')).toHaveLength(writes + 1);
  expect(state.errors).toEqual([]);
});

test('TC-F5-03: freie Aktionselemente zeigen und bearbeiten dieselben tatsächlichen Objektwerte', async ({ page }) => {
  const state = await setup(page), head = await seed(page, state, { kind: 'drinks' });
  await openEditor(page, head);
  const root = page.locator('#an-root');
  await stepTab(page, 'design'); await selectActionTarget(root, 'card'); await templatePanel(page);
  await root.locator('[data-editor-panel-tab=element]').click();
  await root.locator('details.an-preview-selection>summary').click();
  const button = root.getByRole('button', { name: /(?:Produktbild|Bild)(?: · 1)? einstellen$/ }).first();
  await button.click();
  const panel = root.locator('.an-object-inline:not([hidden])');
  await panel.locator('.an-preview-properties>summary').click();
  const x = panel.locator('[data-preview-property=x]'), rotation = panel.locator('[data-preview-property=rotation]');
  const initialX = Number(await x.inputValue()), initialRotation = Number(await rotation.inputValue());
  const puts = state.log.filter((entry) => entry.method === 'PUT').length;
  await expect(root.locator('[data-history=undo]:visible,[data-motiv-history=undo]:visible').first()).toBeDisabled();
  await rotation.fill(String(initialRotation + 11));
  await root.locator('[data-nudge="5,0"]').click();
  await expect.poll(async () => Number(await x.inputValue())).toBeCloseTo(initialX + 5, 1);
  const source = () => root.locator('#an-stage-canvas').evaluate((canvas) =>
    canvas._offerElements.find((element) => element.type === 'image'));
  await expect.poll(async () => (await source()).rotation).toBeCloseTo(initialRotation + 11, 1);
  await root.locator('[data-history=undo]:visible,[data-motiv-history=undo]:visible').first().click();
  await expect.poll(async () => Number(await x.inputValue())).toBeCloseTo(initialX, 1);
  await root.locator('[data-history=redo]:visible,[data-motiv-history=redo]:visible').first().click();
  await expect.poll(async () => Number(await x.inputValue())).toBeCloseTo(initialX + 5, 1);
  expect(state.log.filter((entry) => entry.method === 'PUT')).toHaveLength(puts);
  expect(state.errors).toEqual([]);
});

test('TC-F5-03: Wochenaktions-Properties und bestehende Artikelpositionen folgen Vorschau und History', async ({ page }, testInfo) => {
  const state = await setup(page);
  await editSeed(page, state, { kind: 'weekly' });
  const root = page.locator('#an-root');
  await stepTab(page, 'design'); await templatePanel(page);
  await root.locator('#an-defaults').click();
  await page.getByRole('dialog').getByRole('button', { name: 'CMS-Vorlage übernehmen', exact: true }).click();
  await root.locator('[data-editor-panel-tab=element]').click();
  const surface = root.locator('.an-weekly-picture'), tools = root.locator('#an-inspector .an-weekly-tools');
  const id = await tools.locator('option', { hasText: 'Produktbild' }).first().getAttribute('value');
  await tools.locator('select').first().selectOption(id);
  const collapse = root.locator('[data-sheet-close]');
  if (await collapse.isVisible()) await collapse.click();
  const imageChip = root.locator('[data-sheet-chip=image]');
  if (await imageChip.isVisible()) await imageChip.click();
  else {
    await root.getByRole('button', { name: 'Werkzeuge zum gewählten Element', exact: true }).click();
    await surface.locator('[data-cm-props]').click();
  }
  const panel = root.locator('.an-object-inline:not([hidden])');
  await panel.locator('.an-preview-properties>summary').click();
  const field = key => panel.locator('[data-preview-property=' + key + ']');
  const rotation = Number(await field('rotation').inputValue());
  const exact = root.locator('[data-cms-override=imgRot]'), original = Number(await exact.inputValue());
  const writes = state.log.filter(entry => entry.method === 'PUT').length;
  await expect(field('rotation')).toBeVisible();
  await field('rotation').fill(String(rotation + 9));
  await expect(exact).toHaveValue(String(original - 9));
  await expect.poll(async () => surface.locator('canvas').evaluate((node, id) =>
    node._offerElements.find(entry => entry.id === id).rotation, id)).toBeCloseTo(rotation + 9, 1);
  const scale = Number(await field('scale').inputValue());
  await panel.locator('[data-preview-transform=larger]').click();
  await expect.poll(async () => Number(await field('scale').inputValue())).toBeCloseTo(scale * 1.1, 1);
  await expect(root.locator('[data-cms-override=imgScale]')).toHaveValue(String(scale * 1.1));
  await root.locator('[data-history=undo]:visible,[data-motiv-history=undo]:visible').first().click();
  await expect.poll(async () => Number(await field('scale').inputValue())).toBeCloseTo(scale, 1);
  await expect(root.locator('[data-cms-override=imgScale]')).toHaveValue(String(scale));
  await root.locator('[data-history=redo]:visible,[data-motiv-history=redo]:visible').first().click();
  await expect.poll(async () => Number(await field('scale').inputValue())).toBeCloseTo(scale * 1.1, 1);
  await panel.locator('[data-preview-property=x]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('wochenaktion-objektwerte-aktuell.png') });
  expect(state.log.filter(entry => entry.method === 'PUT')).toHaveLength(writes);
  expect(state.errors).toEqual([]);
});

test('TC-F1-03: Angebotseditor teilt Tabnavigation und Fokusbedienung mit dem CMS-Workspace', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page), head = await editSeed(page, state, { kind: 'weekly' });
  await page.locator('[data-step=design]').first().click();
  const root = page.locator('#an-root'), element = root.locator('[data-editor-panel-tab=element]');
  const design = root.locator('[data-editor-panel-tab=design]');
  if (!(await element.isVisible())) {
    await expect(root.locator('.an-motiv-sheet-head')).toBeVisible();
    await expect(root.locator('.an-sheet-chips')).toBeVisible();
    expect(state.actions.get(head.id).draft.items).toHaveLength(1);
    expect(state.errors).toEqual([]);
    return;
  }
  await expect(element).toBeVisible();
  await element.focus();
  await page.keyboard.press('ArrowRight');
  await expect(design).toHaveAttribute('aria-selected', 'true');
  await expect(design).toBeFocused();
  await expect(root.locator('[data-editor-panel=design]')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(element).toHaveAttribute('aria-selected', 'true');
  await expect(root.locator('[data-editor-panel=element]')).toBeVisible();
  expect(state.actions.get(head.id).draft.items).toHaveLength(1);
  expect(state.errors).toEqual([]);
});

test('TC-F16-03: gemeinsamer Ersparnismarker erscheint auch nach später eingetragenem Stattpreis', async ({ page }) => {
  await setup(page);
  const output = await page.evaluate(async () => {
    const M = window.AngeboteModel, R = window.WochenangeboteRenderer, original = R.create, calls = [];
    R.create = function (env) {
      const renderer = original(env), draw = renderer.drawSavingsBurst;
      renderer.drawSavingsBurst = function (...args) { calls.push({ text: args[5], config: args[7] }); return draw(...args); };
      return renderer;
    };
    try {
      const data = M.blank('drinks'), it = M.item();
      Object.assign(it, { name: 'Getränk', price_cents: 1000, old_price_cents: null, units: 20, volume_ml: 500, packaging: 'Mehrweg', deposit_cents: 310 });
      data.items.push(it); M.applyTemplate(data);
      await M.render(data, 0, 1); const withoutSavings = calls.length;
      it.old_price_cents = 2000;
      data.layout.marker_type = 'heart'; data.layout.marker_palette = 'ocean-blue'; data.layout.marker_scale = 140;
      const first = (await M.render(data, 0, 1)).canvas.toDataURL();
      const after = calls.slice();
      data.layout.marker_type = 'flag';
      const second = (await M.render(data, 0, 1)).canvas.toDataURL();
      return { withoutSavings, after, differs: first !== second };
    } finally { R.create = original; }
  });
  expect(output.withoutSavings).toBe(0);
  expect(output.after).toHaveLength(1);
  expect(output.after[0]).toMatchObject({ text: '-50%', config: { savingsMarkerType: 'heart', savingsPalette: 'ocean-blue' } });
  expect(output.differs).toBe(true);
});

test('TC-F14-01/03: neue Wochenaktion übernimmt echte CMS-Einstellungen als unveränderlichen Snapshot', async ({ page }) => {
  const state = await setup(page);
  state.cmsDesign = {
    design_config: { plakatTemplate: 'classic-red', flyerTemplate: 'modern-mag-xl',
      plakat_decoBgColor: '#f0e2d3', flyer_decoTitleColor: '#0066aa',
      plakat_tagShape: 'ticket', priceFontFlyer: 62, plakat_showTexture: false, flyer_showTexture: false },
    plakat_article_overrides: { 'unser_testgetränk': { imgDx: 27, imgRot: 12 }, unrelated: { imgDx: 99 } },
    flyer_article_overrides: { 'unser_testgetränk': { priceDy: -18 } },
  };
  await page.getByRole('button', { name: '+ Wochenaktion anlegen' }).click();
  await page.getByRole('button', { name: '+ Aus Artikelstamm wählen' }).click();
  await page.getByRole('button', { name: /Unser Testgetränk/ }).click();
  await page.getByRole('button', { name: /Auswahl übernehmen/ }).click();
  await page.locator('#an-items').getByLabel('Angebotspreis €', { exact: true }).fill('9,99');
  await page.locator('#an-items').getByLabel('Angebotspreis €', { exact: true }).blur();
  await page.locator('[data-step=design]').first().click();
  await expect(page.locator('[data-cms-config=flyerTemplate]')).toHaveValue('modern-mag-xl');
  await expect(page.locator('[data-cms-config=plakat_tagShape]')).toHaveValue('ticket');
  await expect(page.locator('[data-cms-override=imgDx]')).toHaveValue('27');
  await expect(page.locator('#an-hit-layer button')).toHaveCount(0);
  await noOverflow(page);
  await saveDraft(page);
  const head = [...state.actions.values()][0], snapshot = copy(head.draft.layout.cms);
  expect(snapshot.config.plakat_decoBgColor).toBe('#f0e2d3');
  expect(snapshot.plakat_article_overrides.unrelated).toBeUndefined();
  expect(snapshot.flyer_article_overrides['unser_testgetränk'].priceDy).toBe(-18);
  state.cmsDesign.design_config.flyerTemplate = 'dark-modern';
  await page.reload(); await page.locator('[data-open="' + head.id + '"]').click();
  await page.locator('[data-step=design]').first().click();
  await expect(page.locator('[data-cms-config=flyerTemplate]')).toHaveValue('modern-mag-xl');
  expect(state.actions.get(head.id).draft.layout.cms).toEqual(snapshot);
  expect(state.errors).toEqual([]);
});

test('TC-F14-01..02: Wochenposter und Einzelflyer entsprechen pixelgenau den gemeinsamen Originalfunktionen', async ({ page }) => {
  const state = await setup(page), imageId = uid(); state.images.set(imageId, PHOTO);
  state.cmsDesign.design_config = { plakat_showTexture: false, flyer_showTexture: false };
  const result = await page.evaluate(async ({ imageId, templates }) => {
    const M = window.AngeboteModel, R = window.WochenangeboteRenderer, data = M.blank('weekly');
    for (let n = 0; n < 7; n++) Object.assign(data.items[data.items.push(M.item()) - 1], {
      name: 'Artikel ' + (n + 1), description: 'Regional 500 g', price_cents: 249,
      old_price_cents: 399, image_id: imageId,
    });
    await M.adoptWeekly(data);
    const logo = await M.image('logo'), photo = await M.image(imageId);
    const encode = (img) => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); return c.toDataURL(); };
    const comparisons = [];
    for (const id of templates) {
      data.layout.cms.config.plakatTemplate = id; data.layout.cms.config.flyerTemplate = id;
      const cfg = data.layout.cms.config, renderer = R.create({
        cfgGet: () => cfg, logo: encode(logo), flyerArtOverrideGet: () => null, plakatArtOverrideGet: () => null,
      });
      const originals = data.items.slice(0, 6).map((it) => ({
        produkt: it.name, details: it.description, preis: 2.49, statt_preis: 3.99, bild_data: encode(photo),
      }));
      const action = { von: data.valid_from, bis: data.valid_to, items: originals };
      const poster = await new Promise((resolve) => renderer.drawAngebotPlakat(action, originals, originals.map(() => photo), resolve, cfg, { scale: 1, returnCanvas: true }));
      const single = await renderer.generateEinzelflyer(originals[0], action, cfg, { scale: 1 });
      const adapted = await M.render(data, 0, 1), adaptedSingle = await M.renderTarget(data, 'single', data.items[0].id, 1);
      comparisons.push({ id, poster: poster.toDataURL() === adapted.canvas.toDataURL(), single: single.toDataURL() === adaptedSingle.canvas.toDataURL(),
        cards: poster._offerCards.length, columns: [...new Set(poster._offerCards.map((rect) => rect.x))].length });
    }
    return { comparisons, pages: data.layout.pages.length, next: (await M.render(data, 1, 1)).canvas._offerCards.length };
  }, { imageId, templates: ORIGINAL_TEMPLATES });
  expect(result.pages).toBe(2); expect(result.next).toBe(1);
  for (const comparison of result.comparisons) expect(comparison, comparison.id).toMatchObject({ poster: true, single: true, cards: 6, columns: 2 });
  expect(state.errors).toEqual([]);
});

test('TC-F14-03: alte freie Wochenlayouts bleiben erhalten; Übernahme nur bestätigt, Ladefehler sichtbar', async ({ page }) => {
  const state = await setup(page), head = await editSeed(page, state, { kind: 'weekly' });
  await saveDraft(page); expect(state.actions.get(head.id).draft.layout.cms).toBeUndefined();
  await page.locator('[data-step=design]').first().click(); await templatePanel(page);
  await page.locator('#an-defaults').click();
  await page.getByRole('dialog').getByRole('button', { name: 'CMS-Vorlage übernehmen', exact: true }).click();
  await templatePanel(page);
  await expect(page.locator('.an-style-families:visible')).toBeVisible();
  await expect(page.locator('[data-cms-config=plakatTemplate]')).toHaveValue('classic-red');
  await saveDraft(page); expect(state.actions.get(head.id).draft.layout.cms.config.plakatTemplate).toBe('classic-red');
  await page.locator('#an-overview').click();
  state.failCmsDesign = true;
  await page.getByRole('button', { name: '+ Wochenaktion anlegen' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(state.actions.size).toBe(1);
});

test('TC-F14-04: Kioskmenü und ungespeicherter Angebotsentwurf bleiben beim Reiterwechsel erhalten', async ({ page }) => {
  const state = await setup(page);
  await page.addInitScript((hash) => sessionStorage.setItem('cms_auth_ok', hash), require('./_kiosk-angemeldet').PW_HASH);
  await page.goto(BASE + '/kiosk.html?bestand=1');
  await page.locator('.k-tab[data-tab=angebote]').click();
  await expect(page).toHaveURL(/kiosk\.html/);
  await expect(page.locator('#panel-angebote')).toBeVisible();
  await page.getByRole('button', { name: '+ Getränkeaktion anlegen' }).click();
  const meta = page.locator('#an-action-meta');
  if (!(await meta.evaluate((node) => node.open))) await page.locator('#an-action-meta>summary').click();
  await page.locator('#an-title').fill('Ungespeicherter Kioskentwurf'); await page.locator('#an-title').blur();
  await page.locator('.k-tab[data-tab=getraenke]').click();
  await expect(page.locator('#panel-angebote')).toBeHidden();
  await page.locator('.k-tab[data-tab=angebote]').click();
  await expect(page.locator('#an-title')).toHaveValue('Ungespeicherter Kioskentwurf');
  await expect(page.locator('.k-tab[data-tab=getraenke]')).toBeVisible();
  expect(await page.evaluate(() => window.KAngebote.hasUnsavedChanges())).toBe(true);
  await noOverflow(page);
  const clipped = await page.locator('#panel-angebote button').evaluateAll((buttons) => buttons.filter((button) => {
    const r = button.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && (r.left < -1 || r.right > innerWidth + 1);
  }).map((button) => button.textContent));
  expect(clipped, 'abgeschnittene Buttons').toEqual([]);
  await page.screenshot({ path: test.info().outputPath('angebote-im-kiosk.png') });
  expect(state.log.filter((r) => r.method !== 'GET' && r.path.startsWith('/api/angebote-'))).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F15-01..02: kompakte Übersicht mit Wochenfiltern und Direktaktionen ohne implizite Freigabe', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page), current = await seed(page, state, { count: 2, publish: true, title: 'Aktuelle Aktion' });
  const next = await seed(page, state, { title: 'Nächste Aktion' });
  next.draft.valid_from = '2026-11-23'; next.draft.valid_to = '2026-11-29';
  current.draft.valid_to = '2026-11-22';
  await page.reload();
  await expect(page.locator('.an-overview')).toHaveCount(0);
  const row = page.locator('[data-action-id="' + current.id + '"]');
  for (const name of ['Bearbeiten', 'Vorschau', 'Teilen', 'Waage', 'Duplizieren', 'Aktion löschen']) await expect(row.getByRole('button', { name, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Diese Woche', exact: true }).click();
  await expect(row).toBeVisible(); await expect(page.locator('[data-action-id="' + next.id + '"]')).toBeHidden();
  await page.getByRole('button', { name: 'Nächste Woche', exact: true }).click(); await expect(row).toBeHidden();
  await page.getByRole('button', { name: 'Alle', exact: true }).click();
  await noOverflow(page);
  const height = await row.evaluate((el) => el.getBoundingClientRect().height);
  expect(height).toBeLessThan(page.viewportSize().width >= 1200 ? 85 : 215);
  await page.screenshot({ path: test.info().outputPath('kompakte-angebotsuebersicht.png') });
  await row.getByRole('button', { name: 'Vorschau', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Aktionsvorschau' }).locator('canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Vorschau schließen' }).click();
  /* navigator.share bleibt in kopflosen Umgebungen ohne Freigabe-Oberfläche
     hängen (die App fängt das mit einem Zeitlimit ab) - für den Test direkt
     auf den Dialog-Fallback führen. */
  await page.evaluate(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); });
  await row.getByRole('button', { name: 'Teilen', exact: true }).click();
  await page.clock.runFor(2000); /* eingefrorene Uhr: das Vorschaubild (canvas.toBlob) braucht einen Takt */
  const shareDialog = page.getByRole('dialog', { name: 'Angebot teilen' });
  await expect(shareDialog).toBeVisible({ timeout: 15000 });
  const download = page.waitForEvent('download'); await shareDialog.getByRole('button', { name: 'Herunterladen', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('Angebot-1.png');
  await shareDialog.getByRole('button', { name: 'Schließen', exact: true }).click();
  await row.getByRole('button', { name: 'Aktion löschen', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Abbrechen', exact: true }).click();
  expect(state.actions.has(current.id)).toBe(true);
  await row.getByRole('button', { name: 'Aktion löschen', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Aktion löschen', exact: true }).click();
  await expect(row).toHaveCount(0); expect(state.published.has(current.id)).toBe(false);
  expect(state.log.filter((r) => r.params.action === 'publish')).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F1-02..03/F2-01..03/F4-01: Artikelstamm, eigene Angebotspreise, Pfand und unvollständiger Entwurf', async ({ page }) => {
  const state = await setup(page);
  await page.getByRole('button', { name: '+ Getränkeaktion anlegen' }).click();
  await page.getByRole('button', { name: '+ Aus Artikelstamm wählen' }).click();
  await page.getByRole('button', { name: /Unser Testgetränk/ }).click();
  await page.getByRole('button', { name: /Auswahl übernehmen/ }).click();
  await expect(page.locator('#an-items')).toContainText('Unser Testgetränk');
  await saveDraft(page);
  const draft = [...state.actions.values()][0];
  expect(draft.draft.items[0].price_cents).toBeNull();
  expect(JSON.stringify(draft)).not.toContain('14.99');
  await page.getByRole('button', { name: '3 · Ausgeben' }).click();
  await outputAction(page, '[data-output-publish]');
  await expect(page.locator('dialog[open]')).toContainText('Angebotspreis');
  await page.locator('dialog[open]').getByRole('button', { name: 'Schließen', exact: true }).click();
  expect(state.published.size).toBe(0);
  await page.locator('[data-output-back]').click();
  await page.getByRole('button', { name: '1 · Artikel und Bilder' }).click();
  await page.locator('#an-items button[data-edit-item]').click();
  await page.locator('dialog[open]').getByLabel('Angebotspreis €', { exact: true }).fill('12.49');
  await page.locator('dialog[open] [data-item-field="packaging"]').selectOption('Mehrweg');
  await page.locator('dialog[open] [data-item-field="deposit_mode"]').selectOption('no');
  await expect(page.locator('dialog[open] [data-item-field="deposit_cents"]')).toHaveValue('0.00');
  await expect(page.locator('dialog[open] [data-item-field="deposit_cents"]')).toBeDisabled();
  await page.locator('dialog[open] [data-item-field="deposit_mode"]').selectOption('yes');
  await page.locator('dialog[open] [data-item-field="deposit_cents"]').fill('3.10');
  await page.locator('dialog[open] [data-item-field="deposit_cents"]').blur();
  await page.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(page.locator('[data-unit-price]')).toContainText('1,25 €/l');
  await page.locator('#an-items .an-item-menu summary').click();
  await page.locator('#an-items button[data-highlight]').click();
  await saveDraft(page);
  expect([...state.actions.values()][0].draft.items[0]).toMatchObject({ price_cents: 1249, deposit_cents: 310, highlight: true });
  expect([...state.actions.values()][0].draft.items[0].image_id).toMatch(/^[a-f0-9]{32}$/);
  expect(state.log.filter((r) => r.method !== 'GET' && !r.path.startsWith('/api/angebote-') && !r.read_only_lookup)).toEqual([]);
  expect(state.log.some((r) => r.path === '/api/getraenke-artikel')).toBe(false);
  await noOverflow(page);
  expect(state.errors).toEqual([]);
});

test('TC-F11: vier getrennte Ausgaben bearbeiten, speichern und als Kiosk-Kachel veröffentlichen', async ({ page }) => {
  const state = await setup(page), head = await editSeed(page, state);
  const itemId = head.draft.items[0].id;
  const cardName = head.draft.layout.targets.card[0].elements.find((element) => element.type === 'name');
  const singleName = head.draft.layout.targets.single[0].elements.find((element) => element.type === 'name');

  await page.getByRole('button', { name: '2 · Frei gestalten' }).click();
  for (const [target, width, height] of [['card', 630, 720], ['single', 1200, 1695], ['scale', 1200, 693], ['sheet', 1191, 1685]]) {
    await page.locator('[data-layout-target="' + target + '"]').click();
    await expect.poll(() => page.locator('#an-stage-canvas').evaluate((canvas) => [canvas.width, canvas.height]))
      .toEqual([width, height]);
  }
  await page.locator('[data-layout-target="card"]').click();
  await page.getByLabel('Gestaltungselement').selectOption(cardName.id);
  await page.getByLabel('Position X', { exact: true }).fill('130');
  await page.getByLabel('Position X', { exact: true }).blur();
  await saveDraft(page);
  const saved = state.actions.get(head.id).draft;
  expect(saved.layout.targets.card[0].elements.find((element) => element.id === cardName.id).x).toBe(130);
  expect(saved.layout.targets.single[0].elements.find((element) => element.id === singleName.id).x).toBe(330);
  expect(saved.layout.pages[0].elements.some((element) => element.type === 'name' && element.x === 130)).toBe(false);

  await page.getByRole('button', { name: '3 · Ausgeben' }).click();
  await page.locator('[data-output-target]').selectOption('single');
  await page.locator('[data-cms-print]').click();
  await expect.poll(() => page.evaluate(() => window.__printCalled || 0)).toBe(1);
  const singlePrint = await page.locator('#an-print img').evaluate((image) => [image.naturalWidth, image.naturalHeight]);
  expect(singlePrint).toEqual([1600, 2260]);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await outputAction(page, '[data-output-publish]');
  await page.locator('dialog[open]').getByRole('button', { name: 'Jetzt freigeben' }).click();
  const customer = await customerView(page);
  await expect(customer.shell.locator('[data-offer-kind]')).toHaveCount(0);
  const card = customer.grid.locator('.an-product').first();
  await expect(card).toContainText('12,49 €');
  await expect(card.locator('.an-hp-price')).toBeVisible();
  await expect(card.locator('canvas')).toHaveCount(0);
  expect(state.published.get(head.id).data.layout.targets.card[0].elements.find((element) => element.id === cardName.id).x).toBe(130);
  expect(state.errors).toEqual([]);
});

test('TC-F11-legacy: veröffentlichte Aktionen ohne Ziellayout zeigen kompakte Homepage-Karten', async ({ page }) => {
  const state = await setup(page), head = await seed(page, state, { publish: true });
  delete head.draft.layout.targets;
  delete state.published.get(head.id).data.layout.targets;
  const { grid, shell } = await customerView(page);
  await expect(shell.locator('[data-offer-kind]')).toHaveCount(0);
  const card = grid.locator('.an-product').last();
  await expect(card.locator('.an-hp-price')).toBeVisible();
  await expect(card.locator('canvas')).toHaveCount(0);
});

for (const kind of ['weekly', 'drinks']) {
  test(`TC-F11-05: ${kind} direkt ohne Pflichtdialog bearbeiten und speichern`, async ({ page }) => {
    const state = await setup(page), head = await seed(page, state, { kind, count: 2, publish: true });
    head.draft.items[0].retail_price_cents = 1499;
    const published = copy(state.published.get(head.id));
    await page.reload(); await page.locator('[data-open="' + head.id + '"]').click();
    await expect(page.locator('#an-root')).toHaveAttribute('aria-busy', 'false');
    let rows = page.locator('#an-items .an-item'), first = rows.first(), second = rows.nth(1);
    await first.getByLabel('Artikelname', { exact: true }).fill('Erster Artikel');
    await page.keyboard.press('Tab');
    await expect(first.getByLabel('Angebotspreis €', { exact: true })).toBeFocused();
    await first.getByLabel('Angebotspreis €', { exact: true }).fill('8,00');
    await page.keyboard.press('Tab');
    await expect(first.getByLabel('Stattpreis / UVP €', { exact: true })).toBeFocused();
    await first.getByLabel('Stattpreis / UVP €', { exact: true }).fill('10,00');
    await page.keyboard.press('Tab');
    await expect(first.getByLabel('Beschreibung / Inhalt', { exact: true })).toBeFocused();
    await first.getByLabel('Beschreibung / Inhalt', { exact: true }).fill('Direkt erfasst');
    await second.getByLabel('Angebotspreis €', { exact: true }).fill('9.49');
    await second.getByLabel('Angebotspreis €', { exact: true }).blur();
    await expect(first.locator('[data-item-values]')).toContainText('Rabatt: −20 %');
    await expect(first.locator('[data-item-values]')).toContainText('Stamm-VK: 14,99 €');
    if (kind === 'drinks') {
      await first.locator('.an-item-extra>summary').click();
      await first.getByLabel('Anzahl Flaschen / Einheiten', { exact: true }).fill('8');
      await first.getByLabel('Liter je Einheit', { exact: true }).fill('1');
      await first.getByLabel('Liter je Einheit', { exact: true }).blur();
      await first.getByRole('combobox', { name: 'Gebindeart', exact: true }).selectOption('Einweg');
      await first.getByRole('combobox', { name: 'Pfandentscheidung', exact: true }).selectOption('no');
      await expect(first.getByLabel('Gesamtpfand €', { exact: true })).toBeDisabled();
      await expect(first.locator('[data-unit-price]')).toContainText('1,00 €/l');
      await first.getByRole('combobox', { name: 'Pfandentscheidung', exact: true }).selectOption('yes');
      await expect(first.getByLabel('Gesamtpfand €', { exact: true })).toHaveValue('');
      await first.getByLabel('Gesamtpfand €', { exact: true }).fill('2,00');
      await first.getByLabel('Gesamtpfand €', { exact: true }).blur();
    }
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await noOverflow(page);
    await first.screenshot({ path: test.info().outputPath('artikel-direktbearbeitung.png') });
    await first.locator('[data-edit-item]').click();
    await expect(page.locator('dialog[open] [data-item-field=name]')).toHaveValue('Erster Artikel');
    await expect(page.locator('dialog[open] [data-item-field=price_cents]')).toHaveValue('8,00');
    await page.getByRole('button', { name: 'Artikelbearbeitung schließen' }).click();
    await saveDraft(page);
    const saved = state.actions.get(head.id).draft;
    expect(saved.items[0]).toMatchObject({ name: 'Erster Artikel', description: 'Direkt erfasst', price_cents: 800, old_price_cents: 1000, retail_price_cents: 1499 });
    expect(saved.items[1].price_cents).toBe(949);
    if (kind === 'drinks') expect(saved.items[0]).toMatchObject({ units: 8, volume_ml: 1000, packaging: 'Einweg', deposit_free: false, deposit_cents: 200 });
    expect(state.published.get(head.id)).toEqual(published);
    await page.reload(); await page.locator('[data-open="' + head.id + '"]').click();
    first = page.locator('#an-items .an-item').first();
    await expect(first.getByLabel('Angebotspreis €', { exact: true })).toHaveValue('8,00');
    await expect(first.getByLabel('Beschreibung / Inhalt', { exact: true })).toHaveValue('Direkt erfasst');
    expect(state.log.filter((r) => r.method !== 'GET' && !r.path.startsWith('/api/angebote-') && !r.read_only_lookup)).toEqual([]);
    expect(state.errors).toEqual([]);
  });
}

for (const paste of [false, true]) {
  test(`TC-F2-04/06: eigenes Produktbild aus ${paste ? 'Zwischenablage' : 'Datei'} in SharePoint und privater Vorschau`, async ({ page }) => {
    const state = await setup(page, { privateImages: true });
    const head = await editSeed(page, state);
    await page.locator('#an-root[aria-busy=false]').waitFor();
    await page.locator('[data-edit-item]').first().click();
    const dialog = page.locator('.an-item-dialog');
    await dialog.locator('.an-extra-fields > summary').click();
    await dialog.locator('[data-item-field=barcode]').fill('42043362');
    if (paste) {
      await dialog.locator('[data-image-paste]').click();
      await page.evaluate((base64) => {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const clipboardData = new DataTransfer();
        clipboardData.items.add(new File([bytes], 'produkt.png', { type: 'image/png' }));
        document.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
      }, PHOTO.toString('base64'));
    } else {
      await dialog.locator('input[type=file]').setInputFiles({ name: 'produkt.png', mimeType: 'image/png', buffer: PHOTO });
    }
    await dialog.locator('[data-item-save]').click();
    await expect(dialog).toHaveCount(0);
    const writes = state.log.filter((r) => r.path === '/api/werbebilder' && !r.read_only_lookup);
    expect(writes).toHaveLength(1);
    expect(writes[0].body).toMatchObject({ dl_artikelnummer: '42043362', dl_bild_base64: 'data:image/png;base64,' + PHOTO.toString('base64') });
    const thumb = page.locator('.an-item-thumb').first();
    await expect.poll(() => thumb.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    await saveDraft(page);
    expect(state.actions.get(head.id).draft.items[0].image_id).toBeTruthy();
    await page.locator('[data-edit-item]').first().click();
    await expect.poll(() => page.locator('.an-image-preview img').evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    expect(state.errors).toEqual([]);
  });
}

test('TC-F2-05: SharePoint-Fehler lässt Produktbilddialog mit Hinweis offen', async ({ page }) => {
  const state = await setup(page);
  await editSeed(page, state);
  await page.locator('#an-root[aria-busy=false]').waitFor();
  await page.locator('[data-edit-item]').first().click();
  const dialog = page.locator('.an-item-dialog');
  await dialog.locator('.an-extra-fields > summary').click();
  await dialog.locator('[data-item-field=barcode]').fill('42043362');
  await dialog.locator('input[type=file]').setInputFiles({ name: 'produkt.png', mimeType: 'image/png', buffer: PHOTO });
  state.failMasterUpload = true;
  const before = state.log.filter((r) => r.path === '/api/angebote-bilder' && r.method === 'POST').length;
  await dialog.locator('[data-item-save]').click();
  await expect(dialog.locator('[data-image-status]')).toContainText('nicht in StrichcodeBilder gespeichert');
  await expect(dialog).toBeVisible();
  expect(state.log.filter((r) => r.path === '/api/angebote-bilder' && r.method === 'POST')).toHaveLength(before);
  state.failMasterUpload = false;
  await dialog.locator('[data-item-save]').click();
  await expect(dialog).toHaveCount(0);
});

test('TC-F11-07: Liter in Liste und Dialog mit Komma eingeben, anzeigen und speichern', async ({ page }) => {
  const state = await setup(page), head = await editSeed(page, state, { publish: true });
  const published = copy(state.published.get(head.id));
  await expect(page.locator('#an-root')).toHaveAttribute('aria-busy', 'false');
  let row = page.locator('#an-items .an-item').first();
  await row.locator('.an-item-extra>summary').click();
  let volume = row.getByLabel('Liter je Einheit', { exact: true });
  await expect(volume).toHaveAttribute('inputmode', 'decimal');
  expect(await volume.evaluate((input) => input.type)).toBe('text');
  await expect(volume).toHaveValue('0,5');
  await volume.fill('0.75');
  await volume.blur();
  await expect(volume).toHaveValue('0,75');
  await expect(row.locator('[data-unit-price]')).toContainText('0,83 €/l');

  await row.locator('[data-edit-item]').click();
  let dialog = page.locator('dialog[open]');
  let dialogVolume = dialog.getByLabel('Liter je Einheit', { exact: true });
  await expect(dialogVolume).toHaveValue('0,75');
  await expect(dialogVolume).toHaveAttribute('inputmode', 'decimal');
  await dialogVolume.fill('0,1234');
  await dialogVolume.blur();
  await expect(dialogVolume).toHaveAttribute('aria-invalid', 'true');
  expect(await dialogVolume.evaluate((input) => input.validationMessage)).toContain('höchstens drei Nachkommastellen');
  await dialog.getByRole('button', { name: 'Übernehmen', exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('[data-image-status]')).toContainText('höchstens drei Nachkommastellen');
  await dialogVolume.fill('0,029');
  await dialogVolume.blur();
  await expect(dialogVolume).toHaveAttribute('aria-invalid', 'false');
  await dialog.getByRole('button', { name: 'Übernehmen', exact: true }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  row = page.locator('#an-items .an-item').first();
  await row.locator('.an-item-extra>summary').click();
  volume = row.getByLabel('Liter je Einheit', { exact: true });
  await expect(volume).toHaveValue('0,029');
  await expect(row.locator('[data-unit-price]')).toContainText('21,53 €/l');
  await volume.fill('kein Inhalt');
  await volume.blur();
  await expect(volume).toHaveAttribute('aria-invalid', 'true');
  await volume.fill('0,029');
  await volume.blur();
  await expect(volume).toHaveAttribute('aria-invalid', 'false');
  await noOverflow(page);
  await saveDraft(page);
  expect(state.actions.get(head.id).draft.items[0].volume_ml).toBe(29);
  expect(state.published.get(head.id)).toEqual(published);

  await page.reload(); await page.locator('[data-open="' + head.id + '"]').click();
  await expect(page.locator('#an-root')).toHaveAttribute('aria-busy', 'false');
  row = page.locator('#an-items .an-item').first();
  await row.locator('.an-item-extra>summary').click();
  await expect(row.getByLabel('Liter je Einheit', { exact: true })).toHaveValue('0,029');
  await row.locator('[data-edit-item]').click();
  dialog = page.locator('dialog[open]');
  dialogVolume = dialog.getByLabel('Liter je Einheit', { exact: true });
  await expect(dialogVolume).toHaveValue('0,029');
  await dialogVolume.fill('1.5');
  await dialogVolume.blur();
  await expect(dialogVolume).toHaveValue('1,5');
  await dialog.getByRole('button', { name: 'Übernehmen', exact: true }).click();
  await saveDraft(page);
  expect(state.actions.get(head.id).draft.items[0].volume_ml).toBe(1500);
  expect(state.published.get(head.id)).toEqual(published);
  const values = await page.evaluate(() => {
    const M = window.AngeboteModel;
    return {
      parsed: ['0,5', '0.5', ' 0,029 ', '1,005', '0,000', '-0,5', '0,5.1', '0,1234', '1e3', ''].map(M.millilitres),
      formatted: [null, 29, 500, 1000, 1005, 1500].map(M.litres),
      pack: M.pack({ units: 20, volume_ml: 500, packaging: 'Mehrweg' }),
    };
  });
  expect(values.parsed).toEqual([500, 500, 29, 1005, null, null, null, null, null, null]);
  expect(values.formatted).toEqual(['', '0,029', '0,5', '1', '1,005', '1,5']);
  expect(values.pack).toBe('20 × 0,5 l · Mehrweg');
  expect(state.errors).toEqual([]);
});

test('TC-F11-06: automatische Bilder auch nur mit EAN oder kurzem Strichcode', async ({ page }) => {
  const state = await setup(page);
  state.catalog.push(
    { artikelnummer: '', strichcode: '4000286200145', bezeichnung: 'Artikel nur mit EAN', vk: 2.49 },
    { artikelnummer: '', strichcode: '508', bezeichnung: 'Breze', vk: 0.79 });
  await page.getByRole('button', { name: '+ Wochenaktion anlegen' }).click();
  await page.getByRole('button', { name: '+ Aus Artikelstamm wählen' }).click();
  for (const item of state.catalog) await page.getByRole('button', { name: new RegExp(item.bezeichnung) }).click();
  await page.getByRole('button', { name: /Auswahl übernehmen/ }).click();
  await expect(page.locator('#an-items .an-item-thumb[src]')).toHaveCount(3);
  expect(await page.locator('#an-items img').evaluateAll((images) => images.every((image) => image.complete && image.naturalWidth > 0))).toBe(true);
  const lookup = state.log.find((r) => r.read_only_lookup);
  expect(lookup.articles.map((a) => a.artikelnummer)).toEqual(['ART2001', '4000286200145', '508']);
  await saveDraft(page);
  expect([...state.actions.values()][0].draft.items.every((it) => state.images.has(it.image_id))).toBe(true);
  expect(state.log.filter((r) => r.method !== 'GET' && !r.path.startsWith('/api/angebote-') && !r.read_only_lookup)).toEqual([]);
});

test('TC-F11-06: fehlende Entwurfsbilder automatisch nachladen, eigene Bilder erhalten', async ({ page }) => {
  const state = await setup(page), head = await seed(page, state, { count: 2, publish: true });
  const ownImage = 'f'.repeat(32);
  state.images.set(ownImage, PHOTO); head.draft.items[0].image_id = ownImage;
  Object.assign(head.draft.items[1], { article_number: '', barcode: '508' });
  const published = copy(state.published.get(head.id));
  await page.reload(); await page.locator('[data-open="' + head.id + '"]').click();
  await expect(page.locator('#an-root')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('#an-items img')).toHaveCount(2);
  await expect(page.locator('#an-image-status')).toContainText('1 Artikelbilder übernommen');
  expect(state.log.find((r) => r.read_only_lookup).articles).toEqual([{ artikelnummer: '508', edeka_nr: '', strichcode: '508' }]);
  expect(state.actions.get(head.id).draft.items[1].image_id).toBeFalsy();
  await saveDraft(page);
  expect(state.actions.get(head.id).draft.items[0].image_id).toBe(ownImage);
  expect(state.images.has(state.actions.get(head.id).draft.items[1].image_id)).toBe(true);
  expect(state.published.get(head.id)).toEqual(published);
});

for (const technical of [false, true]) {
  test(`TC-F11-06: ${technical ? 'Bildsuchfehler mit Wiederholung' : 'fehlendes Bild'} wird sichtbar gemeldet`, async ({ page }) => {
    const state = await setup(page), head = await seed(page, state);
    if (technical) state.failImageLookup = true;
    else state.missingImageKeys.add(head.draft.items[0].article_number);
    await page.reload(); await page.locator('[data-open="' + head.id + '"]').click();
    await expect(page.locator('#an-image-status')).toContainText(technical ? 'Bildsuche ist fehlgeschlagen' : 'kein Bild gefunden');
    if (technical) {
      await expect(page.locator('dialog[open]')).toContainText('Die Angebote konnten nicht geladen oder gespeichert werden.');
      await page.locator('dialog[open]').getByRole('button', { name: 'Schließen', exact: true }).click();
      await expect(page.locator('#an-root')).toHaveAttribute('aria-busy', 'false');
      state.failImageLookup = false;
      await page.locator('[data-more-actions]').click();
      await page.locator('#an-reload-saved').click();
      await expect(page.locator('#an-items img')).toHaveCount(1);
    }
    expect(state.actions.get(head.id).draft.items[0].image_id).toBeFalsy();
    expect(state.errors).toEqual([]);
  });
}

test('TC-F17-01/03: kompakte Artikelzeilen auf voller Breite und farbige Direktaktionen', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page), head = await seed(page, state, { kind: 'weekly', count: 6 });
  await page.reload();
  const action = page.locator('[data-action-id="' + head.id + '"]');
  const colors = await action.locator('[data-preview-action],[data-share-action],[data-scale-action],[data-delete-action]').evaluateAll((buttons) =>
    buttons.map((button) => ({ bg: getComputedStyle(button).backgroundColor, fg: getComputedStyle(button).color })));
  expect(new Set(colors.map((value) => value.bg)).size).toBe(4);
  expect(colors.every((value) => value.fg !== value.bg)).toBe(true);
  await action.locator('[data-open]').click();
  const rows = page.locator('#an-items .an-item');
  await expect(rows).toHaveCount(6);
  const panel = await page.locator('.an-work-panel').boundingBox(), layout = await page.locator('.an-layout').boundingBox();
  expect(panel.width).toBeGreaterThanOrEqual(layout.width * .45);
  if (page.viewportSize().width >= 1101) {
    for (const height of await rows.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height))) {
      expect(height).toBeLessThanOrEqual(220);
    }
    if (page.viewportSize().width >= 600 && page.viewportSize().width <= 1100) {
      for (const height of await rows.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height))) {
        expect(height).toBeLessThanOrEqual(210);
      }
    }
  }
  for (const row of await rows.all()) {
    await expect(row.getByLabel('EAN / Strichcode', { exact: true })).toBeVisible();
  }
  await rows.first().getByLabel('EAN / Strichcode', { exact: true }).fill('4311500164160');
  await rows.first().getByLabel('EAN / Strichcode', { exact: true }).blur();
  await saveDraft(page);
  expect(state.actions.get(head.id).draft.items[0].barcode).toBe('4311500164160');
  await noOverflow(page);
  const clipped = await rows.locator('input:visible').evaluateAll((inputs) => inputs.filter((input) => {
    const r = input.getBoundingClientRect(), parent = input.closest('.an-item').getBoundingClientRect();
    return r.width && (r.left < parent.left || r.right > parent.right || r.height < 44 || r.width < 44);
  }).map((input) => input.dataset.prop));
  expect(clipped).toEqual([]);
  await page.locator('.an-work-panel').screenshot({ path: test.info().outputPath('kompakte-artikelzeilen.png') });
  await page.addInitScript((hash) => sessionStorage.setItem('cms_auth_ok', hash), require('./_kiosk-angemeldet').PW_HASH);
  await page.goto(BASE + '/kiosk.html?bestand=1');
  await page.locator('.k-tab[data-tab=angebote]').click();
  await page.locator('[data-open="' + head.id + '"]').click();
  await expect(page.locator('#an-items .an-item')).toHaveCount(6);
  const outside = await page.locator('#an-items .an-item-fields input').evaluateAll((inputs) => inputs.filter((input) => {
    const box = input.getBoundingClientRect(), row = input.closest('.an-item').getBoundingClientRect();
    return box.left < row.left || box.right > row.right || box.width < 44;
  }).map((input) => input.dataset.prop));
  expect(outside).toEqual([]);
  await noOverflow(page);
  expect(state.errors).toEqual([]);
});

test('TC-F17-02: Mehrfachauswahl behält Trefferknoten, Fokus und Auswahl über Suchen hinweg', async ({ page }) => {
  const state = await setup(page);
  state.catalog = Array.from({ length: 30 }, (_, index) => ({
    artikelnummer: 'ART' + index, strichcode: '40000000' + index,
    bezeichnung: 'Artikel ' + String(index).padStart(2, '0'), vk: 1.49, menge: '100 g',
  }));
  await page.getByRole('button', { name: '+ Getränkeaktion anlegen' }).click();
  await page.locator('#an-add-catalog').click();
  const dialog = page.getByRole('dialog'), search = dialog.getByLabel('Artikel suchen', { exact: true });
  const target = dialog.locator('[data-master-index="15"]');
  await target.scrollIntoViewIfNeeded();
  const scrollTop = await dialog.evaluate((node) => node.scrollTop);
  await target.evaluate((button) => { window.__selectedResult = button; });
  await target.click();
  await expect(target).toBeFocused();
  expect(await target.evaluate((button) => button === window.__selectedResult)).toBe(true);
  expect(await dialog.evaluate((node) => node.scrollTop)).toBe(scrollTop);
  await target.press('Space');
  await expect(target).toHaveAttribute('aria-pressed', 'false');
  await target.press('Space');
  await expect(target).toHaveAttribute('aria-pressed', 'true');
  await search.fill('Artikel 29');
  await dialog.locator('[data-master-index="29"]').click();
  await search.fill('Artikel 15');
  await expect(target).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.locator('#an-master-add')).toHaveText('Auswahl übernehmen (2)');
  await page.evaluate(() => {
    const original = window.AngeboteModel.applyTemplate;
    window.__batchLayouts = 0;
    window.AngeboteModel.applyTemplate = function (...args) {
      if (args[0].items.some((item) => item.article_number === 'ART15')) window.__batchLayouts++;
      return original(...args);
    };
  });
  await dialog.locator('#an-master-add').click();
  await expect(page.locator('#an-items .an-item')).toHaveCount(2);
  expect(await page.evaluate(() => window.__batchLayouts)).toBe(1);
  expect(state.actions.size).toBe(0);
  await saveDraft(page);
  expect([...state.actions.values()][0].draft.items.map((item) => item.article_number)).toEqual(['ART15', 'ART29']);
  expect(state.errors).toEqual([]);
});

test('TC-F11-04: direkt bearbeitbare Artikelliste bleibt lesbar ohne horizontalen Überlauf', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page), head = await seed(page, state, { count: 4 });
  await page.reload();
  await page.locator('[data-open="' + head.id + '"]').click();
  await expect(page.locator('#an-items .an-item')).toHaveCount(4);
  await noOverflow(page);
  for (const rect of await page.locator('#an-items button[data-edit-item],#an-items .an-item-fields input').evaluateAll((buttons) =>
    buttons.map((button) => ({ width: button.getBoundingClientRect().width, height: button.getBoundingClientRect().height })))) {
    expect(rect.width).toBeGreaterThanOrEqual(hit(page));
    expect(rect.height).toBeGreaterThanOrEqual(hit(page));
  }
  expect(state.errors).toEqual([]);
});

test('TC-F11-08: Ziel direkt drehen, skalieren, Bilder einfügen und per Maus/Touch ändern', { tag: '@layout' }, async ({ page }, testInfo) => {
  /* Alle vier Ziele in einem Durchlauf: ein Setup statt vier, dieselben
     Arbeitsschritte je Ziel. Der Test ist ansichtsabhaengig (Touch-Ziele,
     Griffe, Arbeitsansicht) und traegt deshalb @layout. */
  const state = await setup(page);
  for (const target of ['card', 'single', 'sheet', 'scale']) {
    state.actions.clear(); state.published.clear(); state.errors.length = 0;
    const head = await seed(page, state, { count: 2, publish: true });
    const sourceId = uid();
    const image = await page.evaluate(() => {
      const canvas = document.createElement('canvas'); canvas.width = 120; canvas.height = 80;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#2244aa'; ctx.fillRect(0, 0, 120, 80);
      ctx.fillStyle = '#cc3300'; ctx.fillRect(0, 0, 35, 40);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    state.images.set(sourceId, Buffer.from(image, 'base64')); head.draft.items[0].image_id = sourceId;
    await page.reload(); await page.locator('[data-open="' + head.id + '"]').click();
    await expect(page.locator('#an-root')).toHaveAttribute('aria-busy', 'false');
    await stepTab(page, 'design');
    const published = copy(state.published.get(head.id));
    const before = copy(head.draft.layout);
    if (target !== 'card') await page.locator('[data-layout-target="' + target + '"]').click();
    const layouts = (layout) => target === 'sheet' ? layout.pages[0] : layout.targets[target][0];
    const original = layouts(before).elements.find((element) => element.type === 'image');
    const inspector = page.locator('#an-inspector');
    await expect(inspector).toBeVisible();
    await expect(page.locator('[data-step=design]').first()).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByLabel('Gestaltungselement')).toHaveValue(original.id);
    await phoneView(page, 'picture');
    await expect(page.locator('[data-resize]')).toBeVisible();
    const pixels = hash(await page.locator('#an-stage-canvas').evaluate((canvas) => canvas.toDataURL()), 16);
    await phoneView(page, 'inputs');
    await page.getByRole('button', { name: 'Element 15 Grad nach rechts drehen', exact: true }).click();
    await expect.poll(async () => hash(await page.locator('#an-stage-canvas').evaluate((canvas) => canvas.toDataURL()), 16)).not.toBe(pixels);
    await page.getByRole('button', { name: 'Element vergrößern', exact: true }).click();
    await page.getByRole('button', { name: 'Element verkleinern', exact: true }).click();
    await page.getByRole('button', { name: 'Rückgängig', exact: true }).first().click();
    await phoneView(page, 'picture');
    await page.locator('[data-resize]').scrollIntoViewIfNeeded();
    const box = await page.locator('[data-resize]').boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(hit(page) - .01);
    expect(box.height).toBeGreaterThanOrEqual(hit(page) - .01);
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const beforeDrag = await page.locator('#an-hit-layer .an-selected').evaluate((element) => parseFloat(element.style.width));
    if (testInfo.project.use.hasTouch) {
      const session = await page.context().newCDPSession(page);
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 12, y: y - 12 }] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await session.detach();
    } else {
      await page.mouse.move(x, y); await page.mouse.down();
      await page.mouse.move(x - 12, y - 12, { steps: 4 }); await page.mouse.up();
    }
    await expect.poll(() => page.locator('#an-hit-layer .an-selected').evaluate((element) => parseFloat(element.style.width))).toBeLessThan(beforeDrag);
    await phoneView(page, 'inputs');
    await expect(page.locator('[data-step=design]').first()).toHaveAttribute('aria-pressed', 'true');
    let chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Bild ersetzen', exact: true }).click();
    await (await chooser).setFiles({ name: 'ersatz.png', mimeType: 'image/png', buffer: PHOTO });
    await expect(page.locator('#an-root')).toHaveAttribute('aria-busy', 'false');
    chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: '+ Eigenes Bild', exact: true }).click();
    await (await chooser).setFiles({ name: 'eigenes-bild.png', mimeType: 'image/png', buffer: PHOTO });
    await expect(page.locator('#an-root')).toHaveAttribute('aria-busy', 'false');
    const insertedId = await page.getByLabel('Gestaltungselement').inputValue();
    expect(insertedId).not.toBe(original.id);
    await inspector.getByRole('button', { name: 'Duplizieren', exact: true }).click();
    await openDetails(inspector.locator('.an-more-tools'));
    await inspector.getByRole('button', { name: 'Ghost', exact: true }).click();
    await saveDraft(page);
    const saved = state.actions.get(head.id).draft;
    const changed = layouts(saved.layout).elements.find((element) => element.id === original.id);
    expect(changed.rotation).toBe(15);
    expect(changed.w).toBeGreaterThanOrEqual(8);
    expect(changed.w / changed.h).toBeCloseTo(original.w / original.h, 8);
    expect(state.images.has(changed.image_id)).toBe(true);
    expect(layouts(saved.layout).elements.find((element) => element.id === insertedId).image_id).toMatch(/^[a-f0-9]{32}$/);
    expect(layouts(saved.layout).elements.some((element) => element.opacity === .35 && element.image_id)).toBe(true);
    expect(layouts(saved.layout).elements.length).toBe(layouts(before).elements.length + 3);
    for (const other of ['card', 'single', 'scale']) {
      if (other !== target) expect(saved.layout.targets[other]).toEqual(before.targets[other]);
      else expect(saved.layout.targets[other][1]).toEqual(before.targets[other][1]);
    }
    if (target !== 'sheet') expect(saved.layout.pages).toEqual(before.pages);
    expect(state.published.get(head.id)).toEqual(published);
    const renderErrors = await page.evaluate(async ({ data, target }) =>
      (target === 'sheet' ? await window.AngeboteModel.render(data, 0, 1)
        : await window.AngeboteModel.renderTarget(data, target, data.items[0].id, 1)).errors, { data: saved, target });
    expect(renderErrors).toEqual([]);
    await page.reload(); await page.locator('[data-open="' + head.id + '"]').click();
    await stepTab(page, 'design');
    if (target !== 'card') await page.locator('[data-layout-target="' + target + '"]').click();
    await page.getByLabel('Gestaltungselement').selectOption(original.id);
    await openDetails(page.locator('#an-inspector .an-more-tools'));
    await expect(page.getByLabel('Drehung', { exact: true })).toHaveValue('15');
    await expect.poll(() => page.locator('#an-stage-canvas').evaluate((canvas, id) => {
      const element = canvas._offerElements.find(candidate => candidate.id === id);
      return { w: element.w, h: element.h };
    }, original.id)).toEqual({ w: changed.w, h: changed.h });
    await noOverflow(page);
    await phoneView(page, 'picture');
    await page.locator('#an-preview').screenshot({ path: test.info().outputPath('direkte-gestaltung-' + target + '.png') });
    expect(state.errors).toEqual([]);
  }
});

test('TC-F3-04: echte freie Elemente, eigenes Bild, Duplikat und gespeicherte Drehung/Transparenz', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page), head = await editSeed(page, state);
  await page.locator('#an-items button[data-edit-item]').click();
  await page.getByLabel('Bilddatei wählen / ersetzen').setInputFiles({ name: 'produkt.png', mimeType: 'image/png', buffer: PHOTO });
  await page.getByRole('button', { name: 'Übernehmen' }).click();
  await page.getByRole('button', { name: '2 · Frei gestalten' }).click();
  await page.getByRole('button', { name: '+ Text', exact: true }).click();
  await page.getByRole('textbox', { name: 'Eigener Text', exact: true }).fill('Dein individueller Flyer');
  await page.getByLabel('Position X', { exact: true }).fill('88');
  await page.getByLabel('Drehung', { exact: true }).fill('15');
  await page.getByLabel('Deckkraft', { exact: true }).fill('0.65');
  await page.getByLabel('Deckkraft', { exact: true }).blur();
  await page.getByRole('button', { name: 'Duplizieren', exact: true }).click();
  await page.getByRole('button', { name: 'Ebene zurück', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '+ Eigenes Bild' }).click();
  await (await chooser).setFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PHOTO });
  await expect(page.getByLabel('Gestaltungselement')).toHaveValue(/^[a-f0-9]{32}$/);
  await saveDraft(page);
  const saved = state.actions.get(head.id).draft;
  expect(saved.layout.mode).toBe('template');
  const cardLayout = saved.layout.targets.card.find((entry) => entry.item_id === saved.items[0].id);
  const own = cardLayout.elements.filter((e) => e.type === 'text');
  expect(own).toHaveLength(2);
  expect(own[0]).toMatchObject({ text: 'Dein individueller Flyer', opacity: .65, rotation: 15 });
  expect(cardLayout.elements.some((e) => e.type === 'image' && e.image_id)).toBe(true);
  expect(saved.layout.targets.single[0].elements.some((e) => e.type === 'text' && e.text === 'Dein individueller Flyer')).toBe(false);
  expect(saved.items[0].image_id).toMatch(/^[a-f0-9]{32}$/);
  await page.reload();
  await page.locator('[data-open="' + head.id + '"]').click();
  await page.getByRole('button', { name: '2 · Frei gestalten' }).click();
  await page.getByLabel('Gestaltungselement').selectOption(own[0].id);
  await expect(page.getByLabel('Drehung', { exact: true })).toHaveValue('15');
  await expect(page.getByLabel('Deckkraft', { exact: true })).toHaveValue('0.65');
  await expect(page.getByRole('textbox', { name: 'Eigener Text', exact: true })).toHaveValue('Dein individueller Flyer');
  await phoneView(page, 'picture');
  await page.locator('#an-stage').scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('flyer-editor.png') });
  await phoneView(page, 'inputs');
  await templatePanel(page);
  await page.getByRole('button', { name: 'Vorlage neu anwenden' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Abbrechen' }).click();
  expect(state.actions.get(head.id).draft).toEqual(saved);
  expect(state.errors).toEqual([]);
});

test('TC-F3-01..02/F3-05: sieben Artikel, freies Layout und echte A4-PDF-Seiten', async ({ page }) => {
  const state = await setup(page), head = await editSeed(page, state, { count: 7 });
  await saveDraft(page);
  await page.getByRole('button', { name: '3 · Ausgeben' }).click();
  await page.locator('[data-output-target]').selectOption('sheet');
  await page.locator('[data-cms-print]').click();
  await expect.poll(() => page.evaluate(() => window.__printCalled || 0)).toBe(1);
  await expect(page.locator('body>#an-print .an-print-page')).toHaveCount(2);
  expect(await page.locator('[id=an-print]').count()).toBe(1);
  const printed = await page.locator('#an-print img').evaluateAll((images) => images.map((img) => ({ w: img.naturalWidth, h: img.naturalHeight, url: img.src })));
  expect(printed.map(({ w, h }) => ({ w, h }))).toEqual([{ w: 1588, h: 2246 }, { w: 1588, h: 2246 }]);
  const source = await page.evaluate(async (data) => (await window.AngeboteModel.render(data, 0, 2)).canvas.toDataURL('image/png'), state.actions.get(head.id).draft);
  expect(printed[0].url).toBe(source);
  const metrics = await page.evaluate(() => ({ className: document.body.className,
    print: getComputedStyle(document.getElementById('an-print')).display }));
  const pdf = await page.pdf({ path: test.info().outputPath('flyer.pdf'), preferCSSPageSize: true, printBackground: true });
  expect((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, JSON.stringify(metrics)).toBe(2);
  const box = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/.exec(pdf.toString('latin1'));
  expect(Number(box[1])).toBeCloseTo(595, 0);
  expect(Number(box[2])).toBeCloseTo(842, 0);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(page.locator('body')).not.toHaveClass(/an-printing/);
  expect(state.log.filter((r) => r.path === '/api/waage-werbebilder' && r.method !== 'GET')).toEqual([]);
  expect(state.published.size).toBe(0);
});

test('TC-F4-02/F5-01..05/F7-02: gemeinsame Kundenkarten, mobiles Original mit Zoom und Seiten', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  const head = await seed(page, state, { count: 7, publish: true });
  await seed(page, state, { publish: true, title: 'Zweite Getränkeaktion' });
  await seed(page, state, { kind: 'weekly', publish: true, title: 'Neue Wochenaktion' });
  await seed(page, state, { kind: 'weekly', publish: false, title: 'Nicht freigegebener Entwurf', count: 3 });
  state.log.length = 0;
  const { grid, shell } = await customerView(page);
  await expect(grid.locator('.an-legacy')).toHaveCount(1);
  await expect(shell.locator('[data-offer-kind]')).toHaveCount(0);
  await expect(grid.locator('.an-product')).toHaveCount(9);
  const card = grid.locator('.an-product').first();
  await expect(card).toContainText('12,49 €');
  await expect(card).toContainText('20 × 0,5 l · Mehrweg');
  await expect(card).toContainText('zzgl. 3,10 € Pfand');
  await expect(card).toContainText('1 l = 1,25 €');
  const firstItem = state.published.get(head.id).data.items[0];
  const cardLayout = state.published.get(head.id).data.layout.targets.card.find((entry) => entry.item_id === firstItem.id);
  expect(cardLayout.elements.find((element) => element.type === 'price').font_size).toBeGreaterThanOrEqual(28);
  await expect(card.locator('canvas')).toHaveCount(0);
  await expect(card.locator('.an-hp-price')).toBeVisible();
  const lesbar = await grid.locator('.an-product').evaluateAll((cards) => cards.map((card) => ({
    breite: card.clientWidth,
    gitter: card.parentElement.clientWidth,
    abgeschnitten: [...card.querySelectorAll('.ang-name')].some((t) => t.scrollWidth > t.clientWidth + 1),
  })));
  expect(lesbar.length).toBeGreaterThan(0);
  for (const eintrag of lesbar) {
    expect(eintrag.breite).toBeGreaterThanOrEqual(100);
    expect(eintrag.breite).toBeLessThan(eintrag.gitter * .55);
    expect(eintrag.abgeschnitten).toBe(false);
  }
  await noOverflow(page);
  await page.screenshot({ path: test.info().outputPath('customer-cards.png') });
  await shell.locator('[data-offer-flyer]').click();
  const viewer = page.locator('dialog.an-viewer[open]');
  await expect(viewer.locator('canvas')).toBeVisible();
  /* Die Seitenzählung läuft flyerübergreifend: Seiten aller Aktionen zusammen. */
  const total = [...state.published.values()].reduce((n, a) => n + (a.data.layout.pages?.length || 0), 0);
  await expect(viewer.locator('[data-viewer-page-label]')).toHaveText('1 / ' + total);
  if (page.viewportSize().width <= 480) {
    const box = await viewer.boundingBox();
    expect(box.width).toBe(page.viewportSize().width);
    expect(Math.abs(box.height - page.viewportSize().height)).toBeLessThanOrEqual(1);
  }
  const before = await viewer.locator('.an-viewer-page').evaluate((el) => el.getBoundingClientRect().width);
  await viewer.locator('[data-viewer-zoom-in]').click();
  const after = await viewer.locator('.an-viewer-page').evaluate((el) => el.getBoundingClientRect().width);
  expect(after / before).toBeCloseTo(1.5, 1);
  await page.screenshot({ path: test.info().outputPath('customer-original.png') });
  await viewer.locator('[data-viewer-next]').click();
  await expect(viewer.locator('[data-viewer-page-label]')).toHaveText('2 / ' + total);
  for (const box of await viewer.locator('button').evaluateAll((els) => els.map((el) => ({ w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height })))) {
    expect(box.w).toBeGreaterThanOrEqual(44); expect(box.h).toBeGreaterThanOrEqual(44);
  }
  await viewer.locator('[data-viewer-close]').click();
  await expect(viewer).toHaveCount(0);
  await noOverflow(page);
  expect(state.log.filter((r) => r.path === '/api/angebote' && r.method === 'GET')).toHaveLength(1);
  expect(state.log.filter((r) => r.path === '/api/angebote-flyer' && r.method === 'GET' && !r.params.view)).toHaveLength(1);
  expect(state.log.filter((r) => r.path === '/api/angebote-flyer' && r.params.view === 'homepage')).toHaveLength(1);
  expect(state.log.filter((r) => r.method !== 'GET' && r.path !== '/api/track')).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F29-01/02: Flyer in der Wochenleiste mit einer und mit zwei Aktionen', { tag: '@layout' }, async ({ page }) => {
  /* Beide Faelle in einem Durchlauf: die veroeffentlichten Aktionen werden
     je Durchlauf neu gesetzt, der Kunde laedt die Seite je Durchlauf neu. */
  const state = await setup(page);
  for (const count of [1, 2]) {
    state.published.clear();
    let selected;
    for (let n = 0; n < count; n++) {
      selected = await seed(page, state, { publish: true, title: 'Unsere Angebote ' + (n + 1) });
      state.published.get(selected.id).data.valid_to = '2026-11-21';
    }
    state.log.length = 0;
    const { grid, shell } = await customerView(page);
    const nav = shell.locator('.ang-week-nav'), controls = nav.locator('.an-customer-controls');
    const button = controls.getByRole('button', { name: 'Flyer ansehen', exact: true });
    await expect(button).toBeVisible();
    await expect(shell.locator('> .an-customer-controls')).toHaveCount(0);
    const boxes = await Promise.all([nav, button, grid].map((locator) => locator.boundingBox()));
    const [navBox, buttonBox, gridBox] = boxes;
    expect(buttonBox.height).toBeGreaterThanOrEqual(page.viewportSize().width <= 768 ? 44 : 32);
    expect(buttonBox.y + buttonBox.height).toBeLessThanOrEqual(navBox.y + navBox.height + 1);
    expect(buttonBox.x + buttonBox.width).toBeLessThanOrEqual(navBox.x + navBox.width + 1);
    expect(gridBox.y - (navBox.y + navBox.height)).toBeLessThanOrEqual(2);
    if (page.viewportSize().width > 768) {
      const next = await nav.getByRole('button', { name: 'Nächste Woche', exact: true }).boundingBox();
      expect(buttonBox.x).toBeGreaterThan(next.x + next.width);
      expect(Math.abs(buttonBox.y - next.y)).toBeLessThanOrEqual(2);
    }
    await noOverflow(page, '.ang-week-nav:visible');
    await noOverflow(page);
    await expect(controls.locator('select')).toHaveCount(0);
    const groups = shell.locator('.an-group-hdr');
    const legacy = await shell.locator('.an-legacy').count();
    await expect(groups).toHaveCount(count + legacy);
    await expect(groups.first()).toHaveAttribute('aria-expanded', 'true');
    await groups.first().click();
    await expect(groups.first()).toHaveAttribute('aria-expanded', 'false');
    await expect(groups.first().locator('+ .an-group-body')).toBeHidden();
    await groups.first().click();
    await expect(groups.first()).toHaveAttribute('aria-expanded', 'true');
    await nav.screenshot({ path: test.info().outputPath('flyer-week-toolbar.png') });
    await button.locator('svg').click();
    const viewer = page.getByRole('dialog', { name: 'Original-Angebotsflyer', exact: true });
    if (count > 1) {
      await expect(viewer.locator('strong')).toContainText('· Flyer 1/2');
      await expect(viewer.locator('canvas')).toBeVisible();
      await viewer.locator('[data-viewer-next]').click();
      await expect(viewer.locator('strong')).toContainText('· Flyer 2/2');
      await expect(viewer.locator('[data-viewer-page-label]')).toHaveText('2 / 2');
    } else {
      await expect(viewer.locator('strong')).toHaveText(selected.draft.title);
      await expect(viewer.locator('canvas')).toBeVisible();
    }
    await viewer.getByRole('button', { name: 'Flyer schließen', exact: true }).click();
    await expect(button).toBeFocused();
    await nav.getByRole('button', { name: 'Nächste Woche', exact: true }).click();
    await expect(button).toHaveCount(0);
    await expect(controls).toBeHidden();
    expect(await controls.evaluate((element) => element.getBoundingClientRect().height)).toBe(0);
    await nav.getByRole('button', { name: 'Diese Woche', exact: true }).click();
    await expect(button).toBeVisible();
    expect(state.log.filter((r) => r.method !== 'GET' && r.path !== '/api/track')).toEqual([]);
    expect(state.errors).toEqual([]);
  }
});

test('TC-F4-04/F5-02: Lesefehler statt leerer Ersatzdaten, erneutes Laden und leerer Zeitraum', async ({ page }) => {
  const state = await setup(page);
  state.failRead = true;
  const { grid, shell } = await customerView(page);
  await expect(grid.getByRole('alert')).toContainText('konnten nicht geladen werden');
  await expect(grid).not.toContainText('Aktuell keine');
  state.failRead = false;
  await grid.getByRole('button', { name: 'Erneut laden', exact: true }).click();
  await expect(grid.locator('.an-legacy')).toHaveCount(1);
  await expect(grid.getByRole('alert')).toHaveCount(0);
  await expect(shell.locator('[data-offer-kind]')).toHaveCount(0);
  await grid.evaluate((el) => window.AngeboteKunden.mount({ grid: el.id, week: 'next' }));
  await expect(grid).toContainText('Aktuell keine Angebote in diesem Zeitraum');
  await expect(shell.locator('[data-offer-flyer]')).toHaveCount(0);
  await grid.evaluate((el) => window.AngeboteKunden.mount({ grid: el.id, week: 'this' }));
  await expect(grid.locator('.an-legacy')).toHaveCount(1);
  await noOverflow(page);
  expect(state.log.filter((r) => r.method !== 'GET' && r.path !== '/api/track')).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F4-02/F4-04: Entwurfsänderung bleibt privat, Freigabe explizit und Konflikt sichtbar', async ({ page }) => {
  const state = await setup(page), head = await editSeed(page, state, { publish: true });
  await page.locator('#an-items button[data-edit-item]').click();
  await page.locator('dialog[open]').getByLabel('Angebotspreis €', { exact: true }).fill('10.99');
  await page.getByRole('button', { name: 'Übernehmen' }).click();
  await saveDraft(page);
  expect(state.published.get(head.id).data.items[0].price_cents).toBe(1249);
  expect(state.actions.get(head.id).draft.items[0].price_cents).toBe(1099);
  await page.getByRole('button', { name: '3 · Ausgeben' }).click();
  await outputAction(page, '[data-output-publish]');
  await page.locator('dialog[open]').getByRole('button', { name: 'Jetzt freigeben' }).click();
  await expect(page.locator('#an-output-status')).toContainText('Freigegeben');
  expect(state.published.get(head.id).data.items[0].price_cents).toBe(1099);
  await page.locator('[data-output-back]').click();
  await page.getByRole('button', { name: '1 · Artikel und Bilder' }).click();
  await page.locator('#an-items button[data-edit-item]').click();
  await page.locator('dialog[open]').getByLabel('Angebotspreis €', { exact: true }).fill('9.99');
  await page.getByRole('button', { name: 'Übernehmen' }).click();
  state.failSave = true;
  await page.getByRole('button', { name: 'Entwurf speichern', exact: true }).click();
  await expect(page.locator('dialog[open]')).toContainText('inzwischen geändert');
  await page.locator('dialog[open]').getByRole('button', { name: 'Schließen', exact: true }).click();
  await expect(page.locator('#an-save')).toBeEnabled();
  expect(state.actions.get(head.id).draft.items[0].price_cents).toBe(1099);
  expect(state.published.get(head.id).data.items[0].price_cents).toBe(1099);
  expect(state.log.filter((r) => r.path === '/api/waage-werbebilder' && r.method !== 'GET')).toEqual([]);
});

test('TC-F6-01: alle acht Exporte als tatsächliche JPEGs, A4 unverzerrt eingepasst', async ({ page }) => {
  const state = await setup(page), head = await seed(page, state);
  const outputs = await page.evaluate(async (data) => {
    const M = window.AngeboteModel, results = [];
    data.layout.pages[0].elements.unshift(M.el('shape', 0, 0, M.W, M.H, { fill: '#0066cc' }));
    for (const height of [1200, 960, 924, 560]) {
      for (const mode of ['single', 'full']) {
        const canvas = (await M.scaleImages(data, mode, { w: 1600, h: height }))[0];
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', .94));
        const bitmap = await createImageBitmap(blob);
        const row = canvas.getContext('2d').getImageData(0, 5, 1600, 1).data;
        let blue = 0;
        for (let n = 0; n < row.length; n += 4) if (row[n] === 0 && row[n + 1] === 102 && row[n + 2] === 204) blue++;
        results.push({ mode, w: bitmap.width, h: bitmap.height, bytes: blob.size, blue });
        bitmap.close();
      }
    }
    return results;
  }, head.draft);
  expect(outputs).toHaveLength(8);
  for (const out of outputs) {
    expect(out.w).toBe(1600); expect(out.bytes).toBeGreaterThan(1000);
    if (out.mode === 'full') expect(Math.abs(out.blue - 794 * out.h / 1123)).toBeLessThanOrEqual(3);
  }
});

test('TC-F8-02/F6-05: Preview exportiert, versendet und löscht aber nichts', async ({ page }) => {
  const state = await setup(page);
  await editSeed(page, state);
  await page.getByRole('button', { name: '3 · Ausgeben' }).click();
  await page.locator('[data-cms-scale]').click();
  await expect(page.locator('#wb-ueb-start')).toBeDisabled();
  await expect(page.locator('#wb-ueb')).toContainText('Echter Versand und Löschen sind gesperrt');
  await expect(page.locator('#wb-ueb a[download]')).toHaveCount(2);
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#wb-ueb a[download]').first().click();
  const download = await downloadPromise;
  const stream = await download.createReadStream(), chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  expect(jpegSize(Buffer.concat(chunks))).toEqual({ w: 1600, h: 924 });
  expect(download.suggestedFilename()).toMatch(/^21_[a-f0-9]{6}_[a-f0-9]{12}_[a-f0-9]{12}_20261116_20261125_01\.jpg$/);
  expect(state.log.filter((r) => r.path === '/api/waage-werbebilder' && r.method !== 'GET')).toEqual([]);
});

test('TC-F6-06: Neue Waagenbilder sind einzeln abwaehlbar, nur gewaehlte werden hochgeladen', async ({ page }) => {
  const state = await setup(page, { send: true });
  await editSeed(page, state);
  await page.getByRole('button', { name: '3 · Ausgeben' }).click();
  await page.locator('[data-cms-scale]').click();
  await expect(page.locator('#wb-ueb-start')).toBeEnabled({ timeout: 15000 });
  const boxes = page.locator('#wb-ueb input[data-ueb="an"]');
  await expect(boxes).toHaveCount(2);
  await boxes.first().uncheck();
  await page.locator('#wb-ueb-start').click();
  await expect(page.locator('#wb-ueb')).toContainText('Im Cloudspeicher bereitgestellt');
  expect(state.log.filter((r) => r.path === '/api/waage-werbebilder' && r.method === 'POST')).toHaveLength(1);
  expect(state.errors).toEqual([]);
});

test('TC-F6-02/F6-05: Ersatz nur eigener Aktion, Upload vor Löschen und tatsächliche Bestätigung', async ({ page }) => {
  const state = await setup(page, { send: true }), head = await editSeed(page, state);
  const prefix = '21_' + state.config.scale_scope + '_' + hash(head.id, 12) + '_';
  const old = prefix + 'f'.repeat(12) + '_20261116_20261125_01.jpg';
  const other = 'AndereAktion.jpg';
  state.scale.dauer = [{ name: old, etag: 'alt', groesse: 1000, status: 'auf_waage' },
    { name: other, etag: 'fremd', groesse: 1000, status: 'auf_waage' }];
  state.bridge.ist = [old, other];
  await page.getByRole('button', { name: '3 · Ausgeben' }).click();
  await page.locator('[data-cms-scale]').click();
  await expect(page.getByRole('checkbox', { name: other + ' löschen', exact: true })).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: old + ' löschen', exact: true })).toBeChecked();
  await expect(page.locator('#wb-ueb-start')).toBeEnabled({ timeout: 15000 });
  await page.locator('#wb-ueb-start').click();
  await expect(page.locator('#wb-ueb')).toContainText('wartet auf Bestätigung');
  await expect(page.locator('#wb-ueb')).toContainText('Brücke offline');
  const mutations = state.log.filter((r) => r.path === '/api/waage-werbebilder' && r.method !== 'GET');
  expect(mutations.map((r) => r.method)).toEqual(['POST', 'POST', 'DELETE']);
  expect(mutations[0].dimensions).toEqual({ w: 1600, h: 924 });
  expect(mutations[2].params.name).toBe(old);
  expect(state.scale.dauer.some((b) => b.name === other)).toBe(true);
  state.bridge.online = true;
  state.bridge.ist = state.scale.dauer.map((b) => b.name);
  state.scale.dauer.forEach((b) => { b.status = 'auf_waage'; });
  await page.clock.fastForward(8001);
  await expect(page.locator('#wb-ueb')).toContainText('durch die Brücke bestätigt');
  expect(state.errors).toEqual([]);
});

test('TC-F1-02/F3-06: Wochenaktion duplizieren, Reihenfolge und fehlende Pflichtfelder', async ({ page }) => {
  const state = await setup(page);
  const head = await seed(page, state, { kind: 'weekly', count: 2, title: 'Wochenaktion' });
  await page.reload();
  await page.locator('[data-duplicate="' + head.id + '"]').click();
  await expect(page.locator('#an-save')).toBeEnabled();
  const duplicate = [...state.actions.values()].find((a) => a.id !== head.id);
  expect(duplicate.published_revision).toBeNull();
  await page.locator('#an-items .an-item').nth(1).locator('.an-item-menu summary').click();
  await page.locator('#an-items .an-item').nth(1).locator('[data-up]').click();
  await page.locator('#an-items .an-item').nth(1).locator('.an-item-menu summary').click();
  await page.locator('#an-items .an-item').nth(1).locator('[data-remove]').click();
  await saveDraft(page);
  expect(state.actions.get(duplicate.id).draft.items).toHaveLength(1);
  expect(state.actions.get(duplicate.id).draft.items[0].id).toBe(head.draft.items[1].id);
  await page.getByRole('button', { name: '2 · Frei gestalten' }).click();
  await page.locator('[data-layout-target="sheet"]').click();
  const price = state.actions.get(duplicate.id).draft.layout.pages[0].elements.find((e) => e.type === 'price');
  await page.getByLabel('Gestaltungselement').selectOption(price.id);
  await page.getByLabel('Ausblenden', { exact: true }).check();
  await page.getByRole('button', { name: '3 · Ausgeben' }).click();
  await outputAction(page, '[data-output-publish]');
  await expect(page.locator('dialog[open]')).toContainText('Pflichtfeld');
  expect(state.published.size).toBe(0);
  expect(state.actions.get(head.id).draft.items).toHaveLength(2);
});

test('TC-F30-01: Designstandards übernehmen wirkt auf alle Artikel des Handy-Ziels', async ({ page }) => {
  const state = await setup(page);
  state.design.drinks = await page.evaluate(() => {
    const M = window.AngeboteModel, layout = M.blank('drinks').layout;
    M.useTemplate(layout, 'modern-mag-fresh');
    M.updateAdjustment(layout, 'card:0:image:0', { dx: 30, dy: 20, scale: 1, rotation: 15 });
    return layout;
  });
  const head = await editSeed(page, state, { count: 2 }), before = copy(state.actions.get(head.id).draft.layout);
  await page.getByRole('button', { name: '2 · Frei gestalten' }).click(); await templatePanel(page);
  await page.locator('[data-layout-target=card]').click();
  await page.locator('#an-defaults').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Vorlage anwenden', exact: true }).click();
  await saveDraft(page);
  const draft = state.actions.get(head.id).draft, image = (entry) => entry.elements.find((e) => e.type === 'image');
  expect(draft.layout.targets.card.map((entry) => entry.background)).toEqual(['#e8f6f8', '#e8f6f8']);
  expect(draft.layout.targets.card.map((entry) => image(entry).w)).toEqual([372, 372]);
  expect(image(draft.layout.targets.card[0]).rotation).toBe(15);
  expect(image(draft.layout.targets.card[1]).rotation).toBe(0);
  expect(draft.layout.targets.single).toEqual(before.targets.single);
  expect(draft.layout.targets.scale).toEqual(before.targets.scale);
  expect(draft.layout.pages).toEqual(before.pages);
  state.published.set(head.id, { id: head.id, revision: uid(), data: copy(draft) });
  const { grid } = await customerView(page);
  await expect(grid.locator('.an-hp-card.an-product')).toHaveCount(2);
  const original = await page.evaluate(async (data) => {
    const canvas = (await window.AngeboteModel.renderTarget(data, 'card', data.items[0].id, 1)).canvas;
    return Array.from(canvas.getContext('2d').getImageData(2, 2, 1, 1).data);
  }, draft);
  expect(original).toEqual([232, 246, 248, 255]);
  expect(state.errors).toEqual([]);
});

test('Einzelflyer-Live-Vorschau lädt das Produktbild über die Artikelnummer und zeichnet es', async ({ page }) => {
  const state = await setup(page, { legacyArticleNumber: 'ART2001' });
  await page.addInitScript(() => {
    const drawImage = CanvasRenderingContext2D.prototype.drawImage;
    window.__previewProductImages = 0;
    CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
      if (image instanceof HTMLImageElement && image.src.startsWith('data:image/png;base64,'))
        window.__previewProductImages++;
      return drawImage.call(this, image, ...args);
    };
  });
  await cms(page);
  await designTab(page, 'sec-flyer');
  const root = page.locator('[data-designer=flyer]');
  await designerTool(root, 0);
  await chooseFamily(root, 'Magazin');
  await root.getByRole('combobox', { name: 'Magazin-Bildfläche', exact: true }).selectOption({ label: 'Großbild' });
  await expect(root.locator('#cfg-flyerTemplate')).toHaveValue('modern-mag-xl');
  await page.clock.runFor(1000);
  await workspaceView(page.locator('[data-designer=flyer]'), 'split');
  await expect(page.locator('#cfg-live-preview-flyer canvas')).toBeVisible();
  expect(state.log.some((entry) => entry.path === '/api/werbebilder'
    && entry.method === 'GET' && entry.params.artnrs === 'ART2001')).toBe(true);
  expect(await page.evaluate(() => window.__previewProductImages)).toBeGreaterThan(0);
  expect(state.errors).toEqual([]);
});

test('TC-F60-03: moderne Bereichsauswahl erhält alle Ziele, Fokus und volle Bezeichnungen', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await cms(page);
  async function checkSaveContrast() {
    const save = page.locator('[data-design-save]:visible,#cfg-plakat-save:visible,[data-action=hpangSave]:visible');
    await expect(save).toBeVisible();
    expect(await save.evaluate((button) => {
      function luminance(color) {
        const channels = color.match(/[\d.]+/g).slice(0, 3).map(Number).map((value) => {
          value /= 255; return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
        });
        return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
      }
      const foreground = luminance(getComputedStyle(button).color);
      const background = luminance(getComputedStyle(button, '::before').backgroundColor);
      return (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05);
    })).toBeGreaterThanOrEqual(4.5);
  }
  await checkSaveContrast();
  const trigger = page.locator('.an-design-location-btn'), popup = page.locator('.an-design-locations');
  await trigger.click();
  await expect(popup).toBeVisible();
  const entries = await popup.locator('[role=option]').evaluateAll((buttons) =>
    buttons.map((button) => ({ key: button.dataset.value, title: button.querySelector('.an-loc-name').textContent })));
  expect(entries.length).toBeGreaterThanOrEqual(6);
  const geometry = await popup.evaluate((node) => {
    const r = node.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, overflow: node.scrollWidth > node.clientWidth,
      targets: [...node.querySelectorAll('[role=option]')].map((button) => {
        const label = button.querySelector('.an-loc-name'), box = button.getBoundingClientRect();
        return { height: box.height, clipped: label.scrollWidth > label.clientWidth + 1 || label.scrollHeight > label.clientHeight + 1,
          glyph: getComputedStyle(button.querySelector('.an-loc-glyph')).backgroundColor };
      }) };
  });
  expect(geometry.left).toBeGreaterThanOrEqual(0);
  expect(geometry.right).toBeLessThanOrEqual(page.viewportSize().width);
  expect(geometry.top).toBeGreaterThanOrEqual(0);
  expect(geometry.bottom).toBeLessThanOrEqual(page.viewportSize().height);
  expect(geometry.overflow).toBe(false);
  expect(geometry.targets.every((target) => target.height >= 44 && !target.clipped)).toBe(true);
  expect(new Set(geometry.targets.map((target) => target.glyph)).size).toBeGreaterThanOrEqual(4);
  expect(await popup.locator('[aria-selected=true]').evaluate((node) => {
    const style = getComputedStyle(node), inactive = getComputedStyle(node.parentElement.querySelector('[aria-selected=false]'));
    return style.backgroundColor !== inactive.backgroundColor && style.backgroundColor !== 'rgba(0, 0, 0, 0)'
      && getComputedStyle(node, '::before').width === '3px';
  })).toBe(true);
  await page.screenshot({ path: test.info().outputPath('designbereich-auswahl.png') });
  await popup.press('Home');
  await expect(popup.locator('[role=option]').first()).toBeFocused();
  await page.keyboard.press('End');
  await expect(popup.locator('[role=option]').last()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(popup.locator('[role=option]').first()).toBeFocused();
  await popup.getByRole('button', { name: 'Bereichsauswahl schließen' }).click();
  await expect(trigger).toBeFocused();
  for (const entry of entries) {
    await trigger.click();
    await popup.locator('[data-value="' + entry.key + '"]').click();
    await expect(trigger.locator('[data-location-label]')).toHaveText('Vorgabe: ' + entry.title);
    if (entry.key.startsWith('cfg-plakat/') || entry.key === 'cfg-hpang') await checkSaveContrast();
    await trigger.click();
    await expect(popup.locator('[data-value="' + entry.key + '"]')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Escape');
    await expect(popup).not.toBeVisible();
  }
  await noOverflow(page);
  expect(state.log.filter((entry) => entry.method !== 'GET' && !entry.read_only_lookup)).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F60-01: Objekteigenschaften restaurieren Feldbesitz und direkte Bildregler', async ({ page }) => {
  const state = await setup(page);
  await cms(page);
  await designTab(page, 'sec-plakat');
  const root = page.locator('[data-designer=plakat]');
  await designerTool(root, 'tools');
  const snapshot = () => root.locator('input[id],select[id]').evaluateAll((controls) =>
    controls.map((control) => ({ id: control.id, parent: control.closest('label')?.parentElement.className,
      hidden: control.closest('label')?.hidden })).sort((a, b) => a.id.localeCompare(b.id)));
  const before = await snapshot();
  for (const close of ['Schließen', 'Escape']) {
    await selectPriceProperties(root);
    const frame = root.locator('.an-object-inline[data-priced]');
    await expect(frame).toBeVisible();
    await expect(frame.locator('input,select').first()).toBeVisible();
    if (close === 'Escape') await frame.locator('input,select').first().press('Escape');
    else await frame.getByRole('button', { name: 'Objekt-Eigenschaften schließen' }).click();
    await expect(frame).toBeHidden();
    expect(await snapshot()).toEqual(before);
  }
  expect(state.errors).toEqual([]);
});

test('TC-F60-02 TC-F83-01: Preisschildbereich gliedert echte Felder ohne Modal', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await cms(page); await designTab(page, 'sec-plakat');
  const root = page.locator('[data-designer=plakat]');
  await designerTool(root, 'tools');
  const ids = await root.locator('[data-object-field=price] input,[data-object-field=price] select')
    .evaluateAll((controls) => controls.map((control) => control.id).sort());
  const dialog = await inlinePrice(root);
  await expect(root.locator('dialog[open]')).toHaveCount(0);
  expect(await dialog.locator('input,select').evaluateAll((controls) => controls.map((control) => control.id).sort())).toEqual(ids);
  /* Mockup: gruppierte Bereiche mit Überschrift; Hex steht nur als Quickinfo. */
  await expect(dialog.locator('.an-price-group[data-price-group=base] h4')).toHaveText('Vorlage und Form');
  await expect(dialog.locator('.an-price-group[data-price-group=colors] h4')).toHaveText('Farben');
  await expect(dialog.locator('.an-price-group[data-price-group=fine] h4')).toHaveText('Form und Maße');
  await expect(dialog.locator('.an-price-group[data-price-group=base] #cfg-plakat-tagShape')).toBeVisible();
  const color = dialog.locator('#cfg-plakat-priceImageColor'), original = await color.inputValue();
  await expect(color).toHaveAttribute('title', original.toUpperCase());
  await color.fill('#112233'); await color.dispatchEvent('change'); await page.clock.runFor(500);
  await expect(color).toHaveAttribute('title', '#112233');
  await dialog.locator('[data-price-settings=old]').evaluate((node) => { node.open = true; });
  await expect(dialog.locator('[data-price-settings=old] #cfg-plakat-priceOldColor')).toBeVisible();
  await expect(dialog.locator('.an-price-group[data-price-group=base] #cfg-plakat-tagScale')).toBeVisible();
  await expect(root.locator('.an-designer-preview canvas:visible')).toBeVisible();
  const geometry = await dialog.evaluate((node) => {
    return { width: node.getBoundingClientRect().width, viewport: innerWidth,
      overflow: node.scrollWidth - node.clientWidth };
  });
  expect(geometry.width).toBeLessThan(geometry.viewport);
  expect(geometry.overflow).toBeLessThanOrEqual(1);
  await page.screenshot({ path: test.info().outputPath('preisschild-strukturiert.png') });
  const originalViewport = page.viewportSize();
  if (originalViewport.width === 375 || await page.evaluate(() => matchMedia('(any-pointer:coarse)').matches)) {
    for (const [width, height] of [[320, 568], [360, 640], [390, 844], [686, 432]]) {
      await page.setViewportSize({ width, height }); await page.clock.runFor(200);
      expect(await dialog.evaluate((body) => body.scrollWidth - body.clientWidth)).toBeLessThanOrEqual(1);
      const minimum = await page.evaluate(() => matchMedia('(any-pointer:coarse),(max-width:599px)').matches ? 44 : 32);
      expect((await root.locator('#cfg-plakat-save').boundingBox()).height).toBeGreaterThanOrEqual(minimum);
    }
    await page.setViewportSize(originalViewport);
  }
  await root.locator('[data-design-history=undo]').click(); await page.clock.runFor(500);
  await expect(root.locator('#cfg-plakat-priceImageColor')).toHaveValue(original);
  await root.locator('[data-design-history=redo]').click(); await page.clock.runFor(500);
  await expect(root.locator('#cfg-plakat-priceImageColor')).toHaveValue('#112233');
  await expect(root.locator('.an-object-color-value')).toHaveCount(0);
  expect(state.log.filter((entry) => entry.method !== 'GET' && !entry.read_only_lookup)).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F60-04: Geladene Vorlage und Standard-Gestaltung aktualisieren die Live-Vorschau', async ({ page }) => {
  const state = await setup(page);
  /* Ein gespeicherter Standard mit eigenem Plakat-Wert, zu dem die
     Standard-Gestaltung laden zurückkehren kann. */
  state.cmsDesign.design_config.plakat_priceImageColor = '#ed1c24';
  /* Vorlage aus dem Feldbefund: nur die freie Preisschild-Positionierung
     unterscheidet sich — genau die musste „Laden“ bislang verschlucken. */
  state.cmsDesign.design_presets = { plakat: [{ name: 'Inline-Vorlage', ts: 1,
    data: { plakat_inline: { priceDx: -148.29, priceDy: 37.7, priceScale: 100, priceRot: 0,
      imgDx: 0, imgDy: 0, imgScale: 100, imgRot: 0 } } }] };
  await cms(page);
  await designTab(page, 'sec-plakat');
  const root = page.locator('[data-designer=plakat]');
  const farbe = root.locator('#cfg-plakat-priceImageColor');
  const setFarbe = (wert) => farbe.evaluate((el, value) => {
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, wert);
  const vorschauHash = () => root.evaluate((node) => {
    const canvas = [...node.querySelectorAll('canvas')].find((candidate) => candidate.width > 200);
    return canvas ? canvas.toDataURL().length + ':' + canvas.toDataURL().slice(-48) : 'KEINE-VORSCHAU';
  });
  await setFarbe('#0055ff');
  await page.clock.runFor(700);
  const original = await vorschauHash();
  expect(original).not.toBe('KEINE-VORSCHAU');

  await designerTool(root, 4);
  await root.locator('[data-global-preset-name="plakat"]').fill('Vorschau-Rundlauf');
  await root.getByRole('button', { name: '+ Vorlage speichern', exact: true }).click();
  await expect(page.locator('body')).toContainText('Vorlage "Vorschau-Rundlauf" gespeichert');

  await setFarbe('#aa0088');
  await page.clock.runFor(700);
  const geaendert = await vorschauHash();
  expect(geaendert).not.toBe(original);

  await root.getByRole('button', { name: 'Laden', exact: true }).nth(1).click();
  await page.clock.runFor(900);
  await expect(farbe).toHaveValue('#0055ff');
  /* Entscheidend ist die erneute Zeichnung: vorher blieb das alte Bild stehen. */
  await expect.poll(vorschauHash, { timeout: 15000 }).not.toBe(geaendert);
  await expect(page.locator('body')).toContainText('Vorlage "Vorschau-Rundlauf" geladen');

  /* Standard-Gestaltung laden nach ungespeicherter Änderung: die Vorschau
     springt auf den gespeicherten Standard zurück. */
  await setFarbe('#112233');
  await page.clock.runFor(700);
  const abweichend = await vorschauHash();
  expect(abweichend).not.toBe(original);
  await root.getByRole('button', { name: 'Standard-Gestaltung laden' }).click();
  const bestaetigen = page.locator('.cms-confirm-overlay .cms-confirm-btn-ok');
  await expect(bestaetigen).toBeVisible();
  await bestaetigen.click();
  await page.clock.runFor(900);
  await expect.poll(() => farbe.inputValue(), { timeout: 15000 }).toBe('#ed1c24');
  await expect.poll(vorschauHash, { timeout: 15000 }).not.toBe(abweichend);

  /* Die freie Positionierung gehört zur Vorlage: Laden übernimmt
     plakat_inline, und „Als Standard speichern“ schreibt sie fort. */
  let standardSpeicherung = null;
  await page.route('**/api/cms-config', (route) => {
    if (route.request().method() === 'GET') return route.fallback();
    standardSpeicherung = route.request().postDataJSON();
    return route.fulfill({ json: { success: true } });
  });
  await root.getByRole('button', { name: 'Laden', exact: true }).nth(0).click();
  await expect(page.locator('body')).toContainText('Vorlage "Inline-Vorlage" geladen');
  const standardKnopf = root.locator('[data-design-save-standard]');
  await expect(standardKnopf).toBeVisible();
  await standardKnopf.click();
  await expect(page.locator('body')).toContainText('Als Standard für neue Angebote gespeichert');
  /* Nach dem Sichern als Standard endet die Vorlage-Sitzung: die
     Kontextzeile darf nicht mehr „Eigene Vorlage geladen“ behaupten. */
  await expect(root.locator('[data-design-context]')).not.toContainText('Eigene Vorlage: Inline-Vorlage');
  expect(standardSpeicherung && standardSpeicherung.name).toBe('design_config');
  expect(standardSpeicherung.wert.plakat_inline.priceDx).toBeCloseTo(-148.29, 1);
  expect(standardSpeicherung.wert.plakat_inline.priceDy).toBeCloseTo(37.7, 1);
  expect(state.errors).toEqual([]);
});

test('TC-F64-02: Originalrenderer erhält lange Wörter und explizite Textzeilen', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await setup(page);
  const result = await page.evaluate(async () => {
    const R = window.WochenangeboteRenderer, config = structuredClone(R.CFG_DEFAULTS);
    config.flyerTemplate = 'minimal-clean'; config.flyer_showTexture = false;
    const logo = document.createElement('canvas'); logo.width = 2; logo.height = 1;
    const renderer = R.create({ cfgGet: () => config, logo: logo.toDataURL(),
      flyerArtOverrideGet: () => null, plakatArtOverrideGet: () => null });
    const item = { key: 'lange-bezeichnung', produkt: 'Bio-Dinkelvollkornknuspermüsli-Beerenfamilienvorratspackung',
      details: 'Mehrwegflaschen im wiederverwendbaren Getränkekasten\nPfand wird gesondert berechnet',
      preis: 2.49, statt_preis: 3.29, bild_data: '' };
    const probe = document.createElement('canvas').getContext('2d'); probe.font = '20px Arial';
    const lines = renderer.wrapTextCMS(probe, item.produkt, 120);
    const calls = [], original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      calls.push({ canvas: this.canvas, text, width: this.measureText(text).width });
      return original.call(this, text, ...args);
    };
    let canvas;
    try {
      canvas = await renderer.generateEinzelflyer(item, { von: '2026-03-16', bis: '2026-03-22' }, config, { scale: 1 });
    } finally { CanvasRenderingContext2D.prototype.fillText = original; }
    const text = calls.filter((entry) => entry.canvas === canvas && entry.text);
    return { source: item.produkt, lines, widths: lines.map((line) => probe.measureText(line).width),
      paragraphs: renderer.wrapTextCMS(probe, 'Zeile eins\nZeile zwei', 1000),
      product: text.filter((entry) => item.produkt.includes(entry.text)).map(({ text, width }) => ({ text, width })),
      details: text.filter((entry) => item.details.includes(entry.text)).map(({ text, width }) => ({ text, width })),
      detailSource: item.details, box: canvas._elMeta.find((entry) => entry.ovKey === 'name').w };
  });
  expect(result.lines.join('')).toBe(result.source);
  expect(result.widths.every((width) => width <= 120)).toBe(true);
  expect(result.paragraphs).toEqual(['Zeile eins', 'Zeile zwei']);
  expect(result.product.map((entry) => entry.text).join('')).toBe(result.source);
  expect(result.product.every((entry) => entry.width <= result.box)).toBe(true);
  expect(result.details.map((entry) => entry.text).join(' ').replace(/\s+/g, ' ')).toBe(result.detailSource.replace(/\s+/g, ' '));
  expect(result.details.every((entry) => entry.width <= result.box)).toBe(true);
  expect(state.errors).toEqual([]);
});

test('TC-F61-02: Aktionspaletten färben alle freien Bestandsvorlagen ohne Geometrie-Neuaufbau', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await setup(page);
  const result = await page.evaluate(async () => {
    const M = window.AngeboteModel, rows = [];
    const geometry = layout => JSON.stringify([layout.pages, layout.targets], (key, value) => ['fill', 'background'].includes(key) ? undefined : value);
    for (const [id] of M.templateOptions) {
      const source = M.blank('drinks'), item = M.item(); Object.assign(item, { name: 'Apfelsaft', price_cents: 249 });
      source.items.push(item); M.useTemplate(source.layout, id); M.applyTemplate(source);
      const image = source.layout.targets.card[0].elements.find(element => element.type === 'image');
      Object.assign(image, { x: 77, rotation: 13, image_scale: 1.17 });
      const hashes = [], before = geometry(source.layout), foreign = JSON.stringify(source.layout.targets.single);
      for (const palette of M.palettes) {
        const data = M.clone(source);
        M.applyPaletteColors(data, 'card', M.paletteColors(palette));
        if (geometry(data.layout) !== before || JSON.stringify(data.layout.targets.single) !== foreign) throw Error('Geometrie verändert: ' + id + '/' + palette.id);
        const { canvas } = await M.renderTarget(data, 'card', item.id, .3);
        const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        let hash = 2166136261;
        for (const byte of pixels) hash = Math.imul(hash ^ byte, 16777619) >>> 0;
        hashes.push(hash);
      }
      rows.push({ id, distinct: new Set(hashes).size, palettes: M.palettes.length });
    }
    return rows;
  });
  expect(result).toHaveLength(17);
  for (const row of result) expect(row.distinct, row.id).toBe(row.palettes);
  expect(state.errors).toEqual([]);
});

test('TC-F64-02: extreme Originaltexte melden eine echte Qualitätsgrenze statt stiller Überdeckung', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await setup(page);
  const result = await page.evaluate(async templates => {
    const M = window.AngeboteModel, source = M.blank('weekly');
    const item = M.item(); Object.assign(item, { name: 'Apfelsaft', description: '1 Liter Mehrweg', price_cents: 249, old_price_cents: 329 });
    source.items.push(item); await M.adoptWeekly(source); M.applyTemplate(source);
    const reports = [];
    for (const id of templates) {
      const data = M.clone(source);
      data.layout.cms.config.plakatTemplate = id; data.layout.cms.config.flyerTemplate = id;
      data.layout.cms.config.plakat_showTexture = false; data.layout.cms.config.flyer_showTexture = false;
      const normal = await M.quality(data);
      data.items[0].name = 'Donaudampfschifffahrtsgesellschaftsgetränkevorratspackung '.repeat(24);
      data.items[0].description = 'Mehrwegflaschen im wiederverwendbaren Getränkekasten, Pfand gesondert berechnet. '.repeat(12);
      const extreme = await M.quality(data);
      reports.push({ id, normal: normal.errors, extreme: extreme.errors });
    }
    return reports;
  }, ORIGINAL_TEMPLATES);
  for (const report of result) {
    expect(report.normal, report.id).toEqual([]);
    expect(report.extreme.some(issue => issue.code === 'outside' || issue.code === 'text-overlap'), report.id).toBe(true);
    expect(report.extreme.every(issue => issue.message && issue.target)).toBe(true);
  }
  expect(state.errors).toEqual([]);
});

test('TC-F64-01: zielbezogene Markerform und Farbwelt erreichen den echten Konfigurationspfad', async ({ page }) => {
  const state = await setup(page);
  await page.route('**/api/cms-config', async (route) => {
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON();
      if (body.name === 'design_config') state.cmsDesign.design_config = copy(body.wert);
    }
    await route.fallback();
  });
  await cms(page);
  await designTab(page, 'sec-plakat');
  const root = page.locator('[data-designer=plakat]');
  await workspaceView(root, 'split');
  await root.locator('#cfg-plakat-showTexture').evaluate((control) => {
    control.checked = false;
    control.dispatchEvent(new Event('input', { bubbles: true }));
    control.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const hash = () => root.locator('.an-designer-preview canvas:visible').first().evaluate((canvas) => {
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let hash = 2166136261;
    for (const byte of data) hash = Math.imul(hash ^ byte, 16777619);
    return hash;
  });
  await page.clock.runFor(1000);
  await expect.poll(hash).not.toBe('');
  const before = await hash();
  await designerTool(root, 3);
  const set = async (id, value) => root.locator(id).evaluate((control, value) => {
    control.value = value;
    control.dispatchEvent(new Event('input', { bubbles: true }));
    control.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
  await set('#cfg-plakat-savingsMarkerType', 'heart');
  await expect.poll(hash).not.toBe(before);
  const heart = await hash();
  await set('#cfg-plakat-savingsPalette', 'midnight-gold');
  await expect.poll(hash).not.toBe(heart);
  const save = async () => {
    const request = page.waitForRequest((request) => new URL(request.url()).pathname === '/api/cms-config'
      && request.method() === 'POST' && request.postDataJSON().name === 'design_config');
    await root.locator('[data-action=savePlakatCfg]').evaluate((button) => button.click());
    return (await request).postDataJSON().wert;
  };
  const config = await save();
  expect(config.plakat_savingsMarkerType).toBe('heart');
  expect(config.plakat_savingsPalette).toBe('midnight-gold');
  expect(config.flyer_savingsMarkerType).toBe('');
  expect(config.savingsMarkerType).toBe('starburst');
  expect(await page.evaluate(async () => {
    const model = window.AngeboteModel, data = model.blank('weekly');
    await model.adoptWeekly(data);
    const config = data.layout.cms.config;
    return [config.plakat_savingsMarkerType, config.plakat_savingsPalette, config.flyer_savingsMarkerType, config.savingsMarkerType];
  })).toEqual(['heart', 'midnight-gold', '', 'starburst']);
  await set('#cfg-plakat-savingsMarkerType', '');
  await set('#cfg-plakat-savingsPalette', '');
  const inherited = await save();
  expect(await page.evaluate((config) => {
    const effective = window.WochenangeboteRenderer.create({}).cfgForKind(config, 'plakat');
    return [effective.savingsMarkerType, effective.savingsPalette];
  }, inherited)).toEqual(['starburst', 'harmonie']);
  await page.clock.runFor(1000);
  const inheritedPixels = await hash();
  await set('#cfg-plakat-savingsMarkerType', 'starburst');
  await set('#cfg-plakat-savingsPalette', 'harmonie');
  await page.clock.runFor(1000);
  expect(await hash()).toBe(inheritedPixels);
  await page.reload();
  await designTab(page, 'sec-plakat');
  await expect(root.locator('#cfg-plakat-savingsMarkerType')).toHaveValue('');
  await expect(root.locator('#cfg-plakat-savingsPalette')).toHaveValue('');
  expect(state.errors).toEqual([]);
});

test('TC-F55a: Preisschild-Dialog zeigt kompakte, gestapelte Felder ohne Riesenflächen', { tag: '@layout' }, async ({ page }) => {
  test.setTimeout(180000);
  const state = await setup(page);
  await seed(page, state, { count: 8, publish: true });
  await cms(page);
  await designTab(page, 'sec-plakat');
  const root = page.locator('[data-designer=plakat]');
  await designerTool(root, 'tools');
  const button = root.locator('[data-object-properties="price"]');
  await expect(button).toBeVisible();
  await button.click();
  const dialog = page.locator('.an-object-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.an-object-grid label')).not.toHaveCount(0);
  // Regression: Ohne Fix waren Slider-Zellen 258 px hoch (Labelbasis 190 px wurde
  // zur Hoehe) und der Dialogkörper 717 px. Kompakt heißt: Zelle < 120 px, kein
  // horizontaler Überlauf, Bedienelemente sichtbar.
  const geometry = await dialog.evaluate((dialog) => {
    const cells = Array.from(dialog.querySelectorAll('.an-object-grid > label'));
    const body = dialog.querySelector('.an-object-body');
    return {
      cells: cells.length,
      maxCellHeight: Math.max(...cells.map((cell) => cell.getBoundingClientRect().height)),
      bodyScroll: body.scrollHeight, bodyClient: body.clientHeight,
      overflowX: body.scrollWidth > body.clientWidth + 1,
      visibleControls: cells.filter((cell) => {
        const control = cell.querySelector('input,select');
        return control && control.getBoundingClientRect().height > 0;
      }).length,
    };
  });
  expect(geometry.maxCellHeight).toBeLessThan(120);
  expect(geometry.overflowX).toBe(false);
  expect(geometry.visibleControls).toBe(geometry.cells);
  expect(state.errors).toEqual([]);
});

test('TC-F57-02: Ersparnis-Marker und Stattpreis sind eigene, getrennt verschiebbare Vorschau-Elemente', async ({ page }) => {
  test.setTimeout(180000);
  const state = await setup(page);
  await seed(page, state, { count: 8, publish: true });
  await cms(page);
  await designTab(page, 'sec-plakat');
  const root = page.locator('[data-designer=plakat]');
  await expect(root).toBeVisible();
  await workspaceView(root, 'split');
  await designerTool(root, 'tools');
  const select = root.locator('[data-preview-element]');
  await expect(select).toBeVisible({ timeout: 15000 });
  await expect(select.locator('option[value=discount]')).toHaveCount(1);
  await expect(select.locator('option[value=old_price]')).toHaveCount(1);
  const hash = () => page.locator('.an-designer-preview canvas:visible').first().evaluate((c) => { const d = c.toDataURL(); let h = 0; for (let i = 0; i < d.length; i += 13) h = (h * 31 + d.charCodeAt(i)) | 0; return d.length + ':' + h; });
  await expect.poll(hash, { timeout: 20000 }).not.toMatch(/^0:/);
  // Marker verschieben → Vorschau regeneriert sofort mit neuem Offset
  await select.selectOption('discount');
  const beforeMarker = await hash();
  const nudge = root.locator('[data-preview-nudge="2,0"]');
  for (let i = 0; i < 12; i++) await nudge.click();
  await expect.poll(hash, { timeout: 15000 }).not.toBe(beforeMarker);
  // Stattpreis verschieben → ebenfalls sofort
  await select.selectOption('old_price');
  const beforeOld = await hash();
  const nudgeDown = root.locator('[data-preview-nudge="0,2"]');
  for (let i = 0; i < 12; i++) await nudgeDown.click();
  await expect.poll(hash, { timeout: 15000 }).not.toBe(beforeOld);
});

test('TC-F57-01: Designvorgaben erreichen die Live-Vorschau (Marker-Typ, Footer-Farbe)', async ({ page }) => {
  test.setTimeout(180000);
  const state = await setup(page);
  await seed(page, state, { count: 8, publish: true });
  await cms(page);
  await designTab(page, 'sec-plakat');
  const root = page.locator('[data-designer=plakat]');
  await expect(root).toBeVisible();
  await workspaceView(root, 'split');
  const canvas = page.locator('.an-designer-preview canvas:visible').first();
  await expect(canvas).toBeVisible({ timeout: 20000 });
  const hash = () => page.locator('.an-designer-preview canvas:visible').first().evaluate((c) => { const d = c.toDataURL(); let h = 0; for (let i = 0; i < d.length; i += 13) h = (h * 31 + d.charCodeAt(i)) | 0; return d.length + ':' + h; });
  const setValue = async (scope, sel, value) => scope.locator(sel).evaluate((n, v) => {
    if (n.type === 'checkbox') n.checked = !!v;
    else n.value = String(v);
    n.dispatchEvent(new Event('input', { bubbles: true }));
    n.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);

  // Zufällige Papiertextur darf keinen erfolgreichen Wirkungstest vortäuschen.
  await setValue(root, '#cfg-plakat-showTexture', false);
  await page.clock.runFor(1000);
  // Marker-Typ (Gemeinsame Einstellungen) muss die Plakat-Vorschau sofort verändern
  await expect.poll(hash, { timeout: 20000 }).not.toMatch(/^0:/);
  const beforeMarker = await hash();
  await setValue(page.locator('#cfg-sec-shared'), '#cfg-savingsMarkerType', 'heart');
  await expect.poll(hash, { timeout: 15000 }).not.toBe(beforeMarker);

  // Footer-Farbe wirkt in den Mag-Vorlagen (dort wird eine Fußzeile gezeichnet)
  await setValue(root, '#cfg-plakatTemplate', 'modern-magazine');
  await expect.poll(hash, { timeout: 20000 }).not.toMatch(/^0:/);
  const beforeFooter = await hash();
  await setValue(root, '#cfg-plakat-decoFooterColor', '#00ff88');
  await expect.poll(hash, { timeout: 15000 }).not.toBe(beforeFooter);
});

test('TC-F43-01/02/03 TC-F46-01/02/04 TC-F82-02/03: bildreine Vorschau, mindestens halbe Vorschauflaeche und Splitter in allen Designern', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page, { legacyArticleNumber: 'LEGACY-IMAGE' });
  await seed(page, state, { count: 8, publish: true });
  await cms(page);
  for (const kind of ['plakat', 'flyer', 'drinks', 'homepage']) {
    await designTab(page, kind === 'homepage' ? 'cfg-hpang' : 'sec-' + kind);
    const root = page.locator('[data-designer=' + kind + ']');
    if (process.env.DEBUG_CONSOLE) {
      const geo = await root.evaluate((node) => {
        const body = node.querySelector('.an-designer-body');
        const parent = body.parentElement;
        const cs = getComputedStyle(parent);
        const ws = node.querySelector('.an-designer-workspace');
        return { bodyH: body.clientHeight, parentH: parent.clientHeight, parentClass: parent.className,
          display: cs.display, flexDir: cs.flexDirection, wsClass: ws ? ws.className : null,
          settingsH: node.querySelector('.an-designer-settings').clientHeight,
          settingsKids: [...parent.children].map((c) => ({ cls: c.className || c.tagName, h: c.getBoundingClientRect().height, hidden: c.hidden })),
          saveKids: (() => { const bar = parent.querySelector('.an-designer-save'); const cs = getComputedStyle(bar); return bar ? { display: cs.display, wrap: cs.flexWrap, w: bar.clientWidth, kids: [...bar.children].map((c) => ({ cls: c.className || c.tagName, h: c.getBoundingClientRect().height, w: c.getBoundingClientRect().width, hidden: c.hidden, display: getComputedStyle(c).display })) } : null; })(),
          bodyKids: [...body.children].map((c) => ({ cls: c.className, h: c.getBoundingClientRect().height, hidden: c.hidden })) };
      });
      console.log('DBG-GEO ' + kind + ' ' + JSON.stringify(geo));
    }
    await workspaceView(root, 'split');
    await expectPreviewVisible(root);
    const preview = root.locator('.an-designer-preview'), body = root.locator('.an-designer-body');
    await expect(preview.locator(kind === 'homepage' ? '#hpang-preview .an-hp-card' : 'canvas:visible').first()).toBeVisible();
    await expect(preview.locator('h2,.an-note,select,.an-direct-tools,.an-designer-save,[data-action]')).toHaveCount(0);
    await expect(preview.locator('.an-selected,.an-resize-handle,.an-rotate-handle')).toHaveCount(0);
    await expect(root.locator('.an-designer-save button:visible')).toHaveCount(4 + await root.locator('[data-workspace-views]:visible').count());
    await expect.poll(() => preview.evaluate((node) => {
      const frame = node.querySelector('.an-designer-frame').getBoundingClientRect(), r = node.getBoundingClientRect();
      return frame.width > 0 && frame.height > 0 && frame.top >= r.top && frame.bottom <= r.bottom + 1
        && frame.left >= r.left && frame.right <= r.right + 1;
    })).toBe(true);
    const geometry = await root.evaluate((node) => {
      const rect = (selector) => { const r = node.querySelector(selector).getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
      return { p: rect('.an-designer-preview'), s: rect('.an-designer-settings'), a: rect('.an-designer-save') };
    });
    const { p, s, a } = geometry;
    if (await root.locator('.an-split').evaluate(node => node.classList.contains('an-split-mobile'))) expect(s.bottom).toBeLessThanOrEqual(p.y + 1);
    else { expect(s.right).toBeLessThanOrEqual(p.x + 1); expect(p.width).toBeGreaterThanOrEqual(s.width); }
    expect(a.right <= p.x || a.y >= p.bottom || a.bottom <= p.y).toBe(true);
    expect(p.bottom).toBeLessThanOrEqual(page.viewportSize().height + 1);
    const splitter = root.getByRole('separator');
    if (await splitter.isVisible()) {
      await splitter.focus(); await splitter.press('End');
      const half = await preview.boundingBox(), tools = await root.locator('.an-designer-settings').boundingBox();
      expect(half.width).toBeGreaterThanOrEqual(tools.width);
      await splitter.press('Home'); await splitter.press('ArrowRight');
    }
    await expect(root.locator('.an-designer-save button').first()).toBeInViewport();
    const header = page.locator('.an-design-header'), before = await header.boundingBox();
    await body.evaluate((node) => { node.scrollTop = node.scrollHeight; });
    expect((await header.boundingBox()).y).toBe(before.y);
    expect((await preview.boundingBox()).y).toBe(p.y);
    const fitScale = await preview.locator('.an-zoombar output').textContent();
    await designerTool(root, 'tools');
    for (let i = 0; i < 6; i++) await preview.locator('[data-zoom-in]').click();
    expect(await preview.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);
    const documentScroll = await page.evaluate(() => document.scrollingElement.scrollTop);
    await preview.hover({ position: { x: 25, y: 25 } }); await page.mouse.wheel(0, 200);
    await expect.poll(() => preview.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.scrollingElement.scrollTop)).toBe(documentScroll);
    await preview.locator('[data-zoom-fit]').click();
    await expect(preview.locator('.an-zoombar output')).toHaveText(fitScale);
    if (kind === 'drinks') {
      await page.locator('.an-design-header [data-workspace-fullscreen]').click();
      await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
      await page.locator('.an-design-header [data-workspace-fullscreen]').click();
      await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);
    }
    await noOverflow(page, '#cms-panel-cfg');
    await page.screenshot({ path: test.info().outputPath('bildreiner-designer-' + kind + '.png') });
  }
  for (const tab of ['cfg-hp', 'cfg-wp', 'cfg-plakat', 'cfg-hpang']) {
    await designTab(page, tab);
    await expect(page.locator('.an-design-header')).toBeInViewport();
    await page.getByRole('button', { name: 'Designoptionen und Hilfe', exact: true }).click();
    const help = page.locator('.an-design-header .an-help-button').first();
    await help.focus();
    const popup = page.locator('#' + await help.getAttribute('aria-controls'));
    await expect(popup).toBeVisible(); await expect(popup).toBeInViewport();
    await help.press('Escape'); await expect(popup).not.toBeVisible();
    await help.click(); await expect(popup).toBeVisible();
    await popup.getByRole('button', { name: 'Schließen', exact: true }).click();
    await expect(help).toBeFocused();
    await page.getByRole('button', { name: 'Designoptionen und Hilfe', exact: true }).click();
  }
  expect(state.errors).toEqual([]);
});

for (const kind of ['plakat', 'flyer']) {
  test('TC-F44-01/02: identische Direktwerkzeuge, echtes Rendern, Undo und explizites Speichern ' + kind, { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page, { legacyArticleNumber: 'LEGACY-IMAGE' });
    state.previewImage = Buffer.from(await page.evaluate(() => {
      const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 300;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#224488'; ctx.fillRect(0, 0, 200, 300);
      return canvas.toDataURL('image/png').split(',')[1];
    }), 'base64');
    await cms(page); await designTab(page, 'sec-' + kind); await page.clock.runFor(500);
    const root = page.locator('[data-designer=' + kind + ']'), preview = root.locator('.an-designer-preview');
    await designerTool(root, 'tools');
    await workspaceView(root, 'split');
    const select = root.locator('[data-preview-element]'), canvas = preview.locator('canvas:visible');
    await expect(select).toBeVisible(); await expect(canvas).toBeVisible();
    await select.selectOption('img');
    const meta = () => canvas.evaluate((node) => node._elMeta.find((entry) => entry.ovKey === 'img'));
    const before = await meta(), writes = state.log.filter((entry) => entry.path === '/api/cms-config' && entry.method !== 'GET').length;
    await root.locator('[data-preview-nudge="2,0"]').click(); await page.clock.runFor(500);
    await expect.poll(async () => (await meta()).x).toBeGreaterThan(before.x);
    await root.locator('[data-design-history=undo]').click(); await page.clock.runFor(500);
    await expect.poll(async () => (await meta()).x).toBeCloseTo(before.x, 3);
    await root.locator('[data-design-history=redo]').click(); await page.clock.runFor(500);
    await root.locator('[data-preview-transform=larger]').click(); await page.clock.runFor(500);
    await expect.poll(async () => (await meta()).w).toBeGreaterThan(before.w);
    await root.locator('[data-preview-transform=right]').click(); await page.clock.runFor(500);
    const handle = await preview.locator('.an-rotate-handle:visible').boundingBox();
    expect(handle.width).toBeGreaterThanOrEqual(hit(page) - .01);
    expect(state.log.filter((entry) => entry.path === '/api/cms-config' && entry.method !== 'GET')).toHaveLength(writes);
    await designTab(page, 'sec-drinks');
    await designTab(page, 'sec-' + kind); await page.clock.runFor(500);
    const savedRequest = page.waitForRequest((request) => request.url().includes('/api/cms-config') && request.method() !== 'GET');
    await root.locator('#cfg-plakat-save').click();
    state.cmsDesign.design_config = (await savedRequest).postDataJSON().wert;
    expect(state.cmsDesign.design_config[kind + '_inline']?.imgDx).toBe(2);
    expect(state.cmsDesign.design_config[kind + '_inline'].imgScale).toBeCloseTo(110);
    expect(Math.abs(state.cmsDesign.design_config[kind + '_inline'].imgRot)).toBe(15);
    const savedMeta = await meta();
    await root.locator('[data-preview-nudge="2,0"]').click(); await page.clock.runFor(500);
    await expect.poll(async () => (await meta()).x).toBeGreaterThan(savedMeta.x);
    await root.locator('[data-more-actions]').click();
    await root.locator('[data-action=cfgRevertUnsaved]').click(); await page.clock.runFor(500);
    await expect.poll(async () => (await meta()).x).toBeCloseTo(savedMeta.x, 3);
    await page.reload(); await page.clock.runFor(500);
    await designTab(page, 'sec-' + kind); await page.clock.runFor(500);
    await workspaceView(root, 'split');
    await page.clock.runFor(500);
    await expect(canvas).toBeVisible();
    await expect(root.locator('[data-design-history=undo]')).toBeDisabled();
    await page.evaluate((kind) => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (...args) {
        HTMLCanvasElement.prototype.getContext = getContext;
        throw new Error('Absichtlicher einmaliger Renderfehler');
      };
      window.cfgLivePreview(kind);
    }, kind);
    await page.clock.runFor(500);
    await expect(preview.getByRole('alert')).toContainText('konnte nicht geladen werden');
    await page.evaluate((kind) => window.cfgLivePreview(kind), kind); await page.clock.runFor(500);
    await expect(canvas).toBeVisible();
    expect(state.errors).toEqual([]);
  });
}

test('TC-F52-04: echte Eingabefläche statt abgeschnittener mobiler Miniansicht', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page, { legacyArticleNumber: 'LEGACY-IMAGE' });
  await cms(page);
  const root = page.locator('[data-designer=drinks]'), body = root.locator('.an-designer-body');
  await expect(root).toBeVisible();
  await workspaceView(root, 'inputs');
  await designerTool(root, 'tools');
  await expect.poll(() => body.evaluate(node => node.getBoundingClientRect().height / innerHeight)).toBeGreaterThanOrEqual(.5);
  await expect(root.locator('[data-design-save]')).toBeInViewport();
  await expect(root.locator('[data-object-properties=text]')).toBeInViewport();
  await expect(root.locator('[data-object-properties=image]')).toBeInViewport();
  if (await root.locator('.an-designer-tool-select').isVisible()) await expect(root.locator('.an-designer-tabs')).not.toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: test.info().outputPath('arbeitsraum-eingaben.png') });
  await workspaceView(root, 'picture');
  await expect(root.locator('.an-designer-preview')).toBeVisible();
  await expect(root.locator('.an-designer-settings')).not.toBeVisible();
  await expect(root.locator('.an-designer-preview')).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath('arbeitsraum-motiv.png') });
  await workspaceView(root, 'inputs');
  await expect(body).toBeVisible();
  await expect(root.locator('[data-design-save]')).toBeInViewport();
  await designTab(page, 'sec-flyer');
  await designerTool(page.locator('[data-designer=flyer]'), 'tools');
  await expect(page.locator('[data-designer=flyer] [data-object-properties=text]')).toBeVisible();
  await designTab(page, 'sec-drinks');
  await expect(root.locator('[data-workspace-views]:visible')).toHaveCount(1);
  expect(state.log.filter(entry => entry.method !== 'GET' && !entry.read_only_lookup)).toHaveLength(0);
  expect(state.errors).toEqual([]);
});

test('TC-F52-05: Mausaktionen sind tatsächlich 32 px hoch, Touchziele bleiben erreichbar', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await cms(page);
  const root = page.locator('[data-designer=drinks]');
  await expect(root.locator('[data-design-save]')).toBeVisible();
  const compact = await page.evaluate(() => innerWidth >= 600 && matchMedia('(hover:hover) and (pointer:fine)').matches && !matchMedia('(any-pointer:coarse)').matches);
  const controls = [
    root.locator('[data-design-save]'), root.locator('[data-design-history=undo]'),
    root.locator('[data-more-actions]'),
    root.locator('.an-density-choice .an-choice').first(),
    page.locator('.an-design-location-btn').first(),
    page.getByRole('button', { name: 'Designoptionen und Hilfe', exact: true }),
    page.locator('.an-design-header [data-workspace-fullscreen]'),
  ];
  const measurements = await Promise.all(controls.map(control => control.evaluate(node => ({
    control: node.outerHTML.slice(0, 200), height: node.getBoundingClientRect().height
  }))));
  await test.info().attach('control-sizes.json', { body: JSON.stringify(measurements, null, 2), contentType: 'application/json' });
  for (const { control, height } of measurements) {
    if (compact) expect(height, control).toBeCloseTo(32, 0);
    else expect(height, control).toBeGreaterThanOrEqual(44);
  }
  const toolSelect = root.locator('.an-designer-tool-select');
  const navigation = await toolSelect.isVisible() ? toolSelect : root.locator('[data-designer-tab]').first();
  const navigationHeight = (await navigation.boundingBox()).height;
  expect(navigationHeight).toBeGreaterThanOrEqual(hit(page) - .5);
  if (compact) expect(navigationHeight).toBeLessThanOrEqual((await toolSelect.isVisible() ? 32 : 44) + .5);
  const familyZoom = await root.locator('.an-family-zoom').first().boundingBox();
  expect(familyZoom.height).toBeGreaterThanOrEqual(hit(page) - .5);
  const density = root.locator('.an-density-choice .an-choice').last();
  await density.click({ position: { x: 2, y: 2 } });
  await expect(density.locator('input')).toBeChecked();
  await density.locator('input').press('ArrowLeft');
  await expect(root.locator('[data-style=density][value="4"]')).toBeChecked();
  await designerTool(root, 'tools');
  const objectButtonHeight = (await root.locator('[data-object-properties=text]').boundingBox()).height;
  if (compact) expect(objectButtonHeight).toBeCloseTo(32, 0);
  else expect(objectButtonHeight).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: test.info().outputPath('kompakte-buttonhoehen.png') });
  await page.goto(BASE + '/angebote.html?bestand=1');
  await page.getByRole('button', { name: '+ Getränkeaktion anlegen', exact: true }).click();
  await expect(page.locator('#an-save')).toBeVisible();
  for (const control of [page.locator('#an-save'), page.locator('#an-root [data-more-actions]')]) {
    const height = await control.evaluate(node => node.getBoundingClientRect().height);
    if (compact) expect(height).toBeCloseTo(32, 0);
    else expect(height).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: test.info().outputPath('angebote-buttonhoehen.png') });
  expect(state.log.filter(entry => entry.method !== 'GET' && !entry.read_only_lookup)).toHaveLength(0);
  expect(state.errors).toEqual([]);
});

test('TC-F52-01/02/03: kompakte Eigenschaften sind live, verwerfbar und ein Gestaltungsschritt', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page, { legacyArticleNumber: 'LEGACY-IMAGE' });
  await cms(page); await designTab(page, 'sec-plakat');
  const root = page.locator('[data-designer=plakat]');
  await workspaceView(root, 'inputs');
  await designerTool(root, 'tools');
  if (page.viewportSize().width < 612) {
    await expect(root.locator('[aria-label=Arbeitsansicht]')).toHaveValue('inputs');
    await expect(root.locator('.an-designer-preview')).not.toBeVisible();
  }
  await root.locator('[data-object-properties=text]').click();
  const dialog = root.getByRole('dialog', { name: 'Schrift einstellen', exact: true });
  await expect(dialog).toBeVisible();
  const size = root.locator('#cfg-plakat-nameSize'), original = await size.inputValue();
  await size.fill('38'); await page.clock.runFor(500);
  if (page.viewportSize().width < 560) await expect(dialog.locator('canvas')).toBeVisible();
  await dialog.getByRole('button', { name: 'Abbrechen', exact: true }).click(); await page.clock.runFor(500);
  await expect(size).toHaveValue(original);
  await expect(root.locator('[data-design-history=undo]')).toBeDisabled();
  await root.locator('[data-object-properties=text]').click();
  await size.fill('39'); await page.clock.runFor(300);
  await size.fill('41'); await page.clock.runFor(300);
  await dialog.getByRole('button', { name: 'Übernehmen', exact: true }).click();
  await root.locator('[data-design-history=undo]').click(); await page.clock.runFor(500);
  await expect(size).toHaveValue(original);
  await expect(root.locator('[data-design-history=undo]')).toBeDisabled();
  await root.locator('[data-design-history=redo]').click(); await page.clock.runFor(500);
  await expect(size).toHaveValue('41');
  await root.locator('[data-object-properties=text]').click();
  await size.fill('44'); await page.keyboard.press('Escape'); await page.clock.runFor(500);
  await expect(size).toHaveValue('41');
  expect(state.log.filter((entry) => entry.method !== 'GET' && !entry.read_only_lookup)).toHaveLength(0);
  expect(state.errors).toEqual([]);
});

const templatePanel = async (page) => {
  const phone = page.locator('[data-sheet-chip=template]');
  if (await phone.isVisible()) { await phone.click(); return; }
  const sheet = page.locator('.an-motiv-sheet-head [data-sheet-cycle]');
  if (await sheet.isVisible()) {
    await sheet.click();
    await expect(phone).toBeVisible();
    await phone.click();
  } else await page.locator('[data-editor-panel-tab=design]').click();
};
const stepTab = (page, name) => page.locator('.an-steps [data-step=' + name + ']').click();
const openEditor = async (page, head) => {
  await page.reload();
  await page.locator('[data-open="' + head.id + '"]').click();
  await expect(page.locator('#an-save')).toBeEnabled();
};

test('TC-F53-01: Herkunft folgt der Abweichung; Zurücksetzen wirkt nur auf Gruppe und Ziel', async ({ page }) => {
  const state = await setup(page);
  await page.getByRole('button', { name: '+ Getränkeaktion anlegen', exact: true }).click();
  await stepTab(page, 'design'); await templatePanel(page);
  const root = page.locator('#an-root');
  const price = root.locator('[data-object-properties=price]'), text = root.locator('[data-object-properties=text]');
  await expect(price).toContainText('Aus Vorlage'); await expect(text).toContainText('Aus Vorlage');
  const apply = (name) => page.getByRole('dialog', { name, exact: true }).getByRole('button', { name: 'Übernehmen', exact: true }).click();
  await price.click();
  await root.locator('.an-price-panel [data-style=price_preset]').selectOption('green-rounded');
  await expect(price).toContainText('Individuell angepasst'); await expect(text).toContainText('Aus Vorlage');
  await selectActionTarget(root, 'single'); await templatePanel(page);
  await expect(root.locator('[data-object-properties=price]')).toContainText('Aus Vorlage');
  await selectActionTarget(root, 'card'); await templatePanel(page);
  await expect(price).toContainText('Individuell angepasst');
  await text.click();
  await page.getByRole('dialog', { name: 'Schrift einstellen', exact: true }).locator('[data-style=font]').selectOption('Georgia');
  await apply('Schrift einstellen');
  await expect(text).toContainText('Individuell angepasst');
  await price.click();
  const dialog = root.locator('.an-price-panel');
  await dialog.getByRole('button', { name: 'Auf Vorlagenwert zurücksetzen', exact: true }).click();
  await expect(dialog.locator('[data-style=price_preset]')).not.toHaveValue('green-rounded');
  await expect(dialog.locator('[data-style=old_price_font]')).toHaveValue('Georgia');
  await expect(dialog.locator('[data-style=old_price_size]')).toHaveValue('100');
  await expect(dialog.locator('[data-style=old_price_strike]')).toHaveValue('single');
  await expect(price).toContainText('Aus Vorlage');
  await expect(text).toContainText('Individuell angepasst');
  await expect(root.locator('#an-style-controls [data-style=font]')).toHaveValue('Georgia');
  await root.locator('[data-history=undo]:visible,[data-motiv-history=undo]:visible').first().click();
  await expect(root.locator('[data-object-properties=price]')).toContainText('Individuell angepasst');
  expect(state.log.filter((entry) => ['POST', 'PUT'].includes(entry.method) && entry.path.startsWith('/api/angebote-verwaltung'))).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F53-02: Altbestand ohne Herkunft und geänderte Standards verändern gespeicherte Aktionen nicht', async ({ page }) => {
  const state = await setup(page);
  const legacy = await seed(page, state, { title: 'Altbestand' });
  const known = await seed(page, state, { title: 'Mit Herkunft', origin: true });
  await page.reload();
  const before = JSON.stringify([legacy.draft, known.draft]);
  state.design.drinks.color = '#112233';
  state.design.drinks.price_size = 40;
  const root = page.locator('#an-root');
  await page.locator('[data-open="' + legacy.id + '"]').click();
  await expect(page.locator('#an-save')).toBeEnabled();
  await stepTab(page, 'design'); await templatePanel(page);
  await expect(root.locator('[data-object-properties=price]')).toContainText('Gespeicherte Gestaltung');
  await root.locator('[data-object-properties=price]').click();
  const dialog = root.locator('.an-price-panel');
  await expect(dialog.getByRole('button', { name: 'Auf Vorlagenwert zurücksetzen', exact: true })).toBeDisabled();
  await page.locator('#an-overview').click();
  await page.getByRole('button', { name: 'Änderungen verwerfen', exact: true }).click();
  await page.locator('[data-open="' + known.id + '"]').click();
  await expect(page.locator('#an-save')).toBeEnabled();
  await stepTab(page, 'design'); await templatePanel(page);
  await expect(root.locator('[data-object-properties=price]')).toContainText('Aus Vorlage');
  await expect(root.locator('#an-style-controls [data-style=color]')).toHaveValue('#bb421e');
  const undo = root.locator('[data-history=undo]:visible,[data-motiv-history=undo]:visible').first();
  await expect(undo).toBeDisabled();
  await page.locator('#an-defaults').click();
  await page.getByRole('button', { name: 'Abbrechen', exact: true }).click();
  await expect(root.locator('#an-style-controls [data-style=color]')).toHaveValue('#bb421e');
  await expect(undo).toBeDisabled();
  await page.locator('#an-defaults').click();
  await page.getByRole('button', { name: 'Vorlage anwenden', exact: true }).click();
  await expect(root.locator('#an-style-controls [data-style=color]')).toHaveValue('#112233');
  await expect(undo).toBeEnabled();
  await selectActionTarget(root, 'single'); await templatePanel(page);
  await expect(root.locator('#an-style-controls [data-style=color]')).toHaveValue('#bb421e');
  await undo.click();
  await selectActionTarget(root, 'card'); await templatePanel(page);
  await expect(root.locator('#an-style-controls [data-style=color]')).toHaveValue('#bb421e');
  expect(JSON.stringify([state.actions.get(legacy.id).draft, state.actions.get(known.id).draft])).toBe(before);
  expect(state.log.filter((entry) => entry.method === 'PUT')).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F54-01: mobile Detailvorschau aus echten Motivpixeln', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  const head = await seed(page, state, { count: 2 });
  await openEditor(page, head);
  await stepTab(page, 'design'); await templatePanel(page);
  const root = page.locator('#an-root');
  await root.locator('[data-object-properties=text]').click();
  const dialog = page.getByRole('dialog', { name: 'Schrift einstellen', exact: true });
  if (page.viewportSize().width >= 560) {
    await expect(dialog.locator('.an-object-preview')).toBeHidden();
    await dialog.getByRole('button', { name: 'Abbrechen', exact: true }).click();
    return;
  }
  const figure = dialog.locator('.an-object-preview figure'), canvas = figure.locator('canvas');
  await expect(canvas).toBeVisible();
  expect((await figure.boundingBox()).width).toBeGreaterThanOrEqual(160);
  const before = await canvas.evaluate((node) => node.toDataURL());
  expect(await canvas.evaluate((node) => node.width)).toBeGreaterThan(160);
  await dialog.locator('[data-style=text_color]').fill('#cc0000'); await dialog.locator('[data-style=text_color]').dispatchEvent('change');
  await expect.poll(async () => { await page.clock.runFor(300); return canvas.evaluate((node) => node.toDataURL()); }).not.toBe(before);
  await dialog.getByRole('button', { name: 'Gesamtmotiv', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Detailansicht', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Abbrechen', exact: true }).first().click();
  await expect(root.locator('[data-history=undo]').first()).toBeDisabled();
  expect(state.log.filter((entry) => ['POST', 'PUT'].includes(entry.method) && entry.path.startsWith('/api/angebote-verwaltung'))).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F57-02: gezielte Mehrfachübertragung ändert nur gewählte Eigenschaft und Kachel', async ({ page }) => {
  const state = await setup(page);
  const head = await seed(page, state, { count: 3 });
  const colors = ['#aa0000', '#00aa00', '#0000aa'];
  head.draft.layout.targets.card.forEach((entry, index) => {
    entry.elements.find((element) => element.type === 'name').fill = colors[index];
    entry.elements.find((element) => element.type === 'name').font_size = 20 + index;
  });
  const original = JSON.parse(JSON.stringify(head.draft));
  await openEditor(page, head);
  await stepTab(page, 'design');
  await templatePanel(page);
  await page.locator('#an-transfer').click();
  const dialog = page.getByRole('dialog', { name: 'Gestaltung übertragen', exact: true });
  const undo = page.locator('[data-history=undo]').first();
  await expect(undo).toBeDisabled();
  await expect(dialog.locator('[data-transfer-item]')).toHaveCount(2);
  await expect(dialog.getByRole('button', { name: 'Übertragen', exact: true })).toBeDisabled();
  await dialog.locator('[data-transfer-item="' + original.items[1].id + '"]').check();
  await dialog.locator('[data-transfer-prop="text.fill"]').check();
  await expect(dialog.locator('[data-transfer-summary]')).toContainText('1 Kachel(n) · 1 Eigenschaft(en) · 1 Änderung(en)');
  await expect(dialog.locator('[data-transfer-changes] li')).toHaveText([/Schriftfarbe: #00aa00 → #aa0000/]);
  await dialog.getByRole('button', { name: 'Abbrechen', exact: true }).click();
  await expect(undo).toBeDisabled();
  await page.locator('#an-transfer').click();
  await dialog.locator('[data-transfer-item="' + original.items[1].id + '"]').check();
  await dialog.locator('[data-transfer-prop="text.fill"]').check();
  await dialog.getByRole('button', { name: 'Übertragen', exact: true }).click();
  await expect(undo).toBeEnabled();
  await saveDraft(page);
  const saved = state.actions.get(head.id).draft, name = (target, index) => saved.layout.targets[target][index].elements.find((element) => element.type === 'name');
  expect(name('card', 1).fill).toBe('#aa0000');
  expect(name('card', 1).font_size).toBe(21);
  expect(name('card', 2).fill).toBe('#0000aa');
  expect(name('card', 0).fill).toBe('#aa0000');
  expect(saved.layout.targets.single).toEqual(original.layout.targets.single);
  expect(saved.layout.targets.scale).toEqual(original.layout.targets.scale);
  const withoutImages = (items) => items.map(({ image_id, ...rest }) => rest);
  expect(withoutImages(saved.items)).toEqual(withoutImages(original.items));
  await page.locator('[data-history=undo]').first().click();
  await saveDraft(page);
  expect(state.actions.get(head.id).draft.layout.targets.card).toEqual(original.layout.targets.card);
  expect(state.errors).toEqual([]);
});

test('TC-F49-03: Preisschildfarben und Geometrie ändern echte Magazin-Vorschaupixel', async ({ page }) => {
  const state = await setup(page, { legacyArticleNumber: 'LEGACY-IMAGE' });
  await cms(page);
  for (const kind of ['plakat', 'flyer']) {
    await designTab(page, 'sec-' + kind);
    const root = page.locator('[data-designer=' + kind + ']'), canvas = root.locator('.an-designer-preview canvas:visible');
    await workspaceView(root, 'split');
    await designerTool(root, 0);
    await chooseFamily(root, 'Magazin');
    await root.getByRole('combobox', { name: 'Magazin-Bildfläche', exact: true }).selectOption({ label: 'Großbild' });
    await expect(root.locator('#cfg-' + kind + 'Template')).toHaveValue('modern-mag-xl');
    await page.clock.runFor(500); await expect(canvas).toBeVisible();
    await designerTool(root, 'tools');
    await inlinePrice(root);
    async function change(key, value, select = false) {
      const field = root.locator('#cfg-' + kind + '-' + key);
      const before = await canvas.evaluate((node) => node.toDataURL());
      if (select) await field.selectOption(value); else await field.fill(value);
      await page.clock.runFor(500);
      await expect.poll(async () => {
        await page.clock.runFor(500);
        return canvas.evaluate((node) => node.toDataURL());
      }, { message: kind + '/' + key }).not.toBe(before);
    }
    await change('tagPreset', 'green-rounded', true);
    await change('tagRadius', '30'); await change('tagSkew', '4'); await change('tagScale', '75');
    for (const key of ['priceImageColor', 'priceStripColor', 'priceOutlineColor', 'priceOldColor', 'priceStrikeColor']) await change(key, '#7733bb');
    await change('tagPreset', 'price-image', true);
    for (const key of ['priceImageColor', 'priceStripColor', 'priceOutlineColor', 'priceOldColor', 'priceStrikeColor']) await change(key, '#1166aa');
    await change('tagPreset', 'classic-red-rect', true);
    await expect(root.locator('#cfg-' + kind + '-tagShape')).toHaveValue('rect');
    const saved = page.waitForRequest((request) => request.url().includes('/api/cms-config') && request.method() !== 'GET');
    await root.locator('#cfg-plakat-save').click();
    expect((await saved).postDataJSON().wert[kind + '_tagPreset']).toBe('classic-red-rect');
    await workspaceView(root, 'inputs');
    expect(await root.locator('.an-designer-body').evaluate((node) => node.clientHeight / node.parentElement.clientHeight)).toBeGreaterThanOrEqual(.5);
  }
  expect(state.errors).toEqual([]);
});

test('TC-F47-01 TC-F48-01/02 TC-F49-01/02: native Waage, gruppierter Zusatz und austauschbares Preisschild', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await setup(page);
  const result = await page.evaluate(async () => {
    const M = window.AngeboteModel, D = window.AngeboteDesign;
    const data = M.blank('drinks'), item = Object.assign(M.item(), {
      name: 'UNERTL WEISSBIER', description: 'Das Original aus Bayern', price_cents: 1999, old_price_cents: 2399,
      units: 20, volume_ml: 500, deposit_cents: 300
    });
    data.items.push(item); M.applyTemplate(data); M.ensureTargets(data);
    const texts = [], fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
      const t = this.getTransform(); texts.push({ text, x, y, font: this.font, tx: t.e, ty: t.f });
      return fillText.call(this, text, x, y, ...rest);
    };
    const descriptions = [];
    try {
      for (const target of ['sheet', 'card', 'single', 'scale']) {
        texts.length = 0;
        if (target === 'sheet') await M.render(data, 0, 1);
        else await M.renderTarget(data, target, item.id, 1);
        descriptions.push({ target, title: texts.filter((entry) => entry.text && item.name.includes(entry.text)).at(-1),
          detail: texts.filter((entry) => /^600 /.test(entry.font)) });
      }
    } finally { CanvasRenderingContext2D.prototype.fillText = fillText; }
    const before = M.clone(data), target = data.layout.targets.scale[0], frames = [];
    for (const preset of Object.keys(window.WochenangeboteRenderer.TAG_PRESETS)) {
      M.setTargetStyle(data.layout, 'scale', (style) => D.change(style, { dataset: { style: 'price_preset' }, value: preset }));
      frames.push((await M.renderTarget(data, 'scale', item.id, 1)).canvas.toDataURL());
    }
    const independent = JSON.stringify(data.layout.pages) === JSON.stringify(before.layout.pages)
      && JSON.stringify(target.elements) === JSON.stringify(before.layout.targets.scale[0].elements)
      && JSON.stringify(data.items) === JSON.stringify(before.items);
    const legacy = M.clone(data.layout); legacy.template = 'price-image'; delete legacy.price_preset;
    D.change(legacy, { dataset: { style: 'price_preset' }, value: 'green-rounded' });
    const legacyReplaced = !M.priceImage(legacy);
    const weekly = M.blank('weekly'); weekly.items.push(Object.assign(M.item(), { name: 'Waagenartikel', price_cents: 249 }));
    await M.adoptWeekly(weekly);
    const plain = M.clone(weekly); delete plain.layout.cms;
    const native = await M.renderTarget(weekly, 'scale', weekly.items[0].id, 1);
    const comparison = await M.renderTarget(plain, 'scale', weekly.items[0].id, 1);
    return { descriptions, independent, legacyReplaced, variants: new Set(frames).size, presets: frames.length,
      native: { w: native.canvas.width, h: native.canvas.height, metadata: !!native.canvas._weeklyElements,
        equal: native.canvas.toDataURL() === comparison.canvas.toDataURL() } };
  });
  for (const { title, detail } of result.descriptions) {
    expect(title).toBeTruthy(); expect(detail.map((entry) => entry.text).join(' ')).toBe('Das Original aus Bayern');
    expect(detail[0].font).toMatch(/^600 /);
    expect(detail[0].x).toBe(title.x); expect(detail[0].y).toBeGreaterThan(title.y);
    expect(detail[0].tx).toBe(title.tx); expect(detail[0].ty).toBe(title.ty);
  }
  expect(result).toMatchObject({ independent: true, legacyReplaced: true,
    native: { w: 800, h: 462, metadata: false, equal: true } });
  expect(result.variants).toBe(result.presets);
  expect(state.errors).toEqual([]);
});

async function selectActionTarget(root, target) {
  if (await root.locator('[data-sheet-cycle]:visible[aria-expanded=false]').count()) await root.locator('[data-sheet-cycle]').click();
  await root.locator('[data-layout-target=' + target + ']').click();
  if (await root.locator('[data-sheet-close]:visible').count()) await root.locator('[data-sheet-close]').click();
}

async function actionSelection(root) {
  if (await root.locator('[data-sheet-cycle]:visible[aria-expanded=false]').count()) await root.locator('[data-sheet-cycle]').click();
  const panel = root.locator('#an-selection-host .an-preview-selection');
  await expect(panel).toBeVisible();
  if (await panel.getAttribute('open') === null) await panel.locator('summary').click();
  return panel;
}

async function expectPreviewVisible(root) {
  await expect.poll(() => root.locator('.an-split[data-workspace-view=split]').evaluate(workspace => {
    const picture = workspace.querySelector(':scope>.an-split-picture'), box = picture.getBoundingClientRect();
    if (!workspace.classList.contains('an-split-mobile')) {
      return (Math.min(box.right, innerWidth) - Math.max(box.left, 0)) / workspace.clientWidth;
    }
    let bottom = Math.min(box.bottom, innerHeight);
    workspace.querySelectorAll(':scope>.an-cms-side').forEach(panel => {
      const overlay = panel.getBoundingClientRect();
      if (panel.checkVisibility() && getComputedStyle(panel).position === 'absolute') {
        if (overlay.bottom > box.top && overlay.top < box.bottom) bottom = Math.min(bottom, overlay.top);
      }
    });
    return (bottom - Math.max(box.top, 0)) / innerHeight;
  })).toBeGreaterThanOrEqual(.3);
}

test('TC-F81-03: Ausrichten im Angebot bleibt im Ausgabeziel und ist rueckgaengig', async ({ page }) => {
  const state = await setup(page);
  const head = await editSeed(page, state);
  await stepTab(page, 'design');
  const root = page.locator('#an-root');
  await selectActionTarget(root, 'single');
  const panel = await actionSelection(root);
  const ids = await root.locator('#an-stage-canvas').evaluate(canvas =>
    ['image', 'name', 'price'].map(type => canvas._offerElements.find(e => e.type === type).id));
  const snapshot = () => root.locator('#an-stage-canvas').evaluate((canvas, ids) =>
    canvas._offerElements.filter(e => ids.includes(e.id)).map(e => ({ id: e.id, x: e.x, y: e.y, w: e.w, h: e.h })), ids);
  const before = await snapshot();
  for (const id of ids) await panel.locator('input[data-preview-check="' + id + '"]').check();
  await expect(root.locator('#an-hit-layer .an-selected')).toHaveCount(3);
  const hit = root.locator('[data-select="' + ids[2] + '"]');
  await hit.click({ modifiers: ['Shift'] });
  await expect(root.locator('#an-hit-layer .an-selected')).toHaveCount(2);
  await hit.click({ modifiers: ['Shift'] });
  await expect(root.locator('#an-hit-layer .an-selected')).toHaveCount(3);
  await hit.scrollIntoViewIfNeeded();
  const target = await hit.boundingBox(), cx = target.x + target.width / 2, cy = target.y + target.height / 2;
  await page.mouse.move(cx, cy); await page.mouse.down();
  await page.waitForTimeout(650);
  await expect(root.locator('[role=menu]')).toBeHidden();
  await page.mouse.move(cx + 20, cy + 15, { steps: 6 }); await page.mouse.up();
  await expect.poll(async () => (await snapshot()).every((box, i) => box.x > before[i].x + 1 && box.y > before[i].y + 1)).toBe(true);
  const moved = await snapshot();
  for (let i = 1; i < moved.length; i++) {
    expect(moved[i].x - before[i].x).toBeCloseTo(moved[0].x - before[0].x, 3);
    expect(moved[i].y - before[i].y).toBeCloseTo(moved[0].y - before[0].y, 3);
  }
  await expect(root.locator('#an-hit-layer .an-selected')).toHaveCount(3);
  await root.locator('[data-history=undo]:visible,[data-motiv-history=undo]:visible').first().click();
  await expect.poll(snapshot).toEqual(before);
  await root.locator('[data-history=redo]:visible,[data-motiv-history=redo]:visible').first().click();
  await expect.poll(snapshot).toEqual(moved);
  await root.locator('[data-history=undo]:visible,[data-motiv-history=undo]:visible').first().click();
  await expect.poll(snapshot).toEqual(before);
  await actionSelection(root);
  for (const id of ids) await panel.locator('input[data-preview-check="' + id + '"]').check();
  await panel.locator('[data-preview-align=left]').click();
  await expect.poll(async () => {
    const boxes = await snapshot(); return Math.max(...boxes.map(e => e.x)) - Math.min(...boxes.map(e => e.x));
  }).toBeLessThan(.02);
  const aligned = await snapshot();
  await root.locator('[data-history=undo]:visible,[data-motiv-history=undo]:visible').first().click();
  await expect.poll(snapshot).toEqual(before);
  await root.locator('[data-history=redo]:visible,[data-motiv-history=redo]:visible').first().click();
  await expect.poll(snapshot).toEqual(aligned);
  await saveDraft(page);
  expect(state.actions.get(head.id).draft.layout.targets.card).toEqual(head.draft.layout.targets.card);
  const saved = state.actions.get(head.id).draft.layout.targets.single[0].elements;
  for (const box of aligned) expect(saved.find(e => e.id === box.id).x).toBeCloseTo(box.x, 3);
  expect(state.errors).toEqual([]);
});

test('TC-F81-03 TC-F82-01 TC-F81-08: Original-CMS-Angebot richtet Elemente mit Historie und Zieltrennung aus', async ({ page }) => {
  const state = await setup(page);
  const head = await seed(page, state, { kind: 'weekly' });
  const imageId = uid(); state.images.set(imageId, PHOTO); head.draft.items[0].image_id = imageId;
  head.draft = await page.evaluate(async data => {
    const M = window.AngeboteModel;
    await M.adoptWeekly(data); M.weeklyOverride(data, data.items[0].id, 'plakat_article_overrides', 'card');
    M.cmsFor(data, 'single', true); return data;
  }, head.draft);
  await page.reload();
  await page.locator('[data-open="' + head.id + '"]').click();
  await stepTab(page, 'design');
  const root = page.locator('#an-root');
  await selectActionTarget(root, 'single');
  await expectPreviewVisible(root);
  const surface = root.locator('.an-weekly-picture');
  const panel = await actionSelection(root);
  const canvas = surface.locator('.an-stage>canvas');
  const ids = await canvas.evaluate(canvas => ['img', 'name', 'price'].map(type =>
    canvas._offerElements.find(e => e.ovKey === type).id));
  const snapshot = () => canvas.evaluate((canvas, ids) => canvas._offerElements
    .filter(e => ids.includes(e.id)).map(e => {
      const angle = e.rotation * Math.PI / 180;
      const w = Math.abs(Math.cos(angle)) * e.w + Math.abs(Math.sin(angle)) * e.h;
      const h = Math.abs(Math.sin(angle)) * e.w + Math.abs(Math.cos(angle)) * e.h;
      return { id: e.id, x: e.x + (e.w - w) / 2, y: e.y + (e.h - h) / 2, w, h };
    }), ids);
  const before = await snapshot();
  for (const id of ids) await panel.locator('input[data-preview-check="' + id + '"]').check();
  const hit = surface.locator('[data-preview-select="' + ids[2] + '"]');
  const menu = surface.locator('[role=menu]');
  for (const close of ['outside', 'escape', 'properties', 'back']) {
    const historyState = await page.evaluate(() => history.state);
    await hit.click({ button: 'right' });
    await expect(menu).toBeVisible();
    await expect(menu.locator('[data-cm-align=left]')).toBeEnabled();
    await expect(menu.locator('[data-cm-align=distribute-x]')).toBeEnabled();
    if (close === 'outside') await page.mouse.click(1, 1);
    else if (close === 'escape') await page.keyboard.press('Escape');
    else if (close === 'properties') await menu.locator('[data-cm-props]').click();
    else await page.goBack();
    await expect(menu).toBeHidden();
    await expect.poll(() => page.evaluate(() => history.state)).toEqual(historyState);
    await expect(surface).toBeVisible();
    await expect(surface.locator('.an-hit-layer .an-selected')).toHaveCount(3);
    if (close === 'properties') await expect(root.locator('.an-object-inline:not([hidden])')).toHaveAttribute('data-object-group', 'price');
  }
  const closeProperties = root.getByRole('button', { name: 'Objekt-Eigenschaften schließen' });
  if (await closeProperties.isVisible()) await closeProperties.click();
  await panel.evaluate(node => { const group = node.closest('details'); if (group) group.open = true; });
  await panel.locator('[data-preview-align=left]').click();
  await expect.poll(async () => {
    const boxes = await snapshot(); return Math.max(...boxes.map(e => e.x)) - Math.min(...boxes.map(e => e.x));
  }).toBeLessThan(.02);
  const aligned = await snapshot();
  for (let i = 0; i < aligned.length; i++) {
    expect(aligned[i].w).toBe(before[i].w); expect(aligned[i].h).toBe(before[i].h);
  }
  await root.locator('[data-history=undo]:visible,[data-motiv-history=undo]:visible').first().click();
  await expect.poll(snapshot).toEqual(before);
  await root.locator('[data-history=redo]:visible,[data-motiv-history=redo]:visible').first().click();
  await expect.poll(snapshot).toEqual(aligned);
  await saveDraft(page);
  const saved = state.actions.get(head.id).draft;
  expect(saved.layout.cms.targets.card).toEqual(head.draft.layout.cms.targets.card);
  expect(saved.layout.cms.targets.single).not.toEqual(head.draft.layout.cms.targets.single);
  await page.reload();
  await page.locator('[data-open="' + head.id + '"]').click();
  await stepTab(page, 'design');
  await selectActionTarget(root, 'single');
  await expect.poll(snapshot).toEqual(aligned);
  expect(state.errors).toEqual([]);
});

test('TC-F82-01: Getraenkeangebot behaelt die Vorschau ohne schwebende Werkzeugleiste', { tag: '@layout' }, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const state = await setup(page);
  await editSeed(page, state);
  await stepTab(page, 'design');
  const root = page.locator('#an-root');
  await selectActionTarget(root, 'single');
  await expectPreviewVisible(root);
  const phone = await root.evaluate(node => node.classList.contains('an-phone-design'));
  if (phone) {
    await expect(root.locator('.an-motiv-dock')).toHaveCount(0);
    const sheet = root.locator('.an-cms-side.an-split-tools');
    const sheetFoot = root.locator('.an-motiv-sheet-foot');
    await expect(sheetFoot).toBeVisible();
    await expect(sheetFoot.locator('[data-sheet-chip]')).toHaveCount(4);
    await expect.poll(() => sheet.evaluate(node => node.getBoundingClientRect().height <= innerHeight * 0.5 + 1)).toBe(true);
    await root.locator('[data-sheet-cycle]').click();
    await expectPreviewVisible(root);
    await expect(root.locator('.an-cms-workspace')).toHaveAttribute('data-sheet-rest', 'expanded');
    await expect.poll(() => sheet.evaluate(node => node.getBoundingClientRect().height <= innerHeight * 0.5 + 1)).toBe(true);
    await expect.poll(() => sheetFoot.evaluate(node => getComputedStyle(node).position)).toBe('sticky');
    await selectPriceProperties(root);
    const properties = root.locator('.an-object-inline:not([hidden])');
    await expect(properties).toBeVisible();
    await expect(properties.locator('[data-object-tool=position]')).toBeHidden();
    const geometry = properties.locator('.an-preview-properties');
    await expect(geometry).not.toHaveAttribute('open', '');
    await geometry.locator(':scope>summary').click();
    await expect(geometry.locator('[data-preview-property=x]')).toBeVisible();
    await properties.locator('[data-object-inline-close]').click();
    await expect(properties).toBeHidden();
  }
  await expectPreviewVisible(root);
  expect(state.log.filter(entry => entry.method !== 'GET' &&
    (entry.path.startsWith('/api/angebote-verwaltung') || entry.path === '/api/cms-config'))).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F82-02: Eigenschaftenblatt bleibt auf kleinen Viewports kompakt und unter 50 Prozent', { tag: '@layout' }, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  const state = await setup(page);
  await editSeed(page, state);
  await stepTab(page, 'design');
  const root = page.locator('#an-root');
  await selectActionTarget(root, 'single');
  const workspace = root.locator('.an-cms-workspace');
  const sheet = root.locator('.an-cms-side.an-split-tools');
  const sizes = [{ width: 320, height: 480 }, { width: 375, height: 667 }, { width: 500, height: 800 }];

  for (const size of sizes) {
    await page.setViewportSize(size);
    await expect(sheet).toBeVisible();
    await expect(root.locator('.an-motiv-sheet-foot [data-sheet-chip]')).toHaveCount(4);
    const collapsedHeight = await sheet.evaluate(node => node.getBoundingClientRect().height);
    await expect.poll(() => sheet.evaluate(node => node.getBoundingClientRect().height <= innerHeight * 0.5 + 1)).toBe(true);
    await root.locator('[data-sheet-cycle]').click();
    await expect(workspace).toHaveAttribute('data-sheet-rest', 'expanded');
    const expandedHeight = await sheet.evaluate(node => node.getBoundingClientRect().height);
    expect(expandedHeight).toBeGreaterThan(collapsedHeight);
    expect(expandedHeight).toBeLessThanOrEqual(size.height * 0.5 + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await root.locator('[data-sheet-cycle]').click();
    await expect(workspace).toHaveAttribute('data-sheet-rest', 'peek');
  }
  expect(state.errors).toEqual([]);
});

test('TC-F82-03: eigenstaendiger Designer verwendet denselben dynamischen Blattkopf', { tag: '@layout' }, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const state = await setup(page);
  await cms(page);
  await designTab(page, 'sec-drinks');
  const root = page.locator('[data-designer=drinks]');
  await workspaceView(root, 'split');
  const settings = root.locator('.an-designer-settings');
  const toggle = settings.locator('[data-designer-sheet-toggle]');
  await expect(toggle).toBeVisible();
  await expect(settings).toHaveAttribute('data-sheet-rest', 'peek');
  const collapsedHeight = await settings.evaluate(node => node.getBoundingClientRect().height);
  await toggle.click();
  await expect(settings).toHaveAttribute('data-sheet-rest', 'expanded');
  const expandedHeight = await settings.evaluate(node => node.getBoundingClientRect().height);
  expect(expandedHeight).toBeGreaterThan(collapsedHeight);
  const mainBarHeight = await settings.locator('.an-designer-save').evaluate(node => node.getBoundingClientRect().height);
  expect(expandedHeight - mainBarHeight).toBeLessThanOrEqual(333.5 + 4);
  await expect(settings.locator('.an-designer-body')).toBeVisible();
  await toggle.click();
  await expect(settings).toHaveAttribute('data-sheet-rest', 'peek');
  expect(state.errors).toEqual([]);
});

test('TC-F78-02/03: Textbreite bricht Original- und Magazintexte ohne Schriftvergroesserung um', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await setup(page);
  const results = await page.evaluate(async () => {
    const M = window.AngeboteModel, R = window.WochenangeboteRenderer;
    const data = M.blank('weekly'), item = Object.assign(M.item(), {
      name: 'Regionaler Apfelsaft naturtrüb aus Oberornau', description: 'Direkt vom Obstbauern', price_cents: 249,
    });
    data.items.push(item); await M.adoptWeekly(data);
    const logoImage = await M.image('logo'), logoCanvas = document.createElement('canvas');
    logoCanvas.width = logoImage.width; logoCanvas.height = logoImage.height;
    logoCanvas.getContext('2d').drawImage(logoImage, 0, 0);
    const original = { key: M.weeklyKey(item), produkt: item.name, details: item.description, preis: 2.49 };
    const action = { von: data.valid_from, bis: data.valid_to, items: [original] }, results = [];
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    let lines = [];
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (text && item.name.includes(text)) lines.push({ text, font: this.font, scale: Math.hypot(this.getTransform().a, this.getTransform().b) });
      return fillText.call(this, text, ...args);
    };
    try {
      for (const template of ['classic-red', 'modern-magazine']) for (const target of ['sheet', 'single']) {
        const kind = target === 'single' ? 'flyer' : 'plakat', group = kind + '_article_overrides';
        const cfg = { ...data.layout.cms.config, plakatTemplate: template, flyerTemplate: template,
          plakat_showTexture: false, flyer_showTexture: false, plakat_inline: {}, flyer_inline: {} };
        let override = {};
        const renderer = R.create({ logo: logoCanvas.toDataURL(), cfgGet: () => cfg,
          flyerArtOverrideGet: () => override, plakatArtOverrideGet: () => override });
        const draw = async (values) => {
          override = values; lines = [];
          const canvas = target === 'single' ? await renderer.generateEinzelflyer(original, action, cfg)
            : await new Promise(resolve => renderer.drawAngebotPlakat(action, [original], [null], resolve, cfg, { returnCanvas: true }));
          return { box: canvas._elMeta.find(entry => entry.ovKey === 'name'), lines: structuredClone(lines), pixels: canvas.toDataURL() };
        };
        const base = await draw({}), explicit = await draw({ nameWidth: 100 });
        const narrow = await draw({ nameWidth: 50 }), wide = await draw({ nameWidth: 150 });
        const shifted = await draw({ nameWidth: 50, nameDx: 12, nameDy: 8, nameScale: 110 });
        const adaptedData = M.clone(data);
        adaptedData.layout.cms.config = cfg;
        M.cmsFor(adaptedData, target, true)[group][M.weeklyKey(item)] = { nameWidth: 50 };
        const adapted = target === 'single' ? await M.renderTarget(adaptedData, target, item.id, 1) : await M.render(adaptedData, 0, 1);
        results.push({ template, target, base, narrow, wide, shifted,
          legacySame: base.pixels === explicit.pixels, exportSame: adapted.canvas.toDataURL() === narrow.pixels });
      }
    } finally { CanvasRenderingContext2D.prototype.fillText = fillText; }
    return results;
  });
  for (const result of results) {
    const { base, narrow, wide, shifted } = result;
    expect(narrow.box.w, result.template + '/' + result.target).toBeCloseTo(base.box.w / 2, 4);
    expect(wide.box.w).toBeCloseTo(base.box.w * 1.5, 4);
    expect(narrow.lines.length).toBeGreaterThan(base.lines.length);
    expect(narrow.box.h).toBeGreaterThan(base.box.h);
    expect(wide.lines.length).toBeLessThanOrEqual(base.lines.length);
    expect(narrow.lines.map(line => line.font)).toEqual(Array(narrow.lines.length).fill(base.lines[0].font));
    expect(narrow.lines.every(line => Math.abs(line.scale - base.lines[0].scale) < .001)).toBe(true);
    expect(shifted.box.w).toBeCloseTo(narrow.box.w * 1.1, 4);
    expect(shifted.box.x).toBeCloseTo(narrow.box.x + 12 - narrow.box.w * .05, 4);
    expect(result.legacySame).toBe(true); expect(result.exportSame, result.template + '/' + result.target).toBe(true);
  }
  expect(state.errors).toEqual([]);
});

test('TC-F44-03: Inline-Standards verändern Originalausgaben und werden identisch in CMS-Snapshots übernommen', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await setup(page), imageId = uid(); state.images.set(imageId, PHOTO);
  state.cmsDesign.design_config = { plakat_showTexture: false, flyer_showTexture: false,
    plakat_inline: { imgDx: 12, priceDy: -7, priceRot: 15 },
    flyer_inline: { imgDx: -9, priceDy: 13, priceRot: -15 } };
  const result = await page.evaluate(async (imageId) => {
    const M = window.AngeboteModel, R = window.WochenangeboteRenderer, data = M.blank('weekly');
    const item = Object.assign(M.item(), { name: 'Testprodukt', price_cents: 249, image_id: imageId });
    data.items.push(item); await M.adoptWeekly(data);
    const encode = (image) => { const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height; canvas.getContext('2d').drawImage(image, 0, 0); return canvas.toDataURL(); };
    const photo = await M.image(imageId), logo = encode(await M.image('logo')), cfg = data.layout.cms.config;
    const renderer = R.create({ cfgGet: () => cfg, logo, flyerArtOverrideGet: () => null, plakatArtOverrideGet: () => null });
    const original = { produkt: item.name, preis: 2.49, bild_data: encode(photo) };
    const action = { von: data.valid_from, bis: data.valid_to, items: [original] };
    const poster = (config) => new Promise((resolve) => renderer.drawAngebotPlakat(action, [original], [photo], resolve, config, { scale: 1, returnCanvas: true }));
    const base = { ...cfg, plakat_inline: {}, flyer_inline: {} };
    const beforePoster = await poster(base), afterPoster = await poster(cfg);
    const beforeSingle = await renderer.generateEinzelflyer(original, action, base);
    const afterSingle = await renderer.generateEinzelflyer(original, action, cfg);
    const adapted = await M.render(data, 0, 1), adaptedSingle = await M.renderTarget(data, 'single', item.id, 1);
    const delta = (a, b, key, field) => b._elMeta.find((entry) => entry.ovKey === key)[field] - a._elMeta.find((entry) => entry.ovKey === key)[field];
    return { posterDx: delta(beforePoster, afterPoster, 'img', 'x'), posterDy: delta(beforePoster, afterPoster, 'price', 'y'),
      singleDx: delta(beforeSingle, afterSingle, 'img', 'x'), singleDy: delta(beforeSingle, afterSingle, 'price', 'y'),
      posterSame: afterPoster.toDataURL() === adapted.canvas.toDataURL(),
      singleSame: afterSingle.toDataURL() === adaptedSingle.canvas.toDataURL() };
  }, imageId);
  expect(result).toMatchObject({ posterDx: 12, posterDy: -7, singleDx: -9, singleDy: 13, posterSame: true, singleSame: true });
  expect(state.errors).toEqual([]);
});

test('TC-H01: Zoom-Vorschau scrollt per Touch bis zu beiden Motivrändern, ohne Entwurfsänderung', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await cms(page);
  const root = page.locator('[data-designer=drinks]');
  const preview = root.locator('.an-designer-preview');
  await expect(preview.locator('canvas')).toBeVisible();
  await page.clock.resume();
  const cdp = await page.context().newCDPSession(page);
  for (const viewport of [{ width: 375, height: 667 }, { width: 768, height: 1024 },
    { width: 1280, height: 800 }, { width: 686, height: 1095 }]) {
    await page.setViewportSize(viewport);
    await root.evaluate(node => node._designerSheetRest('expanded'));
    await preview.evaluate(node => {
      node._zoombar.querySelector('[data-zoom-fit]').click();
      for (let step = 0; step < 10 && parseInt(node._zoombar.querySelector('output').textContent) < 100; step++)
        node._zoombar.querySelector('[data-zoom-in]').click();
    });
    await expect(preview).toHaveCSS('overflow-y', 'auto');
    const before = await root.evaluate(node => ({
      values: Array.from(node.querySelectorAll('input,select,textarea')).map(input => [input.value, input.checked]),
      documentScroll: document.scrollingElement.scrollTop,
      undo: node.querySelector('[data-design-history=undo]').disabled,
    }));
    const box = await preview.boundingBox();
    const start = { x: box.x + Math.min(box.width - 25, 180), y: box.y + Math.min(box.height - 25, 180) };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
    for (let step = 1; step <= 8; step++) await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: start.x - 100 * step / 8, y: start.y - 100 * step / 8 }],
    });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => preview.evaluate(node => node.scrollTop)).toBeGreaterThan(20);
    if (viewport.width === 375) await expect.poll(() => preview.evaluate(node => node.scrollLeft)).toBeGreaterThan(20);
    expect(await root.evaluate(node => ({
      values: Array.from(node.querySelectorAll('input,select,textarea')).map(input => [input.value, input.checked]),
      documentScroll: document.scrollingElement.scrollTop,
      undo: node.querySelector('[data-design-history=undo]').disabled,
    }))).toEqual(before);
    const edges = await preview.evaluate(node => {
      node.scrollTop = node.scrollHeight; node.scrollLeft = node.scrollWidth;
      const frame = node.querySelector('.an-designer-frame').getBoundingClientRect(), box = node.getBoundingClientRect();
      return { right: frame.right, bottom: frame.bottom, visibleRight: box.right - node.offsetWidth + node.clientWidth,
        visibleBottom: box.bottom - node.offsetHeight + node.clientHeight };
    });
    expect(edges.right).toBeLessThanOrEqual(edges.visibleRight + 1);
    expect(edges.bottom).toBeLessThanOrEqual(edges.visibleBottom + 1);
    await preview.evaluate(node => node._zoombar.querySelector('[data-zoom-fit]').click());
    await expect.poll(() => preview.evaluate(node => Math.max(node.scrollHeight - node.clientHeight,
      node.scrollWidth - node.clientWidth))).toBeLessThanOrEqual(2);
  }
  await cdp.detach();
  expect(state.log.filter(entry => entry.path === '/api/cms-config' && entry.method !== 'GET')).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-H02: Handy-Look zeigt 4/6 nebeneinander und verändert weiterhin den Flyer', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await cms(page);
  const root = page.locator('[data-designer=drinks]');
  await expect(root.locator('.an-designer-preview canvas')).toBeVisible();
  await root.evaluate(node => { node._designerSheetRest('expanded'); node._designerUi.select('look'); });
  const choices = root.locator('.an-density-choice .an-choice');
  for (const width of [320, 375]) {
    await page.setViewportSize({ width, height: 667 });
    await choices.first().scrollIntoViewIfNeeded();
    const boxes = await choices.evaluateAll(nodes => nodes.map(node => {
      const box = node.getBoundingClientRect(), text = node.querySelector('strong');
      return { y: box.y, x: box.x, right: box.right, height: box.height, textOverflow: text.scrollWidth > text.clientWidth };
    }));
    expect(boxes).toHaveLength(2);
    expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThanOrEqual(1);
    expect(boxes[0].right).toBeLessThanOrEqual(boxes[1].x);
    expect(boxes.every(box => box.height >= 44 && !box.textOverflow)).toBe(true);
  }
  const canvas = root.locator('.an-designer-preview canvas');
  const before = await canvas.evaluate(node => node.toDataURL());
  await root.locator('[data-style=density][value="6"]').check();
  await page.clock.runFor(500);
  await expect.poll(() => canvas.evaluate(node => node.toDataURL())).not.toBe(before);
  expect(state.log.filter(entry => entry.path === '/api/cms-config' && entry.method !== 'GET')).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-H03: Wochenangebote verwenden kompakte Objektaktionen und behalten den Seiten-Look', { tag: '@layout' }, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const state = await setup(page);
  await cms(page, 'ang');
  await page.locator('[data-preview-action]').first().click();
  await page.getByRole('button', { name: 'Gestaltung', exact: true }).click();
  const root = page.locator('#an-root');
  await expect(root.locator('.an-weekly-picture canvas')).toBeVisible();
  const hit = root.getByRole('button', { name: /^Vorschauelement auswählen: Preis ·/ }).first();
  await hit.evaluate(button => button.click());
  const properties = root.locator('.an-object-inline:not([hidden])');
  await expect(properties).toBeVisible();
  await properties.locator('details[data-desktop-property]').evaluateAll(nodes => nodes.forEach(node => { node.open = true; }));
  const fields = await properties.locator('.an-desktop-property-fields>label').evaluateAll(labels =>
    labels.map(label => ({
      text: label.querySelector('span')?.textContent,
      font: label.querySelector('span') && parseFloat(getComputedStyle(label.querySelector('span')).fontSize),
      valueFont: label.querySelector('select') && parseFloat(getComputedStyle(label.querySelector('select')).fontSize),
      color: label.querySelector('input[type=color]')?.getBoundingClientRect().toJSON(),
    })));
  expect(fields.length).toBeGreaterThan(0);
  for (const field of fields) {
    if (field.font) expect(field.font, field.text).toBe(12);
    if (field.valueFont) expect(field.valueFont, field.text).toBe(12);
    if (field.color) {
      expect(field.color.width, field.text).toBe(24);
      expect(field.color.height, field.text).toBe(24);
    }
  }
  const actions = await properties.locator('button[data-x-reset],button[data-x-add],button[data-x-toggle]').evaluateAll(nodes => nodes.filter(node => node.checkVisibility()).map(node => ({
    text: node.textContent, height: node.getBoundingClientRect().height,
  })));
  expect(actions.length).toBeGreaterThan(0);
  expect(actions.every(action => action.height <= 32 && action.height >= 28)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('handy-wochenangebote.png') });
  await expect(root.locator('.an-action-tool-tabs')).toBeHidden();
  const modes = root.locator('.an-sheet-mode');
  await expect(modes).toBeVisible();
  await modes.locator('[data-sheet-mode=page]').click();
  await expect(root.locator('.an-action-tool-tabs')).toBeVisible();
  await expect(root.locator('[data-action-tool-panel=look]')).toBeVisible();
  await modes.locator('[data-sheet-mode=object]').click();
  await expect(properties).toBeVisible();
  for (const [name, group] of [['Preis', 'price'], ['Stattpreis', 'old'], ['Ersparnis-Marker', 'marker'],
    ['Produktbild', 'image'], ['Bezeichnung und Zusatztext', 'text']]) {
    await root.getByRole('button', { name: new RegExp('^Vorschauelement auswählen: ' + name + ' ·') })
      .first().evaluate(button => button.click());
    await expect(properties).toHaveAttribute('data-object-group', group);
    const selection = root.locator('.an-selection-host .an-preview-selection').first();
    await expect(selection).not.toHaveAttribute('open', '');
    expect(await selection.evaluate(node => node.getBoundingClientRect().height)).toBeLessThanOrEqual(46);
    const lock = properties.locator('#an-aspect-lock');
    await expect(lock).toHaveCount(1);
    expect(await lock.evaluate(node => !!node.closest('.an-preview-properties'))).toBe(true);
    if (group === 'price') {
      await expect(properties.getByText('Gemeinsame Preisschildgestaltung', { exact: true })).toBeVisible();
      expect(await properties.locator('[data-cms-config]').count()).toBeGreaterThan(0);
    }
    const width = properties.locator('[data-preview-width]');
    if (await width.count()) expect(await width.evaluate(node => !!node.closest('.an-preview-properties'))).toBe(true);
  }
  expect(state.errors).toEqual([]);
});

test('TC-H04: Angebotsübersicht hat kompakte Karten, gemeinsame Schriftgrößen und alle Aktionen', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await cms(page, 'ang');
  const card = page.locator('.an-overview-action').first();
  await expect(card).toBeVisible();
  for (const viewport of [{ width: 320, height: 667 }, { width: 375, height: 667 },
    { width: 768, height: 1024 }, { width: 1280, height: 800 }, { width: 686, height: 1095 }]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => card.locator('[data-edit]').evaluate(button => button.getBoundingClientRect().height))
      .toBeGreaterThanOrEqual(viewport.width < 600 ? 44 : 36);
    const geometry = await card.evaluate(node => {
      const buttons = Array.from(node.querySelectorAll('.cms-akt-primary>button,.cms-akt-secondary>button,.cms-akt-secondary>.an-action-more>summary'));
      return { height: node.getBoundingClientRect().height, width: node.clientWidth,
        ancestors: [node.parentElement, node.parentElement.parentElement, node.closest('.an-app'), node.closest('.cmsneu-inhalt'), document.body].map(parent =>
          ({ class: parent.className, width: parent.clientWidth, padding: getComputedStyle(parent).padding, margin: getComputedStyle(parent).margin })),
        overflow: node.scrollWidth > node.clientWidth,
        actions: buttons.map(button => ({ text: button.getAttribute('aria-label'), box: button.getBoundingClientRect().toJSON() })),
        titleFont: parseFloat(getComputedStyle(node.querySelector('.cms-ang-title')).fontSize) };
    });
    expect(geometry.overflow).toBe(false);
    if (viewport.width < 600) expect(geometry.width, JSON.stringify(geometry.ancestors)).toBeGreaterThanOrEqual(viewport.width - 20);
    expect(geometry.actions).toHaveLength(6);
    for (const action of geometry.actions) expect(action.box.height, viewport.width + ': ' + action.text)
      .toBeGreaterThanOrEqual(viewport.width < 600 ? 44 : 36);
    if (geometry.width <= 640) {
      expect(geometry.height).toBeLessThanOrEqual(230);
      expect(geometry.titleFont).toBe(16);
      expect(new Set(geometry.actions.map(action => Math.round(action.box.y))).size).toBe(2);
    }
  }
  await card.locator('[data-cms-toggle]').click();
  await expect(card.locator('.cms-ang-items')).toBeVisible();
  await card.locator('[data-cms-toggle]').click();
  await expect(card.locator('.cms-ang-items')).toBeHidden();
  await card.locator('.an-action-more summary').click();
  await expect(card.locator('[data-duplicate-action]')).toBeVisible();
  expect(state.errors).toEqual([]);
});

test('TC-H08: Ghost und Duplikat im Wochenangebot bleiben wirksam, sichtbar und rückgängig machbar', { tag: '@layout' }, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const state = await setup(page);
  await cms(page, 'ang');
  await page.locator('[data-preview-action]').first().click();
  await page.getByRole('button', { name: 'Gestaltung', exact: true }).click();
  const root = page.locator('#an-root');
  const canvas = root.locator('.an-weekly-picture canvas');
  await expect(canvas).toBeVisible();
  const panel = root.locator('.an-object-inline:not([hidden])');
  const actions = panel.locator('[data-desktop-property=actions]');
  const open = async () => {
    await root.getByRole('button', { name: /^Vorschauelement auswählen: Produktbild ·/ }).first().evaluate(button => button.click());
    await expect(panel).toBeVisible();
    if (!await actions.evaluate(node => node.open)) await actions.locator(':scope>summary').click();
  };
  await open();
  const snapshot = () => canvas.evaluate(node => ({ pixels: node.toDataURL(),
    copies: node._offerElements.filter(element => element.ovKey === 'copy').length,
    ghost: node._offerElements.some(element => element.ovKey === 'ghost'),
    dup: node._offerElements.some(element => element.ovKey === 'dup') }));
  for (const kind of ['ghost', 'dup']) {
    await open();
    const before = await snapshot();
    await panel.locator('[data-x-add=' + kind + ']').click();
    await expect.poll(async () => (await snapshot()).copies).toBe(before.copies + 1);
    expect((await snapshot()).pixels, kind + ': Kopie ändert das Motiv').not.toBe(before.pixels);
    await expect(root.locator('.an-object-inline:not([hidden])')).toBeVisible();
    await page.locator('.an-phone-actions [data-phone-history=undo], .an-compact-actions [data-history=undo], .an-motiv-bar [data-motiv-history=undo]').locator('visible=true').first().click();
    await expect.poll(async () => (await snapshot()).copies).toBe(before.copies);
  }
  for (const kind of ['ghost', 'dup']) {
    await open();
    const toggle = panel.locator('[data-x-toggle=' + kind + ']');
    await expect(toggle).toBeVisible();
    const before = await snapshot();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect((await snapshot()).pixels, kind + ': Schalter ändert das Motiv').not.toBe(before.pixels);
  }
  const heights = await actions.locator('.an-copy-tools>button,.an-copy-tools>label').evaluateAll(nodes =>
    nodes.filter(node => node.checkVisibility()).map(node => node.getBoundingClientRect().height));
  expect(heights.length).toBeGreaterThan(3);
  for (const height of heights) expect(height).toBeLessThanOrEqual(32);
  expect(state.errors).toEqual([]);
});

test('TC-H21: Automatischer Ghost wird beim Verschieben fest übernommen und folgt dem Versatz', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await cms(page, 'ang');
  const result = await page.evaluate(() => {
    const M = window.AngeboteModel;
    const data = { items: [{ id: 'i1', name: 'Wiener' }], layout: { cms: { config: {}, plakat_article_overrides: {}, flyer_article_overrides: {} } } };
    const element = { itemId: 'i1', group: 'flyer_article_overrides', ovKey: 'ghost', unitScale: 1, rotationSign: 1, autoOffset: { dx: 40, dy: -90 } };
    M.changeWeekly(data, element, { dx: 10, dy: 5 }, 'sheet');
    return data.layout.cms.flyer_article_overrides.wiener;
  });
  expect(result).toMatchObject({ ghostMode: 'on', ghostDx: 50, ghostDy: -85 });
  expect(state.errors).toEqual([]);
});

test('TC-H10: Bildaktionen nur an Bildern; Eigenes Bild nutzt dieselben Kacheln wie alle Objekte', { tag: '@layout' }, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const state = await setup(page);
  await cms(page, 'ang');
  await page.locator('[data-preview-action]').first().click();
  await page.getByRole('button', { name: 'Gestaltung', exact: true }).click();
  const root = page.locator('#an-root'), panel = root.locator('.an-object-inline:not([hidden])');
  const canvas = root.locator('.an-weekly-picture canvas');
  await expect(canvas).toBeVisible();
  const select = async name => {
    await root.getByRole('button', { name: new RegExp('^Vorschauelement auswählen: ' + name + ' ·') }).first().evaluate(button => button.click());
    await expect(panel).toBeVisible();
  };
  for (const name of ['Preis', 'Stattpreis', 'Ersparnis-Marker', 'Bezeichnung und Zusatztext']) {
    await select(name);
    await panel.locator('details[data-desktop-property]').evaluateAll(nodes => nodes.forEach(node => { node.open = true; }));
    for (const selector of ['[data-x-toggle]', '[data-x-add]', '[data-x-image]', '[data-x-copies] button'])
      expect(await panel.locator(selector).evaluateAll(nodes => nodes.filter(node => node.checkVisibility()).length), name + ' ' + selector).toBe(0);
  }
  await select('Produktbild');
  const actions = panel.locator('[data-desktop-property=actions]');
  if (!await actions.evaluate(node => node.open)) await actions.locator(':scope>summary').click();
  await panel.locator('[data-x-image]').setInputFiles({ name: 'eigen.png', mimeType: 'image/png', buffer: PHOTO });
  await expect.poll(() => canvas.evaluate(node => node._offerElements.some(element => element.ovKey === 'customImg'))).toBe(true);
  await select('Eigenes Bild');
  const rows = [], groupNames = [];
  const groups = panel.locator('details[data-desktop-property],details.an-preview-properties');
  for (let index = 0; index < await groups.count(); index++) {
    await groups.nth(index).evaluate(group => { group.open = true; });
    groupNames.push(await groups.nth(index).locator(':scope>summary').textContent());
    rows.push(...await groups.nth(index).evaluate(group => Array.from(group.querySelectorAll('.an-desktop-property-fields>label,.an-preview-properties-grid>label,.an-element-dimensions>label'))
      .filter(label => label.checkVisibility()).map(label => {
        const style = getComputedStyle(label), span = label.querySelector('span');
        return { text: span && span.textContent.trim(), background: style.backgroundColor, radius: style.borderRadius,
          font: span && getComputedStyle(span).fontSize };
      })));
  }
  expect(groupNames.map(name => name.trim()), 'Position und Größe auch am Eigenen Bild').toContain('Position und Größe');
  expect(rows.length).toBeGreaterThan(5);
  for (const row of rows) {
    expect(row.background, row.text).toBe('rgb(243, 247, 243)');
    expect(row.radius, row.text).toBe('7px');
    expect(row.font, row.text).toBe('12px');
  }
  const lock = panel.locator('#an-aspect-lock');
  await expect(lock).toHaveCount(1);
  expect(await lock.evaluate(node => !!node.closest('.an-preview-properties'))).toBe(true);
  for (const selector of ['#an-aspect-lock', '.an-nudge>button', '[data-preview-transform]']) {
    const heights = await panel.locator(selector).evaluateAll(nodes => nodes.filter(node => node.checkVisibility()).map(node => node.getBoundingClientRect().height));
    for (const height of heights) expect(height, selector).toBeLessThanOrEqual(32);
  }
  await page.screenshot({ path: test.info().outputPath('eigenes-bild.png') });
  expect(state.errors).toEqual([]);
});

for (const context of ['designer', 'offer']) test('TC-H11: Seiten-Reiter nutzen dieselben Controls wie das Objekt-Panel (' + context + ')', { tag: '@layout' }, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const state = await setup(page);
  await cms(page, context === 'offer' ? 'ang' : 'cfg&flyer=drinks');
  if (context === 'offer') {
    await page.locator('[data-preview-action]').first().click();
    await page.getByRole('button', { name: 'Gestaltung', exact: true }).click();
    const workspace = page.locator('.an-cms-workspace');
    for (let step = 0; step < 2 && await workspace.getAttribute('data-sheet-rest') !== 'expanded'; step++) await page.locator('[data-sheet-cycle]').click();
    await expect(workspace).toHaveAttribute('data-sheet-rest', 'expanded');
  }
  const root = page.locator(context === 'offer' ? '#an-root' : '[data-designer=drinks]');
  const bodySelector = context === 'offer' ? '.an-task-fields' : '.an-designer-body';
  if (context === 'designer') {
    await expect(root.locator('.an-designer-preview canvas')).toBeVisible();
    await root.evaluate(node => node._designerSheetRest('expanded'));
  }
  const tabs = root.locator(context === 'offer' ? '.an-action-tool-tabs [role=tab]' : '.an-designer-tabs [role=tab]');
  const names = (await tabs.allTextContents()).map(name => name.trim());
  expect(names.length).toBeGreaterThanOrEqual(4);
  const problems = [], tile = 'rgb(243, 247, 243)';
  for (let index = 0; index < names.length; index++) {
    await tabs.nth(index).evaluate(button => button.click());
    await root.locator(bodySelector + ' details').evaluateAll(nodes => nodes.forEach(node => { node.open = true; }));
    const found = await root.locator(bodySelector).first().evaluate((body, tile) => {
      const out = [];
      const add = (what, selector, check) => body.querySelectorAll(selector).forEach(element => {
        if (!element.checkVisibility()) return;
        const problem = check(getComputedStyle(element), element.getBoundingClientRect());
        if (problem) out.push(what + ': ' + problem + ' "' + (element.textContent || '').trim().slice(0, 16) + '"');
      });
      const size = (style, box) => style.fontSize + ' h' + Math.round(box.height) + ' r' + style.borderRadius;
      add('Button', '.an-actions button,.an-palette,.an-preview-options .an-tabs button,.an-family-zoom,.an-help-button',
        (style, box) => box.height > 32 || style.borderRadius !== '7px' || parseFloat(style.fontSize) > 12 ? size(style, box) : '');
      add('Überschrift', '.an-preview-visibility h3,.an-choice-group>legend,.an-settings-heading', style => style.fontSize !== '12px' ? style.fontSize : '');
      add('Sichtbarkeitszeile', '.an-visibility-row', (style, box) => box.height > 46 || style.backgroundColor !== tile ? size(style, box) + ' ' + style.backgroundColor : '');
      add('Sichtbarkeits-Auge', '.an-visibility-row>button', (style, box) => box.height > 32 ? size(style, box) : '');
      add('Sichtbarkeits-Text', '.an-visibility-name,.an-visibility-row small', style => style.fontSize !== '12px' ? style.fontSize : '');
      add('Feldkachel', 'label.an-field', style => style.backgroundColor !== tile || style.borderRadius !== '7px' ? style.backgroundColor + ' r' + style.borderRadius : '');
      add('Stepper', '.an-stepper', style => style.display !== 'flex' ? style.display : '');
      return out;
    }, tile);
    problems.push(...found.map(text => names[index] + ' · ' + text));
  }
  expect(problems).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-H12: Wochenflyer-Vorschau lässt sich per Touch bis zum unteren Rand über das Blatt schieben', { tag: '@layout' }, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const state = await setup(page);
  await cms(page, 'ang');
  await page.locator('[data-preview-action]').first().click();
  await page.getByRole('button', { name: 'Gestaltung', exact: true }).click();
  const root = page.locator('#an-root'), workspace = page.locator('.an-cms-workspace');
  await expect(root.locator('.an-weekly-picture canvas')).toBeVisible();
  await root.getByRole('button', { name: /^Vorschauelement auswählen: Produktbild ·/ }).first().evaluate(button => button.click());
  await expect(root.locator('.an-object-inline:not([hidden])')).toBeVisible();
  const picture = workspace.locator('>.an-split-picture');
  const measure = () => picture.evaluate(node => {
    const side = document.querySelector('.an-cms-workspace>.an-cms-side').getBoundingClientRect(), box = node.getBoundingClientRect();
    const flyer = node.querySelector('.an-weekly-picture canvas').getBoundingClientRect();
    return { overflowY: getComputedStyle(node).overflowY, display: getComputedStyle(node).display + '/' + getComputedStyle(node).flexDirection,
      spacer: (node.querySelector('.an-sheet-spacer') || { style: { height: 'none' } }).style.height + '|' + Math.round((node.querySelector('.an-sheet-spacer') || document.body).getBoundingClientRect().height),
      kids: Array.from(node.children).map(child => child.className.split(' ')[0] + ':' + Math.round(child.getBoundingClientRect().height)).join(','),
      scrollTop: Math.round(node.scrollTop), max: Math.round(node.scrollHeight - node.clientHeight),
      pictureBottom: Math.round(box.bottom), sideTop: Math.round(side.top), flyerBottom: Math.round(flyer.bottom), flyerTop: Math.round(flyer.top), pictureTop: Math.round(box.top) };
  });
  const before = await measure();
  expect(before.overflowY, JSON.stringify(before)).toMatch(/auto|scroll/);
  const cdp = await page.context().newCDPSession(page);
  const box = await picture.boundingBox();
  const start = { x: box.x + box.width / 2, y: Math.min(before.sideTop - 40, box.y + box.height - 60) };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
  for (let step = 1; step <= 8; step++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x, y: start.y - 120 * step / 8 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(async () => (await measure()).scrollTop, JSON.stringify(before)).toBeGreaterThan(before.scrollTop + 20);
  await picture.evaluate(node => { node.scrollTop = node.scrollHeight; });
  await page.waitForTimeout(300);
  const bottom = await measure();
  expect(bottom.flyerBottom, JSON.stringify(bottom)).toBeLessThanOrEqual(bottom.sideTop + 1);
  await cdp.detach();
  expect(state.errors).toEqual([]);
});

test('TC-H09: Alle Eigenschaften nutzen auf dem Handy dieselben Größen, Schriften und Formen', { tag: '@layout' }, async ({ page }) => {
  test.setTimeout(120000);
  const state = await setup(page);
  const variants = {}, visited = [];
  const record = (category, value, where) => {
    variants[category] = variants[category] || {};
    variants[category][value] = variants[category][value] || [];
    if (variants[category][value].length < 3) variants[category][value].push(where);
  };
  for (const context of ['drinks', 'plakat', 'offer']) {
    await page.setViewportSize({ width: 375, height: 667 });
    await cms(page, context === 'offer' ? 'ang' : 'cfg&flyer=drinks');
    if (context === 'offer') {
      await page.locator('[data-preview-action]').first().click();
      await page.getByRole('button', { name: 'Gestaltung', exact: true }).click();
    } else if (context === 'plakat') await designTab(page, 'sec-plakat');
    const root = page.locator(context === 'offer' ? '#an-root' : '[data-designer=' + context + ']');
    await expect(root.locator('[aria-label^="Vorschauelement auswählen"]').first()).toBeAttached({ timeout: 15000 });
    for (const viewport of [{ width: 375, height: 667 }, { width: 320, height: 480 }]) {
      await page.setViewportSize(viewport);
      const labels = await root.locator('[aria-label^="Vorschauelement auswählen"]').evaluateAll(nodes =>
        [...new Set(nodes.map(node => node.getAttribute('aria-label').replace(/ ·.*$/, '')))]);
      for (const label of labels.slice(0, 30)) {
        const hit = root.getByRole('button', { name: new RegExp('^' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '( ·|$)') }).first();
        await hit.evaluate(button => button.click());
        const panel = root.locator('.an-object-inline:not([hidden])');
        if (!await panel.count()) continue;
        const rows = await panel.evaluate(node => {
          node.querySelectorAll('details').forEach(group => { group.open = true; });
          const out = [], px = value => String(Math.round(parseFloat(value) * 10) / 10);
          const add = (category, selector, describe) => node.querySelectorAll(selector).forEach(element => {
            if (!element.checkVisibility()) return;
            out.push([category, describe(getComputedStyle(element), element.getBoundingClientRect(), element)]);
          });
          add('Gruppenkopf', 'details>summary', style => px(style.fontSize) + '/' + style.fontWeight);
          add('Zwischenüberschrift', '.an-choice-group>legend,.an-settings-heading', style => px(style.fontSize) + '/' + style.fontWeight);
          add('Feldlabel', '.an-desktop-property-fields>label>span:first-child,.an-preview-properties-grid>label>span:first-child,.an-element-dimensions>label>span:first-child,.an-srow-lab,.an-cfield-lab',
            style => px(style.fontSize) + '/' + style.fontWeight);
          add('Feldwert', '.an-desktop-property-fields>label select,.an-desktop-property-fields>label input:not([type=checkbox],[type=radio],[type=range],[type=color])',
            style => px(style.fontSize) + '/' + style.fontWeight);
          add('Kachel', '.an-desktop-property-fields>label,.an-preview-properties-grid>label,.an-element-dimensions>label',
            style => style.backgroundColor + '/' + px(style.borderRadius));
          add('Farbmuster', 'input[type=color]', (style, box) => px(box.width) + 'x' + px(box.height));
          add('Stepper-Taste', '.an-stepper>button', (style, box) => px(box.width) + 'x' + px(box.height));
          add('Auswahl-Kachel', '.an-choice', style => px(style.fontSize) + '/' + px(style.borderRadius));
          add('Auswahl-Chip', '.an-choice-body,.an-marker-choices>button', style => px(style.fontSize) + '/' + px(style.borderRadius) + '/' + style.backgroundColor);
          add('Regler-Kachel', '.an-srow', style => px(style.borderRadius) + '/' + style.backgroundColor);
          add('Aktionsbutton', '.an-element-actions>button,.an-element-actions>label,.an-quick-nudge>button,.an-preview-geometry-actions>button,.an-preview-geometry-actions>.an-element-actions>button,[data-object-inline-reset]',
            (style, box) => px(style.fontSize) + '/' + style.fontWeight + '/' + px(box.height) + '/' + px(style.borderRadius));
          return out;
        });
        for (const [category, value] of rows) record(category, value, context + ' ' + viewport.width + ' ' + label);
        visited.push(context + ':' + viewport.width + ':' + label.replace('Vorschauelement auswählen: ', '') + ':' + rows.length);
        await root.evaluate(node => node._objectProperties.close(false));
      }
    }
  }
  const mixed = Object.fromEntries(Object.entries(variants).filter(([, values]) => Object.keys(values).length > 1));
  const overview = Object.fromEntries(Object.entries(variants).map(([category, values]) => [category, Object.keys(values).join(' ; ')]));
  expect(mixed, 'uneinheitliche Control-Typen · Übersicht: ' + JSON.stringify(overview) + ' · besucht: ' + visited.join(' | ')).toEqual({});
  expect(Object.keys(variants).length).toBeGreaterThanOrEqual(5);
  expect(state.errors).toEqual([]);
});

for (const context of ['designer', 'offer']) test('TC-H05: Alle Objektgruppen haben keine Schrift-, Feld- oder Buttonausreißer (' + context + ')', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await cms(page, context === 'offer' ? 'ang' : 'cfg&flyer=drinks');
  if (context === 'offer') {
    await page.locator('[data-preview-action]').first().click();
    await page.getByRole('button', { name: 'Gestaltung', exact: true }).click();
  }
  const root = page.locator(context === 'designer' ? '[data-designer=drinks]' : '#an-root');
  await expect(root.locator(context === 'designer' ? '.an-designer-preview canvas' : '.an-weekly-picture canvas')).toBeVisible();
  const names = context === 'designer' ? ['Preis', 'Stattpreis', 'Ersparnismarker', 'Artikelname', 'Produktbild']
    : ['Preis', 'Stattpreis', 'Ersparnis-Marker', 'Bezeichnung und Zusatztext', 'Produktbild'];
  const sheetSelector = context === 'designer' ? '.an-designer-settings' : '.an-cms-side.an-split-tools';
  const audited = new Set();
  for (const viewport of (context === 'offer' ? [{ width: 375, height: 667 }, { width: 320, height: 480 }]
    : [{ width: 375, height: 667 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }, { width: 686, height: 1095 }])) {
    await page.setViewportSize(viewport);
    for (const name of names) {
      const hit = root.getByRole('button', { name: new RegExp('^Vorschauelement auswählen: ' + name + ' ·') }).first();
      if (!await hit.count()) continue;
      audited.add(name);
      await hit.evaluate(button => button.click());
      const properties = root.locator('.an-object-inline:not([hidden])');
      await expect(properties).toBeVisible();
      if (viewport.width < 600) {
        const sheet = await root.locator(sheetSelector).first().boundingBox();
        expect(sheet.height, name + ': Blatt ≤ 50 %').toBeLessThanOrEqual(viewport.height * .5 + 1);
      }
      const groups = properties.locator('details[data-desktop-property],details.an-preview-properties');
      for (let index = 0; index < await groups.count(); index++) {
        await groups.nth(index).evaluate(group => { group.open = true; });
        const fields = await groups.nth(index).locator('.an-desktop-property-fields>label,.an-preview-properties-grid>label,.an-element-dimensions>label').evaluateAll(labels =>
          labels.filter(label => label.checkVisibility()).map(label => {
            const span = label.querySelector('span'), control = label.querySelector('select,input:not([type=range],[type=color],[type=checkbox],[type=radio])');
            return { text: span && span.textContent, font: span && parseFloat(getComputedStyle(span).fontSize),
              valueFont: control && parseFloat(getComputedStyle(control).fontSize),
              colorWidth: label.querySelector('input[type=color]')?.getBoundingClientRect().width,
              colorHeight: label.querySelector('input[type=color]')?.getBoundingClientRect().height,
              height: label.getBoundingClientRect().height,
              width: label.clientWidth, scrollWidth: label.scrollWidth,
              stepperWidth: label.querySelector('.an-stepper')?.getBoundingClientRect().width,
              overflow: label.scrollWidth > label.clientWidth,
              clipped: span && getComputedStyle(span).webkitLineClamp !== 'none' };
          }));
        for (const field of fields) {
          expect(field.overflow, viewport.width + ': ' + JSON.stringify(field)).toBe(false);
          expect(field.clipped, field.text).toBe(false);
          if (viewport.width < 600) {
            if (field.font) expect(field.font, field.text).toBe(12);
            if (field.valueFont) expect(field.valueFont, field.text).toBe(12);
            if (field.colorWidth) {
              expect(field.colorWidth, field.text).toBe(24);
              expect(field.colorHeight, field.text).toBe(24);
              expect(field.height, field.text).toBeGreaterThanOrEqual(36);
            }
          }
        }
      }
      if (viewport.width < 600) {
        const buttons = await properties.locator('.an-element-actions button:visible,.an-element-actions label:visible').evaluateAll(nodes =>
          nodes.map(node => ({ text: node.textContent.trim(), height: node.getBoundingClientRect().height })));
        for (const button of buttons) expect(button.height, name + ': ' + button.text).toBeLessThanOrEqual(36);
      }
      await root.evaluate(node => node._objectProperties.close(false));
    }
  }
  expect([...audited].length, 'geprüfte Objektgruppen: ' + [...audited]).toBeGreaterThanOrEqual(4);
  expect(state.errors).toEqual([]);
});

test('TC-F38-01/05/06: gemeinsame Arbeitsfläche, geschlossene Vorlagen und unabhängige Vorschau', async ({ page }) => {
  const state = await setup(page);
  await cms(page);
  for (const kind of ['plakat', 'flyer', 'drinks']) {
    await designTab(page, 'sec-' + kind);
    const root = page.locator('[data-designer=' + kind + ']');
    await expect(root).toBeVisible();
    const tabs = root.locator('.an-designer-tabs [role=tab]');
    await expect(tabs).toHaveText(['Stil', 'Farben', 'Feinabstimmung', 'Weitere Gestaltung', 'Eigene Vorlagen', 'Werkzeuge']);
    for (let i = 0; i < 6; i++) {
      await designerTool(root, i);
      await expect(root.locator('[role=tabpanel]:visible')).toHaveCount(1);
      await expect(root.locator('[data-designer-panel="' + i + '"]')).toBeVisible();
    }
    await designerTool(root, 0);
    await expect(root.locator('.an-style-families')).toBeVisible();
    const previewHost = root.locator('.an-designer-preview');
    await workspaceView(root, 'split');
    await page.clock.runFor(500);
    await expect(kind === 'drinks' ? root.locator('[data-design-preview] canvas')
      : root.locator('#cfg-live-preview-' + kind + ' canvas')).toBeVisible();
    await expect(previewHost).toHaveCSS('overflow-y', 'auto');
    await expect(previewHost).toHaveCSS('overscroll-behavior-y', 'contain');
    await previewHost.scrollIntoViewIfNeeded();
    await previewHost.evaluate((node) => { node.scrollTop = 0; });
    const before = await root.evaluate((node) => ({
      document: document.scrollingElement.scrollTop,
      settings: node.querySelector('.an-designer-settings').scrollTop,
      overflow: node.querySelector('.an-designer-preview').scrollHeight > node.querySelector('.an-designer-preview').clientHeight,
    }));
    await previewHost.hover({ position: { x: 30, y: 80 } });
    await page.mouse.wheel(0, 250);
    if (before.overflow) await expect.poll(() => previewHost.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.scrollingElement.scrollTop)).toBe(before.document);
    expect(await root.locator('.an-designer-settings').evaluate((node) => node.scrollTop)).toBe(before.settings);
    const preview = await root.locator('.an-designer-preview').boundingBox();
    const settings = await root.locator('.an-designer-settings').boundingBox();
    // Unter ~612 px stehen die Eingaben vor (über) der Vorschau; sonst links daneben.
    if (await root.evaluate((node) => node.classList.contains('an-split-mobile') || !!node.querySelector('.an-split-mobile'))) expect(settings.y + settings.height).toBeLessThanOrEqual(preview.y + 1);
    else expect(settings.x + settings.width).toBeLessThanOrEqual(preview.x + 1);
    await root.locator('.an-designer-save').scrollIntoViewIfNeeded();
    await expect(root.locator('.an-designer-save button').first()).toBeInViewport();
    await noOverflow(page, '#cms-cfg-plakat');
    await page.screenshot({ path: test.info().outputPath('designer-' + kind + '.png') });
  }
  expect(state.errors).toEqual([]);
});

for (const section of ['plakat', 'flyer']) {
  test('TC-F38-02: Reiter ' + section + ' erhält Eingabefelder und Speichervertrag', { tag: '@layout' }, async ({ page }) => {
    const state = await setup(page);
    await cms(page);
    await designTab(page, 'sec-' + section);
    const root = page.locator('#cfg-sec-' + section);
    await expect(root).toBeVisible();
    const original = await (await page.request.get(BASE + '/cms.html')).text();
    const originalIds = await page.evaluate(({ html, section }) => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      return [...doc.querySelectorAll('#cfg-sec-' + section + ' input[id],#cfg-sec-' + section + ' select[id]')].map((node) => node.id).sort();
    }, { html: original, section });
    const currentIds = await root.locator('.an-designer-settings input[id]:not([id^=cfg-live-auto]),.an-designer-settings select[id]').evaluateAll((nodes) => nodes.map((node) => node.id).sort());
    expect(currentIds).toEqual(expect.arrayContaining(originalIds));
    expect(new Set(currentIds).size).toBe(currentIds.length);
    await expect(root.locator('.cms-card')).toHaveCount(0);
    await expect(root.locator('.an-style-families:visible')).toBeVisible();
    await expect(root.locator('.an-style-families:visible input:checked')).toHaveCount(1);
    const left = page.locator('#cms-cfg-plakat .cfg-split-left');
    expect(await left.evaluate((node) => getComputedStyle(node).overflowY)).toBe('visible');
    await page.locator('#cfg-plakat-save').scrollIntoViewIfNeeded();
    const save = await page.locator('#cfg-plakat-save').boundingBox(), view = page.viewportSize();
    expect(save.y).toBeGreaterThanOrEqual(0);
    expect(save.y + save.height).toBeLessThanOrEqual(view.height + 1);
    await designerTool(root, 'tools');
    await root.locator('[data-object-properties=price]').click();
    await expect(root.locator('#cfg-' + section + '-tagShape')).toBeVisible();
    const contrast = await root.locator('#cfg-' + section + '-tagShape').evaluate((node) => {
      const parse = (value) => value.match(/[\d.]+/g).slice(0, 3).map(Number);
      const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
      const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
      const style = getComputedStyle(node);
      return { border: ratio(parse(style.borderTopColor), [255, 255, 255]), text: ratio(parse(style.color), parse(style.backgroundColor)) };
    });
    expect(contrast.border).toBeGreaterThanOrEqual(3);
    expect(contrast.text).toBeGreaterThanOrEqual(4.5);
    await noOverflow(page, '#cms-cfg-plakat');
    await page.screenshot({ path: test.info().outputPath('design-' + section + '.png') });
    // Funktion: Vorlagenwechsel, Preisschildform, unveränderte Speicheranfrage
    await designerTool(root, 0);
    await chooseFamily(root, 'Minimal');
    await expect(root.getByRole('radio', { name: 'Minimal', exact: true })).toBeChecked();
    await expect(page.locator('#cfg-' + section + 'Template')).toHaveValue('minimal-clean');
    await designerTool(root, 3);
    await setField(page, root, root.locator('#cfg-' + section + '-tagShape'), 'pill');
    const request = page.waitForRequest((r) => r.url().includes('/api/cms-config') && r.method() !== 'GET');
    await page.locator('#cfg-plakat-save').click();
    const body = (await request).postDataJSON();
    expect(body.name).toBe('design_config');
    expect(body.wert[section + 'Template']).toBe('minimal-clean');
    expect(body.wert[section + '_tagShape']).toBe('pill');
    expect(state.errors).toEqual([]);
  });
}

test('TC-F38-04: Rot/Gelb-Preisbild und fünf Farben für Plakat und Einzelflyer speichern und neu laden', async ({ page }) => {
  const state = await setup(page);
  await cms(page);
  const colors = { priceImageColor: '#1234aa', priceOutlineColor: '#ddccff', priceStripColor: '#aaff22',
    priceOldColor: '#112233', priceStrikeColor: '#ff44aa' };
  let saved;
  for (const kind of ['plakat', 'flyer']) {
    await designTab(page, 'sec-' + kind);
    const root = page.locator('#cfg-sec-' + kind);
    await designerTool(root, 'tools');
    const dialog = await inlinePrice(root);
    await dialog.locator('#cfg-' + kind + '-tagPreset').selectOption('price-image');
    await expect(dialog.locator('#cfg-' + kind + '-tagShape')).toHaveValue('price-image');
    for (const [key, value] of Object.entries(colors)) {
      const field = dialog.locator('#cfg-' + kind + '-' + key);
      await expect(field).toBeVisible();
      await field.fill(value); await field.dispatchEvent('change');
    }
    const request = page.waitForRequest((req) => req.url().includes('/api/cms-config')
      && req.method() !== 'GET' && req.postDataJSON().name === 'design_config');
    await page.locator('#cfg-plakat-save').click();
    saved = (await request).postDataJSON().wert;
  }
  for (const kind of ['plakat', 'flyer']) {
    expect(saved[kind + '_tagShape']).toBe('price-image');
    for (const [key, value] of Object.entries(colors)) expect(saved[kind + '_' + key]).toBe(value);
  }
  state.cmsDesign.design_config = saved;
  await cms(page);
  for (const kind of ['plakat', 'flyer']) {
    await designTab(page, 'sec-' + kind);
    const root = page.locator('#cfg-sec-' + kind);
    await designerTool(root, 3);
    await expect(root.locator('#cfg-' + kind + '-tagShape')).toHaveValue('price-image');
    for (const [key, value] of Object.entries(colors)) await expect(root.locator('#cfg-' + kind + '-' + key)).toHaveValue(value);
  }
  expect(state.errors).toEqual([]);
});

test('TC-F38-04: Original- und Magazinrenderer zeichnen das gemeinsame Preisbild mit echtem Stattpreis', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await setup(page);
  await cms(page);
  await expect(page.locator('[data-design-preview] canvas')).toBeVisible();
  const output = await page.evaluate(async () => {
    const W = window.WochenangeboteRenderer, proto = CanvasRenderingContext2D.prototype;
    await W.loadPriceFont();
    const original = proto.fillText, strokeText = proto.strokeText, stroke = proto.stroke;
    let calls = [];
    proto.fillText = function (text, ...args) { calls.push({ text, color: this.fillStyle }); return original.call(this, text, ...args); };
    proto.strokeText = function (text, ...args) { calls.push({ outline: this.strokeStyle }); return strokeText.call(this, text, ...args); };
    proto.stroke = function (...args) { calls.push({ line: this.strokeStyle }); return stroke.call(this, ...args); };
    const output = [];
    try {
      for (const template of ['classic-red', 'modern-mag-xl']) for (const kind of ['plakat', 'flyer']) for (const old of [5.49, 2.99, null]) {
        const cfg = { ...W.CFG_DEFAULTS, plakatTemplate: template, flyerTemplate: template,
          [kind + '_tagShape']: 'price-image', [kind + '_priceImageColor']: '#1234aa',
          [kind + '_priceOutlineColor']: '#ddccff', [kind + '_priceStripColor']: '#aaff22',
          [kind + '_priceOldColor']: '#112233', [kind + '_priceStrikeColor']: '#ff44aa' };
        const renderer = W.create({ cfgGet: () => cfg, flyerArtOverrideGet: () => null, plakatArtOverrideGet: () => null,
          logo: '/Logo-sm-64.png' });
        const item = { key: 'test', produkt: 'Testprodukt', preis: 2.99, statt_preis: old, bild_data: '' };
        const data = { von: '2026-11-16', bis: '2026-11-22', items: [item] };
        calls = [];
        if (kind === 'flyer') await renderer.generateEinzelflyer(item, data, cfg);
        else await new Promise((resolve) => renderer.drawAngebotPlakat(data, [item], [null], resolve, cfg, { returnCanvas: true }));
        output.push({ template, kind, old, calls: [...calls] });
      }
    } finally { proto.fillText = original; proto.strokeText = strokeText; proto.stroke = stroke; }
    return output;
  });
  for (const entry of output) {
    expect(entry.calls.filter((call) => call.color === '#1234aa').map((call) => call.text)).toEqual(['2.', '99']);
    expect(entry.calls.filter((call) => call.outline === '#ddccff')).toHaveLength(2);
    expect(entry.calls.filter((call) => call.color === '#112233').map((call) => call.text)).toEqual(entry.old > 2.99 ? ['5,49 €'] : []);
    expect(entry.calls.filter((call) => call.line === '#ff44aa')).toHaveLength(entry.old > 2.99 ? 1 : 0);
  }
  expect(state.errors).toEqual([]);
});

test('TC-F39-01/03: getrennte CMS-Verläufe mit Undo, Redo und ausdrücklichem Speichern', async ({ page }) => {
  const state = await setup(page);
  await cms(page);
  await workspaceView(page.locator('[data-designer=drinks]'), 'split');
  await expect(page.locator('[data-design-preview] canvas')).toBeVisible();
  for (const kind of ['plakat', 'flyer']) {
    await designTab(page, 'sec-' + kind);
    const root = page.locator('#cfg-sec-' + kind), undo = root.locator('[data-design-history=undo]'), redo = root.locator('[data-design-history=redo]');
    await expect(undo).toBeDisabled(); await expect(redo).toBeDisabled();
    await designerTool(root, 3);
    const shape = root.locator('#cfg-' + kind + '-tagShape');
    await setField(page, root, shape, 'price-image');
    await expect(undo).toBeEnabled(); await undo.click(); await expect(shape).toHaveValue('rect');
    await expect(redo).toBeEnabled(); await redo.click(); await expect(shape).toHaveValue('price-image');
    await undo.click(); await setField(page, root, shape, 'rounded'); await expect(redo).toBeDisabled();
  }
  await designTab(page, 'sec-plakat');
  await page.locator('#cfg-sec-plakat [data-design-history=undo]').click();
  await expect(page.locator('#cfg-plakat-tagShape')).toHaveValue('rect');
  await expect(page.locator('#cfg-flyer-tagShape')).toHaveValue('rounded');
  expect(state.log.filter((r) => r.path === '/api/cms-config' && r.method !== 'GET')).toEqual([]);
  const request = page.waitForRequest((r) => r.url().includes('/api/cms-config') && r.method() !== 'GET');
  await page.locator('#cfg-plakat-save').click();
  expect((await request).postDataJSON().wert).toMatchObject({ plakat_tagShape: 'rect', flyer_tagShape: 'rounded' });
  expect(state.errors).toEqual([]);
});

test('TC-F39-01/02: Getränkedesign mit Farbverlauf, gruppiertem Ziehen und nativen Textkürzeln', async ({ page }) => {
  const state = await setup(page);
  await cms(page);
  const root = page.locator('#an-design-root'), host = root.locator('[data-design-preview]');
  const undo = root.locator('[data-design-history=undo]'), redo = root.locator('[data-design-history=redo]');
  await workspaceView(root, 'split');
  await expect(host.locator('canvas')).toBeVisible(); await expect(undo).toBeDisabled();
  await designerTool(root, 1);
  const color = root.locator('[data-style=color]'), initial = await color.inputValue();
  await setField(page, root, color, '#1234aa');
  await undo.click(); await expect(color).toHaveValue(initial);
  await redo.click(); await expect(color).toHaveValue('#1234aa');
  await undo.click(); await setField(page, root, color, '#223344'); await expect(redo).toBeDisabled();
  await designerTool(root, 'tools');
  await root.locator('[data-preview-element]').selectOption('sheet:0:image:0');
  const hit = host.locator('[data-preview-move]'), box = await hit.boundingBox();
  await hit.dispatchEvent('pointerdown', { pointerId: 81, pointerType: 'touch', button: 0, clientX: box.x + 5, clientY: box.y + 5 });
  for (const step of [10, 20, 30]) await page.dispatchEvent('body', 'pointermove', {
    pointerId: 81, pointerType: 'touch', clientX: box.x + 5 + step, clientY: box.y + 15,
  });
  await page.dispatchEvent('body', 'pointerup', { pointerId: 81, pointerType: 'touch' });
  await undo.click();
  await root.locator('[data-design-save]').click();
  await expect(root.locator('[data-design-status]')).toContainText('gespeichert');
  expect(state.design.drinks.color).toBe('#223344');
  expect(state.design.drinks.adjustments || {}).toEqual({});
  await redo.click();
  await root.locator('[data-design-save]').click();
  await expect(root.locator('[data-design-status]')).toContainText('gespeichert');
  expect(state.design.version).toBe(2);
  expect(state.design.drinks.adjustments['sheet:0:image:0'].dx).toBeGreaterThan(0);
  await designerTool(root, 4);
  await openDetails(root.locator('.an-own-presets'));
  const name = root.locator('[data-preset-name]');
  await name.fill('Unabhängige Texteingabe');
  const allowed = await name.evaluate((node) => node.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })));
  expect(allowed).toBe(true);
  await undo.focus(); await page.keyboard.press('Control+z'); await expect(redo).toBeEnabled();
  expect(state.design.version).toBe(2);
  expect(state.errors).toEqual([]);
});

test('TC-F38-07: Bild- und Preisposition nutzen breite Container nebeneinander', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page);
  await cms(page);
  await designTab(page, 'sec-flyer');
  const root = page.locator('#cfg-sec-flyer');
  await designerTool(root, 2);
  const grid = root.locator('.cfg-anchor-grid'), groups = grid.locator('.cfg-anchor-group');
  const check = async () => {
    const [image, price, width] = await Promise.all([groups.nth(0).boundingBox(), groups.nth(1).boundingBox(), grid.evaluate((node) => node.clientWidth)]);
    if (width - 24 >= 414) {
      expect(Math.abs(image.y - price.y)).toBeLessThan(2);
      expect(price.x).toBeGreaterThan(image.x + image.width - 1);
    } else expect(price.y).toBeGreaterThanOrEqual(image.y + image.height);
    await noOverflow(page, '#cfg-sec-flyer');
  };
  await check();
  if (page.viewportSize().width >= 1200) {
    await page.setViewportSize({ width: 1920, height: 1080 }); await check();
    expect((await groups.nth(1).boundingBox()).y).toBe((await groups.nth(0).boundingBox()).y);
  }
  await groups.nth(0).locator('button[title="nach rechts"]').click();
  await expect(page.locator('#cfg-flyer-imgAnchorX')).toHaveValue('20');
  await root.locator('[data-design-history=undo]').click();
  await expect(page.locator('#cfg-flyer-imgAnchorX')).toHaveValue('10');
  await page.screenshot({ path: test.info().outputPath('positionen-kompakt.png') });
  expect(state.errors).toEqual([]);
});

test('TC-F38-08: Bild- und Preisposition-Pads aktualisieren die Vorschau automatisch', async ({ page }) => {
  const state = await setup(page, { legacyArticleNumber: 'ART2001' });
  await cms(page);
  await designTab(page, 'sec-flyer');
  const root = page.locator('#cfg-sec-flyer');
  await designerTool(root, 2);
  const stage = root.locator('[data-cfg-inline=flyer] .an-stage');
  await expect(stage).toBeVisible({ timeout: 15000 });
  const imgBtn = stage.locator('[data-preview-select=img]');
  const priceBtn = stage.locator('[data-preview-select=price]');
  await expect(imgBtn).toBeVisible({ timeout: 20000 });
  const pad = root.locator('#cfg-flyer-imgAnchorX');
  const padGroup = pad.locator('xpath=..');
  const pricePad = root.locator('#cfg-flyer-priceAnchorX');
  const pricePadGroup = pricePad.locator('xpath=..');
  await expect(root.locator('[id^="cfg-live-auto"],#cfg-lp-refresh-btn')).toHaveCount(0);
  const imgBefore = await imgBtn.boundingBox();
  const priceBefore = await priceBtn.count() ? await priceBtn.boundingBox() : null;
  for (let i = 0; i < 3; i++) await padGroup.locator('button[title="nach rechts"]').click();
  for (let i = 0; i < 3; i++) await pricePadGroup.locator('button[title="nach unten"]').click();
  await expect(pad).toHaveValue('40');
  await expect(root.locator('#cfg-flyer-priceAnchorY')).toHaveValue('40');
  await page.clock.runFor(2500);
  const imgAfter = await imgBtn.boundingBox();
  const priceAfter = priceBefore ? await priceBtn.boundingBox() : null;
  const imgMoved = Math.hypot(imgAfter.x - imgBefore.x, imgAfter.y - imgBefore.y);
  expect(imgMoved, 'Bild-Element sollte sich nach 3x +10px sichtbar bewegen').toBeGreaterThan(4);
  if (priceBefore && priceAfter) {
    const priceMoved = Math.hypot(priceAfter.x - priceBefore.x, priceAfter.y - priceBefore.y);
    expect(priceMoved, 'Preisblock sollte sich nach 3x +10px sichtbar bewegen').toBeGreaterThan(4);
  }
  expect(state.errors).toEqual([]);
});

test('TC-F38-09: Funktions-Audit — jedes Flyer-Control verändert die Live-Vorschau', { timeout: 150_000 }, async ({ page }) => {
  const state = await setup(page, { legacyArticleNumber: 'ART2001' });
  await cms(page);
  await designTab(page, 'sec-flyer');
  const root = page.locator('#cfg-sec-flyer');
  await designerTool(root, 2);
  const stage = root.locator('[data-cfg-inline=flyer] .an-stage');
  await expect(stage).toBeVisible({ timeout: 15000 });
  const fingerprint = () => stage.evaluate((node) => {
    const c = node.querySelector('canvas');
    if (!c) return 'kein-canvas';
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let s = 0; for (let i = 0; i < d.length; i += 997) s = (s + d[i] * 31 + d[i + 1]) % 1e9;
    return c.width + 'x' + c.height + ':' + s;
  });
  const set = async (id, kind, value) => {
    const el = root.locator('#' + id);
    /* Auch versteckte Controls (Dialog-gesteuert) müssen die Kette bedienen:
       Wert setzen + input/change feuern, ohne Sichtbarkeitsanforderung. */
    await el.evaluate((node, v) => {
      if (node.type === 'checkbox') node.checked = v;
      else node.value = v;
      node.dispatchEvent(new Event('input', { bubbles: true }));
      node.dispatchEvent(new Event('change', { bubbles: true }));
    }, value);
  };
  const controls = [
    ['cfg-flyer-tagShape', 'select', 'explosion'],
    ['cfg-flyer-tagRadius', 'range', '40'],
    ['cfg-flyer-tagSkew', 'range', '0'],
    ['cfg-flyer-leafSize', 'range', '70'],
    ['cfg-flyer-tagScale', 'range', '140'],
    ['cfg-flyer-imgScale', 'range', '150'],
    ['cfg-flyer-imgWidthPct', 'range', '75'],
    ['cfg-flyer-borderWidth', 'range', '8'],
    ['cfg-flyer-nameSize', 'range', '44'],
    ['cfg-flyer-nameFont', 'select', 'Georgia'],
    ['cfg-flyer-nameWeight', 'select', '400'],
    ['cfg-flyer-detailsWeight', 'select', '900'],
    ['cfg-flyer-showLeaf', 'check', true],
    ['cfg-flyer-showBag', 'check', true],
    ['cfg-flyer-decoLeafColor', 'color', '#ff0044'],
    ['cfg-flyer-priceOldColor', 'color', '#00ff88'],
    ['cfg-flyer-priceStrikeColor', 'color', '#0000ff'],
    ['cfg-priceFontFlyer', 'range', '80'],
    ['cfg-savingsScaleFlyer', 'range', '160'],
  ];
  const dead = [];
  for (const [id, kind, value] of controls) {
    const el = root.locator('#' + id);
    if (!(await el.count())) { dead.push(id + ' (fehlt)'); continue; }
    const before = await fingerprint();
    await set(id, kind, value);
    await page.clock.runFor(2500);
    const after = await fingerprint();
    if (after === before) dead.push(id);
    await set(id, kind, kind === 'check' ? false : kind === 'select' ? await el.evaluate((n) => n.options[0].value) : '10');
    await page.clock.runFor(1200);
  }
  expect(dead, 'Controls ohne sichtbare Vorschau-Wirkung: ' + dead.join(', ')).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F38-10: Funktions-Audit — Plakat-Controls verändern die Live-Vorschau', { timeout: 150_000 }, async ({ page }) => {
  const state = await setup(page, { legacyArticleNumber: 'ART2001' });
  await cms(page);
  await designTab(page, 'sec-plakat');
  const root = page.locator('#cfg-sec-plakat');
  await designerTool(root, 2);
  const stage = root.locator('[data-cfg-inline=plakat] .an-stage');
  await expect(stage).toBeVisible({ timeout: 15000 });
  const fingerprint = () => stage.evaluate((node) => {
    const c = node.querySelector('canvas');
    if (!c) return 'kein-canvas';
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let s = 0; for (let i = 0; i < d.length; i += 997) s = (s + d[i] * 31 + d[i + 1]) % 1e9;
    return c.width + 'x' + c.height + ':' + s;
  });
  const set = (id, value) => root.locator('#' + id).evaluate((node, v) => {
    if (node.type === 'checkbox') node.checked = v; else node.value = v;
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
  const controls = [
    ['cfg-plakat-tagShape', 'explosion'],
    ['cfg-plakat-tagRadius', '40'],
    ['cfg-plakat-tagScale', '140'],
    ['cfg-plakat-nameFont', 'Georgia'],
    ['cfg-plakat-nameWeight', '400'],
    ['cfg-plakat-nameSize', '44'],
    ['cfg-plakat-showLeaf', true],
    ['cfg-plakat-decoLeafColor', '#ff0044'],
    ['cfg-plakat-priceOldColor', '#00ff88'],
    ['cfg-plakat-leafSize', '70'],
    ['cfg-priceFontPlakat', '80'],
    ['cfg-savingsScalePlakat', '160'],
  ];
  const dead = [];
  for (const [id, value] of controls) {
    const el = root.locator('#' + id);
    if (!(await el.count())) { dead.push(id + ' (fehlt)'); continue; }
    const before = await fingerprint();
    await set(id, value);
    await page.clock.runFor(2500);
    const after = await fingerprint();
    if (after === before) dead.push(id);
    await set(id, Array.isArray(value) ? false : '10');
    await page.clock.runFor(1200);
  }
  expect(dead, 'Plakat-Controls ohne sichtbare Vorschau-Wirkung: ' + dead.join(', ')).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('TC-F38-11: Direkt-Tools-Label wird im Designer-Werkzeuge-Tab nicht abgeschnitten', { timeout: 90_000 }, async ({ page }) => {
  const state = await setup(page, { legacyArticleNumber: 'ART2001' });
  await cms(page);
  await designTab(page, 'sec-flyer');
  const root = page.locator('#cfg-sec-flyer');
  await designerTool(root, 2);
  const stage = root.locator('[data-cfg-inline=flyer] .an-stage');
  await expect(stage).toBeVisible({ timeout: 15000 });
  await expect(stage.locator('[data-preview-select=img]').first()).toBeVisible({ timeout: 20000 });
  await designerTool(root, 'tools');
  const span = root.locator('.an-designer-direct label.an-field>span').first();
  await expect(span).toBeVisible();
  const info = await span.evaluate((s) => ({ text: s.textContent, sw: s.scrollWidth, cw: s.clientWidth }));
  expect(info.sw, '„Element in der Vorschau" wird abgeschnitten').toBeLessThanOrEqual(info.cw + 1);
  expect(state.errors).toEqual([]);
});

test('TC-F38-04: Preisbild wartet auf lokale Anton-Schrift und setzt Cent eng an', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await setup(page);
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/fonts/Anton-Regular.ttf', async (route) => { await gate; await route.fallback(); });
  const fontRequest = page.waitForRequest('**/fonts/Anton-Regular.ttf');
  await page.evaluate(() => {
    const M = window.AngeboteModel, layout = M.blank('drinks').layout;
    M.useTemplate(layout, 'price-image');
    const data = M.blank('drinks', layout);
    data.items.push(Object.assign(M.item(), { name: 'Testprodukt', price_cents: 1249, old_price_cents: 1499,
      units: 20, volume_ml: 500, packaging: 'Mehrweg', deposit_cents: 310 }));
    M.applyTemplate(data); window.__fontDone = false;
    window.__fontRender = M.render(data, 0, 1).then((result) => {
      window.__fontDone = true;
      const host = document.createElement('div'); host.id = 'font-result'; host.appendChild(result.canvas);
      document.body.replaceChildren(host);
    });
  });
  await fontRequest;
  expect(await page.evaluate(() => window.__fontDone)).toBe(false);
  release();
  await page.evaluate(() => window.__fontRender);
  const typography = await page.evaluate(() => {
    const canvas = document.querySelector('#font-result canvas'), ctx = canvas.getContext('2d');
    ctx.font = '160px Anton'; const narrow = ctx.measureText('12.49').width;
    ctx.font = 'bold 160px Arial'; const wide = ctx.measureText('12.49').width;
    const calls = [], original = ctx.fillText;
    ctx.fillText = function (text, x, y) { calls.push({ text, x, y, width: this.measureText(text).width }); return original.call(this, text, x, y); };
    window.WochenangeboteRenderer.drawPriceImage(ctx, { w: 400, h: 220, font: 'Arial', font_size: 160, align: 'left' },
      { price_cents: 1249, old_price_cents: 1499 }, {});
    return { loaded: document.fonts.check('160px Anton'), ratio: narrow / wide, main: calls[0], cents: calls[1] };
  });
  expect(typography.loaded).toBe(true);
  expect(typography.ratio).toBeLessThan(0.92);
  expect(typography.cents.x).toBeLessThan(typography.main.x + typography.main.width);
  expect(typography.cents.y).toBeLessThan(typography.main.y);
  await page.locator('#font-result canvas').screenshot({ path: test.info().outputPath('preisbild-schmalschrift.png') });
  expect(state.errors).toEqual([]);
});

test('TC-F40-01/02: HP-Designer mit echter bebilderter Vorschau, kompakten Reitern und Undo', { tag: '@layout' }, async ({ page }) => {
  const state = await setup(page, { legacyArticleNumber: 'LEGACY-IMAGE' });
  const action = await seed(page, state, { count: 8, publish: true });
  const id = uid(); state.images.set(id, PHOTO); state.published.get(action.id).data.items[0].image_id = id;
  const before = copy(action);
  await cms(page); await designTab(page, 'cfg-hpang');
  const root = page.locator('#cms-cfg-hpang'), preview = root.locator('.an-designer-preview'), settings = root.locator('.an-designer-settings');
  await expect(root).toHaveAttribute('data-designer', 'homepage');
  await workspaceView(root, 'split');
  await expect(root.locator('[role=tab]')).toHaveText(['Farben', 'Preis-Tag', 'Layout', 'Werkzeuge']);
  await expect(root.locator('#hpang-preview .an-hp-card')).toHaveCount(9);
  await expect(root.locator('#hpang-preview .an-hp-card').first()).toContainText('Bisheriges Wochenangebot');
  await expect(root.locator('#hpang-preview .an-hp-card').first().locator('img')).toBeVisible();
  await expect(root.locator('#hpang-preview .an-hp-card').nth(1).locator('img')).toBeVisible();
  expect(await root.locator('#hpang-preview img').evaluateAll((images) => images.every((image) => image.complete && image.naturalWidth > 0))).toBe(true);
  await expect(root.locator('#hpang-preview img').first()).toHaveCSS('filter', 'none');
  const original = await (await page.request.get(BASE + '/cms.html')).text();
  const ids = await page.evaluate((html) => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return [...doc.querySelectorAll('#cms-cfg-hpang input')].map((node) => node.id).sort();
  }, original);
  expect(await root.locator('input').evaluateAll((nodes) => nodes.map((node) => node.id).sort())).toEqual(ids);
  const undo = root.locator('[data-design-history=undo]'), redo = root.locator('[data-design-history=redo]');
  await expect(undo).toBeDisabled(); await expect(redo).toBeDisabled();
  const color = root.locator('#hpang-cardBg');
  await color.fill('#aabbcc'); await color.dispatchEvent('input');
  await undo.click(); await expect(color).toHaveValue('#ffffff');
  await redo.click(); await expect(color).toHaveValue('#aabbcc');
  const [p, s] = await Promise.all([preview.boundingBox(), settings.boundingBox()]);
  if (await root.evaluate((node) => node.classList.contains('an-split-mobile') || !!node.querySelector('.an-split-mobile'))) expect(s.y + s.height).toBeLessThanOrEqual(p.y + 1);
  else expect(s.x + s.width).toBeLessThanOrEqual(p.x + 1);
  await expect(preview).toHaveCSS('overflow-y', 'auto');
  await designerTool(root, 'tools');
  for (let i = 0; i < 6; i++) await preview.locator('[data-zoom-in]').click();
  await preview.scrollIntoViewIfNeeded();
  const documentScroll = await page.evaluate(() => document.scrollingElement.scrollTop);
  await preview.hover({ position: { x: 30, y: 80 } }); await page.mouse.wheel(0, 250);
  await expect.poll(() => preview.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.scrollingElement.scrollTop)).toBe(documentScroll);
  for (const [tab, field] of [[1, '#hpang-tagSkew'], [2, '#hpang-imgSize']]) {
    await designerTool(root, tab);
    await expect(root.locator(field)).toBeVisible();
  }
  await root.locator('[data-action=hpangSave]').click();
  await expect.poll(() => state.design.homepage?.cardBg).toBe('#aabbcc');
  expect(state.actions.get(action.id)).toEqual(before);
  await noOverflow(page, '#cms-cfg-hpang');
  await page.screenshot({ path: test.info().outputPath('homepage-designer-echte-bilder.png') });
  expect(state.errors).toEqual([]);
});

test('TC-F40-02/03: HP-Vorschau lädt Daten und Bilder nach Fehlern erneut und zeigt echte Leerzustände', async ({ page }) => {
  const state = await setup(page, { legacyArticleNumber: 'LEGACY-RETRY' });
  await cms(page);
  await workspaceView(page.locator('[data-designer=drinks]'), 'split');
  await expect(page.locator('[data-design-preview] canvas')).toBeVisible();
  state.failOffers = true;
  await designTab(page, 'cfg-hpang');
  const root = page.locator('#cms-cfg-hpang');
  await workspaceView(root, 'split');
  await expect(root.locator('#hpang-preview [role=alert]')).toContainText('nicht geladen');
  state.failOffers = false; state.failImageLookup = true;
  await root.locator('[data-hpang-retry]').click();
  await expect(root.locator('.an-hp-image')).toContainText('Bild nicht verfügbar');
  state.failImageLookup = false;
  await root.locator('.an-hp-image').getByRole('button', { name: 'Erneut laden' }).click();
  await expect(root.locator('.an-hp-image img')).toBeVisible();
  await root.locator('#hpang-cardBg').fill('#112233'); await root.locator('#hpang-cardBg').dispatchEvent('input');
  await root.locator('[data-more-actions]').click();
  await root.locator('[data-action=hpangRevert]').click();
  await expect(root.locator('#hpang-cardBg')).toHaveValue('#ffffff');
  await expect(root.locator('[data-design-history=undo]')).toBeDisabled();
  expect(state.log.filter((r) => r.method !== 'GET' && !r.read_only_lookup && r.path.startsWith('/api/angebote'))).toEqual([]);
  state.emptyOffers = true;
  await cms(page); await designTab(page, 'cfg-hpang');
  await workspaceView(root, 'split');
  await expect(root.locator('#hpang-preview')).toContainText('Aktuell keine Angebote');
  await expect(root.locator('#hpang-preview .an-hp-card')).toHaveCount(0);
  expect(state.errors).toEqual([]);
});

test('TC-F40-04: Produktbilder bleiben in Originalflyern und allen Getränkezielen schattenfrei', { tag: '@ohne-layout' }, async ({ page }) => {
  const state = await setup(page); await cms(page);
  const samples = await page.evaluate(async () => {
    const W = window.WochenangeboteRenderer, M = window.AngeboteModel;
    const source = document.createElement('canvas'); source.width = 64; source.height = 96;
    source.getContext('2d').fillRect(8, 8, 48, 80);
    const encoded = source.toDataURL(), img = new Image(); img.src = encoded; await img.decode();
    const proto = CanvasRenderingContext2D.prototype, draw = proto.drawImage, calls = [];
    proto.drawImage = function (image, ...args) {
      if (image.width === 64 && image.height === 96) calls.push({ shadow: this.shadowColor.replace(/\s/g, ''), filter: this.filter });
      return draw.call(this, image, ...args);
    };
    try {
      for (const template of ['classic-red', 'modern-mag-xl']) for (const kind of ['plakat', 'flyer']) {
        const cfg = { ...W.CFG_DEFAULTS, plakatTemplate: template, flyerTemplate: template };
        const renderer = W.create({ cfgGet: () => cfg, flyerArtOverrideGet: () => null, plakatArtOverrideGet: () => null, logo: '/Logo-sm-64.png' });
        const item = { key: 'shadow-test', produkt: 'Produkt', preis: 2.99, statt_preis: 3.99, bild_data: encoded };
        const data = { von: '2026-11-16', bis: '2026-11-22', items: [item] };
        if (kind === 'flyer') await renderer.generateEinzelflyer(item, data, cfg);
        else await new Promise((resolve) => renderer.drawAngebotPlakat(data, [item], [img], resolve, cfg, { returnCanvas: true }));
      }
      M.registerImage('cms:shadow-test', encoded);
      const data = M.blank('drinks');
      data.items.push(Object.assign(M.item(), { name: 'Produkt', image_id: 'cms:shadow-test', price_cents: 299,
        units: 20, volume_ml: 500, packaging: 'Mehrweg', deposit_cents: 310 }));
      M.applyTemplate(data);
      await M.render(data, 0, 1);
      for (const target of ['card', 'single', 'scale']) await M.renderTarget(data, target, data.items[0].id, 1);
    } finally { proto.drawImage = draw; }
    return calls;
  });
  expect(samples.length).toBeGreaterThanOrEqual(8);
  expect(samples.every((sample) => sample.shadow === 'rgba(0,0,0,0)' && sample.filter === 'none')).toBe(true);
  expect(state.errors).toEqual([]);
});

test('TC-F41-01/03: echte Getränkeproduktbilder in allen Vorschauformaten bleiben vom Design getrennt', async ({ page }) => {
  const state = await setup(page);
  state.previewOffers = [{ dl_angeboteid: uid(), dl_aktion_id: 'REAL-DRINKS', action_kind: 'drinks',
    dl_produkt: 'Echter Getränkekasten', dl_details: 'Aus dem vorhandenen Angebot',
    dl_preis: 12.49, dl_statt_preis: 14.99, dl_artikelnummer: '4001234567890',
    dl_gueltig_von: '2026-11-16', dl_gueltig_bis: '2026-11-22',
    units: 20, volume_ml: 500, packaging: 'Mehrweg', deposit_cents: 310 }];
  const original = copy(state.previewOffers);
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    window.__productDraws = 0;
    CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
      if (image.width === 1 && image.height === 1) window.__productDraws++;
      return draw.call(this, image, ...args);
    };
  });
  await cms(page);
  const root = page.locator('#an-design-root');
  await expect(root.locator('[data-design-products]')).toContainText('mit Produktbildern');
  await expect.poll(() => page.evaluate(() => window.__productDraws)).toBeGreaterThan(0);
  await designerTool(root, 'tools');
  for (const mode of ['cards', 'scale-large', 'paper']) {
    await page.evaluate(() => { window.__productDraws = 0; });
    await root.locator('[data-design-mode="' + mode + '"]').click();
    await expect.poll(() => page.evaluate(() => window.__productDraws)).toBeGreaterThan(0);
  }
  expect(state.log.filter((r) => r.method !== 'GET' && !r.read_only_lookup && r.path.startsWith('/api/angebote'))).toEqual([]);
  await setField(page, root, root.locator('[data-style=color]'), '#1234aa');
  await root.locator('[data-design-save]').click();
  await expect(root.locator('[data-design-status]')).toContainText('gespeichert');
  expect(state.design.drinks.color).toBe('#1234aa');
  expect(JSON.stringify(state.design)).not.toContain('Echter Getränkekasten');
  expect(JSON.stringify(state.design)).not.toContain('cms:');
  expect(state.previewOffers).toEqual(original);
  await workspaceView(page.locator('[data-designer=drinks]'), 'split');
  await root.locator('[data-design-preview]').screenshot({ path: test.info().outputPath('getraenkedesigner-produktbilder.png') });
  expect(state.errors).toEqual([]);
});

test('TC-F41-02: Getränkevorschau meldet Bildfehler und fehlende Artikel ohne Gestaltungsverlust', async ({ page }) => {
  const state = await setup(page);
  state.previewOffers = [{ dl_angeboteid: uid(), dl_aktion_id: 'RETRY-DRINKS', action_kind: 'drinks',
    dl_produkt: 'Getränk', dl_preis: 12.49, dl_artikelnummer: '4001234567890',
    dl_gueltig_von: '2026-11-16', dl_gueltig_bis: '2026-11-22',
    units: 20, volume_ml: 500, packaging: 'Mehrweg', deposit_cents: 310 }];
  state.failImageLookup = true;
  await cms(page);
  const root = page.locator('#an-design-root');
  await expect(root.locator('[data-design-products][role=alert]')).toContainText('Nicht alle Produktbilder');
  await setField(page, root, root.locator('[data-style=color]'), '#445566');
  state.failImageLookup = false;
  await designerTool(root, 'tools');
  await root.locator('[data-design-products-retry]').click();
  await expect(root.locator('[data-design-products]')).toContainText('mit Produktbildern');
  await expect(root.locator('[data-style=color]')).toHaveValue('#445566');
  expect(state.log.filter((r) => r.method === 'PUT')).toEqual([]);
  state.previewOffers = [];
  await cms(page);
  await workspaceView(page.locator('[data-designer=drinks]'), 'split');
  await expect(root.locator('[data-design-products]')).toContainText('Keine Getränkeartikel vorhanden');
  await expect(root.locator('[data-design-preview] canvas')).toBeVisible();
  expect(state.errors).toEqual([]);
});

test('TC-H18: Breite und Höhe des Ersparnis-Markers verändern die Plakat-Vorschau', async ({ page }) => {
  test.setTimeout(180000);
  const state = await setup(page);
  await seed(page, state, { count: 8, publish: true });
  await page.setViewportSize({ width: 375, height: 667 });
  await cms(page, 'cfg&flyer=drinks');
  await designTab(page, 'sec-plakat');
  const root = page.locator('[data-designer]').filter({ has: page.locator('[data-preview-select*="discount"]') }).first();
  await root.evaluate(node => node._designerSheetRest('expanded'));
  await page.waitForTimeout(800);
  await root.locator('[data-preview-select*="discount"]').first().evaluate(b => b.click());
  await page.waitForTimeout(800);
  const canvas = root.locator('canvas').first();
  const hash = () => canvas.evaluate((c) => { const d = c.toDataURL(); let h = 0; for (let i = 0; i < d.length; i += 13) h = (h * 31 + d.charCodeAt(i)) | 0; return d.length + ':' + h; });
  const before = await hash();
  const widthInput = root.locator('[data-preview-width]').first();
  await widthInput.evaluate(n => { n.value = 190; n.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(1200);
  const afterWidth = await hash();
  expect(afterWidth).not.toBe(before);
  const heightInput = root.locator('[data-preview-height]').first();
  await heightInput.evaluate(n => { n.value = 60; n.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(1200);
  expect(await hash()).not.toBe(afterWidth);
});
test('TC-F58a: Ersparnis-Marker-Form erreicht die Plakat-Vorschau; Speichern-Knopf kontrastreich', async ({ page }) => {
  test.setTimeout(180000);
  const state = await setup(page);
  await seed(page, state, { count: 8, publish: true });
  await cms(page, 'cfg&flyer=drinks');
  await designTab(page, 'sec-plakat');
  const root = page.locator('[data-designer=plakat]');
  await expect(root).toBeVisible();
  await workspaceView(root, 'split');
  // Kontrast: Speichern-Knopf muss hellen Text auf dunklem Grund tragen
  // (Regression: dunkelgruene Schrift auf dunkelgruener Flaeche war unlesbar).
  const save = page.locator('#cfg-plakat-save');
  await expect(save).toBeVisible();
  const kontrast = await save.evaluate((b) => {
    const cs = getComputedStyle(b), before = getComputedStyle(b, '::before');
    function rgb(str) { const m = /rgba?\((\d+), (\d+), (\d+)/.exec(str); return m ? [+m[1], +m[2], +m[3]] : [0, 0, 0]; }
    function helligkeit([r, g, bl]) { return (0.2126 * r + 0.7152 * g + 0.0722 * bl) / 255; }
    const text = helligkeit(rgb(cs.color)), flaeche = helligkeit(rgb(before.backgroundColor));
    return { text, flaeche, differenz: Math.abs(text - flaeche) };
  });
  expect(kontrast.differenz).toBeGreaterThan(0.35);
  // Marker-Form (Feinabstimmung) muss die sichtbare Plakat-Vorschau sofort veraendern.
  await designerTool(root, 2);
  await page.waitForTimeout(800);
  const canvas = root.locator('.an-designer-preview canvas:visible').first();
  await expect(canvas).toBeVisible({ timeout: 20000 });
  const hash = () => canvas.evaluate((c) => { const d = c.toDataURL(); let h = 0; for (let i = 0; i < d.length; i += 13) h = (h * 31 + d.charCodeAt(i)) | 0; return d.length + ':' + h; });
  await expect.poll(hash, { timeout: 20000 }).not.toMatch(/^0:/);
  await root.locator('[data-preview-select*="discount"]').first().evaluate(b => b.click());
  const form = root.getByRole('group', { name: 'Ersparnis-Form' });
  await expect(form).toBeVisible();
  const vor = await hash();
  await form.getByRole('button', { name: 'Herz' }).click();
  await expect.poll(hash, { timeout: 15000 }).not.toBe(vor);
});

test('TC-F79-01..04: Produktbilder richten sich am sichtbaren Inhalt aus und fallen sicher zurück', async ({ page }) => {
  const state = await setup(page);
  const result = await page.evaluate(async () => {
    const W = window.WochenangeboteRenderer;
    const renderer = W.create({ cfgGet: () => W.CFG_DEFAULTS,
      flyerArtOverrideGet: () => null, plakatArtOverrideGet: () => null });
    const config = (values) => Object.assign({}, W.CFG_DEFAULTS, values);
    async function renderSource(background, shape, cfg) {
      const source = document.createElement('canvas');
      source.width = 120; source.height = 100;
      const sourceContext = source.getContext('2d');
      if (background) {
        sourceContext.fillStyle = background;
        sourceContext.fillRect(0, 0, source.width, source.height);
      }
      if (shape) {
        sourceContext.fillStyle = shape.color;
        sourceContext.fillRect(shape.x, shape.y, shape.w, shape.h);
      }
      const saved = source.toDataURL('image/png');
      const image = new Image();
      image.src = saved;
      await image.decode();
      const output = renderer._freistellCanvas(image, cfg, true);
      const data = output.getContext('2d').getImageData(0, 0, output.width, output.height).data;
      let left = output.width, top = output.height, right = 0, bottom = 0;
      for (let y = 0; y < output.height; y++) {
        for (let x = 0; x < output.width; x++) {
          if (data[(y * output.width + x) * 4 + 3] === 0) continue;
          left = Math.min(left, x); top = Math.min(top, y);
          right = Math.max(right, x + 1); bottom = Math.max(bottom, y + 1);
        }
      }
      return { width: output.width, height: output.height, bounds: { left, top, right, bottom },
        sourceUnchanged: source.toDataURL('image/png') === saved, saved };
    }

    const transparent = await renderSource(null, { color: '#b42318', x: 30, y: 20, w: 60, h: 60 },
      config({ imgFreistellen: true }));
    const nearWhite = await renderSource('#f7f7f7', { color: '#b42318', x: 25, y: 15, w: 70, h: 70 },
      config({ imgFreistellen: false }));
    const whiteProduct = await renderSource(null, { color: '#ffffff', x: 30, y: 20, w: 60, h: 60 },
      config({ imgFreistellen: true }));
    const edgeToEdge = await renderSource(null, { color: '#b42318', x: 0, y: 0, w: 120, h: 100 },
      config({ imgFreistellen: false }));
    const blank = await renderSource('#ffffff', null, config({ imgFreistellen: false }));
    const empty = await renderSource(null, null, config({ imgFreistellen: false }));

    const source = document.createElement('canvas');
    source.width = 120; source.height = 100;
    source.getContext('2d').fillStyle = '#b42318';
    source.getContext('2d').fillRect(30, 20, 60, 60);
    const image = new Image();
    image.src = source.toDataURL('image/png');
    await image.decode();
    const originalGetImageData = CanvasRenderingContext2D.prototype.getImageData;
    let unreadable;
    try {
      CanvasRenderingContext2D.prototype.getImageData = function () { throw new DOMException('unreadable', 'SecurityError'); };
      unreadable = renderer._freistellCanvas(image, config({ imgFreistellen: false }), true);
    } finally {
      CanvasRenderingContext2D.prototype.getImageData = originalGetImageData;
    }
    const customElement = renderer._freistellCanvas(image, config({ imgFreistellen: false }));

    const encoded = source.toDataURL('image/png');
    const variants = [];
    for (const template of ['classic-red', 'modern-magazine']) {
      const cfg = config({ imgFreistellen: false, flyer_showTexture: false, plakat_showTexture: false,
        flyerTemplate: template, plakatTemplate: template });
      const activeRenderer = W.create({ cfgGet: () => cfg, flyerArtOverrideGet: () => null,
        plakatArtOverrideGet: () => null, logo: '/Logo-sm-64.png' });
      const item = { key: 'F79', produkt: 'Testprodukt', preis: 2.99, statt_preis: 3.99, bild_data: encoded };
      const action = { von: '2026-11-16', bis: '2026-11-22', items: [item] };
      const flyer = await activeRenderer.generateEinzelflyer(item, action, cfg,
        { scale: 0.3, returnCanvas: true });
      const poster = await new Promise((resolve) => activeRenderer.drawAngebotPlakat(
        action, [item], [image], resolve, cfg, { scale: 0.3, returnCanvas: true }));
      variants.push({ template, flyerRatio: flyer._elMeta.find((entry) => entry.id === 'img').w /
        flyer._elMeta.find((entry) => entry.id === 'img').h,
      posterRatio: poster._elMeta.find((entry) => entry.id === 'img').w /
        poster._elMeta.find((entry) => entry.id === 'img').h });
    }
    return { transparent, nearWhite, whiteProduct, edgeToEdge, blank, empty,
      unreadable: { width: unreadable.width, height: unreadable.height },
      customElement: { width: customElement.width, height: customElement.height }, variants };
  });

  expect(result.transparent.width).toBe(62);
  expect(result.transparent.height).toBe(62);
  expect(result.nearWhite.width).toBe(72);
  expect(result.nearWhite.height).toBe(72);
  expect(result.whiteProduct.width).toBe(62);
  expect(result.whiteProduct.height).toBe(62);
  expect(result.whiteProduct.bounds).toEqual({ left: 1, top: 1, right: 61, bottom: 61 });
  expect(result.edgeToEdge).toMatchObject({ width: 120, height: 100 });
  expect(result.blank).toMatchObject({ width: 120, height: 100 });
  expect(result.empty).toMatchObject({ width: 120, height: 100 });
  expect(result.unreadable).toEqual({ width: 120, height: 100 });
  expect(result.customElement).toEqual({ width: 120, height: 100 });
  expect([result.transparent, result.nearWhite, result.whiteProduct, result.edgeToEdge, result.blank, result.empty]
    .every((entry) => entry.sourceUnchanged)).toBe(true);
  for (const variant of result.variants) {
    expect(variant.flyerRatio).toBeCloseTo(1, 5);
    expect(variant.posterRatio).toBeCloseTo(1, 5);
  }
  expect(state.errors).toEqual([]);
});
for (const size of [{ width: 375, height: 667 }, { width: 320, height: 480 }]) test('TC-H13: Reiter bleiben vollständig sichtbar und die Objektauswahl erscheint nicht doppelt (' + size.width + ')', { tag: '@layout' }, async ({ page }) => {
  await page.setViewportSize(size);
  const state = await setup(page);
  await cms(page, 'cfg&flyer=drinks');
  const root = page.locator('[data-designer=drinks]');
  await expect(root.locator('.an-designer-preview canvas')).toBeVisible();
  await root.evaluate(node => node._designerSheetRest('expanded'));
  const tabCheck = tabs => tabs.evaluate(node => {
    const box = node.getBoundingClientRect(), bad = [];
    Array.from(node.children).filter(button => button.checkVisibility()).forEach(button => {
      const rect = button.getBoundingClientRect();
      if (rect.left < box.left - 1 || rect.right > box.right + 1) bad.push(button.textContent.trim());
    });
    return { bad, scrolls: node.scrollWidth > node.clientWidth + 1 };
  });
  const designerTabs = root.locator('.an-designer-tabs');
  expect(await tabCheck(designerTabs), 'Designer-Reiter').toEqual({ bad: [], scrolls: false });
  const sheet = await root.locator('.an-designer-settings').evaluate(node => ({ left: node.getBoundingClientRect().left, right: innerWidth - node.getBoundingClientRect().right }));
  expect(sheet.left, 'Blatt nutzt die Breite links').toBeLessThanOrEqual(8);
  expect(sheet.right, 'Blatt nutzt die Breite rechts').toBeLessThanOrEqual(8);
  await root.getByRole('button', { name: /^Vorschauelement auswählen: Produktbild ·/ }).first().evaluate(button => button.click());
  const visibleFields = await root.locator('.an-designer-body').evaluate(body => Array.from(body.querySelectorAll('label'))
    .filter(label => label.checkVisibility()).map(label => label.textContent.trim()));
  expect(visibleFields.filter(text => /^Element in der Vorschau|dieses Textobjekt|dieses Objekt$/.test(text.replace(/\s+/g, ' ')))).toEqual([]);
  expect(await root.locator('[data-preview-element]').evaluateAll(nodes => nodes.filter(node => node.checkVisibility()).length)).toBe(0);
  await page.goto(page.url());
  await cms(page, 'ang');
  await page.locator('[data-preview-action]').first().click();
  await page.getByRole('button', { name: 'Gestaltung', exact: true }).click();
  const workspace = page.locator('.an-cms-workspace');
  for (let step = 0; step < 2 && await workspace.getAttribute('data-sheet-rest') !== 'expanded'; step++) await page.locator('[data-sheet-cycle]').click();
  expect(await tabCheck(page.locator('#an-root .an-action-tool-tabs')), 'Angebots-Reiter').toEqual({ bad: [], scrolls: false });
  await page.locator('#an-root').getByRole('button', { name: /^Vorschauelement auswählen: Preis ·/ }).first().evaluate(button => button.click());
  const panel = page.locator('#an-root .an-object-inline:not([hidden])');
  await expect(panel).toBeVisible();
  expect(await panel.locator('#an-select-element,[data-preview-element]').evaluateAll(nodes => nodes.filter(node => node.checkVisibility()).length), 'Listenauswahl nicht sichtbar').toBe(0);
  expect(state.errors).toEqual([]);
});

test('TC-H14: Eigenschaftskacheln einer Gruppe sind gleich hoch und ausgerichtet @layout', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const state = await setup(page);
  await cms(page);
  await designTab(page, 'sec-plakat');
  const root = page.locator('[data-designer=plakat]');
  await root.evaluate(node => node._designerSheetRest && node._designerSheetRest('expanded'));
  await root.getByRole('button', { name: /^Vorschauelement auswählen: Bezeichnung/ }).first().evaluate(button => button.click());
  await root.locator('.an-object-inline summary').first().waitFor();
  await root.locator('.an-object-inline details').first().evaluate(node => { node.open = true; });
  await expect(root.locator('.an-object-inline .an-desktop-property-fields > label:visible').first()).toBeVisible();
  const tiles = await root.locator('.an-object-inline .an-desktop-property-fields > label').evaluateAll(nodes =>
    nodes.filter(node => node.checkVisibility()).map(node => ({ h: Math.round(node.getBoundingClientRect().height), top: Math.round(node.getBoundingClientRect().top) })));
  expect(tiles.length).toBeGreaterThan(4);
  expect(new Set(tiles.map(tile => tile.h)).size, JSON.stringify(tiles)).toBe(1);
  expect(state.errors).toEqual([]);
});

test('TC-H15: Nur die gewählte Eigenschaftsgruppe ist offen und alle Kacheln beschriften oben @layout', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await setup(page);
  await cms(page, 'cfg&flyer=drinks');
  const root = page.locator('[data-designer=drinks]');
  await root.evaluate(node => node._designerSheetRest('expanded'));
  await root.getByRole('button', { name: /^Vorschauelement auswählen: Preis ·/ }).first().evaluate(button => button.click());
  const groups = root.locator('.an-object-inline > :is(details, .an-object-all-fields, .an-choice-group) details, .an-object-inline > details');
  const openCount = () => root.locator('.an-object-inline details[open]').evaluateAll(nodes => nodes.filter(node => !node.parentElement.closest('details') && node.checkVisibility()).length);
  const summaries = root.locator('.an-object-inline summary:visible');
  expect(await summaries.count()).toBeGreaterThan(2);
  for (let index = 0; index < await summaries.count(); index++) {
    await summaries.nth(index).evaluate(node => { node.parentElement.open = true; });
    await page.waitForTimeout(50);
    expect(await openCount(), 'Gruppe ' + index + ' öffnet exklusiv').toBe(1);
  }
  await root.locator('.an-object-inline details').evaluateAll(nodes => nodes.forEach(node => { node.open = false; }));
  await summaries.nth(1).evaluate(node => { node.parentElement.open = true; });
  const tiles = await root.locator('.an-object-inline details[open] .an-desktop-property-fields > label:visible, .an-object-inline details[open] .an-preview-properties-grid > label:visible').evaluateAll(nodes => nodes.map(node => {
    const label = node.querySelector(':scope > span:not(.an-step-val), :scope > .an-cfield-lab'), control = node.querySelector('input,select,.an-stepper');
    return label && control ? label.getBoundingClientRect().top <= control.getBoundingClientRect().top : true;
  }));
  expect(tiles.length).toBeGreaterThan(0);
  expect(tiles.filter(ok => !ok), 'Beschriftung immer oben').toEqual([]);
  expect(await root.evaluate(node => getComputedStyle(node.querySelector('.an-object-inline details:not([open])')).borderColor)).not.toBe('rgb(46, 125, 79)');
});
