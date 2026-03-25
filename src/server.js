'use strict';

require('dotenv').config();

const express = require('express');
const { handleMessage, handleInteractiveReply } = require('./bot/handler');
const { validateItn, markOrderPaid } = require('./payments/payfast');
const { sendText } = require('./bot/whatsapp');

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || 'my_verify_token';
const PORT = parseInt(process.env.PORT || '3000', 10);

// ─── WhatsApp Webhook Verification (GET) ──────────────────────────────────────
app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    console.log('[Webhook] Verified successfully');
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

// ─── WhatsApp Webhook – Inbound Messages (POST) ────────────────────────────────
app.post('/webhook', async (req, res) => {
  // Always respond 200 immediately so WhatsApp doesn't retry
  res.sendStatus(200);

  try {
    const body = req.body;
    if (body.object !== 'whatsapp_business_account') return;

    const changes = body.entry?.[0]?.changes || [];
    for (const change of changes) {
      const value = change.value;
      const messages = value?.messages || [];

      for (const msg of messages) {
        const phone = msg.from;

        if (msg.type === 'text') {
          await handleMessage(phone, msg.text.body);
        } else if (msg.type === 'interactive') {
          const reply = msg.interactive?.button_reply || msg.interactive?.list_reply;
          if (reply) {
            await handleInteractiveReply(phone, reply.id, reply.title);
          }
        }
      }
    }
  } catch (err) {
    console.error('[Webhook] Error processing message:', err.message);
  }
});

// ─── PayFast ITN (Instant Transaction Notification) ─────────────────────────
app.post('/payment/notify', async (req, res) => {
  try {
    const order = validateItn(req.body);
    markOrderPaid(order, req.body.pf_payment_id);

    console.log(`[PayFast] Order ${order.order_ref} marked as PAID`);

    // Notify the customer via WhatsApp
    await sendText(
      order.phone,
      `✅ *Payment Confirmed!*\n\n` +
      `Order: *${order.order_ref}*\n` +
      `Amount: *R${order.total.toFixed(2)}*\n\n` +
      `Thank you for your purchase! We'll process your order shortly. 🎉`
    );

    res.sendStatus(200);
  } catch (err) {
    console.error('[PayFast ITN] Error:', err.message);
    // Return 200 to prevent PayFast retries on validation errors;
    // return 500 only for unexpected server errors
    res.sendStatus(200);
  }
});

// ─── PayFast Return / Cancel ────────────────────────────────────────────────
app.get('/payment/return', (req, res) => {
  res.send(
    '<html><body style="font-family:sans-serif;text-align:center;padding:40px">' +
    '<h2>✅ Payment Successful!</h2>' +
    '<p>Thank you for your order. You will receive a WhatsApp confirmation shortly.</p>' +
    '</body></html>'
  );
});

app.get('/payment/cancel', (req, res) => {
  res.send(
    '<html><body style="font-family:sans-serif;text-align:center;padding:40px">' +
    '<h2>❌ Payment Cancelled</h2>' +
    '<p>Your order has been cancelled. Please return to WhatsApp to try again.</p>' +
    '</body></html>'
  );
});

// ─── Health check ─────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ─── Start server ──────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`[Server] WhatsApp Store running on port ${PORT}`);
  console.log(`[Server] Webhook URL: http://localhost:${PORT}/webhook`);
});

module.exports = app; // exported for testing
