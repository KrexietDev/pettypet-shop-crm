<?php
declare(strict_types=1);

const DB_HOST = 'localhost';
const DB_NAME = 'pettypet_crm';
const DB_USER = 'pettypet_user';
const DB_PASS = 'change_me';
const JWT_SECRET = 'change_this_long_random_secret';
const SITE_URL = 'https://pettypet.pet';
// Optional: explicit CORS whitelist. When omitted, SITE_URL (+ www) and the
// API's own host are allowed automatically.
// const ALLOWED_ORIGINS = ['https://pettypet.pet', 'https://crm.pettypet.pet'];
// Cloudflare Turnstile secret key (dashboard.cloudflare.com -> Turnstile).
// Empty = captcha check is skipped, so login keeps working until you set it.
const TURNSTILE_SECRET_KEY = '';
const MERCHANT_BRAND = 'Petty Pet';
const MERCHANT_GOOGLE_CATEGORY = 'Animals & Pet Supplies > Pet Supplies > Pet Grooming Supplies';
