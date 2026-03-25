'use strict';

const path = require('path');
require('dotenv').config();

const Database = require('better-sqlite3');

// Allow ':memory:' to pass through unchanged for testing
const DB_PATH = process.env.DB_PATH === ':memory:'
  ? ':memory:'
  : process.env.DB_PATH
    ? path.resolve(process.env.DB_PATH)
    : path.resolve(__dirname, '../../data/store.db');

let _db = null;

/**
 * Returns a singleton Database connection.
 * @returns {import('better-sqlite3').Database}
 */
function getDb() {
  if (_db) return _db;
  _db = new Database(DB_PATH);
  _db.pragma('journal_mode = WAL');
  _db.pragma('foreign_keys = ON');
  migrate(_db);
  return _db;
}

/**
 * Run all schema migrations idempotently.
 * @param {import('better-sqlite3').Database} db
 */
function migrate(db) {
  db.exec(`
    -- Products table
    CREATE TABLE IF NOT EXISTS products (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      sku         TEXT    NOT NULL UNIQUE,
      name        TEXT    NOT NULL,
      description TEXT    DEFAULT '',
      price       REAL    NOT NULL CHECK(price >= 0),
      stock       INTEGER NOT NULL DEFAULT 0 CHECK(stock >= 0),
      image_url   TEXT    DEFAULT '',
      active      INTEGER NOT NULL DEFAULT 1,
      created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    -- Product aliases table (enables alias learning)
    CREATE TABLE IF NOT EXISTS product_aliases (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      alias      TEXT    NOT NULL,
      source     TEXT    NOT NULL DEFAULT 'manual', -- 'manual' | 'learned' | 'csv'
      created_at TEXT    NOT NULL DEFAULT (datetime('now')),
      UNIQUE(alias)
    );

    -- Shopping carts (one cart per WhatsApp number)
    CREATE TABLE IF NOT EXISTS carts (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      phone      TEXT    NOT NULL,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      quantity   INTEGER NOT NULL DEFAULT 1 CHECK(quantity > 0),
      added_at   TEXT    NOT NULL DEFAULT (datetime('now')),
      UNIQUE(phone, product_id)
    );

    -- Orders
    CREATE TABLE IF NOT EXISTS orders (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      order_ref       TEXT    NOT NULL UNIQUE,
      phone           TEXT    NOT NULL,
      total           REAL    NOT NULL,
      status          TEXT    NOT NULL DEFAULT 'pending', -- pending|paid|cancelled
      payfast_pf_id   TEXT    DEFAULT '',
      created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at      TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    -- Order line items
    CREATE TABLE IF NOT EXISTS order_items (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL,
      sku        TEXT    NOT NULL,
      name       TEXT    NOT NULL,
      price      REAL    NOT NULL,
      quantity   INTEGER NOT NULL
    );

    -- Unrecognised search log (used for alias learning suggestions)
    CREATE TABLE IF NOT EXISTS search_log (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      phone      TEXT    NOT NULL,
      query      TEXT    NOT NULL,
      logged_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

/** Close the database (useful in tests). */
function closeDb() {
  if (_db) {
    _db.close();
    _db = null;
  }
}

module.exports = { getDb, closeDb };
