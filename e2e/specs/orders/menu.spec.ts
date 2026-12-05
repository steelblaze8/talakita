/**
 * The order screen's menu (specs/v4 F2-05, F2-06, F2-10): the All tab, icons
 * and "from" prices, and search. Seeded with the owner's real menus.
 */
import { REAL_MENU } from '../../data/businesses.ts';
import { expect, test } from '../../fixtures/index.ts';

test.describe('menu on the order screen', () => {
  test('[F2-05] an All tab comes first and shows everything; then the business’s categories', { tag: '@regression' }, async ({ seedApp, orderPage: order }) => {
    await seedApp({ products: REAL_MENU, business: 'grumpys' });
    await expect(order.categoryTabs).toHaveText(['All', 'Breakfast', 'Classic Coffee', 'Coffee Pro', 'Milk Tea', 'Non Coffee', 'Others']);
    await expect(order.categoryTab('All')).toHaveAttribute('aria-selected', 'true');
    await expect(order.productTiles).toHaveCount(37);

    await order.chooseCategory('Milk Tea');
    await expect(order.productTiles).toHaveCount(5);
    await expect(order.productTile('Beef Tapa')).toHaveCount(0);
    await order.chooseCategory('All');
    await expect(order.productTile('Beef Tapa')).toBeVisible();

    await order.business.switchTo('Food Stall');
    await expect(order.categoryTabs).toHaveText(['All', 'Drinks', 'Food']);
    await expect(order.categoryTab('All')).toHaveAttribute('aria-selected', 'true');
  });

  test('[F2-06][F2-07] tiles show the icon, the name and the price here; "from" for products with options', { tag: '@regression' }, async ({ seedApp, orderPage: order }) => {
    await seedApp({ products: REAL_MENU, business: 'grumpys' });
    await expect(order.productTile('Beef Tapa')).toHaveAccessibleName('Beef Tapa, ₱109.00');
    await expect(order.productTile('Beef Tapa')).toContainText('🥩');
    await expect(order.productTile('Spanish Latte')).toHaveAccessibleName('Spanish Latte, from ₱69.00');
    await expect(order.productTile('Spanish Latte')).toContainText('☕');
    await expect(order.productTile('Dark Choco (Milk Tea)')).toHaveAccessibleName('Dark Choco (Milk Tea), from ₱69.00');
    await expect(order.productTile('Dark Choco (Classic Coffee)')).toBeVisible();
  });

  test('[F2-10] search finds a product by name, ignoring accents, on the current business only', { tag: '@regression' }, async ({ seedApp, orderPage: order }) => {
    await seedApp({ products: REAL_MENU, business: 'stall' });
    await order.search('pina');
    await expect(order.productTiles).toHaveCount(1);
    await expect(order.productTile('Piña Colada')).toBeVisible();
    await order.tapProduct('Piña Colada');
    await expect(order.cart.checkoutButton).toContainText('1 item · ₱130.00');

    await order.search('');
    await expect(order.productTiles).toHaveCount(5);

    await order.search('tapa'); // a Grumpy's item: not on the stall's menu
    await expect(order.productTiles).toHaveCount(0);
    await expect(order.noSearchResults).toBeVisible();
  });
});
