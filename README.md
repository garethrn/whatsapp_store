# WhatsApp Store Bot

A WhatsApp Business bot that turns your WhatsApp number into an online store with alias learning, CSV-based product management, and PayFast payments.

## Features

- 🛒 **Product catalogue** – browse, search, and add items to a cart
- 🔤 **Alias learning** – the bot learns customer search terms and maps them to products
- 📁 **CSV import** – add or update products and stock levels via a CSV file
- 💳 **PayFast payments** – secure checkout with South Africa's leading payment gateway
- 🔔 **Instant payment confirmation** – customers receive a WhatsApp message when payment is confirmed
- 🛠️ **Admin commands** – manage products and aliases directly from WhatsApp

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env with your WhatsApp API token, PayFast credentials, etc.

# 3. Import products from CSV
npm run import

# 4. Start the bot
npm start
```

## Project Structure

```
whatsapp_store/
├── src/
│   ├── server.js              # Express webhook server (entry point)
│   ├── bot/
│   │   ├── handler.js         # Message handling & alias learning logic
│   │   └── whatsapp.js        # WhatsApp Cloud API client
│   ├── store/
│   │   ├── products.js        # Product CRUD
│   │   ├── aliases.js         # Alias management
│   │   ├── cart.js            # Shopping cart
│   │   └── csv-import.js      # CSV import for products & stock
│   ├── payments/
│   │   └── payfast.js         # PayFast payment integration
│   ├── database/
│   │   └── db.js              # SQLite database setup
│   └── scripts/
│       └── import-products.js # CLI import tool
├── data/
│   └── products.csv           # Sample product catalogue
├── docs/
│   └── INSTALLATION.md        # Complete dummies installation guide
├── tests/
│   └── store.test.js          # Unit tests (31 tests)
├── .env.example               # Environment variable template
└── package.json
```

## Documentation

📖 See [docs/INSTALLATION.md](docs/INSTALLATION.md) for the **complete step-by-step
dummies guide** covering:

- Creating a Meta Business Account and WhatsApp App
- Connecting a Business Phone Number
- Obtaining API credentials
- Configuring and deploying the server
- Importing products via CSV
- Registering the webhook
- Setting up PayFast for payments
- Going live checklist
- Admin commands reference
- CSV format reference
- Troubleshooting guide

## CSV Format

Update your products by editing `data/products.csv`:

```csv
sku,name,description,price,stock,image_url,aliases
MILK-2L,Full Cream Milk 2L,Fresh milk 2 litre,28.99,60,,"milk,full cream,2l milk"
EGGS-12,Free Range Eggs x12,Dozen free range eggs,54.99,45,,"eggs,dozen eggs"
```

Then run `npm run import` to apply the changes.

## Running Tests

```bash
npm test
```

## License

MIT
