/**
 * PortalZip MV3 Background Service Worker.
 * Handles ExtensionPay license checks and cross-origin Stripe invoice PDF resolution/fetching.
 * Strictly 100% local: invoice PDFs are never sent to any third-party server.
 */
importScripts("config.js", "lib/ExtPay.js", "lib/parser.js");

const _bootExtPay = ExtPay(PORTALZIP_CONFIG.EXTPAY_ID);
_bootExtPay.startBackground();

function getExtPay() {
  return ExtPay(PORTALZIP_CONFIG.EXTPAY_ID);
}

function uint8ToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function fetchPdfBytes(url, includeCreds) {
  const res = await fetch(url, {
    method: "GET",
    credentials: includeCreds ? "include" : "omit",
    redirect: "follow",
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching PDF`);
  }
  const buf = await res.arrayBuffer();
  const u8 = new Uint8Array(buf);
  if (!PortalZipParser.isValidPdfBytes(u8)) {
    throw new Error("Response was not a valid PDF (may require login)");
  }
  return u8;
}

async function resolveAndFetchInvoice(invoice) {
  const sourceUrl = invoice.sourceUrl;
  let invoiceNumber = invoice.invoiceId || "";
  let vendor = invoice.vendor || "";
  let pdfUrl = invoice.directPdfUrl || null;

  // For Stripe hosted invoice pages (invoice.stripe.com/i/...), parse HTML first to capture
  // the official invoice number, merchant name, and exact signed pay.stripe.com PDF URL.
  if (invoice.isStripeHosted || (sourceUrl && sourceUrl.includes("invoice.stripe.com/i/"))) {
    try {
      const htmlRes = await fetch(sourceUrl, { method: "GET", credentials: "include", redirect: "follow" });
      if (htmlRes.ok) {
        const html = await htmlRes.text();
        const parsed = PortalZipParser.parseStripeHostedInvoiceHtml(html, sourceUrl);
        if (parsed.invoicePdfUrl) pdfUrl = parsed.invoicePdfUrl;
        else if (parsed.receiptPdfUrl) pdfUrl = parsed.receiptPdfUrl;
        if (parsed.invoiceNumber) invoiceNumber = parsed.invoiceNumber;
        if (parsed.vendor) vendor = parsed.vendor;
      }
    } catch (_) {
      // Fall back to deterministic URL mapping below
    }
    if (!pdfUrl) {
      pdfUrl = PortalZipParser.normalizeStripePdfUrl(sourceUrl);
    }
  }

  const targetUrl = pdfUrl || sourceUrl;
  if (!targetUrl) {
    throw new Error("No downloadable PDF URL found");
  }

  let bytes;
  try {
    bytes = await fetchPdfBytes(targetUrl, true);
  } catch (err) {
    // Retry without credentials in case CORS/cookie rules reject credentialed Stripe CDN fetch
    bytes = await fetchPdfBytes(targetUrl, false);
  }

  return {
    ok: true,
    bytesBase64: uint8ToBase64(bytes),
    byteLength: bytes.length,
    invoiceNumber,
    vendor,
    resolvedUrl: targetUrl,
  };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || !msg.type) return false;

  if (msg.type === "GET_LICENSE") {
    (async () => {
      try {
        const extpay = getExtPay();
        const user = await extpay.getUser();
        sendResponse({
          ok: true,
          paid: Boolean(user && user.paid),
          email: (user && user.email) || null,
          plan: (user && user.plan) || null,
        });
      } catch (err) {
        sendResponse({ ok: false, paid: false, error: String(err && err.message || err) });
      }
    })();
    return true;
  }

  if (msg.type === "OPEN_PAYMENT") {
    try {
      getExtPay().openPaymentPage();
      sendResponse({ ok: true });
    } catch (err) {
      sendResponse({ ok: false, error: String(err && err.message || err) });
    }
    return false;
  }

  if (msg.type === "OPEN_LOGIN") {
    try {
      getExtPay().openLoginPage();
      sendResponse({ ok: true });
    } catch (err) {
      sendResponse({ ok: false, error: String(err && err.message || err) });
    }
    return false;
  }

  if (msg.type === "FETCH_PDF") {
    (async () => {
      try {
        const result = await resolveAndFetchInvoice(msg.invoice || {});
        sendResponse(result);
      } catch (err) {
        sendResponse({ ok: false, error: String(err && err.message || err) });
      }
    })();
    return true;
  }

  return false;
});
