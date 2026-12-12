import { formatInvoiceDate, formatPlainNumber, formatRupee } from "./invoicePdf";

function splitAddressLines(address) {
  const raw = String(address || "").trim();
  if (!raw) return [];
  if (raw.includes("\n")) {
    return raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  }
  return raw.split(",").map((part) => part.trim()).filter(Boolean);
}

export default function InvoiceSheetPreview({ bill, company }) {
  if (!bill) return null;

  const safeCompany = company || {};
  const isEdukkit =
    String(safeCompany.code || "").toLowerCase() === "edukkit" ||
    String(safeCompany.name || "").toLowerCase().includes("edukkit");
  const displayBrandName = isEdukkit ? "edukkit" : (safeCompany.name || bill.companyName || "edukkit");

  const items = Array.isArray(bill.lineItems) ? bill.lineItems : [];
  const computedSubtotal = items.reduce(
    (sum, item) => sum + Number(item.total ?? Number(item.qty || 0) * Number(item.price || 0)),
    0
  );
  const subtotal = Number(bill.subtotal ?? computedSubtotal) || computedSubtotal;
  const discount = Number(bill.discount || 0);
  const shipping = Number(bill.shipping || 0);
  const grandTotal = Number(bill.amount ?? bill.totalAmount ?? Math.max(0, subtotal + shipping - discount));
  const paidAmount = Number(bill.paidAmount || 0);
  const balanceDue = Math.max(0, grandTotal - paidAmount);
  const showPartialSummary = paidAmount > 0 && balanceDue > 0;

  const companyAddressLines = splitAddressLines(safeCompany.address);
  const customerAddressLines = splitAddressLines(bill.customerAddress);
  const paymentRows = [
    ["Bank", safeCompany.bankName],
    ["AC NO", safeCompany.accountNumber],
    ["IFSC", safeCompany.ifsc],
    ["UPI ID", safeCompany.upiId],
    ["Email", safeCompany.email]
  ].filter(([, val]) => Boolean(String(val || "").trim()));

  return (
    <div
      style={{
        background: "#ffffff",
        color: "#111111",
        border: "1px solid #e2e8f0",
        borderRadius: "8px",
        overflow: "hidden",
        boxShadow: "0 4px 18px rgba(15, 23, 42, 0.08)",
        fontFamily: '"Poppins", "Inter", "Segoe UI", Arial, sans-serif'
      }}
    >
      <svg viewBox="0 0 800 56" preserveAspectRatio="none" style={{ width: "100%", height: "34px", display: "block" }}>
        <polygon points="0,0 800,0 745,50 0,6" fill="#22199b" />
        <polygon points="0,0 295,12 0,24" fill="#22199b" />
      </svg>

      <div style={{ padding: "14px 28px 20px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "20px", marginBottom: "22px" }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: "12px", maxWidth: "56%" }}>
            {safeCompany.logoUrl ? (
              <img
                src={safeCompany.logoUrl}
                alt={displayBrandName}
                style={{ width: "68px", height: "60px", objectFit: "contain", flexShrink: 0 }}
              />
            ) : isEdukkit ? (
              <svg viewBox="0 0 110 92" style={{ width: "68px", height: "60px", flexShrink: 0 }}>
                <path d="M38 22V14C38 9.5 41.6 6 46 6H64C68.4 6 72 9.5 72 14V22" fill="none" stroke="#22199b" strokeWidth="8" strokeLinecap="round" />
                <path d="M22 22H88C98 22 104 29 104 39V64C104 75 96 84 84 85L68 86C61 86.5 57 82 55 78C53 82 49 86.5 42 86L26 85C14 84 6 75 6 64V39C6 29 12 22 22 22Z" fill="#22199b" />
                <text x="55" y="66" textAnchor="middle" fontWeight="800" fontSize="52" fill="#f5e32b">e</text>
              </svg>
            ) : (
              <svg viewBox="0 0 96 96" style={{ width: "60px", height: "60px", flexShrink: 0 }}>
                <rect x="6" y="6" width="84" height="84" rx="20" fill="#22199b" />
                <text x="48" y="64" textAnchor="middle" fontWeight="800" fontSize="46" fill="#f5e32b">
                  {displayBrandName.charAt(0).toUpperCase()}
                </text>
              </svg>
            )}
            <div>
              <div style={{ fontSize: "26px", fontWeight: 800, color: "#22199b", lineHeight: 1.05, marginBottom: "6px" }}>
                {displayBrandName}
              </div>
              <div style={{ fontSize: "11px", lineHeight: 1.45, color: "#222222" }}>
                {companyAddressLines.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
            </div>
          </div>

          <div style={{ width: "40%" }}>
            <div style={{ fontSize: "30px", fontWeight: 800, lineHeight: 1, marginBottom: "10px", color: "#0b0b0b" }}>
              INVOICE
            </div>
            <div style={{ fontSize: "12px", fontWeight: 800, marginBottom: "4px" }}>BILL TO</div>
            <div style={{ fontSize: "11.5px", lineHeight: 1.45, color: "#1f1f1f" }}>
              <div style={{ fontWeight: 600, textTransform: "uppercase" }}>{bill.customerName}</div>
              {customerAddressLines.map((line, i) => (
                <div key={i}>{line}</div>
              ))}
              {bill.customerPhone ? <div>{bill.customerPhone}</div> : null}
            </div>
          </div>
        </div>

        <div
          style={{
            border: "1.5px solid #1e1860",
            padding: "8px 14px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: "11.5px",
            fontWeight: 700,
            marginBottom: "8px",
            flexWrap: "wrap",
            gap: "8px"
          }}
        >
          <span>INVOICE # {bill.invoiceNumber || "-"}</span>
          <span>INVOICE DATE: {formatInvoiceDate(bill.invoiceDate)}</span>
          <span>DUE DATE: {formatInvoiceDate(bill.dueDate || bill.invoiceDate)}</span>
        </div>

        <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: "0 6px" }}>
          <thead>
            <tr>
              <th style={{ background: "#22199b", color: "#fff", padding: "8px", fontSize: "11px", textAlign: "center", width: "10%" }}>NO</th>
              <th style={{ background: "#22199b", color: "#fff", padding: "8px", fontSize: "11px", textAlign: "left", width: "47%" }}>DESCRIPTION</th>
              <th style={{ background: "#22199b", color: "#fff", padding: "8px", fontSize: "11px", textAlign: "center", width: "14%" }}>PRICE</th>
              <th style={{ background: "#22199b", color: "#fff", padding: "8px", fontSize: "11px", textAlign: "center", width: "12%" }}>QTY</th>
              <th style={{ background: "#22199b", color: "#fff", padding: "8px", fontSize: "11px", textAlign: "center", width: "17%" }}>TOTAL</th>
            </tr>
          </thead>
          <tbody>
            {items.length ? (
              items.map((item, idx) => (
                <tr key={idx}>
                  <td style={{ background: "#f1f4ff", padding: "8px", fontSize: "11.5px", textAlign: "center", fontWeight: 600 }}>{idx + 1}</td>
                  <td style={{ background: "#f1f4ff", padding: "8px", fontSize: "11.5px", textTransform: "uppercase" }}>
                    {item.description || item.productName || ""}
                  </td>
                  <td style={{ background: "#f1f4ff", padding: "8px", fontSize: "11.5px", textAlign: "center", fontWeight: 600 }}>
                    {formatPlainNumber(item.price || 0)}
                  </td>
                  <td style={{ background: "#f1f4ff", padding: "8px", fontSize: "11.5px", textAlign: "center", fontWeight: 600 }}>
                    {formatPlainNumber(item.qty || 0)}
                  </td>
                  <td style={{ background: "#f1f4ff", padding: "8px", fontSize: "11.5px", textAlign: "center", fontWeight: 600 }}>
                    {formatRupee(item.total ?? Number(item.qty || 0) * Number(item.price || 0))}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td style={{ background: "#f1f4ff", padding: "8px", fontSize: "11.5px", textAlign: "center" }}>1</td>
                <td style={{ background: "#f1f4ff", padding: "8px", fontSize: "11.5px", textTransform: "uppercase" }}>
                  {bill.description || "INVOICE ITEM"}
                </td>
                <td style={{ background: "#f1f4ff", padding: "8px", fontSize: "11.5px", textAlign: "center" }}>
                  {formatPlainNumber(grandTotal)}
                </td>
                <td style={{ background: "#f1f4ff", padding: "8px", fontSize: "11.5px", textAlign: "center" }}>1</td>
                <td style={{ background: "#f1f4ff", padding: "8px", fontSize: "11.5px", textAlign: "center", fontWeight: 600 }}>
                  {formatRupee(grandTotal)}
                </td>
              </tr>
            )}
          </tbody>
        </table>

        <div style={{ marginLeft: "auto", width: "220px", marginTop: "6px", display: "flex", flexDirection: "column", gap: "6px" }}>
          <div style={{ background: "#f1f4ff", padding: "8px 14px", display: "flex", justifyContent: "space-between", fontSize: "12px", fontWeight: 600 }}>
            <span>SUB-TOTAL</span>
            <span>{formatRupee(subtotal)}</span>
          </div>
          {discount > 0 ? (
            <div style={{ background: "#f1f4ff", padding: "8px 14px", display: "flex", justifyContent: "space-between", fontSize: "12px", fontWeight: 600 }}>
              <span>DISCOUNT</span>
              <span>-{formatRupee(discount)}</span>
            </div>
          ) : null}
          {shipping > 0 ? (
            <div style={{ background: "#f1f4ff", padding: "8px 14px", display: "flex", justifyContent: "space-between", fontSize: "12px", fontWeight: 600 }}>
              <span>SHIPPING</span>
              <span>{formatRupee(shipping)}</span>
            </div>
          ) : null}
          <div style={{ background: "#22199b", color: "#ffffff", padding: "9px 14px", display: "flex", justifyContent: "space-between", fontSize: "13px", fontWeight: 700 }}>
            <span>Total</span>
            <span>{formatRupee(grandTotal)}</span>
          </div>
          {showPartialSummary ? (
            <>
              <div style={{ background: "#f1f4ff", padding: "7px 14px", display: "flex", justifyContent: "space-between", fontSize: "11.5px", fontWeight: 600 }}>
                <span>PAID</span>
                <span>{formatRupee(paidAmount)}</span>
              </div>
              <div style={{ background: "#f1f4ff", padding: "7px 14px", display: "flex", justifyContent: "space-between", fontSize: "11.5px", fontWeight: 600 }}>
                <span>BALANCE DUE</span>
                <span>{formatRupee(balanceDue)}</span>
              </div>
            </>
          ) : null}
        </div>

        <div style={{ marginTop: "28px" }}>
          <div style={{ fontSize: "12.5px", fontWeight: 800, marginBottom: "6px" }}>PAYMENT METHOD</div>
          <div style={{ display: "flex", flexDirection: "column", gap: "3px", fontSize: "11.5px" }}>
            {paymentRows.length ? (
              paymentRows.map(([label, val]) => (
                <div key={label} style={{ display: "flex", gap: "6px" }}>
                  <span style={{ width: "58px", fontWeight: 700 }}>{label}</span>
                  <span style={{ fontWeight: 700 }}>:</span>
                  <span>{val}</span>
                </div>
              ))
            ) : (
              <div>{bill.paymentMethod || "Bank / UPI"}</div>
            )}
          </div>
          <div style={{ marginTop: "12px", fontSize: "11.5px", fontWeight: 700, color: "#22199b", letterSpacing: "0.3px" }}>
            THANK YOU FOR YOUR BUSINESS
          </div>
        </div>
      </div>

      <svg viewBox="0 0 800 42" preserveAspectRatio="none" style={{ width: "100%", height: "24px", display: "block" }}>
        <polygon points="0,4 460,42 0,42" fill="#22199b" />
      </svg>
    </div>
  );
}
