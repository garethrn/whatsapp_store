#!/usr/bin/env node
'use strict';

/**
 * CLI script to import products from a CSV file.
 *
 * Usage:
 *   node src/scripts/import-products.js [path/to/file.csv]
 *
 * If no path is given, defaults to data/products.csv
 */

require('dotenv').config();

const path = require('path');
const { importFromCsv } = require('../store/csv-import');

const filePath = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(__dirname, '../../data/products.csv');

console.log(`\n📦 Importing products from: ${filePath}\n`);

try {
  const result = importFromCsv(filePath);
  console.log(`✅ Import complete:`);
  console.log(`   New products imported : ${result.imported}`);
  console.log(`   Existing products updated: ${result.updated}`);
  if (result.errors.length > 0) {
    console.error(`\n⚠️  ${result.errors.length} error(s):`);
    result.errors.forEach((e) => console.error(`   • ${e}`));
    process.exit(1);
  }
  process.exit(0);
} catch (err) {
  console.error(`\n❌ Import failed: ${err.message}`);
  process.exit(1);
}
