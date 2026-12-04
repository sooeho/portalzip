/**
 * Pure invoice extraction, Stripe URL normalization, date/currency parsing,
 * filename templating, CSV formatting, and PDF verification helpers.
 */
(function (root) {
  "use strict";

  const MONTHS = {
    jan: 1, january: 1,
    feb: 2, february: 2,
    mar: 3, march: 3,
    apr: 4, april: 4,
    may: 5,
    jun: 6, june: 6,
    jul: 7, july: 7,
    aug: 8, august: 8,
    sep: 9, sept: 9, september: 9,
    oct: 10, october: 10,
    nov: 11, november: 11,
    dec: 12, december: 12,
  };

  const CURRENCY_SYMBOLS = {
    "$": "USD",
    "US$": "USD",
    "CA$": "CAD",
    "A$": "AUD",
    "AU$": "AUD",
    "NZ$": "NZD",
    "€": "EUR",
    "£": "GBP",
    "¥": "JPY",
    "₹": "INR",
    "CHF": "CHF",
  };

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  /**
   * Parse common invoice date formats into YYYY-MM-DD (or null if unrecognized).
   * Handles: "2026-11-01", "Nov 1, 2026", "November 1, 2026", "1 Nov 2026", "11/01/2026".
   */
  function parseInvoiceDate(text) {
    if (!text) return null;
    const s = String(text).trim();

    // ISO YYYY-MM-DD
    const iso = s.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
    if (iso) {
      const y = Number(iso[1]), m = Number(iso[2]), d = Number(iso[3]);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return `${y}-${pad2(m)}-${pad2(d)}`;
    }

    // Month DD, YYYY (e.g. "Nov 1, 2026" or "Nov 01 2026")
    const mdy = s.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/);
    if (mdy) {
      const m = MONTHS[mdy[1].toLowerCase()];
      const d = Number(mdy[2]), y = Number(mdy[3]);
      if (m && d >= 1 && d <= 31) return `${y}-${pad2(m)}-${pad2(d)}`;
    }

    // DD Month YYYY (e.g. "01 Nov 2026")
    const dmy = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(20\d{2})\b/);
    if (dmy) {
      const m = MONTHS[dmy[2].toLowerCase()];
      const d = Number(dmy[1]), y = Number(dmy[3]);
      if (m && d >= 1 && d <= 31) return `${y}-${pad2(m)}-${pad2(d)}`;
    }

    // MM/DD/YYYY (US default)
    const slash = s.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/);
    if (slash) {
      const a = Number(slash[1]), b = Number(slash[2]), y = Number(slash[3]);
      if (a >= 1 && a <= 12 && b >= 1 && b <= 31) return `${y}-${pad2(a)}-${pad2(b)}`;
      if (b >= 1 && b <= 12 && a >= 1 && a <= 31) return `${y}-${pad2(b)}-${pad2(a)}`;
    }

    return null;
  }

  /**
   * Extract amount string and ISO currency code from row text.
   */
  function parseAmount(text) {
    if (!text) return { amount: "", currency: "", display: "" };
    const s = String(text);
    const m = s.match(/(US\$|CA\$|AU\$|NZ\$|A\$|\$|€|£|¥|₹|CHF)\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/);
    if (m) {
      const sym = m[1];
      const num = m[2].replace(/,/g, "");
      const cur = CURRENCY_SYMBOLS[sym] || "USD";
      return { amount: num, currency: cur, display: `${sym}${m[2]}` };
    }
    const iso = s.match(/\b([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)\s*(USD|EUR|GBP|CAD|AUD|CHF|JPY)\b/i);
    if (iso) {
      const num = iso[1].replace(/,/g, "");
      const cur = iso[2].toUpperCase();
      return { amount: num, currency: cur, display: `${iso[1]} ${cur}` };
    }
    return { amount: "", currency: "", display: "" };
  }

  /**
   * Extract status label (Paid, Open, Draft, Void, Refunded) from row text.
   */
  function parseStatus(text) {
    if (!text) return "";
    const m = String(text).match(/\b(Paid|Open|Past due|Uncollectible|Void|Draft|Refunded|Pending|Succeeded)\b/i);
    return m ? m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase() : "";
  }

  /**
   * Extract an invoice number (e.g. INV-2026-001, 8F3A12C4-0012, #12345) from text or URL.
   */
  function parseInvoiceId(text, url) {
    const s = String(text || "");
    const m1 = s.match(/\b([A-Z0-9]{6,12}-\d{3,6})\b/);
    if (m1) return m1[1];
    const m2 = s.match(/\b(INV[-_#]?[A-Z0-9-]{3,20})\b/i);
    if (m2) return m2[1].toUpperCase();
    const m3 = s.match(/\b(?:Invoice|Receipt)\s*#?\s*([A-Z0-9-]{4,20})\b/i);
    if (m3) return m3[1];
    if (url) {
      try {
        const u = new URL(url);
        const parts = u.pathname.split("/").filter(Boolean);
        const last = parts[parts.length - 1] || "";
        if (last && last !== "pdf" && last.length >= 6) {
          return last.replace(/\.pdf$/i, "").slice(-10);
        }
        if (parts.length >= 2) {
          return parts[parts.length - 2].slice(-10);
        }
      } catch (_) {}
    }
    return "";
  }

  /**
   * Convert a Stripe hosted invoice URL into its direct PDF endpoint.
   * Example:
   *   https://invoice.stripe.com/i/acct_123/live_abc?s=ap
   * -> https://pay.stripe.com/invoice/acct_123/live_abc/pdf?s=ap
   */
  function normalizeStripePdfUrl(url) {
    if (!url) return null;
    try {
      const u = new URL(url);
      if (u.hostname === "pay.stripe.com" && u.pathname.includes("/pdf")) {
        return u.toString();
      }
      if (u.hostname === "invoice.stripe.com") {
        const m = u.pathname.match(/^\/i\/([^/]+)\/([^/]+)\/?$/);
        if (m) {
          const qs = u.search || "";
          return `https://pay.stripe.com/invoice/${m[1]}/${m[2]}/pdf${qs}`;
        }
      }
    } catch (_) {}
    return null;
  }

  /**
   * Extract an official invoice number from an HTTP Content-Disposition header, e.g.:
   *   attachment; filename="Invoice-8F3A12C4-0012.pdf" -> "8F3A12C4-0012"
   */
  function parseContentDispositionInvoiceId(headerValue) {
    if (!headerValue) return null;
    const s = String(headerValue);
    const m = s.match(/filename\*?=(?:UTF-8''|")?([^";\r\n]+)/i);
    if (!m) return null;
    let fname = m[1].trim().replace(/^["']|["']$/g, "");
    try {
      fname = decodeURIComponent(fname);
    } catch (_) {}
    const base = fname.replace(/\.pdf$/i, "").replace(/^(?:Invoice|Receipt)[-_ ]+/i, "").trim();
    return base || null;
  }

  /**
   * Parse a Stripe hosted invoice HTML page (invoice.stripe.com/i/...) to extract
   * direct PDF / receipt URLs and official invoice number / vendor name.
   */
  function parseStripeHostedInvoiceHtml(html, baseUrl) {
    if (!html) return { invoicePdfUrl: null, receiptPdfUrl: null, invoiceNumber: null, vendor: null };
    const decoded = String(html).replace(/\\u002F/gi, "/").replace(/\\\//g, "/").replace(/&amp;/g, "&");

    let invoicePdfUrl = null;
    let receiptPdfUrl = null;

    const invMatch = decoded.match(/https:\/\/pay\.stripe\.com\/invoice\/[^\s"'<>\\]+?\/pdf(?:\?[^\s"'<>\\]*)?/i);
    if (invMatch) invoicePdfUrl = invMatch[0];

    const recMatch = decoded.match(/https:\/\/pay\.stripe\.com\/receipts\/[^\s"'<>\\]+/i);
    if (recMatch) receiptPdfUrl = recMatch[0];

    if (!invoicePdfUrl && baseUrl) {
      invoicePdfUrl = normalizeStripePdfUrl(baseUrl);
    }

    let invoiceNumber = null;
    const numJson = decoded.match(/"invoice_number"\s*:\s*"([^"]+)"/i) || decoded.match(/"number"\s*:\s*"([A-Z0-9-]{6,24})"/i);
    if (numJson) {
      invoiceNumber = numJson[1];
    } else {
      const numText = decoded.match(/Invoice\s+number[^A-Z0-9]{1,20}([A-Z0-9]{4,12}-\d{3,6})/i);
      if (numText) invoiceNumber = numText[1];
    }

    let vendor = null;
    const vendorJson = decoded.match(/"account_name"\s*:\s*"([^"]{2,60})"/i) || decoded.match(/"merchant_name"\s*:\s*"([^"]{2,60})"/i);
    if (vendorJson) vendor = vendorJson[1].trim();

    return { invoicePdfUrl, receiptPdfUrl, invoiceNumber, vendor };
  }

  /**
   * Detect the portal kind and clean vendor name from a URL + page title / header text.
   */
  function detectPortal(url, title, headingText) {
    let host = "";
    try {
      host = new URL(url).hostname.toLowerCase();
    } catch (_) {}

    let portalType = "universal";
    if (host === "billing.stripe.com") portalType = "stripe_portal";
    else if (host === "invoice.stripe.com") portalType = "stripe_invoice";
    else if (host === "dashboard.stripe.com") portalType = "stripe_dashboard";
    else if (host.endsWith("openai.com")) portalType = "openai";
    else if (host.endsWith("anthropic.com") || host.endsWith("claude.ai")) portalType = "anthropic";
    else if (host.endsWith("github.com")) portalType = "github";

    let vendor = "";
    const candidates = [headingText, title];
    for (const raw of candidates) {
      if (!raw) continue;
      const cleaned = String(raw)
        .replace(/\b(Billing\s*Portal|Customer\s*Portal|Invoice\s*History|Manage\s*Billing|Stripe|Billing|Invoices)\b/gi, "")
        .replace(/[|–—·:-]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (cleaned.length >= 2 && cleaned.length <= 48) {
        vendor = cleaned;
        break;
      }
    }
    if (!vendor && host) {
      const parts = host.replace(/^www\./, "").split(".");
      vendor = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
      vendor = vendor.charAt(0).toUpperCase() + vendor.slice(1);
    }
    return { portalType, vendor: vendor || "Vendor" };
  }

  /**
   * Check whether a link looks like an invoice/receipt document link.
   */
  function isInvoiceLink(href, linkText) {
    if (!href) return false;
    const h = String(href).toLowerCase();
    const t = String(linkText || "").toLowerCase();
    if (h.startsWith("javascript:") || h.startsWith("mailto:") || h.startsWith("#")) return false;
    if (h.includes("invoice.stripe.com/i/")) return true;
    if (h.includes("pay.stripe.com/invoice/") || h.includes("pay.stripe.com/receipts/")) return true;
    if (h.includes("files.stripe.com/")) return true;
    if (/\.pdf(?:[?#]|$)/i.test(h)) return true;
    if (/(?:invoice|receipt|statement|billing).*(?:pdf|download)/i.test(h)) return true;
    if (/(?:download\s*pdf|download\s*invoice|download\s*receipt|view\s*invoice)/i.test(t) && h.startsWith("http")) return true;
    return false;
  }

  /**
   * Extract normalized invoice items from a list of anchor descriptors:
   *   [{ href, text, rowText }]
   * Pure function (DOM-independent) so it can be thoroughly unit-tested in Node.
   */
  function extractInvoicesFromLinkDescriptors(descriptors, pageMeta) {
    const { portalType, vendor } = detectPortal(
      pageMeta.url || "",
      pageMeta.title || "",
      pageMeta.headingText || ""
    );

    const seen = new Set();
    const items = [];

    for (const d of descriptors || []) {
      const href = d.href || "";
      if (!isInvoiceLink(href, d.text)) continue;

      let absUrl = href;
      try {
        absUrl = new URL(href, pageMeta.url || "https://billing.stripe.com/").toString();
      } catch (_) {
        continue;
      }

      const dedupeKey = absUrl.split("#")[0];
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const combinedText = `${d.rowText || ""} ${d.text || ""}`.replace(/\s+/g, " ").trim();
      const date = parseInvoiceDate(combinedText) || "";
      const { amount, currency, display } = parseAmount(combinedText);
      const status = parseStatus(combinedText);
      const invoiceId = parseInvoiceId(combinedText, absUrl);
      const directPdfUrl = normalizeStripePdfUrl(absUrl) || (/\.pdf(?:[?#]|$)/i.test(absUrl) ? absUrl : null);
      const isStripeHosted = absUrl.includes("invoice.stripe.com/i/");

      items.push({
        id: `inv_${items.length + 1}`,
        vendor,
        portalType,
        date,
        amount,
        currency,
        amountDisplay: display,
        status,
        invoiceId,
        sourceUrl: absUrl,
        directPdfUrl,
        isStripeHosted,
        label: (d.text || "").trim().slice(0, 80) || invoiceId || date || "Invoice",
      });
    }

    // Sort newest first when dates are present
    items.sort((a, b) => {
      if (a.date && b.date) return b.date.localeCompare(a.date);
      if (a.date) return -1;
      if (b.date) return 1;
      return 0;
    });

    return { portalType, vendor, invoices: items };
  }

  /**
   * Filter invoices by optional inclusive YYYY-MM-DD startDate and endDate.
   */
  function filterByDateRange(invoices, startDate, endDate) {
    return (invoices || []).filter((inv) => {
      if (!startDate && !endDate) return true;
      if (!inv.date) return true; // Keep undated items so users never silently lose an invoice
      if (startDate && inv.date < startDate) return false;
      if (endDate && inv.date > endDate) return false;
      return true;
    });
  }

  /**
   * Sanitize a string for safe cross-platform filenames (Windows/macOS/Linux).
   */
  function sanitizeSegment(str, fallback) {
    const cleaned = String(str || "")
      .normalize("NFKD")
      .replace(/[^\w.\-$]+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^[_\-.]+|[_\-.]+$/g, "")
      .slice(0, 48);
    return cleaned || fallback || "item";
  }

  /**
   * Build a clean, collision-free PDF filename from template tokens:
   *   {date}, {vendor}, {id}, {amount}, {currency}
   */
  function formatFilename(inv, template, usedNames) {
    const tpl = template || "{date}_{vendor}_{id}.pdf";
    const dateSeg = sanitizeSegment(inv.date, "undated");
    const vendorSeg = sanitizeSegment(inv.vendor, "Vendor");
    const idSeg = sanitizeSegment(inv.invoiceId, inv.id || "invoice");
    const amtSeg = sanitizeSegment(inv.amount ? `${inv.currency || "USD"}${inv.amount}` : "", "amt");
    const curSeg = sanitizeSegment(inv.currency, "USD");

    let name = tpl
      .replace(/\{date\}/gi, dateSeg)
      .replace(/\{vendor\}/gi, vendorSeg)
      .replace(/\{id\}/gi, idSeg)
      .replace(/\{amount\}/gi, amtSeg)
      .replace(/\{currency\}/gi, curSeg);

    name = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/_+/g, "_");
    if (!name.toLowerCase().endsWith(".pdf")) name += ".pdf";

    if (usedNames instanceof Set) {
      let candidate = name;
      let counter = 2;
      while (usedNames.has(candidate.toLowerCase())) {
        candidate = name.replace(/\.pdf$/i, `_${counter}.pdf`);
        counter++;
      }
      usedNames.add(candidate.toLowerCase());
      return candidate;
    }
    return name;
  }

  function csvCell(val) {
    const s = String(val == null ? "" : val);
    if (/[",\r\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  /**
   * Build an Excel-friendly RFC-4180 CSV summary with UTF-8 BOM.
   */
  function buildSummaryCsv(rows) {
    const headers = ["date", "vendor", "invoice_id", "amount", "currency", "status", "filename", "source_url"];
    const lines = [headers.join(",")];
    for (const r of rows || []) {
      lines.push([
        csvCell(r.date || ""),
        csvCell(r.vendor || ""),
        csvCell(r.invoiceId || ""),
        csvCell(r.amount || ""),
        csvCell(r.currency || ""),
        csvCell(r.status || ""),
        csvCell(r.filename || ""),
        csvCell(r.sourceUrl || ""),
      ].join(","));
    }
    return "\uFEFF" + lines.join("\r\n") + "\r\n";
  }

  /**
   * Verify that downloaded bytes start with a valid PDF header (%PDF-).
   */
  function isValidPdfBytes(bytes) {
    if (!bytes || bytes.length < 5) return false;
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    // Allow minor leading whitespace before %PDF-
    for (let i = 0; i <= Math.min(16, u8.length - 5); i++) {
      if (u8[i] === 0x25 && u8[i + 1] === 0x50 && u8[i + 2] === 0x44 && u8[i + 3] === 0x46 && u8[i + 4] === 0x2d) {
        return true;
      }
    }
    return false;
  }

  /**
   * Compute free-tier vs Pro download slice.
   */
  function applyLicenseLimit(selectedInvoices, isPaid, freeLimit) {
    const list = selectedInvoices || [];
    const limit = Number.isFinite(freeLimit) ? freeLimit : 3;
    if (isPaid || list.length <= limit) {
      return { allowed: list, lockedCount: 0 };
    }
    return { allowed: list.slice(0, limit), lockedCount: list.length - limit };
  }

  const api = {
    parseInvoiceDate,
    parseAmount,
    parseStatus,
    parseInvoiceId,
    normalizeStripePdfUrl,
    parseContentDispositionInvoiceId,
    parseStripeHostedInvoiceHtml,
    detectPortal,
    isInvoiceLink,
    extractInvoicesFromLinkDescriptors,
    filterByDateRange,
    sanitizeSegment,
    formatFilename,
    buildSummaryCsv,
    isValidPdfBytes,
    applyLicenseLimit,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PortalZipParser = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : self);
