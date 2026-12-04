# PortalZip

**100% local Chrome Extension (Manifest V3)** that bulk-downloads every invoice & receipt PDF from **Stripe Customer Billing Portals** (`billing.stripe.com` — used by OpenAI, Claude, Cursor, Vercel, Supabase, Linear, Figma & 100,000+ SaaS tools) into one cleanly named `.ZIP` + accounting `.CSV`.

## Features
- **Zero servers, zero OAuth, 100% local in-browser:** PDFs are fetched using your active Chrome session and zipped locally in browser memory.
- **Auto-expands `"View more"` history** on Stripe Billing Portals.
- **Resolves `invoice.stripe.com` pages** to official `pay.stripe.com/.../pdf` links and real invoice numbers (`INV-XXXX-XXXX`).
- **Date-range filters & 4 bookkeeping filename templates** (`2026-11-01_OpenAI_8F3A12-0012.pdf`).
- **Excel / QuickBooks UTF-8 BOM CSV summary** included in every ZIP (and free standalone CSV export).
- **ExtensionPay monetization wired in:** Free tier (3 PDFs/ZIP + unlimited CSV) + \$19 one-time Pro unlock.

## Quick Commands
```bash
npm test         # Run unit tests + Python zipfile verification
npm run assets   # Regenerate PNG icons (16/32/48/128) and CWS promo images
npm run build    # Build dist/portalzip-v1.0.0-cws.zip for Chrome Web Store upload
```

## Load Locally in Chrome (30 seconds)
1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select the `extension/` folder.
3. Open any Stripe Billing Portal (e.g. ChatGPT/OpenAI → Settings → Manage Subscription → Billing Portal) and click the **PortalZip** icon.

## Publishing to Chrome Web Store
See [store/LISTING.md](store/LISTING.md) for the exact copy-paste store description, permission justifications, ExtensionPay setup, and upload steps.
