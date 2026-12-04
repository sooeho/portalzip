/**
 * PortalZip central configuration.
 * Before publishing to Chrome Web Store:
 * 1. Register your extension ID on https://extensionpay.com (free, 2 minutes)
 * 2. Replace EXTPAY_ID below with the exact ID you chose on ExtensionPay
 * 3. Update SUPPORT_EMAIL and PRIVACY_URL if you use a custom domain
 */
const PORTALZIP_CONFIG = {
  EXTPAY_ID: "portalzip",
  FREE_INVOICE_LIMIT: 3,
  PRO_PRICE_LABEL: "$19 one-time",
  DEFAULT_VENDOR: "Vendor",
  FETCH_DELAY_MS: 220,
  MAX_EXPAND_CLICKS: 25,
  PRIVACY_URL: "https://sooeho.github.io/portalzip/privacy.html",
  HOMEPAGE_URL: "https://sooeho.github.io/portalzip/",
};

if (typeof globalThis !== "undefined") {
  globalThis.PORTALZIP_CONFIG = PORTALZIP_CONFIG;
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = PORTALZIP_CONFIG;
}
