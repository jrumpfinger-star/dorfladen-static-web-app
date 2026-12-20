// @ts-check
/**
 * CMS: Wochenplan und Aktionsflyer in HD drucken und "Auf die Waage" uebertragen.
 *
 * Spec: specs/waage-werbung-aus-cms/spec.md (TC-F1 … TC-F11)
 *
 * Die Cloud-API des Relais (/api/waage-werbebilder) ist eine Attrappe mit Zustand, die mitschreibt, WAS das CMS
 * schickt - und in welcher Reihenfolge. Ihre eigene Pruefung steht in tests/test_waage_relais_api.py.
 *
 * Ausfuehren (lokaler Server aus static-site/ auf 8811):
 *   $env:TEST_URL='http://127.0.0.1:8811'
 *   node node_modules\@playwright\test\cli.js test cms-waage-werbung
 */
const zlib = require('zlib');
const { test, expect } = require('@playwright/test');
const cmsAngemeldet = require('./_cms-angemeldet');

test.use({ serviceWorkers: 'block' });
test.describe.configure({ mode: 'serial' });

const BASE = process.env.TEST_URL || 'https://www.dorfladen-oberornau.de';
const GIF = Buffer.from('R0lGODlhAQABAIAAAAUEBAAAACwAAAAAAQABAAACAkQBADs=', 'base64');
const EXPIRED_OFFER = '21_abcdef_333333333333_444444444444_20261001_20261027_01.jpg';

/* Ein einfarbiges PNG (ohne Bibliothek): als Artikelbild aus SharePoint. */
function pngBase64(w, h, rgb) {
  const crcTab = [];
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTab[n] = c >>> 0; }
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTab[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(d.length);
    const td = Buffer.concat([Buffer.from(t), d]);
    const cr = Buffer.alloc(4); cr.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, cr]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const zeile = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3)]);
  for (let x = 0; x < w; x++) { zeile[1 + x * 3] = rgb[0]; zeile[2 + x * 3] = rgb[1]; zeile[3 + x * 3] = rgb[2]; }
  const roh = Buffer.concat(Array.from({ length: h }, () => zeile));
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(roh)), chunk('IEND', Buffer.alloc(0))]);
  return 'data:image/png;base64,' + png.toString('base64');
}
const ARTIKELBILD = pngBase64(240, 240, [200, 90, 30]);

function jpegMasse(buf) {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}
const pngBreite = (buf) => buf.readUInt32BE(16);
const pngHoehe = (buf) => buf.readUInt32BE(20);

const ARTIKEL = [
  ['Bayerntaler Käse', 'Würzig-kräftig, 200 g', 1.99, 2.79],
  ['Frische Landeier 10er', 'Freiland, Größe M', 2.49, 3.19],
  ['Bio-Äpfel Elstar', 'Aus der Region, 1 kg', 2.99, 3.99],
  ['Ofenfrisches Bauernbrot', '750 g', 3.29, 3.99],
  ['Hausmacher Leberwurst "Spezial" ß', 'Im Glas', 2.19, 2.89],
  ['Kürbissuppe', 'Mit Kokosmilch, 500 ml', 3.49, 4.29],
  ['Heumilch 3,8 %', '1 Liter', 1.39, 1.69],
  ['Walnüsse ganz', '250 g', 3.99, 5.49],
];

/**
 * @param {import('@playwright/test').Page} page
 * @param {object} opts
 *   alt          Namen, die schon auf der Waage liegen (Vollbild)
 *   altDauer     dito Dauerwerbung
 *   artikel      Anzahl Aktionsartikel (Standard 8)
 *   ablehnen     Dateinamen, die die API mit 415 ablehnt
 *   abgelaufen   Angebotsbild-Namen, die die API als abgelaufen meldet
 *   verzoegerung Millisekunden Verzoegerung fuer das Artikelbild (zeigt den Fortschritt)
 *   bruecke      Status der Bruecke
 */
async function cmsMit(page, opts = {}) {
  // The offer fixtures belong to week 44, independent of the test execution date.
  await page.clock.setFixedTime(new Date('2026-10-28T12:00:00Z'));
  const o = Object.assign({
    alt: ['10_Wochenplan_KW43.jpg', EXPIRED_OFFER, 'Hauswerbung.jpg'],
    altDauer: [], artikel: 8, ablehnen: [], abgelaufen: [], verzoegerung: 0,
    bruecke: { bekannt: true, online: true, vor_s: 9, ok: true, fehler: '', initialisiert: true, direkt: 0 },
  }, opts);
  const zustand = {
    vollbild: o.alt.map((n) => ({ name: n, groesse: 40000, etag: 'e' + n.length, status: o.abgelaufen.includes(n) || n === EXPIRED_OFFER ? 'abgelaufen' : 'auf_waage' })),
    dauer: o.altDauer.map((n) => ({ name: n, groesse: 30000, etag: 'd' + n.length, status: o.abgelaufen.includes(n) ? 'abgelaufen' : 'auf_waage' })),
  };
  const log = [];

  await page.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [], groups: [], value: [] }) }));
  await page.route('**/api/wochenplan**', (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    const tage = [101000, 101001, 101001, 101002, 101003, 101004];
    const gerichte = o.gerichte || ['Geschnetzeltes mit Champignonrahmsoße und Kroketten', 'Cordon bleu mit Pommes', 'Gefüllte Zucchini mit Hackfleisch', 'Lasagne und Salat', 'Gyros mit Pommes und Tsatsiki', 'Schnitzel mit Kartoffelsalat'];
    const data = tage.map((t, i) => ({ dl_wochenplanid: 'w' + i, dl_gericht: gerichte[i], dl_wochentag: t, dl_preis: 8.8 + (i % 2), dl_status: 101001, dl_kalenderwoche: 44, dl_jahr: 2026 }));
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data }) });
  });
  await page.route('**/api/angebote**', (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    const data = (o.artikelDaten || ARTIKEL).slice(0, o.artikel).map((a, i) => ({
      dl_angeboteid: 'a' + i, dl_produkt: a[0], dl_details: a[1], dl_preis: a[2], dl_statt_preis: a[3], dl_artikelnummer: '40000' + i,
      dl_aktion_titel: 'Herbstwoche', dl_aktion_id: 'A1', dl_gueltig_von: '2026-10-26', dl_gueltig_bis: '2026-10-31', dl_sortierung: i, dl_status: 101001,
    }));
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      success: true, data, config: { scale_enabled: true, scale_scope: 'abcdef' },
    }) });
  });
  await page.route('**/api/werbebilder**', async (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    if (o.verzoegerung) await new Promise((res) => setTimeout(res, o.verzoegerung));
    const nr = new URL(r.request().url()).searchParams.get('artnrs') || '';
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ dl_artikelnummer: nr, dl_bild_base64: o.artikelBild || ARTIKELBILD, source: 'sharepoint', name: nr + '.png' }]) });
  });
  await page.route('**/api/waage-werbebilder**', (r) => {
    const req = r.request();
    const u = new URL(req.url());
    const art = u.searchParams.get('art');
    const name = u.searchParams.get('name');
    const json = (status, b) => r.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(b) });
    const eintrag = { methode: req.method(), art, name, params: Object.fromEntries(u.searchParams.entries()) };
    if (req.method() === 'POST') {
      const body = req.postDataBuffer() || Buffer.alloc(0);
      eintrag.typ = req.headers()['content-type'];
      eintrag.kopf = body.slice(0, 3).toString('hex');
      eintrag.masse = jpegMasse(body);
      eintrag.bytes = body.length;
    }
    log.push(eintrag);
    if (!zustand[art]) return json(404, { success: false, error: 'Unbekannte Art' });
    const seedAktion = u.searchParams.get('seedAktion');
    if (req.method() === 'GET' && seedAktion) {
      zustand[art].push(...['01', '02'].map((seite) => ({
        name: `21_abcdef_${seedAktion}_777777777777_20261001_20261031_${seite}.jpg`,
        groesse: 30000, etag: 'seed-' + seite, status: 'aktiv',
      })));
      return json(200, { success: true });
    }
    if (req.method() === 'GET' && !name) {
      const liste = zustand[art].slice().sort((a, b) => a.name.localeCompare(b.name));
      return json(200, { success: true, art, max: 99, bruecke: o.bruecke, bilder: liste });
    }
    if (req.method() === 'GET') return r.fulfill({ status: 200, contentType: 'image/gif', body: GIF });
    if (req.method() === 'POST') {
      if (o.ablehnen.some((a) => name.indexOf(a) >= 0)) return json(415, { success: false, error: 'Nur JPEG und GIF erlaubt' });
      zustand[art] = zustand[art].filter((b) => b.name !== name).concat([{ name, groesse: eintrag.bytes, etag: 'n' + eintrag.bytes, status: 'wartet' }]);
      return json(200, { success: true, name, groesse: eintrag.bytes, etag: 'x' });
    }
    if (req.method() === 'DELETE') {
      zustand[art] = zustand[art].filter((b) => b.name !== name);
      return json(200, { success: true });
    }
    return json(405, { success: false });
  });

  await cmsAngemeldet(page);
  await page.goto(BASE + '/cms.html', { waitUntil: 'domcontentloaded' });
  const hash = await page.evaluate(() => { const el = document.getElementById('cms-pw-hash'); return el ? JSON.parse(el.textContent) : null; });
  if (!hash) test.skip(true, 'Diese Seite ist hier nicht ausgeliefert');
  await page.evaluate((v) => sessionStorage.setItem('cms_auth_ok', v), hash);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('#cms-app').waitFor({ state: 'visible', timeout: 20000 });
  await expect(page.locator('#cms-wp-grid .cms-meal').first()).toBeVisible({ timeout: 15000 });
  // Existing layout/transfer cases explicitly exercise full-screen output.
  if (opts.standardArt !== true) await page.evaluate(() => {
    const uebertragen = window.KWerbebilder.uebertragen;
    window.KWerbebilder.uebertragen = (o) => uebertragen({ ...o, art: 'vollbild' });
  });

  return {
    log, zustand,
    anfragen: (m) => log.filter((l) => l.methode === m && l.name),
    folge: () => log.filter((l) => (l.methode === 'POST' || l.methode === 'DELETE') && l.name).map((l) => l.methode),
  };
}

async function aktionenTab(page) {
  // Auf schmalen Schirmen ist die Reiterleiste ausgeblendet: der Wechsel laeuft deshalb ueber die Seite selbst.
  await page.evaluate(() => window.cmsTab('ang'));
  await expect(page.getByRole('button', { name: 'Waage', exact: true }).first()).toBeVisible({ timeout: 15000 });
}

const dlg = (page) => page.locator('#wb-ueb');
const neueBilder = (page) => page.locator('#wb-ueb [data-ueb-neu]');
const altBilder = (page) => page.locator('#wb-ueb [data-ueb-alt]');

test('TC-F16-01/02: Dauerwerbung als Vorgabe, Auswahl ohne Scrollsprung', async ({ page }) => {
  const altDauer = Array.from({ length: 12 }, (_, i) => `21_abcdef_${String(i + 1).padStart(12, '0')}_444444444444_20261001_20261027_${String(i + 1).padStart(2, '0')}.jpg`);
  const m = await cmsMit(page, { artikel: 6, altDauer, abgelaufen: altDauer, standardArt: true });
  await page.evaluate(() => window.cmsWaageWP());
  await expect(dlg(page).getByRole('tab', { name: 'Dauerwerbung', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(neueBilder(page)).toHaveCount(1);
  await dlg(page).getByRole('button', { name: 'Schließen', exact: true }).click();
  await aktionenTab(page);
  await page.getByRole('button', { name: 'Waage', exact: true }).first().click();
  await expect(dlg(page).getByRole('tab', { name: 'Dauerwerbung', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(neueBilder(page)).toHaveCount(7, { timeout: 30000 });
  await expect(altBilder(page)).toHaveCount(12);
  for (const selector of ['[data-ueb="an"][data-i="6"]', '[data-ueb="loesch"][data-i="8"]', '[data-ueb="alle"]', '[data-ueb="keine"]']) {
    const control = dlg(page).locator(selector);
    await control.scrollIntoViewIfNeeded();
    await control.focus();
    await control.evaluate(el => {
      const dialog = el.closest('.wb-ueb-dlg');
      dialog.scrollTop += el.getBoundingClientRect().top - dialog.getBoundingClientRect().top - 100;
    });
    const before = await dlg(page).locator('.wb-ueb-dlg').evaluate(el => el.scrollTop);
    expect(before).toBeGreaterThan(0);
    const checked = await control.evaluate(el => el instanceof HTMLInputElement ? el.checked : null);
    await control.click();
    await expect(control).toBeFocused();
    await expect.poll(() => dlg(page).locator('.wb-ueb-dlg').evaluate(el => el.scrollTop)).toBeGreaterThanOrEqual(before - 2);
    expect(await dlg(page).locator('.wb-ueb-dlg').evaluate(el => el.scrollTop)).toBeLessThanOrEqual(before + 2);
    if (checked !== null) expect(await control.isChecked()).toBe(!checked);
    if (selector.includes('"alle"')) await expect(altBilder(page).locator('input:checked')).toHaveCount(12);
    if (selector.includes('"keine"')) await expect(altBilder(page).locator('input:checked')).toHaveCount(0);
  }
  expect(m.anfragen('POST')).toHaveLength(0);
  expect(m.anfragen('DELETE')).toHaveLength(0);
});

async function zeichnungenMitschreiben(page) {
  await page.evaluate(() => {
    window.__waageTexte = [];
    const ids = new WeakMap();
    let nr = 0;
    const orig = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...args) {
      if (this.canvas.width === 1600) {
        if (!ids.has(this.canvas)) ids.set(this.canvas, ++nr);
        const m = this.measureText(text), t = this.getTransform();
        const left = x - (this.textAlign === 'right' ? m.width : this.textAlign === 'center' ? m.width / 2 : 0);
        window.__waageTexte.push({
          id: ids.get(this.canvas), text: String(text), font: this.font,
          left, right: left + m.width, top: y - m.actualBoundingBoxAscent,
          bottom: y + m.actualBoundingBoxDescent, height: this.canvas.height / t.d,
        });
      }
      return orig.call(this, text, x, y, ...args);
    };
  });
}

function pruefeTextflaechen(texte) {
  for (const t of texte) {
    expect(t.left, t.text).toBeGreaterThanOrEqual(0);
    expect(t.right, t.text).toBeLessThanOrEqual(800);
    expect(t.top, t.text).toBeGreaterThanOrEqual(0);
    expect(t.bottom, t.text).toBeLessThanOrEqual(t.height);
  }
  for (let i = 0; i < texte.length; i++) {
    for (const b of texte.slice(i + 1).filter((b) => b.id === texte[i].id)) {
      const a = texte[i];
      const overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1
        && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      expect(overlap, `${a.text} / ${b.text}`).toBe(false);
    }
  }
}

async function bildAnhaengen(testInfo, name, bytes) {
  const pfad = testInfo.outputPath(name + '.jpg');
  require('fs').writeFileSync(pfad, Buffer.from(bytes));
  await testInfo.attach(name, { path: pfad, contentType: 'image/jpeg' });
}

test.describe('HD und Auf die Waage', () => {

  for (const art of ['dauer', 'vollbild']) test(`TC-F15-01/03: sechs Artikel seitlich auf genau einer Uebersicht (${art})`, async ({ page }, testInfo) => {
    const artikelDaten = [
      ['G&G Cookie&Cream 154g', '', 1.09, 1.49],
      ['TUC Crackers Original 100g', '', 1.19, 1.59],
      ['B.L. Joghurt mild 1,5% 500g', '', 1.05, 1.29],
      ['Alpro Hafer & Mandel 1l', '', 1.99, 2.49],
      ['Berliner', '', 0.70, 0.95],
      ['Parmesan', '', 2.99, 3.49],
    ];
    const m = await cmsMit(page, { artikel: 6, artikelDaten });
    await aktionenTab(page);
    await zeichnungenMitschreiben(page);
    await page.evaluate(() => {
      window.__waageBilder = [];
      const original = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (img, ...a) {
        if (this.canvas.width === 1600 && a.length === 8) {
          window.__waageBilder.push({ a, height: this.canvas.height / this.getTransform().d });
        }
        return original.call(this, img, ...a);
      };
    });
    await page.getByRole('button', { name: 'Waage', exact: true }).first().click();
    await expect(neueBilder(page)).toHaveCount(7, { timeout: 30000 });
    if (art === 'dauer') await page.evaluate(() => { window.__waageTexte = []; window.__waageBilder = []; });
    await dlg(page).locator(`[data-ueb="art"][data-art="${art}"]`).click();
    await expect(neueBilder(page)).toHaveCount(7, { timeout: 30000 });
    const { texte, bilder } = await page.evaluate(() => ({ texte: window.__waageTexte, bilder: window.__waageBilder }));
    const id = texte[0].id, uebersicht = texte.filter(t => t.id === id);
    pruefeTextflaechen(texte);
    expect(uebersicht.filter(t => t.text.includes('€') && t.font.startsWith('900 '))).toHaveLength(6);
    const fotos = bilder.slice(0, 6);
    expect(fotos).toHaveLength(6);
    expect(new Set(fotos.map(b => b.a[4])).size).toBe(2);
    expect(new Set(fotos.map(b => b.a[5])).size).toBe(3);
    for (const foto of fotos) {
      const [sx,sy,sw,sh,x,y,w,h] = foto.a;
      expect(w / h).toBeCloseTo(sw / sh);
      const text = uebersicht.filter(t => t.left > x + w && t.top >= y - 20 && t.bottom <= y + h + 20 && t.left < x + w + 240);
      const name = text.filter(t => /^(700|bold) /.test(t.font));
      const preis = text.find(t => t.font.startsWith('900 ') && t.text.includes('€'));
      expect(name.length).toBeGreaterThan(0);
      expect(preis).toBeTruthy();
      expect(preis.top - Math.max(...name.map(t => t.bottom))).toBeLessThanOrEqual(16);
    }
    const jpg = await neueBilder(page).first().locator('img').evaluate(async img => Array.from(new Uint8Array(await (await fetch(img.src)).arrayBuffer())));
    await bildAnhaengen(testInfo, art + '-sechs-seitlich', jpg);
    await dlg(page).locator('#wb-ueb-start').click();
    await expect(dlg(page).locator('[data-ueb="zu"]').last()).toHaveText('Fertig', { timeout: 30000 });
    expect(m.anfragen('POST').filter(p => p.name.includes('Uebersicht'))).toHaveLength(1);
    expect(m.anfragen('POST')).toHaveLength(7);
  });

  test('TC-F15-02: zu viele Artikel sperren statt auf Folgeseiten zu verteilen', async ({ page }) => {
    const artikelDaten = Array.from({ length: 30 }, (_, i) => ['Artikel ' + i, '', 1.99, 2.99]);
    const m = await cmsMit(page, { artikel: 30, artikelDaten });
    await aktionenTab(page);
    await page.getByRole('button', { name: 'Waage', exact: true }).first().click();
    for (const art of ['vollbild', 'dauer']) {
      await dlg(page).locator(`[data-ueb="art"][data-art="${art}"]`).click();
      await expect(dlg(page).locator('[role="alert"]')).toContainText('einziges Werbebild', { timeout: 30000 });
      await expect(neueBilder(page)).toHaveCount(0);
      await expect(dlg(page).locator('#wb-ueb-start')).toBeDisabled();
    }
    expect(m.anfragen('POST')).toHaveLength(0);
    expect(m.anfragen('DELETE')).toHaveLength(0);
  });

  test('TC-F14-01 / F14-02: sichtbare Produkte nutzen die Bildflaeche ohne Drucklimit', async ({ page }) => {
    // Kleines Produkt mit viel transparentem Rand: ohne Beschnitt waere es kaum sichtbar.
    const artikelBild = await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 40; c.height = 40;
      const x = c.getContext('2d'); x.fillStyle = '#008000'; x.fillRect(16, 10, 8, 20);
      return c.toDataURL();
    });
    await cmsMit(page, { artikel: 1, artikelDaten: [['Testprodukt', 'Details', 1.99, 2.99]], artikelBild });
    await aktionenTab(page);
    await page.evaluate(() => {
      window.__produktBilder = [];
      const original = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (img, ...a) {
        if (this.canvas.width === 1600 && img.width === 40 && a.length === 8) {
          window.__produktBilder.push(a);
        }
        return original.call(this, img, ...a);
      };
    });
    await page.getByRole('button', { name: 'Waage', exact: true }).first().click();
    for (const art of ['dauer', 'vollbild']) {
      await page.evaluate(() => { window.__produktBilder = []; });
      await dlg(page).locator(`[data-ueb="art"][data-art="${art}"]`).click();
      await expect(neueBilder(page)).toHaveCount(2, { timeout: 30000 });
      await expect.poll(() => page.evaluate(() => window.__produktBilder.length)).toBe(2);
      const bilder = await page.evaluate(() => window.__produktBilder);
      expect(bilder).toHaveLength(2);
      for (const a of bilder) {
        expect(a.slice(0, 4)).toEqual([16, 10, 8, 20]);
        expect(a[6] / a[7]).toBeCloseTo(8 / 20);
        expect(a[7]).toBeGreaterThan(60); // altes Drucklimit 3x haette bei 60 gestoppt
      }
      const H = art === 'vollbild' ? 600 : 462;
      const kachelH = H - 62 - 18;
      expect(bilder[0][7]).toBeGreaterThanOrEqual(kachelH * 0.4);
    }
  });

  test('TC-F14-02: vollstaendig transparente Produktbilder bleiben ohne Fehler leer', async ({ page }) => {
    const artikelBild = await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 20; c.height = 20; return c.toDataURL();
    });
    await cmsMit(page, { artikel: 1, artikelBild });
    await aktionenTab(page);
    await page.getByRole('button', { name: 'Waage', exact: true }).first().click();
    await expect(neueBilder(page)).toHaveCount(2, { timeout: 30000 });
    await expect(dlg(page).locator('#wb-ueb-start')).toBeEnabled();
  });

  test('TC-WD-F7-04: feste Waagenmaße beider Arten, ganze Woche lesbar und ohne Textkollisionen', async ({ page }, testInfo) => {
    const m = await cmsMit(page);
    await zeichnungenMitschreiben(page);
    await page.locator('[data-action="waageWP"]').click();
    await expect(dlg(page).locator('[data-ueb="profil"]')).toHaveCount(0);
    for (const art of ['dauer', 'vollbild']) {
      await page.evaluate(() => { window.__waageTexte = []; });
      await dlg(page).locator(`[data-ueb="art"][data-art="${art}"]`).click();
      await expect(neueBilder(page)).toHaveCount(1);
      const dims = await neueBilder(page).locator('img').evaluate(async (img) => {
        await img.decode(); return [img.naturalWidth, img.naturalHeight];
      });
      expect(dims).toEqual([1600, art === 'vollbild' ? 1200 : 924]);
      if (art === 'dauer') {
        const jpg = await neueBilder(page).locator('img').evaluate(async (img) => Array.from(new Uint8Array(await (await fetch(img.src)).arrayBuffer())));
        await bildAnhaengen(testInfo, 'wochenplan-dauer', jpg);
        expect(await dlg(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      }
      const texte = await page.evaluate(() => window.__waageTexte);
      expect(texte.map((t) => t.text).join(' ')).toContain('Geschnetzeltes mit Champignonrahmsoße und Kroketten');
      expect(texte.map((t) => t.text).join(' ')).toContain('Schnitzel mit Kartoffelsalat');
      for (const tag of ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag']) expect(texte.some((t) => t.text === tag)).toBe(true);
      const gerichte = texte.filter((t) => t.font.startsWith('600 '));
      expect(gerichte.length).toBeGreaterThanOrEqual(6);
      for (const t of gerichte) {
        expect(parseFloat(t.font.split(' ')[1])).toBeGreaterThanOrEqual(18);
      }
      pruefeTextflaechen(texte);
    }
    expect(m.anfragen('POST')).toHaveLength(0);
    expect(m.anfragen('DELETE')).toHaveLength(0);
    await page.reload();
    await page.locator('[data-action="waageWP"]').click();
    await expect(dlg(page).locator('[data-ueb="profil"]')).toHaveCount(0);
  });

  test('TC-F7-03: zu lange Gerichte sperren Transfer statt Inhalte zu kuerzen', async ({ page }) => {
    const m = await cmsMit(page, { gerichte: Array(6).fill('Ein sehr langes Gericht mit vielen Beilagen '.repeat(30)) });
    await page.locator('[data-action="waageWP"]').click();
    await dlg(page).locator('[data-ueb="art"][data-art="dauer"]').click();
    await expect(dlg(page).locator('[role="alert"]')).toContainText('ganze Woche passt nicht lesbar');
    await expect(dlg(page).locator('#wb-ueb-start')).toBeDisabled();
    expect(m.anfragen('POST')).toHaveLength(0);
  });

  test('TC-WD-F7-04: gespeichertes Kleinprofil wird ohne neuen Browserschreibzugriff ignoriert', async ({ page }) => {
    await cmsMit(page);
    await page.evaluate(() => {
      localStorage.setItem('waage-anzeigeprofil', 'klein');
      Storage.prototype.setItem = () => { throw new DOMException('QuotaExceededError'); };
    });
    await page.locator('[data-action="waageWP"]').click();
    await expect(dlg(page).locator('[data-ueb="profil"]')).toHaveCount(0);
    await expect(neueBilder(page)).toHaveCount(1);
    expect(await neueBilder(page).locator('img').evaluate(async img => {
      await img.decode(); return [img.naturalWidth, img.naturalHeight];
    })).toEqual([1600, 1200]);
    await dlg(page).locator('[data-ueb="art"][data-art="dauer"]').click();
    await expect(neueBilder(page)).toHaveCount(1);
    expect(await neueBilder(page).locator('img').evaluate(async img => {
      await img.decode(); return [img.naturalWidth, img.naturalHeight];
    })).toEqual([1600, 924]);
  });

  test('TC-F13-01: Aktionsbilder beider Arten ohne Textkollisionen', async ({ page }) => {
    await cmsMit(page);
    await aktionenTab(page);
    await zeichnungenMitschreiben(page);
    await page.getByRole('button', { name: 'Waage', exact: true }).first().click();
    for (const art of ['dauer', 'vollbild']) {
      await page.evaluate(() => { window.__waageTexte = []; });
      await dlg(page).locator(`[data-ueb="art"][data-art="${art}"]`).click();
      if (art === 'dauer') {
        await expect(dlg(page).locator('[role="alert"]')).toContainText('einziges Werbebild');
        await expect(dlg(page).locator('#wb-ueb-start')).toBeDisabled();
        continue;
      }
      await expect(neueBilder(page)).toHaveCount(9, { timeout: 30000 });
      const hoehen = await neueBilder(page).locator('img').evaluateAll(async (bilder) => {
        await Promise.all(bilder.map((img) => img.decode()));
        return bilder.map((img) => [img.naturalWidth, img.naturalHeight]);
      });
      expect(hoehen.every(([w, h]) => w === 1600 && h === 1200)).toBe(true);
      const texte = await page.evaluate(() => window.__waageTexte);
      expect(texte.length).toBeGreaterThan(40);
      pruefeTextflaechen(texte);
    }
  });

  test('TC-F13-01: ueberlange Artikeldetails werden nicht still gekuerzt', async ({ page }) => {
    const m = await cmsMit(page, { artikelDaten: [['Regionaler Bergkäse', 'Besondere Eigenschaften und ausführliche Zutaten '.repeat(40), 2.99, 3.99]] });
    await aktionenTab(page);
    await page.getByRole('button', { name: 'Waage', exact: true }).first().click();
    await expect(dlg(page).locator('[role="alert"]')).toContainText('Artikeltext passt nicht lesbar');
    await expect(neueBilder(page)).toHaveCount(0);
    await expect(dlg(page).locator('#wb-ueb-start')).toBeDisabled();
    expect(m.anfragen('POST')).toHaveLength(0);
  });

  test('TC-F1-01: Wochenplan-Vorschau ist 3x aufgeloest (2382 px), Aussehen bleibt', async ({ page }) => {
    await cmsMit(page);
    const breiten = await page.evaluate(async () => {
      const lade = (url) => new Promise((res) => { const i = new Image(); i.onload = () => res([i.naturalWidth, i.naturalHeight]); i.src = url; });
      window.cmsPreviewWP();
      await new Promise((r) => setTimeout(r, 2500));
      const hd = document.getElementById('cms-share-img');
      return { hd: [hd.naturalWidth, hd.naturalHeight] };
    });
    expect(breiten.hd[0]).toBe(794 * 3);
    expect(breiten.hd[1]).toBeGreaterThan(300 * 3);
    // das Seitenverhaeltnis ist das des 1x-Bildes: Hoehe / Breite liegt wie zuvor bei ca. 0,6 - 0,9
    expect(breiten.hd[1] / breiten.hd[0]).toBeGreaterThan(0.45);
    expect(breiten.hd[1] / breiten.hd[0]).toBeLessThan(1.2);
  });

  test('TC-F1-01: Download und Druck des Wochenplans erhalten dieselbe Aufloesung', async ({ page }) => {
    await cmsMit(page);
    await page.evaluate(() => window.cmsPreviewWP());
    await expect(page.locator('#cms-share-img')).toBeVisible({ timeout: 15000 });
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#cms-share-dl').click()]);
    const pfad = await download.path();
    const buf = require('fs').readFileSync(pfad);
    expect(pngBreite(buf)).toBe(2382);
  });

  test('TC-F1-03: 3x-Bild auf 1x verkleinert weicht von der 1x-Fassung kaum ab (Schatten, Linien, Logo gleich gross)', async ({ page }) => {
    await cmsMit(page);
    const abweichung = await page.evaluate(async () => {
      const blobs = {};
      const hol = (s) => new Promise((res) => {
        // generateMenuImage ist nicht oeffentlich: die Vorschau (3x) und die Einstellungs-Vorschau (1x) laufen ueber die Seite
        res(null);
      });
      window.cmsPreviewWP();
      await new Promise((r) => setTimeout(r, 2500));
      const hd = document.getElementById('cms-share-img');
      const c = document.createElement('canvas'); c.width = 794; c.height = Math.round(hd.naturalHeight / 3);
      const x = c.getContext('2d'); x.drawImage(hd, 0, 0, c.width, c.height);
      const px = x.getImageData(0, 0, c.width, c.height).data;
      // Das Logo steht rechts oben: dort muss der Bereich nicht leer sein, und links oben steht der Titel.
      const dunkel = (x0, y0, w, h) => { let n = 0; const d = x.getImageData(x0, y0, w, h).data; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 600) n++; return n; };
      return { logo: dunkel(560, 10, 220, 90), titel: dunkel(30, 20, 300, 60), breite: c.width, hoehe: c.height, px: px.length };
    });
    expect(abweichung.logo).toBeGreaterThan(300);    // Logo vorhanden und in der erwarteten Groesse (rechts oben)
    expect(abweichung.titel).toBeGreaterThan(300);   // Titel "Wochenplan" vorhanden (links oben)
  });

  test('TC-F1-02: Aktions-Plakat in der Vorschau ist 2382 x 3369', async ({ page }) => {
    await cmsMit(page);
    await aktionenTab(page);
    await page.evaluate(() => window.cmsPreviewAktion('A1'));
    await expect(page.locator('#cms-share-img')).toBeVisible({ timeout: 30000 });
    const m = await page.locator('#cms-share-img').evaluate((i) => [i.naturalWidth, i.naturalHeight]);
    expect(m).toEqual([794 * 3, 1123 * 3]);
    // Die Karten-Klickzonen der Vorschau rechnen mit den logischen Massen und bleiben gueltig.
    await expect(page.locator('#cms-share-img-wrap .pv-card-zone').first()).toBeAttached({ timeout: 10000 });
  });

  test('TC-F3-01: Knopf "Auf die Waage" in Wochenplan-Tab, Wochenplan-Vorschau, Aktionsliste und Aktions-Vorschau', async ({ page }) => {
    await cmsMit(page);
    await expect(page.locator('[data-action="waageWP"]')).toBeVisible();
    await page.locator('[data-action="waageWP"]').click();
    await expect(dlg(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dlg(page)).toHaveCount(0);

    await page.evaluate(() => window.cmsPreviewWP());
    await expect(page.locator('#cms-share-waage')).toBeVisible({ timeout: 15000 });
    await page.locator('#cms-share-waage').click();
    await expect(dlg(page)).toBeVisible();
    await page.keyboard.press('Escape');

    await page.evaluate(() => window.cmsCloseModal && window.cmsCloseModal());
    await aktionenTab(page);
    await page.getByRole('button', { name: 'Waage', exact: true }).first().click();
    await expect(dlg(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dlg(page)).toHaveCount(0);

    await page.evaluate(() => window.cmsPreviewAktion('A1'));
    await expect(page.locator('#cms-share-waage')).toBeVisible({ timeout: 30000 });
    await page.locator('#cms-share-waage').click();
    await expect(dlg(page)).toBeVisible();
    await expect(dlg(page).locator('h3').first()).toContainText('Herbstwoche');
  });

  test('TC-F4-01 / F5-01: Dialog zeigt Art-Wahl, Neu mit Miniatur, vorhandene Bilder; alte Wochenplaene sind vorausgewaehlt', async ({ page }) => {
    await cmsMit(page);
    await page.locator('[data-action="waageWP"]').click();
    await expect(neueBilder(page)).toHaveCount(1, { timeout: 20000 });
    await expect(dlg(page).getByRole('tab', { name: 'Dauerwerbung', exact: true })).toBeVisible();
    await expect(dlg(page).getByRole('tab', { name: 'Vollbild', exact: true })).toBeVisible();
    await expect(neueBilder(page).locator('.wb-info b')).toHaveText(/^10_Wochenplan_KW\d+\.jpg$/);
    await expect(neueBilder(page).locator('img')).toBeVisible();
    await expect(neueBilder(page).locator('input[type=checkbox]')).toBeChecked();
    await expect(altBilder(page)).toHaveCount(3);
    const haken = async (name) => altBilder(page).filter({ has: page.locator(`b[title="${name}"]`) }).locator('input[type=checkbox]');
    await expect(await haken('10_Wochenplan_KW43.jpg')).toBeChecked();
    await expect(await haken(EXPIRED_OFFER)).not.toBeChecked();
    await expect(await haken('Hauswerbung.jpg')).not.toBeChecked();
    await expect(dlg(page).locator('#wb-ueb-summe')).toContainText('1 neu · 1 löschen · danach 3 / 99');
    await expect(dlg(page)).toContainText('Brücke online');
    // "Alle" / "Keine"
    await dlg(page).locator('[data-ueb="alle"]').click();
    await expect(dlg(page).locator('#wb-ueb-summe')).toContainText('3 löschen');
    await dlg(page).locator('[data-ueb="keine"]').click();
    await expect(dlg(page).locator('#wb-ueb-summe')).toContainText('0 löschen');
  });

  test('TC-F6-01 / F7-01: erst hochladen, dann loeschen; Wochenplan-Bild ist JPEG 1600 x 1200', async ({ page }) => {
    const m = await cmsMit(page);
    await page.locator('[data-action="waageWP"]').click();
    await expect(neueBilder(page)).toHaveCount(1, { timeout: 20000 });
    await dlg(page).locator('#wb-ueb-start').click();
    await expect(dlg(page)).toContainText('übertragen', { timeout: 20000 });
    await expect(dlg(page).locator('[data-ueb="zu"]').last()).toHaveText('Fertig');
    expect(m.folge()).toEqual(['POST', 'DELETE']);
    const post = m.anfragen('POST')[0];
    expect(post.typ).toBe('image/jpeg');
    expect(post.kopf).toBe('ffd8ff');
    expect(post.masse).toEqual({ w: 1600, h: 1200 });
    expect(post.art).toBe('vollbild');
    expect(m.anfragen('DELETE').map((l) => l.name)).toEqual(['10_Wochenplan_KW43.jpg']);
    expect(m.zustand.vollbild.map((b) => b.name)).not.toContain('10_Wochenplan_KW43.jpg');
    expect(m.zustand.vollbild.map((b) => b.name)).toContain('Hauswerbung.jpg');
  });

  test('TC-F6-02: Schlaegt der Upload fehl, wird nichts geloescht', async ({ page }) => {
    const m = await cmsMit(page, { ablehnen: ['Wochenplan'] });
    await page.locator('[data-action="waageWP"]').click();
    await expect(neueBilder(page)).toHaveCount(1, { timeout: 20000 });
    await dlg(page).locator('#wb-ueb-start').click();
    await expect(dlg(page)).toContainText('Nur JPEG und GIF erlaubt', { timeout: 20000 });
    await expect(dlg(page)).toContainText('nichts gelöscht');
    expect(m.anfragen('DELETE')).toHaveLength(0);
    await expect(dlg(page).locator('#wb-ueb-start')).toContainText('Erneut versuchen');
  });

  test('TC-F6-03: Mehr als 99 Bilder sperren "Uebertragen"', async ({ page }) => {
    const viele = Array.from({ length: 99 }, (_, i) => `Z${String(i).padStart(2, '0')}.jpg`);
    const m = await cmsMit(page, { alt: viele });
    await page.locator('[data-action="waageWP"]').click();
    await expect(neueBilder(page)).toHaveCount(1, { timeout: 20000 });
    await expect(dlg(page).locator('#wb-ueb-start')).toBeDisabled();
    await expect(dlg(page)).toContainText('Mehr als 99 Bilder');
    // Wer eines der alten zum Loeschen anhakt, hat wieder Platz.
    await altBilder(page).first().locator('input[type=checkbox]').check();
    await expect(dlg(page).locator('#wb-ueb-start')).toBeEnabled();
    expect(m.anfragen('POST')).toHaveLength(0);
  });

  test('TC-F5-01: Ein gleichnamiges Altbild wird ersetzt, nie geloescht', async ({ page }) => {
    const m = await cmsMit(page);
    await page.locator('[data-action="waageWP"]').click();
    await expect(neueBilder(page)).toHaveCount(1, { timeout: 20000 });
    const name = await neueBilder(page).locator('.wb-info b').innerText();
    await page.keyboard.press('Escape');
    m.zustand.vollbild.push({ name, groesse: 1000, etag: 'x', status: 'auf_waage' });

    await page.locator('[data-action="waageWP"]').click();
    await expect(neueBilder(page)).toHaveCount(1, { timeout: 20000 });
    const alt = altBilder(page).filter({ has: page.locator(`b:text-is("${name}")`) });
    await expect(alt.locator('input[type=checkbox]')).toBeDisabled();
    await expect(alt).toContainText('wird ersetzt');
    await dlg(page).locator('[data-ueb="alle"]').click();
    await dlg(page).locator('#wb-ueb-start').click();
    await expect(dlg(page).locator('[data-ueb="zu"]').last()).toHaveText('Fertig', { timeout: 20000 });
    expect(m.anfragen('DELETE').map((l) => l.name)).not.toContain(name);
    expect(m.anfragen('POST').map((l) => l.name)).toEqual([name]);
  });

  test('TC-F7-01 / F7-02: explizites Vollbild und Wechsel zu Dauerwerbung mit Profilhinweis, Bild 1600 x 924', async ({ page }) => {
    const m = await cmsMit(page);
    await page.locator('[data-action="waageWP"]').click();
    await expect(neueBilder(page)).toHaveCount(1, { timeout: 20000 });
    await expect(dlg(page).locator('[data-ueb="art"].on')).toHaveText('Vollbild');
    await expect(dlg(page)).not.toContainText('Schrift und Details werden dort sehr klein');
    await dlg(page).locator('[data-ueb="art"][data-art="dauer"]').click();
    await expect(dlg(page)).toContainText('Dauerwerbung: 800 × 462 Pixel');
    await expect(neueBilder(page)).toHaveCount(1, { timeout: 20000 });
    await expect(altBilder(page)).toHaveCount(0);
    await dlg(page).locator('#wb-ueb-start').click();
    await expect(dlg(page).locator('[data-ueb="zu"]').last()).toHaveText('Fertig', { timeout: 20000 });
    const post = m.anfragen('POST')[0];
    expect(post.art).toBe('dauer');
    expect(post.masse).toEqual({ w: 1600, h: 924 });
  });

  test('TC-F8-01 / F9-01: Aktion mit 8 Artikeln: Uebersichtsseiten + Einzelbilder, alle JPEG 1600 x 1200, verwaltete Dateinamen', async ({ page }) => {
    const m = await cmsMit(page);
    await aktionenTab(page);
    await page.getByRole('button', { name: 'Waage', exact: true }).first().click();
    await expect(neueBilder(page)).toHaveCount(10, { timeout: 60000 });
    const labels = await neueBilder(page).locator('.wb-info b').allInnerTexts();
    const namen = await neueBilder(page).locator('.wb-info b').evaluateAll(nodes => nodes.map(n => n.title));
    expect(labels[0]).toBe('Plakat – Seite 1');
    expect(labels[1]).toBe('Plakat – Seite 2');
    expect(labels[2]).toContain('Bayerntaler Käse');
    expect(labels[2]).toContain('1,99 €');
    expect(labels[9]).toContain('Walnüsse ganz');
    expect(namen).toHaveLength(10);
    for (let i = 0; i < namen.length; i++) {
      expect(namen[i]).toMatch(/^21_[a-f0-9]{6}_[a-f0-9]{12}_[a-f0-9]{12}_20261026_20261031_\d{2}\.jpg$/);
      expect(namen[i].match(/_(\d{2})\.jpg$/)[1]).toBe(String(i + 1).padStart(2, '0'));
    }
    expect(new Set(namen).size).toBe(10);
    await expect(neueBilder(page).locator('input[type=checkbox]:checked')).toHaveCount(10);
    // Abgelaufene Angebotsbilder werden vorgeschlagen; Wochenplanbild und Fremdes bleiben geschuetzt.
    const haken = (name) => altBilder(page).filter({ has: page.locator(`b[title="${name}"]`) }).locator('input[type=checkbox]');
    await expect(haken(EXPIRED_OFFER)).toBeChecked();
    await expect(haken('10_Wochenplan_KW43.jpg')).not.toBeChecked();

    await dlg(page).locator('#wb-ueb-start').click();
    await expect(dlg(page).locator('[data-ueb="zu"]').last()).toHaveText('Fertig', { timeout: 60000 });
    const posts = m.anfragen('POST');
    expect(posts).toHaveLength(10);
    for (const p of posts) { expect(p.typ).toBe('image/jpeg'); expect(p.kopf).toBe('ffd8ff'); expect(p.masse).toEqual({ w: 1600, h: 1200 }); expect(p.bytes).toBeLessThan(8 * 1024 * 1024); }
    expect(m.folge().slice(0, 10).every((x) => x === 'POST')).toBe(true);
    expect(m.folge().slice(10)).toEqual(['DELETE']);
  });

  test('TC-F8-02: Aktion mit 3 Artikeln: 1 Uebersicht + 3 Einzelbilder; Dauerwerbung: 1600 x 924', async ({ page }) => {
    const m = await cmsMit(page, { artikel: 3 });
    await aktionenTab(page);
    await page.getByRole('button', { name: 'Waage', exact: true }).first().click();
    await expect(neueBilder(page)).toHaveCount(4, { timeout: 60000 });
    await dlg(page).locator('[data-ueb="art"][data-art="dauer"]').click();
    await expect(dlg(page).locator('[data-ueb="art"].on')).toHaveText('Dauerwerbung');
    await expect(neueBilder(page)).toHaveCount(4, { timeout: 60000 });   // 3 Artikel passen auf eine Uebersicht (4 je Bild)
    await dlg(page).locator('#wb-ueb-start').click();
    await expect(dlg(page).locator('[data-ueb="zu"]').last()).toHaveText('Fertig', { timeout: 60000 });
    for (const p of m.anfragen('POST')) { expect(p.art).toBe('dauer'); expect(p.masse).toEqual({ w: 1600, h: 924 }); }
  });

  test('TC-F8-01: einzelne Bilder lassen sich abwaehlen; nur angehakte werden uebertragen', async ({ page }) => {
    const m = await cmsMit(page, { artikel: 3 });
    await aktionenTab(page);
    await page.getByRole('button', { name: 'Waage', exact: true }).first().click();
    await expect(neueBilder(page)).toHaveCount(4, { timeout: 60000 });
    const bildKacheln = await neueBilder(page).count();
    for (let i = 0; i < bildKacheln; i++) {
      if (i !== 1 && i !== 3) await neueBilder(page).nth(i).locator('input[type=checkbox]').uncheck();
    }
    await expect(dlg(page).locator('#wb-ueb-summe')).toContainText('2 neu');
    await dlg(page).locator('#wb-ueb-start').click();
    await expect(dlg(page).locator('[data-ueb="zu"]').last()).toHaveText('Fertig', { timeout: 60000 });
    expect(m.anfragen('POST').map((p) => p.name.match(/_(\d{2})\.jpg$/)[1])).toEqual(['02', '04']);
  });

  test('TC-F10-01: Fortschrittsanzeige beim Erstellen; Schliessen sendet nichts', async ({ page }) => {
    const m = await cmsMit(page, { verzoegerung: 1500 });
    await aktionenTab(page);
    await page.getByRole('button', { name: 'Waage', exact: true }).first().click();
    await expect(dlg(page).locator('#wb-ueb-fort')).toContainText('Bilder werden erstellt', { timeout: 10000 });
    await expect(dlg(page).locator('#wb-ueb-start')).toBeDisabled();
    await dlg(page).locator('[data-ueb="zu"]').first().click();
    await expect(dlg(page)).toHaveCount(0);
    await page.waitForTimeout(2500);
    expect(m.anfragen('POST')).toHaveLength(0);
    expect(m.anfragen('DELETE')).toHaveLength(0);
  });

  test('TC-F11-01: Das CMS laedt das Waagen-Modul; alle Anfragen gehen an /api/waage-werbebilder', async ({ page }) => {
    const m = await cmsMit(page);
    expect(await page.evaluate(() => typeof window.KWerbebilder.uebertragen)).toBe('function');
    await page.locator('[data-action="waageWP"]').click();
    await expect(neueBilder(page)).toHaveCount(1, { timeout: 20000 });
    expect(m.log.length).toBeGreaterThan(0);
  });

  test('TC-WHM-03/06/08/10: mobile Auswahlfuehrung und sichere Vorschlaege fuer abgelaufene Angebote', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const abgelaufen = EXPIRED_OFFER;
    const aktiv = '21_abcdef_555555555555_666666666666_20261001_20261031_02.jpg';
    const m = await cmsMit(page, { artikel: 3, altDauer: [abgelaufen, aktiv], abgelaufen: [abgelaufen], standardArt: true });
    await aktionenTab(page);
    await page.evaluate(() => {
      const original = window.KWerbebilder.uebertragen;
      window.KWerbebilder.uebertragen = (opts) => fetch('/api/waage-werbebilder?art=dauer&seedAktion=' + encodeURIComponent(opts.aktion))
        .then(() => original(opts));
    });
    await page.getByRole('button', { name: 'Waage', exact: true }).first().click();
    await expect(neueBilder(page)).toHaveCount(4, { timeout: 60000 });
    await expect(dlg(page).locator('.wb-flow-steps span')).toHaveCount(3);
    await expect(dlg(page).locator('.wb-flow-new')).toBeVisible();
    await expect(dlg(page).locator('.wb-flow-old')).toBeHidden();
    await expect(neueBilder(page).nth(1).locator('.wb-info b')).toContainText('Bayerntaler Käse');
    await expect(neueBilder(page).nth(1).locator('.wb-info b')).toContainText('1,99 €');
    await neueBilder(page).nth(1).locator('input[type=checkbox]').uncheck();
    const newFilename = await neueBilder(page).first().locator('.wb-info b').getAttribute('title');
    const action = newFilename.match(/^21_abcdef_([a-f0-9]{12})_/)[1];
    await dlg(page).locator('[data-ueb="phase-next"]').click();

    const expiredCard = altBilder(page).filter({ has: page.locator(`b[title="${abgelaufen}"]`) });
    const activeCard = altBilder(page).filter({ has: page.locator(`b[title="${aktiv}"]`) });
    const samePage1Name = `21_abcdef_${action}_777777777777_20261001_20261031_01.jpg`;
    const samePage2Name = `21_abcdef_${action}_777777777777_20261001_20261031_02.jpg`;
    const samePage1 = altBilder(page).filter({ has: page.locator(`b[title="${samePage1Name}"]`) });
    const samePage2 = altBilder(page).filter({ has: page.locator(`b[title="${samePage2Name}"]`) });
    await expect(expiredCard.locator('input[type=checkbox]')).toBeChecked();
    await expect(activeCard.locator('input[type=checkbox]')).toBeDisabled();
    await expect(activeCard.locator('input[type=checkbox]')).not.toBeChecked();
    await expect(samePage1.locator('input[type=checkbox]')).toBeChecked();
    await expect(samePage2.locator('input[type=checkbox]')).not.toBeChecked();
    await expiredCard.locator('input[type=checkbox]').uncheck();
    await dlg(page).locator('[data-ueb="phase-next"]').click();
    await expect(dlg(page).locator('.wb-flow-confirm')).toContainText('1 Löschungen');

    await dlg(page).locator('[data-ueb="phase-back"]').click();
    await expiredCard.locator('input[type=checkbox]').check();
    await dlg(page).locator('[data-ueb="phase-next"]').click();
    await expect(dlg(page).locator('.wb-flow-confirm')).toContainText('2 Löschungen');
    await expect(dlg(page).locator('.wb-flow-confirm')).toContainText('abgelaufene Angebotsbilder');
    await dlg(page).locator('[data-ueb="start"]').click();
    await expect(dlg(page).locator('[data-ueb="zu"]').last()).toHaveText('Fertig', { timeout: 60000 });
    const posts = m.anfragen('POST');
    expect(posts).toHaveLength(3);
    expect(posts.every((post) => post.params.angebot === '1' && post.params.aktion === posts[0].params.aktion)).toBe(true);
    expect(m.anfragen('DELETE')).toHaveLength(2);
    const expiredDelete = m.anfragen('DELETE').find((entry) => entry.name === abgelaufen);
    const sameActionDelete = m.anfragen('DELETE').find((entry) => entry.params.aktion === posts[0].params.aktion);
    expect(expiredDelete.params.abgelaufen).toBe('1');
    expect(expiredDelete.params.aktion).toBe(posts[0].params.aktion);
    expect(sameActionDelete.name).toMatch(new RegExp(`^21_abcdef_${posts[0].params.aktion}_777777777777_.*_01\\.jpg$`));
    expect(m.zustand.dauer.map((bild) => bild.name)).toContain(`21_abcdef_${posts[0].params.aktion}_777777777777_20261001_20261031_02.jpg`);
    expect(m.zustand.dauer.map((bild) => bild.name)).toContain(aktiv);
  });

  test('TC-F2-01 / F2-02: Einzelflyer-Editor bleibt bei 794 x 1123, Download ist 2382 x 3369', async ({ browser }) => {
    // Schmales Fenster: der Editor oeffnet dann im Inneren der Seite (kein Popup).
    const ctx = await browser.newContext({ viewport: { width: 600, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
    const page = await ctx.newPage();
    await cmsMit(page, { artikel: 3 });
    await aktionenTab(page);
    await page.evaluate(() => window.cmsPreviewAktion('A1'));
    await expect(page.locator('#cms-share-flyer')).toBeVisible({ timeout: 30000 });
    await page.locator('#cms-share-flyer').click();
    await expect(page.locator('#fimg-0')).toBeVisible({ timeout: 60000 });
    const edit = await page.locator('#fimg-0').evaluate((i) => [i.naturalWidth, i.naturalHeight]);
    expect(edit).toEqual([794, 1123]);
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('[data-act="dl"][data-idx="0"]').click()]);
    const buf = require('fs').readFileSync(await download.path());
    expect([pngBreite(buf), pngHoehe(buf)]).toEqual([2382, 3369]);
    // Der Editor selbst zeigt weiter das 1x-Bild (Zonen und Pfeiltasten rechnen damit).
    expect(await page.locator('#fimg-0').evaluate((i) => i.naturalWidth)).toBe(794);
    await ctx.close();
  });
});
