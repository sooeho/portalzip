/**
 * PortalZip Popup Controller.
 * Orchestrates active-tab scanning, date filtering, license check, sequential rate-limited
 * local PDF downloading, ZIP bundling, and accounting CSV export.
 */
(function () {
  "use strict";

  const state = {
    tabId: null,
    tabOrigin: "",
    portalType: "universal",
    vendor: "Vendor",
    allInvoices: [],
    selectedIds: new Set(),
    isPaid: false,
    running: false,
    stopRequested: false,
  };

  const els = {
    planBadge: document.getElementById("planBadge"),
    rescanBtn: document.getElementById("rescanBtn"),
    portalTag: document.getElementById("portalTag"),
    vendorInput: document.getElementById("vendorInput"),
    expandBtn: document.getElementById("expandBtn"),
    startDate: document.getElementById("startDate"),
    endDate: document.getElementById("endDate"),
    filenameTemplate: document.getElementById("filenameTemplate"),
    selectAll: document.getElementById("selectAll"),
    countLabel: document.getElementById("countLabel"),
    totalAmountLabel: document.getElementById("totalAmountLabel"),
    invoiceList: document.getElementById("invoiceList"),
    progressBox: document.getElementById("progressBox"),
    progressText: document.getElementById("progressText"),
    progressBar: document.getElementById("progressBar"),
    stopBtn: document.getElementById("stopBtn"),
    statusBanner: document.getElementById("statusBanner"),
    upgradeBanner: document.getElementById("upgradeBanner"),
    upgradeTitle: document.getElementById("upgradeTitle"),
    upgradeBtn: document.getElementById("upgradeBtn"),
    loginBtn: document.getElementById("loginBtn"),
    downloadZipBtn: document.getElementById("downloadZipBtn"),
    downloadCsvBtn: document.getElementById("downloadCsvBtn"),
    chips: Array.from(document.querySelectorAll(".chip")),
  };

  const PORTAL_LABELS = {
    stripe_portal: "Stripe Billing Portal",
    stripe_invoice: "Stripe Invoice",
    stripe_dashboard: "Stripe Dashboard",
    openai: "OpenAI Billing",
    anthropic: "Anthropic Billing",
    github: "GitHub Billing",
    universal: "Web Billing Page",
  };

  function showStatus(msg, kind) {
    els.statusBanner.textContent = msg;
    els.statusBanner.className = `status-banner status-${kind || "ok"}`;
    els.statusBanner.classList.remove("hidden");
  }

  function clearStatus() {
    els.statusBanner.classList.add("hidden");
  }

  function base64ToUint8(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function isoToday() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function isoDaysAgo(days) {
    const d = new Date(Date.now() - days * 86400 * 1000);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  async function ensureScannerInjected(tabId) {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["lib/parser.js", "content/scanner.js"],
    });
  }

  async function getActiveTab() {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    return tabs[0] || null;
  }

  async function refreshLicense() {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: "GET_LICENSE" }, (res) => {
        state.isPaid = Boolean(res && res.paid);
        els.planBadge.textContent = state.isPaid ? "Pro" : "Free";
        els.planBadge.className = `badge ${state.isPaid ? "badge-pro" : "badge-free"}`;
        updateUpgradeBanner();
        resolve(state.isPaid);
      });
    });
  }

  function getFilteredInvoices() {
    return PortalZipParser.filterByDateRange(
      state.allInvoices,
      els.startDate.value || null,
      els.endDate.value || null
    );
  }

  function getSelectedInvoices() {
    return getFilteredInvoices().filter((inv) => state.selectedIds.has(inv.id));
  }

  function updateUpgradeBanner() {
    const selected = getSelectedInvoices();
    const { lockedCount } = PortalZipParser.applyLicenseLimit(
      selected,
      state.isPaid,
      PORTALZIP_CONFIG.FREE_INVOICE_LIMIT
    );
    if (!state.isPaid && lockedCount > 0) {
      els.upgradeTitle.textContent = `Free plan zips ${PORTALZIP_CONFIG.FREE_INVOICE_LIMIT} PDFs (${lockedCount} more selected)`;
      els.upgradeBanner.classList.remove("hidden");
    } else if (!state.isPaid && state.allInvoices.length > PORTALZIP_CONFIG.FREE_INVOICE_LIMIT) {
      els.upgradeTitle.textContent = `Free: ${PORTALZIP_CONFIG.FREE_INVOICE_LIMIT} PDFs/ZIP · Unlimited CSV`;
      els.upgradeBanner.classList.remove("hidden");
    } else {
      els.upgradeBanner.classList.add("hidden");
    }
  }

  function renderList() {
    const filtered = getFilteredInvoices();
    const selected = filtered.filter((inv) => state.selectedIds.has(inv.id));

    els.countLabel.textContent = `${selected.length} / ${filtered.length} invoice${filtered.length === 1 ? "" : "s"} selected`;
    els.selectAll.checked = filtered.length > 0 && selected.length === filtered.length;
    els.selectAll.indeterminate = selected.length > 0 && selected.length < filtered.length;

    // Show currency total when all selected items share one currency
    const currencies = new Set(selected.map((x) => x.currency).filter(Boolean));
    if (currencies.size === 1 && selected.some((x) => x.amount)) {
      const cur = Array.from(currencies)[0];
      const total = selected.reduce((s, x) => s + (parseFloat(x.amount) || 0), 0);
      els.totalAmountLabel.textContent = `Total: ${cur} ${total.toFixed(2)}`;
    } else {
      els.totalAmountLabel.textContent = "";
    }

    const { allowed } = PortalZipParser.applyLicenseLimit(
      selected,
      state.isPaid,
      PORTALZIP_CONFIG.FREE_INVOICE_LIMIT
    );
    els.downloadZipBtn.disabled = state.running || selected.length === 0;
    els.downloadCsvBtn.disabled = state.running || selected.length === 0;
    els.downloadZipBtn.textContent = selected.length
      ? `Download ZIP + CSV (${allowed.length})`
      : "Download ZIP + CSV";

    updateUpgradeBanner();

    if (filtered.length === 0) {
      els.invoiceList.innerHTML = `<div class="empty-state">No invoices matched on this page.<br/>Open your Stripe Billing Portal (<strong>Invoice History</strong>) or any billing page, then click <strong>&#x21bb;</strong>.</div>`;
      return;
    }

    const frag = document.createDocumentFragment();
    for (const inv of filtered) {
      const row = document.createElement("label");
      row.className = "invoice-row";

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = state.selectedIds.has(inv.id);
      cb.addEventListener("change", () => {
        if (cb.checked) state.selectedIds.add(inv.id);
        else state.selectedIds.delete(inv.id);
        renderList();
      });

      const info = document.createElement("div");
      info.className = "invoice-info";

      const top = document.createElement("div");
      top.className = "invoice-top";
      const dSpan = document.createElement("span");
      dSpan.className = "invoice-date";
      dSpan.textContent = inv.date || "Undated";
      const aSpan = document.createElement("span");
      aSpan.className = "invoice-amt";
      aSpan.textContent = inv.amountDisplay || (inv.amount ? `${inv.currency} ${inv.amount}` : "");
      top.append(dSpan, aSpan);

      const sub = document.createElement("div");
      sub.className = "invoice-sub";
      const idSpan = document.createElement("span");
      idSpan.className = "invoice-id";
      idSpan.textContent = inv.invoiceId || inv.label;
      sub.append(idSpan);
      if (inv.status) {
        const st = document.createElement("span");
        st.className = "pill-status";
        st.textContent = inv.status;
        sub.append(st);
      }

      info.append(top, sub);
      row.append(cb, info);
      frag.append(row);
    }
    els.invoiceList.innerHTML = "";
    els.invoiceList.append(frag);
  }

  function applyScanResult(scan) {
    state.portalType = scan.portalType || "universal";
    state.vendor = scan.vendor || PORTALZIP_CONFIG.DEFAULT_VENDOR;
    state.allInvoices = scan.invoices || [];
    state.selectedIds = new Set(state.allInvoices.map((inv) => inv.id));

    els.portalTag.textContent = PORTAL_LABELS[state.portalType] || "Billing Page";
    els.vendorInput.value = state.vendor;
    els.expandBtn.disabled = state.running || !state.tabId;
    renderList();
  }

  async function scanTab() {
    clearStatus();
    try {
      const tab = await getActiveTab();
      if (!tab || !tab.id || !/^https?:\/\//i.test(tab.url || "")) {
        els.portalTag.textContent = "Unsupported tab";
        els.expandBtn.disabled = true;
        state.allInvoices = [];
        renderList();
        return;
      }
      state.tabId = tab.id;
      state.tabOrigin = new URL(tab.url).origin;
      await ensureScannerInjected(tab.id);
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => globalThis.__PORTALZIP_SCANNER__.scanCurrentPage(),
      });
      applyScanResult(result || { portalType: "universal", vendor: "Vendor", invoices: [] });
    } catch (err) {
      els.portalTag.textContent = "Cannot access page";
      showStatus(`Scan failed: ${err.message || err}`, "err");
    }
  }

  async function expandOlder() {
    if (!state.tabId || state.running) return;
    clearStatus();
    els.expandBtn.disabled = true;
    els.expandBtn.textContent = "Loading...";
    try {
      await ensureScannerInjected(state.tabId);
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: state.tabId },
        args: [PORTALZIP_CONFIG.MAX_EXPAND_CLICKS],
        func: (maxClicks) => globalThis.__PORTALZIP_SCANNER__.expandAllRows(maxClicks),
      });
      if (result && result.scan) {
        applyScanResult(result.scan);
        showStatus(
          result.clicks > 0
            ? `Expanded ${result.clicks} page(s). Found ${result.scan.invoices.length} invoices.`
            : `All visible invoices are already loaded (${result.scan.invoices.length} total).`,
          "ok"
        );
      }
    } catch (err) {
      showStatus(`Could not expand history: ${err.message || err}`, "warn");
    } finally {
      els.expandBtn.textContent = "Load older";
      els.expandBtn.disabled = false;
    }
  }

  async function ensureOriginPermissionFor(invoices) {
    const origins = new Set();
    for (const inv of invoices) {
      try {
        const u = new URL(inv.directPdfUrl || inv.sourceUrl);
        if (u.protocol === "https:" && !/(billing|invoice|pay|files)\.stripe\.com$/i.test(u.hostname)) {
          origins.add(`${u.origin}/*`);
        }
      } catch (_) {}
    }
    if (origins.size === 0) return true;
    const list = Array.from(origins);
    const already = await chrome.permissions.contains({ origins: list });
    if (already) return true;
    try {
      return await chrome.permissions.request({ origins: list });
    } catch (_) {
      return false;
    }
  }

  async function fetchOnePdf(inv) {
    // Background worker can follow cross-origin 302 redirects (e.g. claude.ai -> pay.stripe.com/pdf)
    // seamlessly when host permission (built-in Stripe or optional active-site) is granted.
    const bgRes = await new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: "FETCH_PDF", invoice: inv }, (res) => {
        resolve(res || { ok: false, error: "Background worker returned no response" });
      });
    });
    if (bgRes && bgRes.ok) return bgRes;

    // Fallback: same-origin in-page fetch (works without extra host permission if PDF doesn't redirect cross-origin)
    try {
      const targetUrl = inv.directPdfUrl || inv.sourceUrl;
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: state.tabId },
        args: [targetUrl],
        func: async (u) => {
          try {
            return await globalThis.__PORTALZIP_SCANNER__.fetchSameOriginPdfBase64(u);
          } catch (e) {
            return { ok: false, error: String(e && e.message || e) };
          }
        },
      });
      if (result && result.ok) return result;
    } catch (_) {}

    return bgRes;
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    chrome.downloads.download({ url, filename, saveAs: false }, () => {
      setTimeout(() => URL.revokeObjectURL(url), 15000);
    });
  }

  async function downloadCsvOnly() {
    const selected = getSelectedInvoices();
    if (!selected.length) return;
    const vendorOverride = (els.vendorInput.value || state.vendor || "Vendor").trim();
    const tpl = els.filenameTemplate.value;
    const used = new Set();
    const rows = selected.map((inv) => {
      const enriched = { ...inv, vendor: vendorOverride };
      return { ...enriched, filename: PortalZipParser.formatFilename(enriched, tpl, used) };
    });
    const csv = PortalZipParser.buildSummaryCsv(rows);
    const fname = `PortalZip_${PortalZipParser.sanitizeSegment(vendorOverride, "Vendor")}_${isoToday()}.csv`;
    triggerBlobDownload(new Blob([csv], { type: "text/csv;charset=utf-8" }), fname);
    showStatus(`Exported ${rows.length} invoice rows to ${fname}`, "ok");
  }

  async function downloadZipAndCsv() {
    const selected = getSelectedInvoices();
    if (!selected.length || state.running) return;

    const { allowed, lockedCount } = PortalZipParser.applyLicenseLimit(
      selected,
      state.isPaid,
      PORTALZIP_CONFIG.FREE_INVOICE_LIMIT
    );

    // Must run synchronously inside user-gesture handler before async fetches
    await ensureOriginPermissionFor(allowed);

    const vendorOverride = (els.vendorInput.value || state.vendor || "Vendor").trim();
    const tpl = els.filenameTemplate.value;

    state.running = true;
    state.stopRequested = false;
    clearStatus();
    els.progressBox.classList.remove("hidden");
    els.downloadZipBtn.disabled = true;
    els.downloadCsvBtn.disabled = true;
    els.expandBtn.disabled = true;

    const zipEntries = [];
    const csvRows = [];
    const usedNames = new Set();
    let failed = 0;
    let lastError = "";

    for (let i = 0; i < allowed.length; i++) {
      if (state.stopRequested) break;
      const inv = allowed[i];
      els.progressText.textContent = `Fetching ${i + 1} / ${allowed.length} (${inv.date || inv.invoiceId || "PDF"})...`;
      els.progressBar.style.width = `${Math.round(((i + 0.5) / allowed.length) * 100)}%`;

      const res = await fetchOnePdf(inv);
      if (res && res.ok && res.bytesBase64) {
        const bytes = base64ToUint8(res.bytesBase64);
        const enriched = {
          ...inv,
          vendor: vendorOverride || res.vendor || inv.vendor,
          invoiceId: res.invoiceNumber || inv.invoiceId,
        };
        const filename = PortalZipParser.formatFilename(enriched, tpl, usedNames);
        zipEntries.push({ name: filename, data: bytes });
        csvRows.push({ ...enriched, filename });
      } else {
        failed++;
        if (res && res.error) lastError = res.error;
      }

      els.progressBar.style.width = `${Math.round(((i + 1) / allowed.length) * 100)}%`;
      if (i + 1 < allowed.length && !state.stopRequested) {
        await new Promise((r) => setTimeout(r, PORTALZIP_CONFIG.FETCH_DELAY_MS));
      }
    }

    if (zipEntries.length > 0) {
      const csv = PortalZipParser.buildSummaryCsv(csvRows);
      zipEntries.push({ name: "invoices_summary.csv", data: csv });
      const zipBytes = PortalZipBuilder.createZip(zipEntries);
      const zipName = `PortalZip_${PortalZipParser.sanitizeSegment(vendorOverride, "Vendor")}_${isoToday()}.zip`;
      triggerBlobDownload(new Blob([zipBytes], { type: "application/zip" }), zipName);

      const extra = lockedCount > 0 ? ` Unlock Pro to include the other ${lockedCount} selected PDFs.` : "";
      const failNote = failed > 0 ? ` (${failed} failed: ${lastError || "unknown"})` : "";
      showStatus(`Saved ${zipEntries.length - 1} PDF(s) + summary CSV to ${zipName}.${failNote}${extra}`, failed ? "warn" : "ok");
    } else {
      showStatus(
        `Could not fetch PDFs${lastError ? ` (${lastError})` : ""}. Make sure you allowed access to this billing site and are signed in.`,
        "err"
      );
    }

    state.running = false;
    els.progressBox.classList.add("hidden");
    els.expandBtn.disabled = false;
    renderList();
  }

  // Event bindings
  els.rescanBtn.addEventListener("click", scanTab);
  els.expandBtn.addEventListener("click", expandOlder);
  els.downloadZipBtn.addEventListener("click", downloadZipAndCsv);
  els.downloadCsvBtn.addEventListener("click", downloadCsvOnly);
  els.stopBtn.addEventListener("click", () => {
    state.stopRequested = true;
    els.progressText.textContent = "Stopping and saving collected PDFs...";
  });

  els.selectAll.addEventListener("change", () => {
    const filtered = getFilteredInvoices();
    if (els.selectAll.checked) {
      filtered.forEach((inv) => state.selectedIds.add(inv.id));
    } else {
      filtered.forEach((inv) => state.selectedIds.delete(inv.id));
    }
    renderList();
  });

  els.startDate.addEventListener("change", renderList);
  els.endDate.addEventListener("change", renderList);

  for (const chip of els.chips) {
    chip.addEventListener("click", () => {
      els.chips.forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      const preset = chip.dataset.preset;
      if (preset === "all") {
        els.startDate.value = "";
        els.endDate.value = "";
      } else if (preset === "year") {
        els.startDate.value = `${new Date().getFullYear()}-01-01`;
        els.endDate.value = isoToday();
      } else if (preset === "90d") {
        els.startDate.value = isoDaysAgo(90);
        els.endDate.value = isoToday();
      } else if (preset === "365d") {
        els.startDate.value = isoDaysAgo(365);
        els.endDate.value = isoToday();
      }
      renderList();
    });
  }

  els.upgradeBtn.addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "OPEN_PAYMENT" });
  });
  els.loginBtn.addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "OPEN_LOGIN" });
  });

  // Persist filename preference
  chrome.storage.local.get(["filenameTemplate"], (res) => {
    if (res && res.filenameTemplate) els.filenameTemplate.value = res.filenameTemplate;
  });
  els.filenameTemplate.addEventListener("change", () => {
    chrome.storage.local.set({ filenameTemplate: els.filenameTemplate.value });
  });

  // Boot
  Promise.all([refreshLicense(), scanTab()]);
})();
