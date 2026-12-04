/**
 * PortalZip MV3 Background Service Worker.
 * Handles ExtensionPay license checks and cross-origin Stripe invoice PDF resolution/fetching.
 * Strictly 100% local: invoice PDFs are never sent to any third-party server.
 */
if (typeof importScripts === "function") {
  importScripts("config.js", "lib/ExtPay.js", "lib/parser.js");
}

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
  const cd = res.headers.get("content-disposition") || "";
  const headerInvoiceId = PortalZipParser.parseContentDispositionInvoiceId(cd);
  return { bytes: u8, headerInvoiceId };
}

async function resolveAndFetchInvoice(invoice) {
  const sourceUrl = invoice.sourceUrl;
  let invoiceNumber = invoice.invoiceId || "";
  let vendor = invoice.vendor || "";
  let pdfUrl = invoice.directPdfUrl || PortalZipParser.normalizeStripePdfUrl(sourceUrl) || null;

  // Fast path: fetch direct PDF (e.g. pay.stripe.com/invoice/.../pdf) in a single request
  // and read the official invoice number from Content-Disposition.
  const tryDirect = async (url) => {
    try {
      return await fetchPdfBytes(url, false);
    } catch (_) {
      return await fetchPdfBytes(url, true);
    }
  };

  let fetched = null;
  if (pdfUrl) {
    try {
      fetched = await tryDirect(pdfUrl);
    } catch (_) {
      fetched = null;
    }
  }

  // Fallback: inspect hosted invoice HTML if direct URL didn't succeed
  if (!fetched && sourceUrl && sourceUrl.includes("invoice.stripe.com/i/")) {
    const htmlRes = await fetch(sourceUrl, { method: "GET", credentials: "include", redirect: "follow" });
    if (htmlRes.ok) {
      const html = await htmlRes.text();
      const parsed = PortalZipParser.parseStripeHostedInvoiceHtml(html, sourceUrl);
      pdfUrl = parsed.invoicePdfUrl || parsed.receiptPdfUrl || pdfUrl;
      if (parsed.invoiceNumber) invoiceNumber = parsed.invoiceNumber;
      if (parsed.vendor) vendor = parsed.vendor;
    }
    if (pdfUrl) {
      fetched = await tryDirect(pdfUrl);
    }
  }

  // Final fallback for non-Stripe direct URLs
  if (!fetched && sourceUrl) {
    pdfUrl = sourceUrl;
    fetched = await fetchPdfBytes(sourceUrl, true);
  }

  if (!fetched) {
    throw new Error("No downloadable PDF URL found");
  }

  if (fetched.headerInvoiceId) {
    invoiceNumber = fetched.headerInvoiceId;
  }

  return {
    ok: true,
    bytesBase64: uint8ToBase64(fetched.bytes),
    byteLength: fetched.bytes.length,
    invoiceNumber,
    vendor,
    resolvedUrl: pdfUrl || sourceUrl,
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
