'use strict';

const { getDb } = require('../database/db');

/**
 * Search products by name, SKU, or alias.
 * Returns in-stock active products only.
 * @param {string} query
 * @returns {Array}
 */
function searchProducts(query) {
  const db = getDb();
  const term = `%${query.toLowerCase()}%`;

  return db
    .prepare(
      `SELECT DISTINCT p.*
       FROM products p
       LEFT JOIN product_aliases a ON a.product_id = p.id
       WHERE p.active = 1
         AND p.stock > 0
         AND (
               lower(p.name) LIKE ?
            OR lower(p.sku)  LIKE ?
            OR lower(a.alias) LIKE ?
         )
       ORDER BY p.name`
    )
    .all(term, term, term);
}

/**
 * Return all active, in-stock products.
 * @returns {Array}
 */
function listProducts() {
  const db = getDb();
  return db
    .prepare(
      `SELECT * FROM products WHERE active = 1 AND stock > 0 ORDER BY name`
    )
    .all();
}

/**
 * Find a product by its ID.
 * @param {number} id
 * @returns {object|undefined}
 */
function getProductById(id) {
  return getDb().prepare('SELECT * FROM products WHERE id = ?').get(id);
}

/**
 * Find a product by SKU (case-insensitive).
 * @param {string} sku
 * @returns {object|undefined}
 */
function getProductBySku(sku) {
  return getDb()
    .prepare('SELECT * FROM products WHERE upper(sku) = upper(?)')
    .get(sku);
}

/**
 * Upsert a product from CSV data.
 * @param {{sku:string, name:string, description:string, price:number, stock:number, image_url:string}} product
 * @returns {object} The inserted/updated product row.
 */
function upsertProduct(product) {
  const db = getDb();
  db.prepare(
    `INSERT INTO products (sku, name, description, price, stock, image_url)
     VALUES (@sku, @name, @description, @price, @stock, @image_url)
     ON CONFLICT(sku) DO UPDATE SET
       name        = excluded.name,
       description = excluded.description,
       price       = excluded.price,
       stock       = excluded.stock,
       image_url   = excluded.image_url,
       updated_at  = datetime('now')`
  ).run(product);
  return getProductBySku(product.sku);
}

/**
 * Decrement stock for a product by the given quantity.
 * Throws if insufficient stock.
 * @param {number} productId
 * @param {number} qty
 */
function decrementStock(productId, qty) {
  const db = getDb();
  const product = getProductById(productId);
  if (!product) throw new Error(`Product ${productId} not found`);
  if (product.stock < qty) {
    throw new Error(`Insufficient stock for "${product.name}"`);
  }
  db.prepare(
    `UPDATE products SET stock = stock - ?, updated_at = datetime('now') WHERE id = ?`
  ).run(qty, productId);
}

module.exports = {
  searchProducts,
  listProducts,
  getProductById,
  getProductBySku,
  upsertProduct,
  decrementStock,
};
