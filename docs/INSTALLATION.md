# WhatsApp Store – Complete Installation Guide

> **Dummies Guide** – Step-by-step instructions to get your WhatsApp Store bot
> connected to a **WhatsApp Business Account** and accepting payments via **PayFast**.

---

## Table of Contents

1. [Overview](#1-overview)
2. [Prerequisites](#2-prerequisites)
3. [Step 1 – Create a Meta Business Account](#3-step-1--create-a-meta-business-account)
4. [Step 2 – Create a Meta Developer App](#4-step-2--create-a-meta-developer-app)
5. [Step 3 – Add a WhatsApp Phone Number](#5-step-3--add-a-whatsapp-phone-number)
6. [Step 4 – Get your API Credentials](#6-step-4--get-your-api-credentials)
7. [Step 5 – Set Up the Server](#7-step-5--set-up-the-server)
8. [Step 6 – Configure the .env file](#8-step-6--configure-the-env-file)
9. [Step 7 – Import your Products (CSV)](#9-step-7--import-your-products-csv)
10. [Step 8 – Register the Webhook](#10-step-8--register-the-webhook)
11. [Step 9 – Set Up PayFast](#11-step-9--set-up-payfast)
12. [Step 10 – Go Live Checklist](#12-step-10--go-live-checklist)
13. [Bot Commands Reference](#13-bot-commands-reference)
14. [CSV Format Reference](#14-csv-format-reference)
15. [Alias Learning](#15-alias-learning)
16. [Admin Commands](#16-admin-commands)
17. [Troubleshooting](#17-troubleshooting)

---

## 1. Overview

This bot turns your WhatsApp Business number into a fully-functional online
store. Customers can:

- Browse and search products (including by learned aliases)
- Add items to a shopping cart
- Check out securely via PayFast

You (the admin) can:

- Import/update your product catalogue by uploading a CSV file
- Teach the bot product name aliases
- View unrecognised search terms and use them to improve the catalogue

**Technology stack**

| Component      | Technology |
|----------------|------------|
| Bot runtime    | Node.js 18+ |
| Messaging API  | Meta WhatsApp Business Cloud API |
| Database       | SQLite (file-based, no server needed) |
| Payments       | PayFast |
| Web server     | Express.js |

---

## 2. Prerequisites

| What you need | Why |
|---|---|
| A smartphone with WhatsApp installed | To verify your business phone number |
| A **Meta Business Manager** account | Required by Meta to use the WhatsApp Cloud API |
| A server or VPS with **Node.js 18+** | To host the bot |
| A **public HTTPS URL** for your server | Meta requires HTTPS for webhooks |
| A **PayFast merchant account** | To accept card/EFT payments |

### Install Node.js (if not already installed)

```bash
# Ubuntu / Debian
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs

# macOS (Homebrew)
brew install node

# Verify
node --version   # should print v20.x.x or higher
```

---

## 3. Step 1 – Create a Meta Business Account

1. Go to **[business.facebook.com](https://business.facebook.com)**.
2. Click **Create Account** and fill in your business details.
3. Verify your email address when Meta sends you a confirmation email.
4. Note your **Business Manager ID** (shown in the Business Settings URL).

---

## 4. Step 2 – Create a Meta Developer App

1. Go to **[developers.facebook.com](https://developers.facebook.com)** and log in.
2. Click **My Apps** → **Create App**.
3. Choose **Business** as the app type.
4. Enter an App Name (e.g. *My Store Bot*) and your Business Manager.
5. Click **Create App**.
6. On the left sidebar, find **Add Products** → search for **WhatsApp** → click **Set Up**.

---

## 5. Step 3 – Add a WhatsApp Phone Number

> You can use a **dedicated business phone number** or the test number Meta provides for free during development.

### Using a new / existing business number

1. In your app dashboard, go to **WhatsApp → Getting Started**.
2. Scroll to **Step 5 – Add a phone number** and click **Add phone number**.
3. Enter your business name and phone number.
4. Verify the number via SMS or phone call.
5. Once verified, the number will appear in **Phone numbers** with status **Connected**.

### Using the Meta test number (development only)

Meta provides a free test number. Select it in the **From** dropdown on the
**API Setup** page. You can send messages to up to 5 registered test recipients
for free. This is perfect for testing before going live.

---

## 6. Step 4 – Get your API Credentials

On the **WhatsApp → API Setup** page:

| Credential | Where to find it |
|---|---|
| **Phone Number ID** | Shown next to your phone number |
| **WhatsApp Business Account ID** | Shown at the top of the page |
| **Temporary Access Token** | Click **Generate access token** (expires in 24 h) |
| **Permanent Access Token** | Generate via System Users in Business Settings (recommended for production) |

### Creating a Permanent Access Token (for production)

1. Go to **Meta Business Settings** → **Users** → **System Users**.
2. Click **Add** and create a system user with *Admin* role.
3. Click **Add Assets**, select your WhatsApp app, and grant full control.
4. Click **Generate New Token**, select your app, and choose these permissions:
   - `whatsapp_business_messaging`
   - `whatsapp_business_management`
5. Copy the token and store it securely – you cannot view it again.

---

## 7. Step 5 – Set Up the Server

### Clone the repository

```bash
git clone https://github.com/YOUR_USERNAME/whatsapp_store.git
cd whatsapp_store
```

### Install dependencies

```bash
npm install
```

### Making the server publicly accessible (HTTPS required)

Meta requires your webhook URL to be **publicly reachable via HTTPS**.

**Option A – Production server**
Use a VPS (e.g. AWS EC2, DigitalOcean, Hetzner) with a domain name and an
SSL certificate (Let's Encrypt is free).

```bash
# Install certbot for Let's Encrypt
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d yourdomain.com
```

**Option B – Development (ngrok)**

[ngrok](https://ngrok.com) creates a public HTTPS tunnel to your local machine
for free. Perfect for development.

```bash
# Install ngrok
npm install -g ngrok

# Start your bot first (leave this terminal open)
npm start

# In a second terminal, start the tunnel
ngrok http 3000

# ngrok will print a URL like:
# https://abc123.ngrok.io  -> http://localhost:3000
# Use this URL as your BASE_URL in .env
```

---

## 8. Step 6 – Configure the .env file

Copy the example environment file and fill in your credentials:

```bash
cp .env.example .env
nano .env   # or use any text editor
```

Fill in all the values:

```env
# WhatsApp Business Cloud API
WHATSAPP_TOKEN=EAAbcd...         # Your permanent (or temporary) access token
WHATSAPP_PHONE_NUMBER_ID=123456  # Phone Number ID from API Setup page
WHATSAPP_VERIFY_TOKEN=my_secret  # Any secret string you choose

# Server
PORT=3000
BASE_URL=https://yourdomain.com  # or your ngrok URL

# Admin WhatsApp numbers (with country code, no + sign)
ADMIN_NUMBERS=27821234567,27831234568

# PayFast
PAYFAST_MERCHANT_ID=10000100
PAYFAST_MERCHANT_KEY=46f0cd694581a
PAYFAST_PASSPHRASE=yourpassphrase
PAYFAST_LIVE=false   # Change to 'true' when going live

# Database
DB_PATH=./data/store.db
```

### Start the server

```bash
npm start
# Or for development with auto-restart on file changes:
npm run dev
```

You should see:
```
[Server] WhatsApp Store running on port 3000
[Server] Webhook URL: http://localhost:3000/webhook
```

---

## 9. Step 7 – Import your Products (CSV)

### Edit the CSV file

Open `data/products.csv` in Excel, Google Sheets, or any text editor. Follow
the format described in [Section 14](#14-csv-format-reference).

### Run the import

```bash
# Import the default products.csv
npm run import

# Or import a specific file
node src/scripts/import-products.js /path/to/your/products.csv
```

You will see a confirmation:
```
📦 Importing products from: /home/user/whatsapp_store/data/products.csv

✅ Import complete:
   New products imported : 10
   Existing products updated: 0
```

### Updating stock via CSV

To update stock levels, simply edit the `stock` column in the CSV and run the
import again. Existing products will be updated with the new stock values.

### Importing from WhatsApp (Admin)

Once the bot is running, admin numbers can trigger a CSV import by sending:

```
admin import
```

This imports the default `data/products.csv`. To import a specific file:

```
admin import /path/to/file.csv
```

---

## 10. Step 8 – Register the Webhook

1. In your Meta App Dashboard, go to **WhatsApp → Configuration**.
2. Under **Webhook**, click **Edit**.
3. Enter:
   - **Callback URL**: `https://yourdomain.com/webhook`
   - **Verify token**: The same value as `WHATSAPP_VERIFY_TOKEN` in your `.env`
4. Click **Verify and Save**. Meta will call your server to verify it.
5. After saving, click **Manage** next to Webhook Fields.
6. Subscribe to: **messages** (tick the checkbox and click Subscribe).

> ⚠️ Your server **must be running** when you click Verify and Save.

---

## 11. Step 9 – Set Up PayFast

### Create a PayFast Merchant Account

1. Go to **[payfast.co.za](https://www.payfast.co.za)** and click **Sign Up**.
2. Choose **Merchant** account type.
3. Complete the registration and verify your email.
4. Log in and go to **Settings → Integration**.
5. Note your **Merchant ID** and **Merchant Key**.
6. Set a **Passphrase** (under Settings → Security) – this is optional but
   strongly recommended.

### Sandbox Testing

PayFast provides a free sandbox environment:

1. Register at **[sandbox.payfast.co.za](https://sandbox.payfast.co.za)**.
2. Use the sandbox Merchant ID and Key in your `.env`.
3. Keep `PAYFAST_LIVE=false`.
4. Use PayFast's test card details to make test payments.

**PayFast test card details:**
- Card number: `4000 0000 0000 0002`
- Expiry: Any future date
- CVV: Any 3 digits

### Configure ITN (Instant Transaction Notification)

PayFast sends payment confirmations to your server's `/payment/notify` endpoint.

1. In PayFast merchant settings, go to **Settings → Integration**.
2. Set **Notify URL** to: `https://yourdomain.com/payment/notify`

> This endpoint is automatically configured by the bot – no extra code needed.

### Going Live with PayFast

1. Change `PAYFAST_LIVE=true` in your `.env`.
2. Update `PAYFAST_MERCHANT_ID` and `PAYFAST_MERCHANT_KEY` with your live credentials.
3. Restart the server.

---

## 12. Step 10 – Go Live Checklist

Before taking your first live order, run through this checklist:

- [ ] Server is running on a public HTTPS URL
- [ ] `.env` has the permanent WhatsApp Access Token (not temporary)
- [ ] Webhook is registered and verified in Meta App Dashboard
- [ ] Subscribed to the **messages** webhook field
- [ ] Products have been imported from CSV
- [ ] `PAYFAST_LIVE=true` and live credentials are set
- [ ] PayFast ITN URL is set to `https://yourdomain.com/payment/notify`
- [ ] `ADMIN_NUMBERS` includes your WhatsApp number
- [ ] Tested the full flow: search → add to cart → checkout → payment
- [ ] Server is set to start automatically (e.g. via `pm2` or `systemd`)

### Keep the server running with PM2

```bash
# Install PM2 globally
npm install -g pm2

# Start the bot
pm2 start src/server.js --name whatsapp-store

# Auto-start on system reboot
pm2 startup
pm2 save

# View logs
pm2 logs whatsapp-store
```

---

## 13. Bot Commands Reference

### Customer Commands

| Command | Description |
|---|---|
| `menu` | Browse all available products |
| `hi` / `hello` / `start` | Welcome message + product list |
| `search <term>` | Search for a product |
| `add <id>` | Add product to cart |
| `add <id> <qty>` | Add multiple units to cart |
| `remove <id>` | Remove a product from cart |
| `cart` | View your current cart |
| `checkout` | Generate a PayFast payment link |
| `clear cart` | Empty your cart |
| `help` | Show all commands |

### How a Customer Shops

```
Customer: hi
Bot: 🛒 Welcome to our WhatsApp Store!
     1. Red Apple – R5.99 (100 in stock)
     2. Banana – R2.49 (150 in stock)
     ...

Customer: search milk
Bot: 🔍 Results for "milk":
     3. Full Cream Milk 2L – R28.99 (60 in stock)

Customer: add 3 2
Bot: ✅ Added 2x Full Cream Milk 2L to your cart.

Customer: cart
Bot: 🛒 Your Cart:
     • Full Cream Milk 2L x2 = R57.98
     Total: R57.98

Customer: checkout
Bot: 💳 Order WS-123456-ABC
     Total: R57.98
     Click to pay: https://sandbox.payfast.co.za/eng/process?...

[Customer pays via PayFast]

Bot: ✅ Payment Confirmed! Order WS-123456-ABC. Thank you! 🎉
```

---

## 14. CSV Format Reference

The CSV file must have a **header row** with these columns:

| Column | Required | Description | Example |
|---|---|---|---|
| `sku` | ✅ Yes | Unique product code (alphanumeric, hyphens) | `MILK-2L` |
| `name` | ✅ Yes | Product display name | `Full Cream Milk 2L` |
| `description` | No | Short description | `Fresh 2 litre milk` |
| `price` | ✅ Yes | Price in ZAR (number, no currency symbol) | `28.99` |
| `stock` | ✅ Yes | Units available | `60` |
| `image_url` | No | URL to product image | `https://...` |
| `aliases` | No | Comma-separated search aliases | `milk,full cream,2l` |

### Example CSV

```csv
sku,name,description,price,stock,image_url,aliases
MILK-2L,Full Cream Milk 2L,Fresh full cream milk 2 litre,28.99,60,,"milk,full cream,2l milk"
BREAD-WH,White Bread 700g,Sliced white bread loaf,18.49,80,,"bread,white bread,loaf"
EGGS-12,Free Range Eggs x12,Dozen free range eggs,54.99,45,,"eggs,dozen eggs,12 eggs"
```

> **Tip:** Use the provided `data/products.csv` as a starting template.

### Updating Stock

To update stock levels:
1. Edit the `stock` column in your CSV
2. Re-run `npm run import`

The import is **non-destructive**: existing data is updated, not deleted.
Products removed from the CSV are **not** deleted – set `stock` to `0` to hide
them from customers.

---

## 15. Alias Learning

The bot can **learn** that a word or phrase refers to a specific product.

### Automatic Learning

When a customer searches for a term that doesn't match any product exactly, the
bot checks if the term is close to an existing product name. If it is, the bot
asks:

```
Bot: 🔍 No exact match for "appel".
     Did you mean Red Apple? [✅ Yes] [❌ No]
```

If the customer taps **Yes**, the bot saves `"appel"` as an alias for
*Red Apple*. The next customer who searches for `"appel"` will immediately
find the product.

### Admin-managed Aliases

Admins can manually add aliases:

```
admin alias 1 fuji apple
admin alias 1 pink lady
```

### CSV Aliases

Aliases can also be defined in the `aliases` column of the CSV file (see above).

### Viewing Unrecognised Searches

As an admin, you can see what customers are searching for that returns no results:

```
admin searches
```

Use this to proactively add aliases or new products.

---

## 16. Admin Commands

Admin commands are available to numbers listed in `ADMIN_NUMBERS` in your `.env`.

| Command | Description |
|---|---|
| `admin import` | Import `data/products.csv` |
| `admin import <path>` | Import a specific CSV file |
| `admin alias <id> <alias>` | Teach the bot a new product alias |
| `admin searches` | See top unrecognised search terms |

---

## 17. Troubleshooting

### Webhook verification fails

- Ensure your server is **running and publicly accessible** via HTTPS.
- Check that `WHATSAPP_VERIFY_TOKEN` in `.env` matches what you entered in the
  Meta dashboard.
- Check server logs: `pm2 logs whatsapp-store`

### Messages are received but bot doesn't reply

- Confirm `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` are correct.
- Check that the token has not expired (temporary tokens expire in 24 hours).
- Use a permanent system user token for production.

### PayFast payment not confirmed

- Ensure your server is publicly accessible (PayFast ITN cannot reach `localhost`).
- Check that `BASE_URL` in `.env` is correct and includes `https://`.
- Test with PayFast sandbox before going live.
- Check server logs for ITN errors.

### Products not showing

- Run `npm run import` to import from `data/products.csv`.
- Ensure products have `stock > 0` (zero-stock items are hidden from customers).

### "Permission denied" on the database file

```bash
chmod 664 data/store.db
```

### Port already in use

```bash
# Find what's using port 3000
lsof -i :3000
# Kill the process
kill -9 <PID>
```

---

## Getting Help

- **Meta WhatsApp Business API docs**: https://developers.facebook.com/docs/whatsapp/cloud-api
- **PayFast integration docs**: https://developers.payfast.co.za/docs
- **Node.js docs**: https://nodejs.org/docs
