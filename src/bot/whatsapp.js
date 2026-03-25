'use strict';

const axios = require('axios');

const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN || '';
const PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID || '';
const API_VERSION = 'v19.0';
const BASE_URL = `https://graph.facebook.com/${API_VERSION}/${PHONE_NUMBER_ID}/messages`;

/**
 * Send a plain text message via WhatsApp Cloud API.
 * @param {string} to - Recipient phone (international format, no +)
 * @param {string} text - Message body
 */
async function sendText(to, text) {
  await send({
    messaging_product: 'whatsapp',
    to,
    type: 'text',
    text: { body: text },
  });
}

/**
 * Send an interactive list message.
 * @param {string} to
 * @param {string} headerText
 * @param {string} bodyText
 * @param {string} buttonLabel - Button label (max 20 chars)
 * @param {Array<{id:string, title:string, description?:string}>} rows
 */
async function sendList(to, headerText, bodyText, buttonLabel, rows) {
  // WhatsApp limits: max 10 rows per section, title max 24 chars, desc max 72 chars
  const trimmedRows = rows.slice(0, 10).map((r) => ({
    id: String(r.id),
    title: r.title.slice(0, 24),
    description: r.description ? r.description.slice(0, 72) : undefined,
  }));

  await send({
    messaging_product: 'whatsapp',
    to,
    type: 'interactive',
    interactive: {
      type: 'list',
      header: { type: 'text', text: headerText.slice(0, 60) },
      body: { text: bodyText.slice(0, 1024) },
      action: {
        button: buttonLabel.slice(0, 20),
        sections: [{ title: 'Products', rows: trimmedRows }],
      },
    },
  });
}

/**
 * Send an interactive button reply message (up to 3 buttons).
 * @param {string} to
 * @param {string} bodyText
 * @param {Array<{id:string, title:string}>} buttons
 */
async function sendButtons(to, bodyText, buttons) {
  const btnPayload = buttons.slice(0, 3).map((b) => ({
    type: 'reply',
    reply: { id: b.id.slice(0, 256), title: b.title.slice(0, 20) },
  }));

  await send({
    messaging_product: 'whatsapp',
    to,
    type: 'interactive',
    interactive: {
      type: 'button',
      body: { text: bodyText.slice(0, 1024) },
      action: { buttons: btnPayload },
    },
  });
}

/**
 * Low-level POST to WhatsApp Cloud API.
 * @param {object} payload
 */
async function send(payload) {
  if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) {
    console.warn('[WhatsApp] Missing WHATSAPP_TOKEN or WHATSAPP_PHONE_NUMBER_ID – message not sent');
    return;
  }

  try {
    await axios.post(BASE_URL, payload, {
      headers: {
        Authorization: `Bearer ${WHATSAPP_TOKEN}`,
        'Content-Type': 'application/json',
      },
    });
  } catch (err) {
    const detail = err.response ? JSON.stringify(err.response.data) : err.message;
    console.error('[WhatsApp] API error:', detail);
    throw new Error(`WhatsApp API error: ${detail}`);
  }
}

module.exports = { sendText, sendList, sendButtons };
