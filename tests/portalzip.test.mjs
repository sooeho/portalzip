import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const parser = require("../extension/lib/parser.js");
const { createZip, crc32 } = require("../extension/lib/zip.js");

test("parseInvoiceDate handles ISO, Month-DD-YYYY, DD-Month-YYYY, and slash formats", () => {
  assert.equal(parser.parseInvoiceDate("Nov 1, 2026"), "2026-11-01");
  assert.equal(parser.parseInvoiceDate("November 24, 2026  $20.00  Paid"), "2026-11-24");
  assert.equal(parser.parseInvoiceDate("05 Dec 2026"), "2026-12-05");
  assert.equal(parser.parseInvoiceDate("2026-03-19"), "2026-03-19");
  assert.equal(parser.parseInvoiceDate("11/09/2026"), "2026-11-09");
  assert.equal(parser.parseInvoiceDate("no date here"), null);
});

test("parseAmount extracts symbol & ISO currencies cleanly", () => {
  assert.deepEqual(parser.parseAmount("Nov 1, 2026 $20.00 Paid"), {
    amount: "20.00",
    currency: "USD",
    display: "$20.00",
  });
  assert.deepEqual(parser.parseAmount("€1,249.50 Paid"), {
    amount: "1249.50",
    currency: "EUR",
    display: "€1,249.50",
  });
  assert.deepEqual(parser.parseAmount("CA$49.00"), {
    amount: "49.00",
    currency: "CAD",
    display: "CA$49.00",
  });
  assert.deepEqual(parser.parseAmount("200.00 GBP"), {
    amount: "200.00",
    currency: "GBP",
    display: "200.00 GBP",
  });
});

test("normalizeStripePdfUrl and parseStripeHostedInvoiceHtml extract real PDF URLs and invoice numbers", () => {
  const hosted = "https://invoice.stripe.com/i/acct_1ABC/live_XYZ123?s=ap";
  assert.equal(
    parser.normalizeStripePdfUrl(hosted),
    "https://pay.stripe.com/invoice/acct_1ABC/live_XYZ123/pdf?s=ap"
  );

  const sampleHtml = `
    <html><body>
      <script>
        window.__DATA__ = {"account_name":"OpenAI, LLC","invoice_number":"8F3A12C4-0012",
          "invoice_pdf":"https:\\/\\/pay.stripe.com\\/invoice\\/acct_1ABC\\/live_XYZ123\\/pdf?s=ap",
          "receipt_url":"https:\\/\\/pay.stripe.com\\/receipts\\/invoices\\/CAcaFwo?s=ap"};
      </script>
    </body></html>
  `;
  const parsed = parser.parseStripeHostedInvoiceHtml(sampleHtml, hosted);
  assert.equal(parsed.vendor, "OpenAI, LLC");
  assert.equal(parsed.invoiceNumber, "8F3A12C4-0012");
  assert.equal(parsed.invoicePdfUrl, "https://pay.stripe.com/invoice/acct_1ABC/live_XYZ123/pdf?s=ap");
  assert.equal(parsed.receiptPdfUrl, "https://pay.stripe.com/receipts/invoices/CAcaFwo?s=ap");

  assert.equal(
    parser.parseContentDispositionInvoiceId('attachment; filename="Invoice-8F3A12C4-0012.pdf"; filename*=UTF-8\'\'Invoice-8F3A12C4-0012.pdf'),
    "8F3A12C4-0012"
  );
  assert.equal(parser.parseContentDispositionInvoiceId(""), null);
});

test("extractInvoicesFromLinkDescriptors extracts, deduplicates, and sorts Stripe Billing Portal rows", () => {
  const descriptors = [
    { href: "https://billing.stripe.com/p/session/settings", text: "Update payment", rowText: "Payment method" },
    {
      href: "https://invoice.stripe.com/i/acct_123/live_oct?s=ap",
      text: "Oct 1, 2026",
      rowText: "Oct 1, 2026  $20.00  Paid  ChatGPT Plus",
    },
    {
      href: "https://invoice.stripe.com/i/acct_123/live_nov?s=ap",
      text: "Nov 1, 2026",
      rowText: "Nov 1, 2026  $20.00  Paid  ChatGPT Plus",
    },
    // Duplicate with hash fragment should be deduplicated
    {
      href: "https://invoice.stripe.com/i/acct_123/live_nov?s=ap#top",
      text: "View",
      rowText: "Nov 1, 2026  $20.00  Paid",
    },
  ];
  const res = parser.extractInvoicesFromLinkDescriptors(descriptors, {
    url: "https://billing.stripe.com/p/session/live_abc",
    title: "OpenAI — Billing Portal",
    headingText: "OpenAI",
  });

  assert.equal(res.portalType, "stripe_portal");
  assert.equal(res.vendor, "OpenAI");
  assert.equal(res.invoices.length, 2);
  assert.equal(res.invoices[0].date, "2026-11-01"); // newest first
  assert.equal(res.invoices[1].date, "2026-10-01");
  assert.equal(res.invoices[0].amount, "20.00");
  assert.equal(res.invoices[0].currency, "USD");
  assert.equal(res.invoices[0].status, "Paid");
  assert.equal(res.invoices[0].directPdfUrl, "https://pay.stripe.com/invoice/acct_123/live_nov/pdf?s=ap");
});

test("date filtering, collision-free filename formatting, CSV output, PDF header check, and license gating", () => {
  const invoices = [
    { id: "inv_1", date: "2026-11-01", vendor: "OpenAI, LLC", invoiceId: "8F3A-001", amount: "20.00", currency: "USD", status: "Paid", sourceUrl: "https://a" },
    { id: "inv_2", date: "2026-11-01", vendor: "OpenAI, LLC", invoiceId: "8F3A-001", amount: "20.00", currency: "USD", status: "Paid", sourceUrl: "https://b" },
    { id: "inv_3", date: "2026-08-01", vendor: "OpenAI, LLC", invoiceId: "8F3A-002", amount: "20.00", currency: "USD", status: "Paid", sourceUrl: "https://c" },
    { id: "inv_4", date: "2026-01-15", vendor: "OpenAI, LLC", invoiceId: "8F3A-003", amount: "20.00", currency: "USD", status: "Paid", sourceUrl: "https://d" },
  ];

  const filtered = parser.filterByDateRange(invoices, "2026-08-01", "2026-12-31");
  assert.equal(filtered.length, 3);

  const used = new Set();
  const f1 = parser.formatFilename(invoices[0], "{date}_{vendor}_{id}.pdf", used);
  const f2 = parser.formatFilename(invoices[1], "{date}_{vendor}_{id}.pdf", used);
  assert.equal(f1, "2026-11-01_OpenAI_LLC_8F3A-001.pdf");
  assert.equal(f2, "2026-11-01_OpenAI_LLC_8F3A-001_2.pdf");

  const csv = parser.buildSummaryCsv([{ ...invoices[0], filename: f1 }]);
  assert.ok(csv.startsWith("\uFEFFdate,vendor,invoice_id,amount,currency,status,filename,source_url\r\n"));
  assert.ok(csv.includes('"OpenAI, LLC"'));

  assert.equal(parser.isValidPdfBytes(new TextEncoder().encode("%PDF-1.7\nbody")), true);
  assert.equal(parser.isValidPdfBytes(new TextEncoder().encode("<html>Login required</html>")), false);

  const freeSlice = parser.applyLicenseLimit(invoices, false, 3);
  assert.equal(freeSlice.allowed.length, 3);
  assert.equal(freeSlice.lockedCount, 1);

  const proSlice = parser.applyLicenseLimit(invoices, true, 3);
  assert.equal(proSlice.allowed.length, 4);
  assert.equal(proSlice.lockedCount, 0);
});

test("createZip builds a valid PKZIP archive verified by Python zipfile.testzip()", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);

  const pdfBytes = new TextEncoder().encode("%PDF-1.4\n%sample invoice bytes\n%%EOF\n");
  const csvStr = "\uFEFFdate,vendor\r\n2026-11-01,OpenAI\r\n";
  const zipBytes = createZip([
    { name: "2026-11-01_OpenAI_INV1.pdf", data: pdfBytes },
    { name: "invoices_summary.csv", data: csvStr },
  ]);

  const tmpZip = path.join(os.tmpdir(), `portalzip-test-${Date.now()}.zip`);
  fs.writeFileSync(tmpZip, zipBytes);
  try {
    const pyCheck = execFileSync("python3", [
      "-c",
      `import zipfile, sys
with zipfile.ZipFile(sys.argv[1], 'r') as z:
    assert z.testzip() is None
    names = z.namelist()
    assert names == ['2026-11-01_OpenAI_INV1.pdf', 'invoices_summary.csv'], names
    assert z.read('2026-11-01_OpenAI_INV1.pdf').startswith(b'%PDF-1.4')
    assert 'OpenAI' in z.read('invoices_summary.csv').decode('utf-8-sig')
print('ZIP_OK')`,
      tmpZip,
    ], { encoding: "utf8" });
    assert.equal(pyCheck.trim(), "ZIP_OK");
  } finally {
    fs.unlinkSync(tmpZip);
  }
});

test("manifest.json host_permissions use valid Chrome match patterns and respect CWS field limits", () => {
  const manifest = JSON.parse(fs.readFileSync(new URL("../extension/manifest.json", import.meta.url), "utf8"));
  assert.ok(manifest.name.length <= 75, `name too long: ${manifest.name.length}`);
  assert.ok(manifest.short_name.length <= 12, `short_name too long: ${manifest.short_name.length}`);
  assert.ok(manifest.description.length <= 132, `description too long: ${manifest.description.length}`);
  const all = [...(manifest.host_permissions || []), ...(manifest.optional_host_permissions || [])];
  for (const pat of all) {
    assert.match(pat, /^https:\/\/(\*|\*\.[a-z0-9.-]+|[a-z0-9.-]+)\/\*$/i, `Invalid Chrome match pattern: ${pat}`);
    const host = pat.slice("https://".length, -2);
    if (host !== "*") {
      const stripped = host.startsWith("*.") ? host.slice(2) : host;
      assert.ok(!stripped.includes("*"), `Wildcard only allowed at start of host: ${pat}`);
    }
  }
});
