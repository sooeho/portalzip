/**
 * PortalZip on-demand page scanner (injected into active tab via chrome.scripting).
 * Reads invoice links from billing.stripe.com or any billing history page locally.
 */
(function () {
  "use strict";

  function getRowText(anchor) {
    const row = anchor.closest(
      'tr, [role="row"], li, article, [data-testid*="invoice"], [data-testid*="Invoice"], [class*="Invoice"], [class*="invoice"], [class*="Row"], [class*="row"]'
    );
    if (row && row.innerText && row.innerText.length <= 500) {
      return row.innerText;
    }
    // Walk up up to 4 ancestors for React/Tailwind div-grid tables (e.g. claude.ai, Vercel, Linear)
    let el = anchor.parentElement;
    for (let depth = 0; depth < 4 && el; depth++) {
      const txt = (el.innerText || "").trim();
      if (txt.length > 500) break;
      if (PortalZipParser.parseInvoiceDate(txt) || PortalZipParser.parseAmount(txt).amount) {
        return txt;
      }
      el = el.parentElement;
    }
    const parent = anchor.parentElement;
    if (parent && parent.innerText && parent.innerText.length <= 300) {
      return parent.innerText;
    }
    return anchor.innerText || anchor.getAttribute("aria-label") || "";
  }

  function getHeadingText() {
    // Stripe Customer Billing Portal places the merchant brand in header/h1/img[alt]
    const selectors = [
      'header h1',
      'header [data-testid*="business"]',
      'header img[alt]',
      'h1',
      '[data-testid*="merchant"]',
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const txt = el.tagName === "IMG" ? el.getAttribute("alt") : el.innerText;
      if (txt && txt.trim().length >= 2 && txt.trim().length <= 60) {
        return txt.trim();
      }
    }
    return "";
  }

  function scanCurrentPage() {
    const anchors = Array.from(document.querySelectorAll("a[href]"));
    const descriptors = anchors.map((a) => ({
      href: a.href || a.getAttribute("href") || "",
      text: (a.innerText || a.getAttribute("aria-label") || a.getAttribute("title") || "").trim(),
      rowText: getRowText(a),
    }));

    return PortalZipParser.extractInvoicesFromLinkDescriptors(descriptors, {
      url: window.location.href,
      title: document.title || "",
      headingText: getHeadingText(),
    });
  }

  function findExpandButton() {
    const buttons = Array.from(document.querySelectorAll('button, a[role="button"]'));
    for (const btn of buttons) {
      if (btn.disabled) continue;
      const rect = btn.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      const text = (btn.innerText || btn.textContent || "").trim().toLowerCase();
      if (/^(view more|show more|load more|more invoices|see more)$/.test(text)) {
        return btn;
      }
    }
    return null;
  }

  async function expandAllRows(maxClicks) {
    const limit = Number.isFinite(maxClicks) ? maxClicks : 25;
    let clicks = 0;
    for (let i = 0; i < limit; i++) {
      const btn = findExpandButton();
      if (!btn) break;
      const beforeCount = document.querySelectorAll("a[href]").length;
      btn.click();
      clicks++;
      await new Promise((r) => setTimeout(r, 900));
      const afterCount = document.querySelectorAll("a[href]").length;
      if (afterCount <= beforeCount && !findExpandButton()) break;
    }
    return { clicks, scan: scanCurrentPage() };
  }

  async function fetchSameOriginPdfBase64(url) {
    const res = await fetch(url, { method: "GET", credentials: "include", redirect: "follow" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    const u8 = new Uint8Array(buf);
    if (!PortalZipParser.isValidPdfBytes(u8)) {
      throw new Error("Not a valid PDF");
    }
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < u8.length; i += chunk) {
      binary += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
    }
    return { ok: true, bytesBase64: btoa(binary), byteLength: u8.length };
  }

  globalThis.__PORTALZIP_SCANNER__ = {
    scanCurrentPage,
    expandAllRows,
    fetchSameOriginPdfBase64,
  };
})();
