const { test, expect } = require('@playwright/test');

const BASE = process.env.TEST_URL || 'http://127.0.0.1:8099';
const articles = [
  { artikelnummer: 'S-01', bezeichnung: 'Bauernbrot', warengruppe: 'Backwaren', vk: 4.1, menge: '500 g', einheit: 'Stück', popularity: 95 },
  { artikelnummer: 'S-02', bezeichnung: 'Bergkäse am Stück', warengruppe: 'Molkerei', vk: 2.8, vk_base: 28, menge: '100 g', einheit: 'kg', gewichtsware: true, popularity: 90 },
  { artikelnummer: 'S-03', bezeichnung: 'Vollmilch', warengruppe: 'Molkerei', vk: 1.4, menge: '1 l', einheit: 'Stück', popularity: 85 },
  { artikelnummer: 'S-04', bezeichnung: 'Apfelsaft naturtrüb', warengruppe: 'Getränke', vk: 2.5, menge: '1 l', einheit: 'Stück', popularity: 80 },
  { artikelnummer: 'S-05', bezeichnung: 'Hausgemachte Marmelade', warengruppe: 'Vorrat', vk: 3.9, angebot: true, angebot_preis: 3.5, menge: '250 g', einheit: 'Stück', popularity: 75 },
  { artikelnummer: 'S-06', bezeichnung: 'Bio-Eier, 6 Stück', warengruppe: 'Eier', vk: 2.7, menge: '6 Stück', einheit: 'Packung', popularity: 70 },
];

async function openShop(page) {
  await page.addInitScript(() => {
    localStorage.setItem('dl_shop_token', 'fixture.' + btoa(JSON.stringify({ exp: 4102444800 })) + '.fixture');
    localStorage.setItem('dl_shop_user', JSON.stringify({ vorname: 'Anna', nachname: 'Beispiel' }));
  });
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    let body = { success: true };
    if (path === '/api/shop-articles') {
      body = { success: true, categories: ['Backwaren', 'Molkerei', 'Getränke', 'Vorrat', 'Eier'], articles, bestsellers: articles };
    } else if (path === '/api/hours') {
      body = { success: true, data: [] };
    } else if (path === '/api/cms-config') {
      body = { success: true, data: { feature_flags: { orders: true } } };
    } else if (path === '/api/shop-account') {
      body = { success: true, account: { einkaufsberechtigt: true } };
    } else if (path === '/api/werbebilder') {
      body = { success: true, images: {} };
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.route('https://unpkg.com/lucide@latest/dist/umd/lucide.min.js', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: 'window.lucide={createIcons:function(){}};' }));
  await page.goto(`${BASE}/shop.html`);
  await page.locator('.shop-card').first().waitFor();
  await expect(page.locator('#shop-search')).toBeVisible();
}

test.describe('Shop – kompakter Mockup-Transfer', () => {
  test('zeigt ein responsives Raster, mobile Navigation und Desktop-Warenkorb', async ({ page },testInfo) => {
    await openShop(page);
    await expect(page.locator('#shop-slot-dd-label')).toHaveText(/\d{2}\.\d{2}\.\s*·\s*\d{2}:\d{2}$/);
    const layout = await page.evaluate(() => {
      const grid = document.querySelector('.shop-grid');
      const cards = Array.from(document.querySelectorAll('.shop-card')).slice(0, 4);
      const nav = document.querySelector('.shop-bottom-nav');
      const navRect = nav.getBoundingClientRect();
      return {
        width: window.innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length,
        firstFourBottom: cards.length === 4 ? cards[3].getBoundingClientRect().bottom : null,
        navTop: navRect.top,
        navDisplay: getComputedStyle(nav).display,
        cartAside: getComputedStyle(document.querySelector('.shop-cart-panel')).transform,
        contentRight: window.innerWidth-document.querySelector('#shop-content').getBoundingClientRect().right,
        cartWidth: document.querySelector('.shop-cart-panel').getBoundingClientRect().width,
        splitterWidth: document.querySelector('#shop-cart-splitter').getBoundingClientRect().width,
        headerHeight: document.querySelector('.shop-header').getBoundingClientRect().height,
        photoHeight: cards[0].querySelector('.shop-card-photo').getBoundingClientRect().height,
        favoritRechtsOben: (() => {
          const fav = cards[0].querySelector('.shop-fav-btn').getBoundingClientRect(), box = cards[0].getBoundingClientRect(), name = cards[0].querySelector('.shop-card-name').getBoundingClientRect();
          return box.right - fav.right <= 12 && fav.top - box.top <= 12 && fav.left >= name.left;
        })(),
        photoBesideText: cards[0].querySelector('.shop-card-photo').getBoundingClientRect().right <= cards[0].querySelector('.shop-card-name').getBoundingClientRect().left,
        cardFont: getComputedStyle(cards[0].querySelector('.shop-card-name')).fontSize,
        usableNameWidth: (() => {
          const name = cards[0].querySelector('.shop-card-name');
          return name.getBoundingClientRect().width - parseFloat(getComputedStyle(name).paddingRight);
        })(),
        headerActions: ['#shop-user-btn', '#shop-history-btn', '#shop-favorites-btn'].map((selector) => {
          const rect = document.querySelector(selector).getBoundingClientRect();
          return { left: rect.left, right: rect.right };
        }),
      };
    });

    expect(layout.documentWidth).toBeLessThanOrEqual(layout.width);
    if (layout.width >= 1000) expect(layout.headerHeight).toBeGreaterThanOrEqual(140);else expect(layout.headerHeight).toBe(140);
    expect(layout.photoHeight).toBe(layout.width >= 640 ? 78 : 56);
    if (layout.width >= 640) expect(layout.photoBesideText).toBe(true);
    if (layout.width >= 640) expect(layout.favoritRechtsOben).toBe(true);
    if (layout.width >= 640) expect(layout.usableNameWidth, 'Textbreite neben Bild und Favorit').toBeGreaterThanOrEqual(100);
    expect(layout.cardFont).toBe('16px');
    if (layout.width <= 400) {
      expect(layout.columns).toBe(2);
      expect(layout.navDisplay).not.toBe('none');
      expect(layout.firstFourBottom).toBeLessThanOrEqual(layout.navTop);
    } else if (layout.width >= 1000) {
      expect(layout.columns).toBe(3);
      expect(layout.contentRight).toBe(layout.cartWidth + layout.splitterWidth);
      expect(layout.cartAside).toBe('none');
      expect(layout.headerActions[0].right).toBeLessThanOrEqual(layout.headerActions[1].left);
      expect(layout.headerActions[1].right).toBeLessThanOrEqual(layout.headerActions[2].left);
      for (const selector of ['#shop-history-btn', '#shop-favorites-btn']) {
        expect(await page.locator(selector).evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      }
    } else {
      expect(layout.columns).toBe(2);
    }
    for(const theme of ['light','dark']){
      await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
      const card=await page.locator('.shop-card').first().evaluate(el=>{
        const style=getComputedStyle(el);
        const luminance=color=>color.match(/\d+/g).slice(0,3).map(Number).map(value=>{
          const channel=value/255;return channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4;
        }).reduce((sum,channel,index)=>sum+channel*[.2126,.7152,.0722][index],0);
        const border=luminance(style.borderTopColor),background=luminance(style.backgroundColor);
        return {width:style.borderTopWidth,style:style.borderTopStyle,contrast:(Math.max(border,background)+.05)/(Math.min(border,background)+.05)};
      });
      expect(card.width).toBe('1px');
      expect(card.style).toBe('solid');
      expect(card.contrast,'dezenter, vom Kartenhintergrund unterscheidbarer Rahmen').toBeGreaterThanOrEqual(1.5);
      await page.screenshot({path:testInfo.outputPath(`shop-rahmen-${theme}.png`)});
    }
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.shop-bottom-nav')).toBeHidden();
    expect(await page.locator('#shop-content').evaluate((el) => getComputedStyle(el).position)).toBe('static');
    expect(await page.locator('body').evaluate((el) => getComputedStyle(el).overflow)).toBe('visible');
  });

  test('Stückmenge wird mit Plus ergänzt und danach direkt auf der Kachel geändert', async ({ page }) => {
    await openShop(page);
    const card = page.locator('.shop-card[data-artnr="S-01"]');
    await card.locator('[data-add="S-01"]').click();
    await expect(card.locator('[data-card-qty="S-01"]')).toHaveValue('1');
    await card.locator('[data-card-qty-inc="S-01"]').click();
    await expect(card.locator('[data-card-qty="S-01"]')).toHaveValue('2');
    await expect(page.locator('#shop-cart-bar-count')).toHaveText('1');
  });

  test('Kategorienfilter und Raster-/Listenumschaltung entsprechen dem Mockup', async ({ page }) => {
    await openShop(page);
    await page.locator('#shop-filter-btn').click();
    await expect(page.locator('#shop-cats')).toBeVisible();
    await page.locator('#shop-cats-desktop [data-cat="Molkerei"]').click();
    await expect(page.locator('#shop-cats')).toBeHidden();
    await expect(page.locator('.shop-card')).toHaveCount(2);
    await page.getByRole('button', { name: 'Listenansicht', exact: true }).click();
    await expect(page.locator('.shop-list-item')).toHaveCount(2);
    await expect(page.locator('.shop-list-item[data-artnr="S-02"] .shop-grundpreis')).toContainText('28,00');
  });

  test('Mengen-Stepper bleibt in der Listenansicht kompakt und rechtsbündig', async ({ page }) => {
    await openShop(page);
    await page.getByRole('button', { name: 'Listenansicht', exact: true }).click();
    const item = page.locator('.shop-list-item[data-artnr="S-03"]');
    await item.locator('[data-add="S-03"]').click();
    const geometry = await item.evaluate((el) => {
      const itemRect = el.getBoundingClientRect();
      const stepper = el.querySelector('.shop-card-stepper').getBoundingClientRect();
      return { itemRight: itemRect.right, stepperRight: stepper.right, stepperWidth: stepper.width, stepperHeight: stepper.height };
    });
    expect(geometry.stepperWidth).toBeLessThanOrEqual(140);
    expect(geometry.stepperHeight).toBeGreaterThanOrEqual(32);
    expect(geometry.itemRight - geometry.stepperRight).toBeLessThanOrEqual(12);
  });

  test('zeigt den Grundpreis je kg bei Gramm-Packungen, gewogener Ware und Angeboten auf allen Shop-Flächen', async ({ page }) => {
    await openShop(page);

    const packageCard = page.locator('.shop-card[data-artnr="S-01"]');
    await expect(packageCard.locator('.shop-grundpreis')).toContainText('8,20');
    await packageCard.locator('.shop-card-name').click();
    await expect(page.locator('#img-popup-price')).toContainText('8,20');
    await page.locator('.img-popup-close').click();

    const offerCard = page.locator('.shop-card[data-artnr="S-05"]');
    await expect(offerCard.locator('.shop-grundpreis')).toContainText('14,00');
    await packageCard.locator('[data-add="S-01"]').click();
    if (page.viewportSize().width < 1000) await page.locator('#shop-cart-bar').click();
    await expect(page.locator('.shop-cart-item-unitprice')).toContainText('8,20');
  });

  test('Gewichtsware wird erst nach gültiger Grammwahl in den Warenkorb gelegt', async ({ page }) => {
    await openShop(page);
    await page.locator('.shop-card[data-artnr="S-02"] [data-weight-select]').click();
    await expect(page.locator('#shop-weight-overlay')).toBeVisible();
    await page.locator('#shop-weight-grams').fill('75');
    await page.locator('#shop-weight-confirm').click();
    await expect(page.locator('#shop-weight-overlay')).toBeVisible();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('dl_shop_cart') || '[]'))).toHaveLength(0);
    await page.locator('#shop-weight-grams').fill('700');
    await page.locator('#shop-weight-confirm').click();
    await expect(page.locator('.shop-card[data-artnr="S-02"] [data-card-weight="S-02"]')).toHaveValue('700');
    const storedCart = await page.evaluate(() => JSON.parse(localStorage.getItem('dl_shop_cart')));
    expect(storedCart.find((item) => item.artikelnummer === 'S-02').menge).toBe(0.7);
  });
});
