'use strict';

const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse/sync');
const { upsertProduct } = require('./products');
const { addAlias } = require('./aliases');

/**
 * Import or update products from a CSV file.
 *
 * Expected CSV columns (header row required):
 *   sku, name, description, price, stock, image_url, aliases
 *
 * The `aliases` column is optional and should be comma-separated alias strings.
 * Existing products are updated; new products are inserted.
 *
 * @param {string} filePath - Absolute or relative path to the CSV file.
 * @returns {{ imported: number, updated: number, errors: string[] }}
 */
function importFromCsv(filePath) {
  const resolvedPath = path.resolve(filePath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`CSV file not found: ${resolvedPath}`);
  }

  const content = fs.readFileSync(resolvedPath, 'utf8');
  const rows = parse(content, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });

  const result = { imported: 0, updated: 0, errors: [] };

  for (const row of rows) {
    try {
      validateRow(row);

      const productData = {
        sku: row.sku.trim().toUpperCase(),
        name: row.name.trim(),
        description: (row.description || '').trim(),
        price: parseFloat(row.price),
        stock: parseInt(row.stock, 10),
        image_url: (row.image_url || '').trim(),
      };

      const isNew = !getProductSkuExists(productData.sku);
      const product = upsertProduct(productData);

      if (isNew) {
        result.imported++;
      } else {
        result.updated++;
      }

      // Import aliases from CSV column (comma-separated)
      if (row.aliases) {
        const csvAliases = row.aliases
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean);
        for (const alias of csvAliases) {
          addAlias(product.id, alias, 'csv');
        }
      }
    } catch (err) {
      result.errors.push(`Row [sku=${row.sku || '?'}]: ${err.message}`);
    }
  }

  return result;
}

/**
 * Validate that a CSV row has all required fields with sensible values.
 * @param {object} row
 */
function validateRow(row) {
  if (!row.sku || !row.sku.trim()) throw new Error('Missing sku');
  if (!row.name || !row.name.trim()) throw new Error('Missing name');

  const price = parseFloat(row.price);
  if (isNaN(price) || price < 0) throw new Error(`Invalid price: ${row.price}`);

  const stock = parseInt(row.stock, 10);
  if (isNaN(stock) || stock < 0) throw new Error(`Invalid stock: ${row.stock}`);
}

/**
 * Check if a product with the given SKU exists.
 * @param {string} sku
 * @returns {object|undefined}
 */
function getProductSkuExists(sku) {
  const { getDb } = require('../database/db');
  return getDb()
    .prepare('SELECT id FROM products WHERE upper(sku) = upper(?)')
    .get(sku);
}

module.exports = { importFromCsv };
