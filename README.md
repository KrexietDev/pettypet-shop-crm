# PettyPet CRM

Back office for PettyPet, an online pet grooming supplies shop: orders from the CRM and from
the shop site, clients, product catalogue, promotions and bundles, reviews, expenses,
salaries and analytics. The same PHP API also serves the public shop site.

React 19 · Vite · Tailwind CSS 4 · Recharts · PHP 8 · MySQL

## Features

- Orders: line items with per-line discounts, bundles, delivery (Nova Poshta, Ukrposhta, pickup), payment status
- Website orders: leads from the shop site, turned into a CRM order and a client in one click
- Products: variants with prices and sale windows, photo uploads, a rich-text description editor
- Promotions: percent or fixed sale prices with start/end dates; bundles with their own price
- Google Merchant feed generated from the catalogue
- Expenses, salaries and analytics with Excel and PDF export

## How it works

- **Prices come from the database**: a public order sends only product, variant and quantity;
  the API prices it, sale window included. Lines already in an order keep the price the customer saw.
- **Public endpoints are capped**: rate limit per IP, a limit on lines and quantity, input trimmed to column sizes.
- **Product descriptions are sanitized on save** (tag allowlist, all attributes dropped)
  because the shop renders them as HTML.
- **Auth**: HS256 JWT with a password fingerprint, so a password change ends old sessions;
  login rate limit and optional Cloudflare Turnstile. The API refuses to start without a real `JWT_SECRET`.
- **Uploads**: MIME checked from file contents, random file names, fixed extensions.
- **Schema changes**: applied once per schema version on a live database, plus backfills for older rows.

## Run locally

Needs Node.js 22, PHP 8.1+ with `pdo_mysql`, and MySQL.

```bash
cd crm-client
npm install
npm run dev
```

Copy `crm-client/public/api/config.example.php` to `config.php` and fill in the DB access,
a random `JWT_SECRET` (24+ characters) and, optionally, the Turnstile key.
A fresh database gets the tables and an `admin` / `1234` user on the first request;
the CRM asks to change that password after login.

## Tests

```bash
cd crm-client
npm test                 # Vitest: sale and discount logic
php tests/api.test.php   # API helpers: HTML sanitizer, money, discounts, sale prices, dates
```

GitHub Actions runs lint, both test suites, a PHP syntax check and the build on every push.

## Deploy

Step-by-step guide for Apache + PHP hosting (FastPanel): [`crm-client/FASTPANEL.md`](crm-client/FASTPANEL.md).

---

© KrexietDev. All rights reserved. The code is published as a portfolio sample.
