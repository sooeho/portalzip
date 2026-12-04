# Chrome Web Store Listing Copy & 5-Minute Launch Guide

## 1. Store Listing Metadata (Copy-Paste into Chrome Web Store Developer Dashboard)

**Extension Name:**
`PortalZip — Stripe Billing Portal Bulk Invoice & Receipt Downloader`

**Short Summary (132 chars max — 129 chars):**
`Bulk download all invoices & receipts from Stripe Billing Portals (OpenAI, Claude, Cursor, SaaS) into one named ZIP + CSV. Local.`

**Category:**
`Productivity` (or `Workflow & Planning`)

**Detailed Description:**
```text
Stop clicking "Download PDF" 50 times every quarter or tax season.

PortalZip bulk-downloads every invoice and receipt PDF from Stripe Customer Billing Portals (billing.stripe.com) — used by OpenAI / ChatGPT, Anthropic / Claude, Cursor, Vercel, Supabase, Midjourney, Linear, Figma, ElevenLabs, Notion, and 100,000+ other SaaS tools — and bundles them into one cleanly named .ZIP archive plus an Excel / QuickBooks summary CSV.

KEY FEATURES
• Built for Stripe Customer Billing Portals: auto-detects invoice history rows, expands "View more" pagination automatically, resolves hosted Stripe invoice pages (invoice.stripe.com), and grabs every official invoice PDF.
• Also works on universal web billing pages with direct PDF invoice/receipt links.
• Date-range filtering: filter by All, This Year, Last 90 Days, Last 12 Months, or a custom From/To date range.
• Clean bookkeeping filenames: choose from 4 templates (e.g. 2026-11-01_OpenAI_8F3A12-0012.pdf) with automatic duplicate handling.
• Accounting summary CSV included: UTF-8 Excel-ready CSV with date, vendor, invoice ID, amount, currency, status, and filename.
• 100% local & private: runs entirely in your Chrome browser using your existing session. No account, no OAuth, no cloud upload, zero servers.

TRANSPARENT PRICING
• Free: up to 3 PDFs per ZIP export + unlimited CSV table exports forever.
• Pro ($19 one-time, no subscription): unlimited PDFs per ZIP archive across all your SaaS billing portals. Buy once and expense it to your business.

PRIVACY
Your invoices never leave your computer. PortalZip has no backend servers and collects zero browsing or financial data.

Disclaimer: PortalZip is an independent tool and is not affiliated with, endorsed by, or sponsored by Stripe, Inc.
```

---

## 2. Exact Chrome Web Store Permission Justifications (Copy-Paste in "Privacy practices" tab)

- **`activeTab`**: Used only when the user clicks the PortalZip toolbar icon to inspect visible invoice links on the current billing portal tab.
- **`scripting`**: Used to inject the local invoice scanner into the active tab on user click (to read invoice links, optionally click "View more", and download same-origin PDFs).
- **`storage`**: Used to save the user's preferred filename format locally and to store ExtensionPay Pro license status.
- **`downloads`**: Used to save the locally assembled `.zip` archive and `.csv` summary file to the user's Downloads folder.
- **Host permissions (`billing.stripe.com`, `invoice.stripe.com`, `pay.stripe.com`, `files.stripe.com`, `*.amazonaws.com`)**: Required so the background service worker can fetch Stripe invoice PDFs locally and follow Stripe's `303` redirect to its S3 PDF storage (`stripe-upload-api.s3.*.amazonaws.com`) without CORS blocks.
- **Optional host permissions (`https://*/*`)**: Never requested at install; only requested on-demand for a specific non-Stripe billing portal if its download links redirect cross-origin.
- **Remote code**: **No** (all code including `ExtPay.js` and the ZIP builder is bundled inside the extension package).

---

## 3. Exact 5-Minute Publish Checklist (Only Steps Requiring Your Own Account/ID)

1. **Enable GitHub Pages** on this repo (`Settings -> Pages -> Source: main /docs`) so your live privacy policy URL (`https://sooeho.github.io/portalzip/privacy.html`) is active.
2. **Create a free ExtensionPay account** at https://extensionpay.com (connect your Stripe account for payouts):
   - Register extension ID `portalzip` (or update `EXTPAY_ID` in `extension/config.js` to match the ID you pick).
   - Add a **\$19 one-time** plan (and optional **\$9/month** plan if desired).
3. **Rebuild the ZIP** if you changed `EXTPAY_ID`:
   ```bash
   npm run build
   ```
4. **Upload to Chrome Web Store** (https://chrome.google.com/webstore/devconsole — \$5 one-time developer registration):
   - Upload `dist/portalzip-v1.0.0-cws.zip`
   - Upload `store/screenshot-1280x800.png` and `store/promo-440x280.png`
   - Paste the description, privacy URL (`https://sooeho.github.io/portalzip/privacy.html`), and permission justifications above.
   - Click **Submit for review** (usually approved in 1–3 business days).
5. **Also publish FREE (\$0) on Firefox Add-ons (AMO) & Microsoft Edge Add-ons:**
   - **Firefox AMO** (https://addons.mozilla.org/developers/ — **\$0 fee**): upload `dist/portalzip-v1.0.0-firefox.zip` + same description & screenshots.
   - **Microsoft Edge Add-ons** (https://partner.microsoft.com/en-us/dashboard/microsoftedge — **\$0 fee**): upload the exact same `dist/portalzip-v1.0.0-cws.zip` + same description & screenshots.
