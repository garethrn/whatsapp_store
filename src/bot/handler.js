'use strict';

const { sendText, sendList, sendButtons } = require('./whatsapp');
const { searchProducts, listProducts, getProductById } = require('../store/products');
const {
  addAlias,
  logUnrecognisedSearch,
  getTopUnrecognisedQueries,
} = require('../store/aliases');
const { getCart, addToCart, removeFromCart, clearCart, getCartTotal } = require('../store/cart');
const { createPayment } = require('../payments/payfast');
const { importFromCsv } = require('../store/csv-import');
const path = require('path');

// Numbers allowed to run admin commands (loaded from env)
const ADMIN_NUMBERS = (process.env.ADMIN_NUMBERS || '')
  .split(',')
  .map((n) => n.trim())
  .filter(Boolean);

// Pending alias-confirmation state: phone -> { query, productId }
const pendingAlias = new Map();

/**
 * Main entry point – processes an inbound WhatsApp message.
 * @param {string} phone   - Sender's phone number
 * @param {string} message - Message text (already trimmed)
 */
async function handleMessage(phone, message) {
  const text = message.trim();
  const lower = text.toLowerCase();

  // ── Alias confirmation flow ───────────────────────────────────────────────
  if (pendingAlias.has(phone)) {
    await handleAliasConfirmation(phone, lower);
    return;
  }

  // ── Admin commands ─────────────────────────────────────────────────────────
  if (lower.startsWith('admin ') && ADMIN_NUMBERS.includes(phone)) {
    await handleAdminCommand(phone, text.slice(6).trim());
    return;
  }

  // ── Standard commands ──────────────────────────────────────────────────────
  if (lower === 'menu' || lower === 'products' || lower === 'hi' || lower === 'hello' || lower === 'start') {
    await sendMenu(phone);
    return;
  }

  if (lower === 'cart' || lower === 'my cart' || lower === 'basket') {
    await sendCartSummary(phone);
    return;
  }

  if (lower === 'checkout' || lower === 'pay') {
    await handleCheckout(phone);
    return;
  }

  if (lower === 'clear cart' || lower === 'empty cart') {
    clearCart(phone);
    await sendText(phone, '🗑️ Your cart has been cleared.');
    return;
  }

  if (lower === 'help' || lower === '?') {
    await sendHelp(phone);
    return;
  }

  // add <number> [qty] - add product by list number shown in menu
  const addMatch = lower.match(/^add\s+(\d+)(?:\s+(\d+))?$/);
  if (addMatch) {
    const productId = parseInt(addMatch[1], 10);
    const qty = addMatch[2] ? parseInt(addMatch[2], 10) : 1;
    await handleAddToCart(phone, productId, qty);
    return;
  }

  // remove <number>
  const removeMatch = lower.match(/^remove\s+(\d+)$/);
  if (removeMatch) {
    const productId = parseInt(removeMatch[1], 10);
    await handleRemoveFromCart(phone, productId);
    return;
  }

  // search <term>
  if (lower.startsWith('search ')) {
    const query = text.slice(7).trim();
    await handleSearch(phone, query);
    return;
  }

  // Fallback: treat entire message as a search
  await handleSearch(phone, text);
}

// ─── Menu ────────────────────────────────────────────────────────────────────

async function sendMenu(phone) {
  const products = listProducts();
  if (products.length === 0) {
    await sendText(phone, '😕 No products available right now. Please check back later.');
    return;
  }

  const lines = products.map(
    (p) => `*${p.id}.* ${p.name} – R${p.price.toFixed(2)} (${p.stock} in stock)`
  );

  const body =
    `🛒 *Welcome to our WhatsApp Store!*\n\n` +
    lines.join('\n') +
    `\n\nTo add an item: *add <number>* or *add <number> <qty>*\n` +
    `To view your cart: *cart*\n` +
    `To search: *search <term>*\n` +
    `Type *help* for all commands.`;

  await sendText(phone, body);
}

// ─── Search ──────────────────────────────────────────────────────────────────

async function handleSearch(phone, query) {
  if (!query) {
    await sendText(phone, '❓ Please provide a search term. Example: *search apple*');
    return;
  }

  const results = searchProducts(query);

  if (results.length === 0) {
    logUnrecognisedSearch(phone, query);

    // Suggest closest product names for alias learning
    const all = listProducts();
    const suggestion = all.find((p) =>
      p.name.toLowerCase().includes(query.toLowerCase().split(' ')[0])
    );

    if (suggestion) {
      pendingAlias.set(phone, { query: query.toLowerCase(), productId: suggestion.id });
      await sendButtons(
        phone,
        `🔍 No exact match for *"${query}"*.\n\nDid you mean *${suggestion.name}*?`,
        [
          { id: 'alias_yes', title: '✅ Yes' },
          { id: 'alias_no', title: '❌ No' },
        ]
      );
    } else {
      await sendText(
        phone,
        `🔍 No products found for *"${query}"*.\n\nType *menu* to see all products.`
      );
    }
    return;
  }

  const lines = results.map(
    (p) => `*${p.id}.* ${p.name} – R${p.price.toFixed(2)} (${p.stock} in stock)\n   ${p.description || ''}`
  );

  await sendText(
    phone,
    `🔍 Results for *"${query}"*:\n\n` +
    lines.join('\n\n') +
    `\n\nTo add an item: *add <number>* or *add <number> <qty>*`
  );
}

// ─── Alias confirmation ───────────────────────────────────────────────────────

async function handleAliasConfirmation(phone, response) {
  const state = pendingAlias.get(phone);
  pendingAlias.delete(phone);

  if (response === 'alias_yes' || response === 'yes' || response === 'y') {
    addAlias(state.productId, state.query, 'learned');
    const product = getProductById(state.productId);
    await sendText(
      phone,
      `✅ Got it! I'll remember that *"${state.query}"* means *${product.name}*.\n\n` +
      `*${product.id}.* ${product.name} – R${product.price.toFixed(2)} (${product.stock} in stock)\n\n` +
      `Type *add ${product.id}* to add it to your cart.`
    );
  } else {
    await sendText(
      phone,
      `❌ No problem! Type *menu* to browse all products, or try a different search term.`
    );
  }
}

// ─── Cart ────────────────────────────────────────────────────────────────────

async function handleAddToCart(phone, productId, qty) {
  const product = getProductById(productId);
  if (!product) {
    await sendText(phone, `❌ Product #${productId} not found. Type *menu* to see available products.`);
    return;
  }
  try {
    addToCart(phone, productId, qty);
    await sendText(
      phone,
      `✅ Added ${qty}x *${product.name}* to your cart.\n\nType *cart* to view your cart, or *checkout* to pay.`
    );
  } catch (err) {
    await sendText(phone, `❌ ${err.message}`);
  }
}

async function handleRemoveFromCart(phone, productId) {
  const product = getProductById(productId);
  if (!product) {
    await sendText(phone, `❌ Product #${productId} not found.`);
    return;
  }
  removeFromCart(phone, productId);
  await sendText(phone, `🗑️ Removed *${product.name}* from your cart.`);
}

async function sendCartSummary(phone) {
  const items = getCart(phone);
  if (items.length === 0) {
    await sendText(phone, `🛒 Your cart is empty.\n\nType *menu* to browse products.`);
    return;
  }

  const lines = items.map(
    (i) => `• ${i.name} x${i.quantity} = R${i.line_total.toFixed(2)}`
  );
  const total = getCartTotal(phone);

  await sendText(
    phone,
    `🛒 *Your Cart:*\n\n` +
    lines.join('\n') +
    `\n\n*Total: R${total.toFixed(2)}*\n\n` +
    `Type *checkout* to pay, or *clear cart* to start over.`
  );
}

// ─── Checkout ─────────────────────────────────────────────────────────────────

async function handleCheckout(phone) {
  const items = getCart(phone);
  if (items.length === 0) {
    await sendText(phone, `🛒 Your cart is empty. Type *menu* to add products.`);
    return;
  }

  try {
    const { orderRef, paymentUrl } = createPayment(phone, items);
    const total = items.reduce((s, i) => s + i.line_total, 0);

    await sendText(
      phone,
      `💳 *Order ${orderRef}*\n` +
      `Total: *R${total.toFixed(2)}*\n\n` +
      `Click the link below to pay securely via PayFast:\n${paymentUrl}\n\n` +
      `Your cart will be reserved for 30 minutes. Stock is confirmed after payment.`
    );
  } catch (err) {
    console.error('[Checkout] Error:', err.message);
    await sendText(phone, `❌ Sorry, we could not process your checkout. Please try again.`);
  }
}

// ─── Help ─────────────────────────────────────────────────────────────────────

async function sendHelp(phone) {
  await sendText(
    phone,
    `📋 *Available Commands:*\n\n` +
    `• *menu* – Browse all products\n` +
    `• *search <term>* – Search for a product\n` +
    `• *add <id>* – Add product to cart\n` +
    `• *add <id> <qty>* – Add multiple items\n` +
    `• *remove <id>* – Remove from cart\n` +
    `• *cart* – View your cart\n` +
    `• *checkout* – Pay for your cart\n` +
    `• *clear cart* – Empty your cart\n` +
    `• *help* – Show this message`
  );
}

// ─── Admin commands ───────────────────────────────────────────────────────────

async function handleAdminCommand(phone, command) {
  const lower = command.toLowerCase();

  if (lower === 'import' || lower.startsWith('import ')) {
    const filePath = command.slice(7).trim() ||
      path.resolve(__dirname, '../../data/products.csv');
    try {
      const result = importFromCsv(filePath);
      await sendText(
        phone,
        `✅ *CSV Import Complete*\n` +
        `• Imported: ${result.imported}\n` +
        `• Updated: ${result.updated}\n` +
        `• Errors: ${result.errors.length}` +
        (result.errors.length > 0 ? '\n\n*Errors:*\n' + result.errors.join('\n') : '')
      );
    } catch (err) {
      await sendText(phone, `❌ Import failed: ${err.message}`);
    }
    return;
  }

  // admin alias <product_id> <alias>
  const aliasMatch = command.match(/^alias\s+(\d+)\s+(.+)$/i);
  if (aliasMatch) {
    const productId = parseInt(aliasMatch[1], 10);
    const alias = aliasMatch[2].trim();
    const product = getProductById(productId);
    if (!product) {
      await sendText(phone, `❌ Product #${productId} not found.`);
      return;
    }
    const added = addAlias(productId, alias, 'manual');
    await sendText(
      phone,
      added
        ? `✅ Alias *"${alias}"* added for *${product.name}*.`
        : `ℹ️ Alias *"${alias}"* already exists for *${product.name}*.`
    );
    return;
  }

  // admin searches – show unrecognised queries
  if (lower === 'searches' || lower === 'unrecognised') {
    const queries = getTopUnrecognisedQueries(10);
    if (queries.length === 0) {
      await sendText(phone, '📊 No unrecognised searches logged yet.');
      return;
    }
    const lines = queries.map((q) => `• "${q.query}" (${q.count}x)`);
    await sendText(phone, `📊 *Top unrecognised searches:*\n\n` + lines.join('\n'));
    return;
  }

  await sendText(
    phone,
    `❓ Unknown admin command. Available:\n` +
    `• *admin import* – Import products from CSV\n` +
    `• *admin import <path>* – Import from specific CSV\n` +
    `• *admin alias <id> <alias>* – Teach a product alias\n` +
    `• *admin searches* – View unrecognised searches`
  );
}

// ─── Interactive reply handler ─────────────────────────────────────────────────

/**
 * Handle interactive button/list replies from WhatsApp.
 * @param {string} phone
 * @param {string} replyId   - The button/list ID
 * @param {string} replyTitle - The displayed title
 */
async function handleInteractiveReply(phone, replyId, replyTitle) {
  // Alias confirmation buttons
  if (replyId === 'alias_yes' || replyId === 'alias_no') {
    await handleAliasConfirmation(phone, replyId);
    return;
  }
  // Fallback
  await handleMessage(phone, replyTitle);
}

module.exports = { handleMessage, handleInteractiveReply };
