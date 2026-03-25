'use strict';

const { getDb } = require('../database/db');

/**
 * Return all aliases for a product.
 * @param {number} productId
 * @returns {Array<{id:number, alias:string, source:string}>}
 */
function getAliasesForProduct(productId) {
  return getDb()
    .prepare('SELECT * FROM product_aliases WHERE product_id = ? ORDER BY alias')
    .all(productId);
}

/**
 * Find a product ID by exact alias match (case-insensitive).
 * @param {string} alias
 * @returns {number|null}
 */
function findProductByAlias(alias) {
  const row = getDb()
    .prepare(
      `SELECT product_id FROM product_aliases WHERE lower(alias) = lower(?)`
    )
    .get(alias);
  return row ? row.product_id : null;
}

/**
 * Add or update an alias for a product.
 * If the alias already points to the same product, this is a no-op.
 * @param {number} productId
 * @param {string} alias
 * @param {'manual'|'learned'|'csv'} source
 * @returns {boolean} true if alias was inserted/updated
 */
function addAlias(productId, alias, source = 'manual') {
  const db = getDb();
  const normalised = alias.trim().toLowerCase();
  if (!normalised) return false;

  // Check if the alias already exists pointing to the same product
  const existing = db
    .prepare(
      'SELECT * FROM product_aliases WHERE lower(alias) = lower(?)'
    )
    .get(normalised);

  if (existing && existing.product_id === productId) return false;

  db.prepare(
    `INSERT INTO product_aliases (product_id, alias, source)
     VALUES (?, ?, ?)
     ON CONFLICT(alias) DO UPDATE SET product_id = excluded.product_id, source = excluded.source`
  ).run(productId, normalised, source);
  return true;
}

/**
 * Remove an alias.
 * @param {string} alias
 */
function removeAlias(alias) {
  getDb()
    .prepare('DELETE FROM product_aliases WHERE lower(alias) = lower(?)')
    .run(alias.trim().toLowerCase());
}

/**
 * Log an unrecognised search query for later alias learning.
 * @param {string} phone
 * @param {string} query
 */
function logUnrecognisedSearch(phone, query) {
  getDb()
    .prepare(
      'INSERT INTO search_log (phone, query) VALUES (?, ?)'
    )
    .run(phone, query.trim().toLowerCase());
}

/**
 * Retrieve the most common unrecognised queries (admin use).
 * @param {number} limit
 * @returns {Array<{query:string, count:number}>}
 */
function getTopUnrecognisedQueries(limit = 20) {
  return getDb()
    .prepare(
      `SELECT query, COUNT(*) as count
       FROM search_log
       GROUP BY query
       ORDER BY count DESC
       LIMIT ?`
    )
    .all(limit);
}

module.exports = {
  getAliasesForProduct,
  findProductByAlias,
  addAlias,
  removeAlias,
  logUnrecognisedSearch,
  getTopUnrecognisedQueries,
};
