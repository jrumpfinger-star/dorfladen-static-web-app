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
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    let body = { success: true };
    if (path === '/api/shop-articles') {
      body = { success: true, categories: ['Backwaren', 'Molkerei', 'Getränke', 'Vorrat', 'Eier'], articles, bestsellers: articles };
    } else if (path === '/api/hours') {
      body = { success: true, data: [] };
    } else if (path === '/api/cms-config') {
      body = { success: true, data: { feature_flags: { orders: true } } };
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
  test('zeigt ein responsives Raster, mobile Navigation und Desktop-Warenkorb', async ({ page }) => {
    await openShop(page);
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
        contentMargin: parseFloat(getComputedStyle(document.querySelector('#shop-content')).marginRight),
      };
    });

    expect(layout.documentWidth).toBeLessThanOrEqual(layout.width);
    if (layout.width <= 400) {
      expect(layout.columns).toBe(2);
      expect(layout.navDisplay).not.toBe('none');
      expect(layout.firstFourBottom).toBeLessThanOrEqual(layout.navTop);
    } else if (layout.width >= 1000) {
      expect(layout.columns).toBe(4);
      expect(layout.contentMargin).toBeGreaterThanOrEqual(319);
      expect(layout.cartAside).toBe('none');
    } else {
      expect(layout.columns).toBe(3);
    }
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

  test('mobiler Kategorienfilter und Raster-/Listenumschaltung bleiben erreichbar', async ({ page }) => {
    test.skip(page.viewportSize().width > 600, 'Nur für die mobile Navigation');
    await openShop(page);
    await page.locator('#shop-filter-btn').click();
    await expect(page.locator('#shop-cats')).toBeVisible();
    await page.locator('#shop-cats .shop-quickcat[data-cat="Molkerei"]').click();
    await expect(page.locator('#shop-cats')).toBeHidden();
    await expect(page.locator('.shop-card')).toHaveCount(2);
    await page.locator('[data-shop-view="list"]').click();
    await expect(page.locator('.shop-list-item')).toHaveCount(2);
    await expect(page.locator('.shop-list-item[data-artnr="S-02"] .shop-grundpreis')).toContainText('28,00');
  });

  test('zeigt den Grundpreis je kg bei Gramm-Packungen, gewogener Ware und Angeboten auf allen Shop-Flächen', async ({ page }) => {
    await openShop(page);

    const packageCard = page.locator('.shop-card[data-artnr="S-01"]');
    await expect(packageCard.locator('.shop-grundpreis')).toContainText('8,20');
    await packageCard.locator('[data-product-info="S-01"]').click();
    await expect(page.locator('#img-popup-price')).toContainText('8,20');
    await page.locator('.img-popup-close').click();

    const offerCard = page.locator('.shop-card[data-artnr="S-05"]');
    await expect(offerCard.locator('.shop-grundpreis')).toContainText('14,00');
    await packageCard.locator('[data-add="S-01"]').click();
    const cartButton = page.viewportSize().width <= 600 ? '#shop-cart-bar' : '#shop-cart-btn';
    await page.locator(cartButton).click();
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
