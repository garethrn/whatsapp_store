'use strict';

const { getDb } = require('../database/db');
const { getProductById } = require('./products');

/**
 * Retrieve the cart for a given phone number.
 * Returns an array of cart items with product details.
 * @param {string} phone
 * @returns {Array}
 */
function getCart(phone) {
  return getDb()
    .prepare(
      `SELECT c.id, c.quantity, p.id as product_id, p.sku, p.name,
              p.price, p.stock, (c.quantity * p.price) as line_total
       FROM carts c
       JOIN products p ON p.id = c.product_id
       WHERE c.phone = ?
       ORDER BY c.added_at`
    )
    .all(phone);
}

/**
 * Add a product to the cart.  If it already exists, increment quantity.
 * Throws if quantity exceeds available stock.
 * @param {string} phone
 * @param {number} productId
 * @param {number} qty
 */
function addToCart(phone, productId, qty = 1) {
  const db = getDb();
  const product = getProductById(productId);
  if (!product) throw new Error('Product not found');
  if (!product.active) throw new Error('Product is not available');

  // Check combined quantity vs stock
  const existing = db
    .prepare('SELECT quantity FROM carts WHERE phone = ? AND product_id = ?')
    .get(phone, productId);
  const currentQty = existing ? existing.quantity : 0;

  if (currentQty + qty > product.stock) {
    throw new Error(
      `Only ${product.stock} unit(s) available for "${product.name}"`
    );
  }

  db.prepare(
    `INSERT INTO carts (phone, product_id, quantity)
     VALUES (?, ?, ?)
     ON CONFLICT(phone, product_id) DO UPDATE SET quantity = quantity + excluded.quantity`
  ).run(phone, productId, qty);
}

/**
 * Remove a product from the cart.
 * @param {string} phone
 * @param {number} productId
 */
function removeFromCart(phone, productId) {
  getDb()
    .prepare('DELETE FROM carts WHERE phone = ? AND product_id = ?')
    .run(phone, productId);
}

/**
 * Clear the entire cart for a phone number.
 * @param {string} phone
 */
function clearCart(phone) {
  getDb().prepare('DELETE FROM carts WHERE phone = ?').run(phone);
}

/**
 * Return the cart total for a phone number.
 * @param {string} phone
 * @returns {number}
 */
function getCartTotal(phone) {
  const row = getDb()
    .prepare(
      `SELECT COALESCE(SUM(c.quantity * p.price), 0) as total
       FROM carts c
       JOIN products p ON p.id = c.product_id
       WHERE c.phone = ?`
    )
    .get(phone);
  return row ? row.total : 0;
}

module.exports = { getCart, addToCart, removeFromCart, clearCart, getCartTotal };
