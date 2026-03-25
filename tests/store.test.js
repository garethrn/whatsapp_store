'use strict';

/**
 * Tests for core store functionality:
 *  - Database setup
 *  - Product CRUD
 *  - Alias management
 *  - Cart operations
 *  - CSV import
 */

const path = require('path');
const fs = require('fs');

// Use an in-memory / temp database for tests
process.env.DB_PATH = ':memory:';
process.env.PAYFAST_MERCHANT_ID = 'test_mid';
process.env.PAYFAST_MERCHANT_KEY = 'test_key';
process.env.PAYFAST_PASSPHRASE = 'test_phrase';
process.env.BASE_URL = 'http://localhost:3000';
process.env.PAYFAST_LIVE = 'false';

const { getDb, closeDb } = require('../src/database/db');
const {
  listProducts,
  searchProducts,
  getProductById,
  upsertProduct,
  decrementStock,
} = require('../src/store/products');
const {
  addAlias,
  getAliasesForProduct,
  findProductByAlias,
  removeAlias,
} = require('../src/store/aliases');
const {
  getCart,
  addToCart,
  removeFromCart,
  clearCart,
  getCartTotal,
} = require('../src/store/cart');
const { importFromCsv } = require('../src/store/csv-import');
const { createPayment, generateSignature } = require('../src/payments/payfast');

// ─── Helpers ──────────────────────────────────────────────────────────────────

function seedProduct(overrides = {}) {
  return upsertProduct({
    sku: `TEST-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    name: 'Test Product',
    description: 'A test product',
    price: 9.99,
    stock: 10,
    image_url: '',
    ...overrides,
  });
}

// ─── Database ─────────────────────────────────────────────────────────────────

describe('Database', () => {
  afterAll(() => closeDb());

  test('getDb returns a database instance', () => {
    const db = getDb();
    expect(db).toBeDefined();
  });

  test('required tables exist', () => {
    const db = getDb();
    const tables = db
      .prepare(`SELECT name FROM sqlite_master WHERE type='table'`)
      .all()
      .map((r) => r.name);
    expect(tables).toContain('products');
    expect(tables).toContain('product_aliases');
    expect(tables).toContain('carts');
    expect(tables).toContain('orders');
    expect(tables).toContain('order_items');
    expect(tables).toContain('search_log');
  });
});

// ─── Products ─────────────────────────────────────────────────────────────────

describe('Products', () => {
  let product;

  beforeAll(() => {
    product = seedProduct({ sku: 'PROD-UNIT-001', name: 'Unit Apple', stock: 50, price: 5.0 });
  });

  test('upsertProduct creates a new product', () => {
    expect(product).toBeDefined();
    expect(product.id).toBeGreaterThan(0);
    expect(product.sku).toBe('PROD-UNIT-001');
  });

  test('upsertProduct updates an existing product', () => {
    const updated = upsertProduct({
      sku: 'PROD-UNIT-001',
      name: 'Unit Apple Updated',
      description: '',
      price: 6.5,
      stock: 45,
      image_url: '',
    });
    expect(updated.price).toBe(6.5);
    expect(updated.name).toBe('Unit Apple Updated');
  });

  test('getProductById returns the product', () => {
    const found = getProductById(product.id);
    expect(found).toBeDefined();
    expect(found.sku).toBe('PROD-UNIT-001');
  });

  test('listProducts returns active in-stock products', () => {
    const all = listProducts();
    expect(all.length).toBeGreaterThan(0);
    all.forEach((p) => {
      expect(p.active).toBe(1);
      expect(p.stock).toBeGreaterThan(0);
    });
  });

  test('searchProducts finds by name', () => {
    const results = searchProducts('Unit Apple');
    expect(results.some((p) => p.sku === 'PROD-UNIT-001')).toBe(true);
  });

  test('decrementStock reduces stock', () => {
    const p = seedProduct({ sku: 'STOCK-TEST', stock: 20, price: 1.0 });
    decrementStock(p.id, 5);
    const updated = getProductById(p.id);
    expect(updated.stock).toBe(15);
  });

  test('decrementStock throws on insufficient stock', () => {
    const p = seedProduct({ sku: 'STOCK-LOW', stock: 2, price: 1.0 });
    expect(() => decrementStock(p.id, 5)).toThrow('Insufficient stock');
  });
});

// ─── Aliases ──────────────────────────────────────────────────────────────────

describe('Aliases', () => {
  let product;

  beforeAll(() => {
    product = seedProduct({ sku: 'ALIAS-PROD', name: 'Alias Product', stock: 5, price: 3.0 });
  });

  test('addAlias stores an alias', () => {
    const added = addAlias(product.id, 'my alias', 'manual');
    expect(added).toBe(true);
  });

  test('addAlias is idempotent', () => {
    const added = addAlias(product.id, 'my alias', 'manual');
    expect(added).toBe(false); // already exists for same product
  });

  test('getAliasesForProduct returns added aliases', () => {
    const aliases = getAliasesForProduct(product.id);
    expect(aliases.some((a) => a.alias === 'my alias')).toBe(true);
  });

  test('findProductByAlias finds the product', () => {
    const foundId = findProductByAlias('my alias');
    expect(foundId).toBe(product.id);
  });

  test('findProductByAlias is case-insensitive', () => {
    const foundId = findProductByAlias('MY ALIAS');
    expect(foundId).toBe(product.id);
  });

  test('removeAlias deletes the alias', () => {
    addAlias(product.id, 'temp alias', 'manual');
    removeAlias('temp alias');
    expect(findProductByAlias('temp alias')).toBeNull();
  });

  test('searchProducts finds by alias', () => {
    addAlias(product.id, 'alias search test', 'manual');
    const results = searchProducts('alias search test');
    expect(results.some((p) => p.id === product.id)).toBe(true);
  });
});

// ─── Cart ─────────────────────────────────────────────────────────────────────

describe('Cart', () => {
  const PHONE = '27801234567';
  let product;

  beforeAll(() => {
    clearCart(PHONE);
    product = seedProduct({ sku: 'CART-PROD', stock: 20, price: 10.0 });
  });

  afterAll(() => clearCart(PHONE));

  test('cart is empty initially', () => {
    const cart = getCart(PHONE);
    expect(cart).toHaveLength(0);
  });

  test('addToCart adds a product', () => {
    addToCart(PHONE, product.id, 2);
    const cart = getCart(PHONE);
    expect(cart).toHaveLength(1);
    expect(cart[0].quantity).toBe(2);
  });

  test('addToCart increments existing item', () => {
    addToCart(PHONE, product.id, 3);
    const cart = getCart(PHONE);
    expect(cart[0].quantity).toBe(5);
  });

  test('getCartTotal returns correct total', () => {
    const total = getCartTotal(PHONE);
    expect(total).toBeCloseTo(50.0); // 5 * 10.0
  });

  test('addToCart throws on exceeding stock', () => {
    expect(() => addToCart(PHONE, product.id, 100)).toThrow('Only');
  });

  test('removeFromCart removes the item', () => {
    removeFromCart(PHONE, product.id);
    const cart = getCart(PHONE);
    expect(cart).toHaveLength(0);
  });

  test('clearCart empties the cart', () => {
    addToCart(PHONE, product.id, 1);
    clearCart(PHONE);
    expect(getCart(PHONE)).toHaveLength(0);
  });
});

// ─── CSV Import ───────────────────────────────────────────────────────────────

describe('CSV Import', () => {
  const tmpCsv = path.join('/tmp', `test-products-${Date.now()}.csv`);

  afterAll(() => {
    if (fs.existsSync(tmpCsv)) fs.unlinkSync(tmpCsv);
  });

  test('imports new products from CSV', () => {
    fs.writeFileSync(
      tmpCsv,
      'sku,name,description,price,stock,image_url,aliases\n' +
      'CSV-001,CSV Apple,A fresh apple,4.99,100,,apple\n' +
      'CSV-002,CSV Banana,A ripe banana,1.99,50,,banana\n'
    );

    const result = importFromCsv(tmpCsv);
    expect(result.imported).toBe(2);
    expect(result.updated).toBe(0);
    expect(result.errors).toHaveLength(0);
  });

  test('updates existing products on second import', () => {
    fs.writeFileSync(
      tmpCsv,
      'sku,name,description,price,stock,image_url,aliases\n' +
      'CSV-001,CSV Apple Updated,A very fresh apple,5.99,90,,\n'
    );
    const result = importFromCsv(tmpCsv);
    expect(result.imported).toBe(0);
    expect(result.updated).toBe(1);
  });

  test('records errors for invalid rows', () => {
    fs.writeFileSync(
      tmpCsv,
      'sku,name,description,price,stock,image_url,aliases\n' +
      'BAD-001,Bad Product,desc,not-a-price,10,,\n'
    );
    const result = importFromCsv(tmpCsv);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  test('throws if file does not exist', () => {
    expect(() => importFromCsv('/tmp/non-existent.csv')).toThrow('not found');
  });

  test('CSV aliases are searchable after import', () => {
    fs.writeFileSync(
      tmpCsv,
      'sku,name,description,price,stock,image_url,aliases\n' +
      'CSV-003,CSV Milk,Fresh milk,20.00,30,,"milk,fresh milk"\n'
    );
    importFromCsv(tmpCsv);
    const results = searchProducts('fresh milk');
    expect(results.some((p) => p.sku === 'CSV-003')).toBe(true);
  });
});

// ─── PayFast ──────────────────────────────────────────────────────────────────

describe('PayFast', () => {
  let cartProduct;

  beforeAll(() => {
    cartProduct = seedProduct({ sku: 'PAY-PROD', stock: 10, price: 25.0 });
    clearCart('27809999999');
    addToCart('27809999999', cartProduct.id, 2);
  });

  afterAll(() => clearCart('27809999999'));

  test('generateSignature returns a 32-char MD5 hex string', () => {
    const sig = generateSignature({ merchant_id: '10000100', amount: '10.00' }, 'jt7NOE43FZPn');
    expect(sig).toMatch(/^[a-f0-9]{32}$/);
  });

  test('createPayment creates an order and returns a payment URL', () => {
    const items = getCart('27809999999');
    const { orderRef, paymentUrl } = createPayment('27809999999', items);
    expect(orderRef).toMatch(/^WS-/);
    expect(paymentUrl).toContain('sandbox.payfast.co.za');
    expect(paymentUrl).toContain(orderRef);
  });

  test('createPayment throws on empty cart', () => {
    expect(() => createPayment('27800000000', [])).toThrow('Cart is empty');
  });
});
