// Shared Edukkit-style A4 invoice PDF/print generator.
// Reads all company details (name, address, bank, IFSC, UPI, email) dynamically from the company record.
import { EDUKKIT_LOGO_DATA_URL } from "./edukkitLogoData.js";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatInvoiceDate(value) {
  if (!value) return "-";
  const str = String(value).trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  if (isoMatch) {
    const year = isoMatch[1];
    const monthIdx = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    if (monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31) {
      return `${MONTHS[monthIdx]} ${day}, ${year}`;
    }
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return `${MONTHS[parsed.getMonth()]} ${parsed.getDate()}, ${parsed.getFullYear()}`;
  }
  return str.toUpperCase();
}

export function formatPlainNumber(value) {
  const num = Number(value) || 0;
  return Number.isInteger(num)
    ? num.toLocaleString("en-IN")
    : num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatRupee(value) {
  return `₹${formatPlainNumber(Math.round(Number(value) || 0))}`;
}

export function resolveCompanyForBill(bill, companies = [], selectedCompanyInfo = null) {
  if (bill?.companyId && Array.isArray(companies) && companies.length) {
    const match = companies.find((c) => Number(c.id) === Number(bill.companyId));
    if (match) return match;
  }
  if (selectedCompanyInfo) return selectedCompanyInfo;
  if (Array.isArray(companies) && companies.length) return companies[0];
  return {
    name: bill?.companyName || "edukkit",
    code: "edukkit",
    address: "",
    phone: "",
    email: "",
    bankName: "",
    accountNumber: "",
    ifsc: "",
    upiId: ""
  };
}

export function splitAddressLines(address) {
  const raw = String(address || "").trim();
  if (!raw) return [];
  if (raw.includes("\n")) {
    return raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  }
  return raw.split(",").map((part) => part.trim()).filter(Boolean);
}

export function buildCompanyAddressLines(company) {
  const lines = splitAddressLines(company?.address);
  const existing = lines.join(" ").toLowerCase();
  const cityStatePin = [company?.city, company?.state, company?.pinCode]
    .map((part) => String(part || "").trim())
    .filter((part) => part && !existing.includes(part.toLowerCase()));
  if (cityStatePin.length) {
    lines.push(cityStatePin.join(" "));
  }
  const country = String(company?.country || "").trim();
  if (country && !existing.includes(country.toLowerCase()) && !cityStatePin.join(" ").toLowerCase().includes(country.toLowerCase())) {
    lines.push(country);
  }
  return lines;
}

function renderBrandLogoSvg(company) {
  const isEdukkit =
    String(company?.code || "").toLowerCase() === "edukkit" ||
    String(company?.name || "").toLowerCase().includes("edukkit");

  const customLogo = company?.logoUrl || company?.logo;
  if (customLogo) {
    return `<img src="${escapeHtml(customLogo)}" alt="${escapeHtml(company.name || "Logo")}" class="brand-logo-img" />`;
  }

  if (isEdukkit) {
    return `<img src="${EDUKKIT_LOGO_DATA_URL}" alt="edukkit logo" class="brand-logo-img" />`;
  }

  const initial = escapeHtml((company?.name || "E").trim().charAt(0).toUpperCase());
  return `
    <svg class="brand-logo-svg" viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-label="company logo">
      <rect x="6" y="6" width="84" height="84" rx="20" fill="#22199b"/>
      <text x="48" y="64" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-weight="800" font-size="46" fill="#f5e32b">${initial}</text>
    </svg>
  `;
}

export function buildInvoiceHtml(bill, company) {
  const safeCompany = company || {};
  const isEdukkit =
    String(safeCompany.code || "").toLowerCase() === "edukkit" ||
    String(safeCompany.name || "").toLowerCase().includes("edukkit");
  const displayBrandName = isEdukkit ? "edukkit" : (safeCompany.name || bill?.companyName || "edukkit");

  const items = Array.isArray(bill?.lineItems) ? bill.lineItems : [];
  const computedSubtotal = items.reduce(
    (sum, item) => sum + Number(item.total ?? Number(item.qty || 0) * Number(item.price || 0)),
    0
  );
  const subtotal = Number(bill?.subtotal ?? computedSubtotal) || computedSubtotal;
  const discount = Number(bill?.discount || 0);
  const shipping = Number(bill?.shipping || 0);
  const grandTotal = Number(bill?.amount ?? bill?.totalAmount ?? Math.max(0, subtotal + shipping - discount));
  const paidAmount = Number(bill?.paidAmount || 0);
  const balanceDue = Math.max(0, grandTotal - paidAmount);
  const showPartialSummary = paidAmount > 0 && balanceDue > 0;

  const companyAddressLines = buildCompanyAddressLines(safeCompany);
  const customerAddressLines = splitAddressLines(bill?.customerAddress);

  const invoiceDateFormatted = formatInvoiceDate(bill?.invoiceDate);
  const dueDateFormatted = formatInvoiceDate(bill?.dueDate || bill?.invoiceDate);
  const invoiceNumber = String(bill?.invoiceNumber || "-").trim();

  const rowsHtml = items.length
    ? items
        .map((item, idx) => {
          const desc = String(item.description || item.productName || "").trim().toUpperCase();
          const price = Number(item.price || 0);
          const qty = Number(item.qty || 0);
          const total = Number(item.total ?? price * qty);
          return `
            <tr class="item-row">
              <td class="col-no">${idx + 1}</td>
              <td class="col-desc">${escapeHtml(desc)}</td>
              <td class="col-price">${escapeHtml(formatPlainNumber(price))}</td>
              <td class="col-qty">${escapeHtml(formatPlainNumber(qty))}</td>
              <td class="col-total">${escapeHtml(formatRupee(total))}</td>
            </tr>
          `;
        })
        .join("")
    : `
      <tr class="item-row">
        <td class="col-no">1</td>
        <td class="col-desc">${escapeHtml(String(bill?.description || "INVOICE ITEM").toUpperCase())}</td>
        <td class="col-price">${escapeHtml(formatPlainNumber(grandTotal))}</td>
        <td class="col-qty">1</td>
        <td class="col-total">${escapeHtml(formatRupee(grandTotal))}</td>
      </tr>
    `;

  const paymentRows = [
    ["Bank", safeCompany.bankName],
    ["AC NO", safeCompany.accountNumber],
    ["IFSC", safeCompany.ifsc],
    ["UPI ID", safeCompany.upiId],
    ["Email", safeCompany.email]
  ].filter(([, val]) => Boolean(String(val || "").trim()));

  const paymentRowsHtml = paymentRows.length
    ? paymentRows
        .map(
          ([label, val]) => `
            <div class="pay-row">
              <span class="pay-label">${escapeHtml(label)}</span>
              <span class="pay-colon">:</span>
              <span class="pay-val">${escapeHtml(val)}</span>
            </div>
          `
        )
        .join("")
    : `<div class="pay-row"><span class="pay-val">${escapeHtml(bill?.paymentMethod || "Bank / UPI")}</span></div>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Invoice #${escapeHtml(invoiceNumber)} - ${escapeHtml(displayBrandName)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #111111;
      font-family: "Poppins", "Inter", "Segoe UI", Arial, sans-serif;
    }
    .page {
      position: relative;
      width: 210mm;
      min-height: 296mm;
      margin: 0 auto;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .top-ribbon {
      width: 100%;
      height: 11.5mm;
      display: block;
      flex-shrink: 0;
    }
    .content {
      flex: 1;
      padding: 3mm 14mm 4mm 14mm;
      display: flex;
      flex-direction: column;
    }
    .header-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10mm;
      margin-bottom: 6mm;
    }
    .brand-block {
      display: flex;
      align-items: flex-start;
      gap: 4.5mm;
      max-width: 55%;
    }
    .brand-logo-svg, .brand-logo-img {
      width: 34mm;
      height: 27mm;
      object-fit: contain;
      flex-shrink: 0;
      margin-top: 0.5mm;
    }
    .brand-text h1 {
      margin: 0 0 1.6mm 0;
      font-size: 25pt;
      line-height: 1.02;
      font-weight: 800;
      color: #23259b;
      letter-spacing: -0.4px;
    }
    .brand-address {
      font-size: 8.8pt;
      line-height: 1.38;
      color: #222222;
      font-weight: 400;
    }
    .bill-to-block {
      width: 40%;
      text-align: left;
    }
    .invoice-title {
      margin: -2mm 0 2.8mm 0;
      font-size: 31pt;
      line-height: 1;
      font-weight: 800;
      color: #0b0b0b;
      letter-spacing: 0.6px;
    }
    .bill-to-label {
      font-size: 10.5pt;
      font-weight: 800;
      letter-spacing: 0.3px;
      color: #111111;
      margin-bottom: 1.2mm;
    }
    .bill-to-details {
      font-size: 9.2pt;
      line-height: 1.42;
      color: #1f1f1f;
    }
    .bill-to-name {
      font-weight: 600;
      text-transform: uppercase;
    }
    .meta-bar {
      border: 1.5px solid #0d0538;
      padding: 2.3mm 5mm;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 10pt;
      font-weight: 700;
      color: #0f0f0f;
      letter-spacing: 0.25px;
      margin-bottom: 2mm;
    }
    .items-table {
      width: 100%;
      border-collapse: separate;
      border-spacing: 0 1.6mm;
      margin-top: 0;
    }
    .items-table thead th {
      background: #230f9e;
      color: #ffffff;
      font-size: 10pt;
      font-weight: 700;
      letter-spacing: 0.4px;
      text-transform: uppercase;
      padding: 2.7mm 3.5mm;
      text-align: left;
    }
    .items-table thead th.col-no {
      width: 9%;
      text-align: center;
    }
    .items-table thead th.col-desc {
      width: 47%;
    }
    .items-table thead th.col-price {
      width: 14%;
      text-align: center;
    }
    .items-table thead th.col-qty {
      width: 12%;
      text-align: center;
    }
    .items-table thead th.col-total {
      width: 18%;
      text-align: center;
    }
    .items-table tbody tr.item-row td {
      background: #f1f5ff;
      color: #141414;
      font-size: 9.3pt;
      font-weight: 500;
      padding: 2.3mm 3.5mm;
      vertical-align: middle;
    }
    .items-table tbody tr.item-row td.col-no {
      text-align: center;
      font-weight: 600;
    }
    .items-table tbody tr.item-row td.col-desc {
      text-align: left;
      letter-spacing: 0.15px;
    }
    .items-table tbody tr.item-row td.col-price,
    .items-table tbody tr.item-row td.col-qty,
    .items-table tbody tr.item-row td.col-total {
      text-align: center;
      font-weight: 600;
    }
    .totals-wrap {
      margin-left: auto;
      width: 68mm;
      margin-top: 1.5mm;
      display: flex;
      flex-direction: column;
      gap: 1.8mm;
    }
    .total-sub-row {
      background: #f1f5ff;
      color: #141414;
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 2.4mm 5mm;
      font-size: 9.8pt;
      font-weight: 600;
    }
    .total-grand-row {
      background: #230f9e;
      color: #ffffff;
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 2.8mm 5mm;
      font-size: 11.2pt;
      font-weight: 700;
    }
    .footer-block {
      margin-top: auto;
      padding-top: 5mm;
      padding-bottom: 2mm;
    }
    .pay-heading {
      font-size: 10.8pt;
      font-weight: 800;
      color: #0f0f0f;
      letter-spacing: 0.3px;
      margin: 0 0 2mm 0;
    }
    .pay-grid {
      display: flex;
      flex-direction: column;
      gap: 0.9mm;
      font-size: 9.4pt;
      color: #161616;
    }
    .pay-row {
      display: flex;
      align-items: baseline;
      gap: 1.5mm;
    }
    .pay-label {
      width: 15.5mm;
      font-weight: 700;
      flex-shrink: 0;
    }
    .pay-colon {
      font-weight: 700;
      width: 3mm;
      flex-shrink: 0;
    }
    .pay-val {
      font-weight: 500;
    }
    .thank-you {
      margin-top: 3mm;
      font-size: 9.6pt;
      font-weight: 600;
      color: #230f9e;
      letter-spacing: 0.35px;
      text-transform: uppercase;
    }
    .bottom-ribbon {
      width: 100%;
      height: 9.5mm;
      display: block;
      flex-shrink: 0;
    }
    .print-toolbar {
      position: fixed;
      top: 12px;
      right: 16px;
      display: flex;
      gap: 8px;
      z-index: 999;
    }
    .print-toolbar button {
      background: #22199b;
      color: #ffffff;
      border: none;
      border-radius: 6px;
      padding: 9px 16px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
    }
    .print-toolbar button.secondary {
      background: #334155;
    }
    @media print {
      .print-toolbar {
        display: none !important;
      }
      body {
        background: #ffffff;
      }
      .page {
        width: 210mm;
        min-height: 296mm;
        margin: 0;
        box-shadow: none;
      }
    }
    @media screen {
      body {
        background: #1e293b;
        padding: 18px 0;
      }
      .page {
        box-shadow: 0 12px 36px rgba(0, 0, 0, 0.35);
      }
    }
  </style>
</head>
<body>
  <div class="print-toolbar">
    <button type="button" onclick="window.print()">Download PDF / Print</button>
    <button type="button" class="secondary" onclick="window.close()">Close</button>
  </div>
  <div class="page">
    <svg class="top-ribbon" viewBox="0 18 1188 66" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="edukkitTopMain" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#0d0538" />
          <stop offset="45%" stop-color="#230f9e" />
          <stop offset="100%" stop-color="#230f9e" />
        </linearGradient>
        <linearGradient id="edukkitTopAccent" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#230f9e" />
          <stop offset="100%" stop-color="#6052d4" />
        </linearGradient>
      </defs>
      <polygon points="0,0 1188,0 1095,83.5" fill="url(#edukkitTopMain)" />
      <polygon points="0,9 412.5,41.5 0,67.9375" fill="url(#edukkitTopAccent)" />
    </svg>

    <div class="content">
      <div class="header-row">
        <div class="brand-block">
          ${renderBrandLogoSvg(safeCompany)}
          <div class="brand-text">
            <h1>${escapeHtml(displayBrandName)}</h1>
            <div class="brand-address">
              ${companyAddressLines.map((line) => `<div>${escapeHtml(line)}</div>`).join("")}
            </div>
          </div>
        </div>

        <div class="bill-to-block">
          <h2 class="invoice-title">INVOICE</h2>
          <div class="bill-to-label">BILL TO</div>
          <div class="bill-to-details">
            <div class="bill-to-name">${escapeHtml(bill?.customerName || "")}</div>
            ${customerAddressLines.map((line) => `<div>${escapeHtml(line)}</div>`).join("")}
            ${bill?.customerPhone ? `<div>${escapeHtml(bill.customerPhone)}</div>` : ""}
          </div>
        </div>
      </div>

      <div class="meta-bar">
        <span>INVOICE # ${escapeHtml(invoiceNumber)}</span>
        <span>INVOICE DATE: ${escapeHtml(invoiceDateFormatted)}</span>
        <span>DUE DATE: ${escapeHtml(dueDateFormatted)}</span>
      </div>

      <table class="items-table">
        <thead>
          <tr>
            <th class="col-no">NO</th>
            <th class="col-desc">DESCRIPTION</th>
            <th class="col-price">PRICE</th>
            <th class="col-qty">QTY</th>
            <th class="col-total">TOTAL</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      <div class="totals-wrap">
        <div class="total-sub-row">
          <span>SUB-TOTAL</span>
          <span>${escapeHtml(formatRupee(subtotal))}</span>
        </div>
        ${
          discount > 0
            ? `<div class="total-sub-row"><span>DISCOUNT</span><span>${escapeHtml(formatRupee(discount))}</span></div>`
            : ""
        }
        ${
          shipping > 0
            ? `<div class="total-sub-row"><span>SHIPPING</span><span>${escapeHtml(formatRupee(shipping))}</span></div>`
            : ""
        }
        <div class="total-grand-row">
          <span>Total</span>
          <span>${escapeHtml(formatRupee(grandTotal))}</span>
        </div>
        ${
          showPartialSummary
            ? `
              <div class="total-sub-row"><span>PAID</span><span>${escapeHtml(formatRupee(paidAmount))}</span></div>
              <div class="total-sub-row"><span>BALANCE DUE</span><span>${escapeHtml(formatRupee(balanceDue))}</span></div>
            `
            : ""
        }
      </div>

      <div class="footer-block">
        <div class="pay-heading">PAYMENT METHOD</div>
        <div class="pay-grid">
          ${paymentRowsHtml}
        </div>
        <div class="thank-you">THANK YOU FOR YOUR BUSINESS</div>
      </div>
    </div>

    <svg class="bottom-ribbon" viewBox="0 0 800 42" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="edukkitBottomGrad" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#0d0538" />
          <stop offset="100%" stop-color="#230f9e" />
        </linearGradient>
      </defs>
      <polygon points="0,4 460,42 0,42" fill="url(#edukkitBottomGrad)" />
    </svg>
  </div>

  <script>
    window.addEventListener("load", function () {
      var imgs = Array.prototype.slice.call(document.images || []);
      var waitImgs = imgs.map(function (img) {
        if (img.complete) return Promise.resolve();
        return new Promise(function (resolve) {
          img.addEventListener("load", resolve, { once: true });
          img.addEventListener("error", resolve, { once: true });
        });
      });
      Promise.all(waitImgs).then(function () {
        setTimeout(function () {
          window.focus();
          window.print();
        }, 200);
      });
    });
  </script>
</body>
</html>`;
}

export function openInvoicePdf(bill, company) {
  if (!bill) return;
  const html = buildInvoiceHtml(bill, company);
  const win = window.open("", "_blank", "width=920,height=1040");
  if (!win) {
    alert("Pop-up blocked by browser. Please allow pop-ups for this site to download/print the invoice PDF.");
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}
