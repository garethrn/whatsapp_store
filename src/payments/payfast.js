'use strict';

const crypto = require('crypto');
const { getDb } = require('../database/db');
const { decrementStock } = require('../store/products');
const { clearCart } = require('../store/cart');

const PAYFAST_LIVE_URL = 'https://www.payfast.co.za/eng/process';
const PAYFAST_SANDBOX_URL = 'https://sandbox.payfast.co.za/eng/process';

const MERCHANT_ID = process.env.PAYFAST_MERCHANT_ID || '';
const MERCHANT_KEY = process.env.PAYFAST_MERCHANT_KEY || '';
const PASSPHRASE = process.env.PAYFAST_PASSPHRASE || '';
const IS_LIVE = process.env.PAYFAST_LIVE === 'true';
const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';

/**
 * Generate a unique order reference.
 * @returns {string}
 */
function generateOrderRef() {
  return `WS-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

/**
 * Create an order record and return a PayFast payment URL.
 *
 * @param {string} phone - Customer phone number
 * @param {Array} cartItems - Items from getCart()
 * @returns {{ orderRef: string, paymentUrl: string }}
 */
function createPayment(phone, cartItems) {
  if (!cartItems || cartItems.length === 0) {
    throw new Error('Cart is empty');
  }

  const total = cartItems.reduce((sum, item) => sum + item.line_total, 0);
  const orderRef = generateOrderRef();

  // Persist the order
  const db = getDb();
  const orderId = db
    .prepare(
      `INSERT INTO orders (order_ref, phone, total) VALUES (?, ?, ?)`
    )
    .run(orderRef, phone, total).lastInsertRowid;

  const insertItem = db.prepare(
    `INSERT INTO order_items (order_id, product_id, sku, name, price, quantity)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  for (const item of cartItems) {
    insertItem.run(orderId, item.product_id, item.sku, item.name, item.price, item.quantity);
  }

  const paymentUrl = buildPayFastUrl(phone, orderRef, total, cartItems);
  return { orderRef, paymentUrl };
}

/**
 * Build the redirect URL for PayFast.
 * @param {string} phone
 * @param {string} orderRef
 * @param {number} total
 * @param {Array} cartItems
 * @returns {string}
 */
function buildPayFastUrl(phone, orderRef, total, cartItems) {
  const itemNames = cartItems.map((i) => `${i.name} x${i.quantity}`).join(', ');
  const description = itemNames.length > 100 ? itemNames.slice(0, 97) + '...' : itemNames;

  const params = {
    merchant_id: MERCHANT_ID,
    merchant_key: MERCHANT_KEY,
    return_url: `${BASE_URL}/payment/return`,
    cancel_url: `${BASE_URL}/payment/cancel`,
    notify_url: `${BASE_URL}/payment/notify`,
    // Buyer info - phone used as email placeholder for identification
    m_payment_id: orderRef,
    amount: total.toFixed(2),
    item_name: `WhatsApp Store Order ${orderRef}`,
    item_description: description,
    // Pass phone through custom fields for ITN matching
    custom_str1: phone,
  };

  const signature = generateSignature(params, PASSPHRASE);
  params.signature = signature;

  const query = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

  const baseUrl = IS_LIVE ? PAYFAST_LIVE_URL : PAYFAST_SANDBOX_URL;
  return `${baseUrl}?${query}`;
}

/**
 * Generate an MD5 signature for PayFast.
 * @param {object} params - PayFast parameters (without signature key)
 * @param {string} passphrase
 * @returns {string} MD5 hash
 */
function generateSignature(params, passphrase) {
  const filtered = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== '' && v !== undefined)
  );

  let str = Object.entries(filtered)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v)).replace(/%20/g, '+')}`)
    .join('&');

  if (passphrase) {
    str += `&passphrase=${encodeURIComponent(passphrase).replace(/%20/g, '+')}`;
  }

  return crypto.createHash('md5').update(str).digest('hex');
}

/**
 * Validate an Instant Transaction Notification (ITN) from PayFast.
 * Returns the verified order or throws an error.
 *
 * @param {object} itnData - POST body from PayFast ITN
 * @returns {object} The order record
 */
function validateItn(itnData) {
  // 1. Verify signature
  const received = itnData.signature;
  const paramsForSig = Object.fromEntries(
    Object.entries(itnData).filter(([k]) => k !== 'signature')
  );
  const expected = generateSignature(paramsForSig, PASSPHRASE);

  if (received !== expected) {
    throw new Error('ITN signature mismatch');
  }

  // 2. Verify payment status
  if (itnData.payment_status !== 'COMPLETE') {
    throw new Error(`Payment not complete: ${itnData.payment_status}`);
  }

  // 3. Find the order
  const db = getDb();
  const order = db
    .prepare('SELECT * FROM orders WHERE order_ref = ?')
    .get(itnData.m_payment_id);

  if (!order) throw new Error(`Order not found: ${itnData.m_payment_id}`);

  // 4. Verify amount
  const itnAmount = parseFloat(itnData.amount_gross);
  if (Math.abs(itnAmount - order.total) > 0.01) {
    throw new Error(
      `Amount mismatch: expected ${order.total}, got ${itnAmount}`
    );
  }

  return order;
}

/**
 * Mark an order as paid, decrement stock, and clear the customer's cart.
 * @param {object} order - Order row from the database
 * @param {string} pfPaymentId - PayFast payment ID
 */
function markOrderPaid(order, pfPaymentId) {
  const db = getDb();

  db.prepare(
    `UPDATE orders SET status = 'paid', payfast_pf_id = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(pfPaymentId || '', order.id);

  // Decrement stock for each order item
  const items = db
    .prepare('SELECT * FROM order_items WHERE order_id = ?')
    .all(order.id);
  for (const item of items) {
    try {
      decrementStock(item.product_id, item.quantity);
    } catch (err) {
      console.error(`Stock decrement failed for product ${item.product_id}:`, err.message);
    }
  }

  // Clear cart
  clearCart(order.phone);
}

module.exports = { createPayment, validateItn, markOrderPaid, generateSignature };
