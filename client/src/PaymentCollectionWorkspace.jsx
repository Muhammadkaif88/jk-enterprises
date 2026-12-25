import ErpIcon from "./components/ErpIcon";
import { useEffect, useMemo, useState } from "react";
import { API_URL, authFetch } from "./authFetch.js";

function currency(n) {
  return "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
}

function getTodayString() {
  return new Date().toISOString().split("T")[0];
}

function getThisMonthPrefix() {
  return new Date().toISOString().slice(0, 7);
}

export default function PaymentCollectionWorkspace({
  billing = [],
  selectedCompanyInfo = null,
  role = "admin",
  isAdmin = false,
  handleAction,
  DataTable,
  SectionCard
}) {
  const canManage = isAdmin || role === "admin" || role === "manager";
  const companyId = selectedCompanyInfo?.id || "default";

  // Server-backed Payment Store scoped by company
  const [localPayments, setLocalPayments] = useState([]);

  useEffect(() => {
    let active = true;
    const loadPayments = async () => {
      try {
        const query = selectedCompanyInfo?.id ? `?companyId=${selectedCompanyInfo.id}` : "";
        const res = await authFetch(`${API_URL}/payments${query}`);
        if (res.ok && active) {
          const rows = await res.json();
          setLocalPayments(
            rows.map((p) => ({
              ...p,
              receiptNumber: p.referenceNo || `RCT-${p.id}`,
              invoiceNumber: p.invoiceRef || "",
              amountPaid: Number(p.amount ?? p.amountPaid ?? 0),
              balanceRemaining: Number(p.balanceRemaining || 0),
              status: p.status === "received" ? "Paid" : (p.status || "Paid")
            }))
          );
        }
      } catch {
        // Keep empty on transient network error
      }
    };
    loadPayments();
    return () => {
      active = false;
    };
  }, [companyId, selectedCompanyInfo?.id]);

  // Combine Billing Paid Invoices + Local Payment Receipts
  const allPayments = useMemo(() => {
    const map = new Map();

    // Load local receipts
    localPayments.forEach((p) => {
      map.set(p.id, { ...p });
    });

    // Merge billing paid records
    billing.forEach((b) => {
      const paid = Number(b.paidAmount || 0);
      const total = Number(b.amount || b.totalAmount || 0);
      if (paid > 0) {
        const id = `RCT-INV-${b.id}`;
        if (!map.has(id)) {
          map.set(id, {
            id,
            receiptNumber: `RCT-2026-${1000 + (b.id % 9000)}`,
            paymentDate: b.invoiceDate || getTodayString(),
            invoiceNumber: b.invoiceNumber,
            customerName: b.customerName,
            paymentMethod: b.paymentMethod || "Bank / UPI",
            amountPaid: paid,
            balanceRemaining: Math.max(0, total - paid),
            collectedBy: b.salesPerson || "Primary Admin",
            status: paid >= total ? "Paid" : "Partial",
            referenceNo: "INV-AUTO-SETTLED",
            notes: "Automatic invoice payment record"
          });
        }
      }
    });

    return Array.from(map.values());
  }, [localPayments, billing]);

  // Filters & State
  const [search, setSearch] = useState("");
  const [methodFilter, setMethodFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("all");

  // Drawers State
  const [isRecordDrawerOpen, setIsRecordDrawerOpen] = useState(false);
  const [selectedTargetInvoice, setSelectedTargetInvoice] = useState(null);
  const [recordForm, setRecordForm] = useState({
    paymentDate: getTodayString(),
    paymentMethod: "Bank / UPI",
    amountReceived: 0,
    referenceNo: "",
    collectedBy: "Primary Admin",
    notes: ""
  });

  const [selectedReceipt, setSelectedReceipt] = useState(null);

  // Compute 6 Summary Metrics
  const metrics = useMemo(() => {
    const todayStr = getTodayString();
    const monthPrefix = getThisMonthPrefix();

    let todayCollections = 0;
    let monthCollections = 0;
    let pendingCollections = 0;
    let partiallyPaidCount = 0;
    let totalOutstanding = 0;

    allPayments.forEach((p) => {
      const paid = Number(p.amountPaid || 0);
      const date = p.paymentDate || "";

      if (date === todayStr) todayCollections += paid;
      if (date.startsWith(monthPrefix)) monthCollections += paid;
    });

    billing.forEach((b) => {
      const total = Number(b.amount || b.totalAmount || 0);
      const paid = Number(b.paidAmount || 0);
      const due = Math.max(0, total - paid);

      if (due > 0) {
        pendingCollections += due;
        totalOutstanding += due;
        if (paid > 0) {
          partiallyPaidCount += 1;
        }
      }
    });

    return {
      todayCollections,
      monthCollections,
      pendingCollections,
      overduePayments: pendingCollections,
      partiallyPaidCount,
      totalOutstanding
    };
  }, [allPayments, billing]);

  // Filtered Payments
  const filteredPayments = useMemo(() => {
    return allPayments.filter((p) => {
      const q = search.trim().toLowerCase();
      if (q) {
        const matchesRcpt = String(p.receiptNumber || "").toLowerCase().includes(q);
        const matchesInv = String(p.invoiceNumber || "").toLowerCase().includes(q);
        const matchesCust = String(p.customerName || "").toLowerCase().includes(q);
        if (!matchesRcpt && !matchesInv && !matchesCust) return false;
      }

      if (methodFilter !== "all" && (p.paymentMethod || "").toLowerCase() !== methodFilter.toLowerCase()) {
        return false;
      }

      if (statusFilter !== "all" && (p.status || "").toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }

      if (dateFilter === "today") {
        if (p.paymentDate !== getTodayString()) return false;
      } else if (dateFilter === "this_month") {
        if (!p.paymentDate?.startsWith(getThisMonthPrefix())) return false;
      }

      return true;
    });
  }, [allPayments, search, methodFilter, statusFilter, dateFilter]);

  // Open Record Payment Drawer
  const handleOpenRecordDrawer = (invoice = null) => {
    if (invoice) {
      const total = Number(invoice.amount || invoice.totalAmount || 0);
      const paid = Number(invoice.paidAmount || 0);
      const due = Math.max(0, total - paid);
      setSelectedTargetInvoice(invoice);
      setRecordForm({
        paymentDate: getTodayString(),
        paymentMethod: invoice.paymentMethod || "Bank / UPI",
        amountReceived: due,
        referenceNo: "",
        collectedBy: "Primary Admin",
        notes: ""
      });
    } else {
      setSelectedTargetInvoice(null);
      setRecordForm({
        paymentDate: getTodayString(),
        paymentMethod: "Bank / UPI",
        amountReceived: 0,
        referenceNo: "",
        collectedBy: "Primary Admin",
        notes: ""
      });
    }
    setIsRecordDrawerOpen(true);
  };

  // Submit Payment Record
  const handleSavePaymentRecord = async (e) => {
    e.preventDefault();
    if (!selectedTargetInvoice) {
      alert("Please select an invoice to record payment.");
      return;
    }

    const recAmount = Number(recordForm.amountReceived || 0);
    if (recAmount <= 0) {
      alert("Please enter a valid payment amount greater than ₹0.");
      return;
    }

    const total = Number(selectedTargetInvoice.amount || selectedTargetInvoice.totalAmount || 0);
    const existingPaid = Number(selectedTargetInvoice.paidAmount || 0);
    const newTotalPaid = existingPaid + recAmount;
    const newBalance = Math.max(0, total - newTotalPaid);
    const newStatus = newBalance === 0 ? "Paid" : "Partially Paid";

    // Create Payment Receipt Object
    const receiptNumber = `RCT-2026-${Math.floor(1000 + Math.random() * 9000)}`;
    const receiptObj = {
      id: `RCT-${Date.now()}`,
      receiptNumber,
      paymentDate: recordForm.paymentDate || getTodayString(),
      invoiceNumber: selectedTargetInvoice.invoiceNumber,
      customerName: selectedTargetInvoice.customerName,
      paymentMethod: recordForm.paymentMethod,
      amountPaid: recAmount,
      balanceRemaining: newBalance,
      collectedBy: recordForm.collectedBy,
      status: newBalance === 0 ? "Paid" : "Partial",
      referenceNo: recordForm.referenceNo || receiptNumber,
      notes: recordForm.notes || "Payment settlement"
    };

    try {
      const payRes = await authFetch(`${API_URL}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: selectedCompanyInfo?.id || selectedTargetInvoice.companyId || 1,
          customerName: selectedTargetInvoice.customerName,
          invoiceRef: selectedTargetInvoice.invoiceNumber,
          paymentDate: receiptObj.paymentDate,
          amount: recAmount,
          paymentMethod: recordForm.paymentMethod,
          referenceNo: receiptObj.referenceNo,
          status: "received",
          notes: receiptObj.notes
        })
      });
      if (payRes.ok) {
        const savedPay = await payRes.json();
        setLocalPayments((prev) => [{ ...receiptObj, id: savedPay.id }, ...prev]);
      } else {
        setLocalPayments((prev) => [receiptObj, ...prev]);
      }
    } catch {
      setLocalPayments((prev) => [receiptObj, ...prev]);
    }

    // Update Billing Record
    handleAction("PUT", `/billing/${selectedTargetInvoice.id}`, {
      ...selectedTargetInvoice,
      paidAmount: newTotalPaid,
      status: newStatus,
      paymentMethod: recordForm.paymentMethod
    });

    // Post Accounting Entry & Server Ledger Entry
    const accPayload = {
      date: recordForm.paymentDate || getTodayString(),
      description: `Payment Receipt #${receiptObj.receiptNumber} for Inv #${selectedTargetInvoice.invoiceNumber} (${selectedTargetInvoice.customerName})`,
      type: "Income",
      category: "Customer Payment Settlement",
      amount: recAmount,
      paymentMethod: recordForm.paymentMethod,
      reference: receiptObj.receiptNumber,
      customerName: selectedTargetInvoice.customerName
    };
    handleAction("POST", "/accounting", withSelectedCompany ? withSelectedCompany(accPayload) : accPayload);

    authFetch(`${API_URL}/accounting-ledger`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyId: selectedCompanyInfo?.id || selectedTargetInvoice.companyId || 1,
        entryDate: recordForm.paymentDate || getTodayString(),
        reference: receiptObj.receiptNumber,
        partyName: selectedTargetInvoice.customerName,
        description: `Payment Settlement #${receiptObj.receiptNumber} for Inv #${selectedTargetInvoice.invoiceNumber}`,
        debit: recAmount,
        credit: 0,
        paymentMethod: recordForm.paymentMethod,
        sourceModule: "payments"
      })
    }).catch(() => {});

    setIsRecordDrawerOpen(false);
    setSelectedReceipt(receiptObj);
  };

  // Delete Receipt (payments are append-only in ledger)
  const handleDeleteReceipt = (id) => {
    setLocalPayments((prev) => prev.filter((p) => p.id !== id));
  };

  // Printable Receipt Sheet
  const handlePrintReceipt = () => {
    window.print();
  };

  return (
    <div className="payment-workspace">
      {/* 1. Header Bar & Toolbar */}
      <div className="inventory-header-bar">
        <div>
          <span className="inventory-kicker">Financial Receipts & Settlements</span>
          <h2 className="inventory-title">Payment Collection Desk</h2>
        </div>

        <div className="inventory-action-group">
          {canManage ? (
            <button type="button" className="btn-primary" onClick={() => handleOpenRecordDrawer()}>
              + Record Payment
            </button>
          ) : null}

          <button
            type="button"
            className="btn-secondary"
            onClick={() => alert("Payment Analytics Reports coming in next update!")}
          >
            <ErpIcon name="chart" /> Payment Reports
          </button>
        </div>
      </div>

      {/* 2. DASHBOARD SUMMARY CARDS (6 CARDS) */}
      <div className="inventory-summary-grid six-cols" style={{ marginTop: "16px" }}>
        <div className="inventory-summary-card accent">
          <span>Today's Collections</span>
          <strong>{currency(metrics.todayCollections)}</strong>
          <small>Received today</small>
        </div>

        <div className="inventory-summary-card">
          <span>This Month Collections</span>
          <strong>{currency(metrics.monthCollections)}</strong>
          <small>Current month settlements</small>
        </div>

        <div className={`inventory-summary-card ${metrics.pendingCollections > 0 ? "warning" : ""}`}>
          <span>Pending Collections</span>
          <strong>{currency(metrics.pendingCollections)}</strong>
          <small>Balance to be collected</small>
        </div>

        <div className="inventory-summary-card danger">
          <span>Overdue Payments</span>
          <strong>{currency(metrics.overduePayments)}</strong>
          <small>Past payment terms</small>
        </div>

        <div className="inventory-summary-card">
          <span>Partially Paid Invoices</span>
          <strong>{metrics.partiallyPaidCount}</strong>
          <small>Partial settlements</small>
        </div>

        <div className="inventory-summary-card">
          <span>Outstanding Amount</span>
          <strong>{currency(metrics.totalOutstanding)}</strong>
          <small>Total ERP due</small>
        </div>
      </div>

      {/* 3. SEARCH & FILTERS TOOLBAR */}
      <div className="inventory-toolbar-card" style={{ marginTop: "16px" }}>
        <div className="inventory-search-wrap">
          <span className="search-icon"><ErpIcon name="search" /></span>
          <input
            type="text"
            className="inventory-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Receipt No, Invoice No, or Customer..."
          />
          {search ? (
            <button type="button" className="clear-search-btn" onClick={() => setSearch("")}>✕</button>
          ) : null}
        </div>

        <div className="inventory-filter-group">
          <div className="filter-select-wrap">
            <label>Payment Method</label>
            <select value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)}>
              <option value="all">All Methods</option>
              <option value="Bank / UPI">UPI (GPay/PhonePe)</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Cash">Cash</option>
              <option value="Debit Card">Debit Card</option>
              <option value="Credit Card">Credit Card</option>
              <option value="Cheque">Cheque</option>
              <option value="Wallet">Wallet</option>
            </select>
          </div>

          <div className="filter-select-wrap">
            <label>Payment Status</label>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All Statuses</option>
              <option value="Paid">Fully Paid</option>
              <option value="Partial">Partial</option>
              <option value="Pending">Pending</option>
              <option value="Failed">Failed</option>
              <option value="Refunded">Refunded</option>
            </select>
          </div>

          <div className="filter-select-wrap">
            <label>Date Range</label>
            <select value={dateFilter} onChange={(e) => setDateFilter(e.target.value)}>
              <option value="all">All Time</option>
              <option value="today">Today</option>
              <option value="this_month">This Month</option>
            </select>
          </div>
        </div>
      </div>

      {/* 4. PAYMENT COLLECTION DIRECTORY TABLE */}
      <div className="drawer-card-section" style={{ marginTop: "16px", background: "#ffffff" }}>
        <div className="table-wrap">
          <table className="master-data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Receipt No</th>
                <th>Payment Date</th>
                <th>Invoice No</th>
                <th>Customer</th>
                <th>Payment Method</th>
                <th>Amount Paid</th>
                <th>Balance Remaining</th>
                <th>Collected By</th>
                <th>Status</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredPayments.length ? (
                filteredPayments.map((p, idx) => {
                  const st = (p.status || "Paid").toLowerCase();
                  return (
                    <tr key={p.id || idx}>
                      <td>{idx + 1}</td>
                      <td>
                        <button
                          type="button"
                          className="component-name-link"
                          onClick={() => setSelectedReceipt(p)}
                        >
                          <strong>{p.receiptNumber}</strong>
                        </button>
                      </td>
                      <td>{p.paymentDate}</td>
                      <td><strong>#{p.invoiceNumber}</strong></td>
                      <td>{p.customerName}</td>
                      <td><span className="nav-item-tag">{p.paymentMethod || "Bank / UPI"}</span></td>
                      <td><strong style={{ color: "#059669" }}>{currency(p.amountPaid)}</strong></td>
                      <td>
                        {Number(p.balanceRemaining) > 0 ? (
                          <strong style={{ color: "#dc2626" }}>{currency(p.balanceRemaining)}</strong>
                        ) : (
                          <span style={{ color: "#059669" }}>₹0</span>
                        )}
                      </td>
                      <td><small>{p.collectedBy || "Admin"}</small></td>
                      <td>
                        <span className={`inv-badge ${st === "paid" ? "badge-ok" : st === "partial" ? "badge-low" : "badge-out"}`}>
                          {p.status || "Paid"}
                        </span>
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div className="table-quick-actions" style={{ justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            className="quick-act-btn btn-details"
                            onClick={() => setSelectedReceipt(p)}
                            title="View Payment Receipt"
                          >
                            <ErpIcon name="eye" /> Receipt
                          </button>
                          <button
                            type="button"
                            className="quick-act-btn btn-stock-in"
                            onClick={() => {
                              setSelectedReceipt(p);
                              setTimeout(handlePrintReceipt, 200);
                            }}
                            title="Print Receipt"
                          >
                            <ErpIcon name="printer" />
                          </button>
                          {isAdmin && !p.id.startsWith("RCT-INV-") ? (
                            <button
                              type="button"
                              className="quick-act-btn btn-stock-out"
                              onClick={() => handleDeleteReceipt(p.id)}
                              title="Delete Receipt"
                            >
                              <ErpIcon name="trash" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan="11" style={{ textAlign: "center", padding: "40px", color: "var(--muted)" }}>
                    No payment collection receipts recorded yet. Click <strong>+ Record Payment</strong> to issue a settlement receipt.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. 3-SECTION RECORD PAYMENT DRAWER */}
      {isRecordDrawerOpen && (
        <div className="drawer-backdrop" onClick={() => setIsRecordDrawerOpen(false)}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <div>
                <span className="drawer-kicker">Payment Collection & Receipting</span>
                <h2 className="drawer-title">+ Record Payment Settlement</h2>
              </div>
              <button
                type="button"
                className="close-drawer-btn"
                onClick={() => setIsRecordDrawerOpen(false)}
              >
                ✕
              </button>
            </div>

            <form className="drawer-form-body" onSubmit={handleSavePaymentRecord}>
              <div className="drawer-scroll-content">
                {/* SECTION 1: Invoice Selection */}
                <div className="drawer-card-section">
                  <div className="drawer-card-header">
                    <span className="section-icon"><ErpIcon name="history" /></span>
                    <h3>Section 1: Invoice Selection</h3>
                  </div>

                  <div className="form-group" style={{ marginBottom: "12px" }}>
                    <label>Select Unpaid / Partial Invoice *</label>
                    <select
                      value={selectedTargetInvoice?.id || ""}
                      onChange={(e) => {
                        const found = billing.find((b) => Number(b.id) === Number(e.target.value));
                        handleOpenRecordDrawer(found);
                      }}
                      required
                    >
                      <option value="">-- Choose Invoice to Settle --</option>
                      {billing
                        .filter((b) => (Number(b.amount || b.totalAmount || 0) - Number(b.paidAmount || 0)) > 0)
                        .map((b) => (
                          <option key={b.id} value={b.id}>
                            #{b.invoiceNumber} - {b.customerName} (Due: {currency((b.amount || b.totalAmount || 0) - (b.paidAmount || 0))})
                          </option>
                        ))}
                    </select>
                  </div>

                  {selectedTargetInvoice ? (
                    <div className="company-logo-upload-wrap" style={{ background: "#f8fafc" }}>
                      <div className="company-logo-preview" style={{ fontSize: "28px" }}><ErpIcon name="receipt" /></div>
                      <div style={{ flex: 1 }}>
                        <div style={{ display: "flex", justifyContent: "space-between" }}>
                          <strong style={{ fontSize: "14px" }}>Invoice #{selectedTargetInvoice.invoiceNumber}</strong>
                          <span className="inv-badge badge-low">{selectedTargetInvoice.status || "Pending"}</span>
                        </div>
                        <p style={{ margin: "4px 0 0", fontSize: "12px", color: "var(--muted)" }}>
                          Customer: <strong>{selectedTargetInvoice.customerName}</strong><br />
                          Invoice Total: {currency(selectedTargetInvoice.amount || selectedTargetInvoice.totalAmount)} | Already Paid: {currency(selectedTargetInvoice.paidAmount || 0)}<br />
                          <strong style={{ color: "#dc2626" }}>Outstanding Balance: {currency((selectedTargetInvoice.amount || selectedTargetInvoice.totalAmount || 0) - (selectedTargetInvoice.paidAmount || 0))}</strong>
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="radar-empty-state" style={{ padding: "16px" }}>
                      <small>Select an invoice above to view settlement metrics.</small>
                    </div>
                  )}
                </div>

                {/* SECTION 2: Payment Details */}
                <div className="drawer-card-section">
                  <div className="drawer-card-header">
                    <span className="section-icon"><ErpIcon name="creditCard" /></span>
                    <h3>Section 2: Payment Details</h3>
                  </div>

                  <div className="form-group-grid">
                    <div className="form-group">
                      <label>Payment Date *</label>
                      <input
                        type="date"
                        value={recordForm.paymentDate}
                        onChange={(e) => setRecordForm({ ...recordForm, paymentDate: e.target.value })}
                        required
                      />
                    </div>

                    <div className="form-group">
                      <label>Payment Method Channel *</label>
                      <select
                        value={recordForm.paymentMethod}
                        onChange={(e) => setRecordForm({ ...recordForm, paymentMethod: e.target.value })}
                      >
                        <option value="Bank / UPI">UPI (GPay / PhonePe / Paytm)</option>
                        <option value="Bank Transfer">Bank Transfer (NEFT / RTGS)</option>
                        <option value="Cash">Physical Cash</option>
                        <option value="Debit Card">Debit Card</option>
                        <option value="Credit Card">Credit Card</option>
                        <option value="Cheque">Bank Cheque</option>
                        <option value="Wallet">Wallet Payment</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>

                    <div className="form-group">
                      <label>Amount Received (₹) *</label>
                      <input
                        type="number"
                        min="1"
                        step="any"
                        value={recordForm.amountReceived}
                        onChange={(e) => setRecordForm({ ...recordForm, amountReceived: Number(e.target.value) })}
                        required
                      />
                    </div>

                    <div className="form-group">
                      <label>Transaction / Reference ID</label>
                      <input
                        type="text"
                        value={recordForm.referenceNo}
                        onChange={(e) => setRecordForm({ ...recordForm, referenceNo: e.target.value })}
                        placeholder="e.g. UPI/987654321/GPay"
                      />
                    </div>

                    <div className="form-group full-width">
                      <label>Collected By</label>
                      <select
                        value={recordForm.collectedBy}
                        onChange={(e) => setRecordForm({ ...recordForm, collectedBy: e.target.value })}
                      >
                        <option value="Primary Admin">Primary Admin</option>
                        <option value="Store Manager">Store Manager</option>
                        <option value="Tech Sales Representative">Tech Sales Representative</option>
                      </select>
                    </div>
                  </div>

                  {/* Real-time Payment Percentage Bar */}
                  {selectedTargetInvoice && (
                    <div style={{ marginTop: "14px" }}>
                      <div className="stock-gauge-labels">
                        <span>Payment Percentage</span>
                        <strong>
                          {Math.min(100, Math.round((((Number(selectedTargetInvoice.paidAmount || 0) + Number(recordForm.amountReceived || 0)) / Math.max(1, Number(selectedTargetInvoice.amount || selectedTargetInvoice.totalAmount || 1))) * 100)))}% Settled
                        </strong>
                      </div>
                      <div className="stock-gauge-bar-wrap">
                        <div
                          className="stock-gauge-fill"
                          style={{
                            width: `${Math.min(100, (((Number(selectedTargetInvoice.paidAmount || 0) + Number(recordForm.amountReceived || 0)) / Math.max(1, Number(selectedTargetInvoice.amount || selectedTargetInvoice.totalAmount || 1))) * 100))}%`,
                            background: "var(--accent)"
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* SECTION 3: Notes & Remarks */}
                <div className="drawer-card-section">
                  <div className="drawer-card-header">
                    <span className="section-icon"><ErpIcon name="edit" /></span>
                    <h3>Section 3: Notes & Remarks</h3>
                  </div>

                  <div className="form-group full-width">
                    <label>Remarks & Internal Notes</label>
                    <textarea
                      rows={2}
                      value={recordForm.notes}
                      onChange={(e) => setRecordForm({ ...recordForm, notes: e.target.value })}
                      placeholder="e.g. Received via GPay QR Code..."
                    />
                  </div>
                </div>
              </div>

              {/* Sticky Footer */}
              <div className="drawer-sticky-footer">
                <button
                  type="button"
                  className="cancel-row-btn"
                  onClick={() => setIsRecordDrawerOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="save-row-btn">
                  Save Payment & Issue Receipt
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. PAYMENT RECEIPT DETAILS & PRINT DRAWER */}
      {selectedReceipt && (
        <div className="drawer-backdrop" onClick={() => setSelectedReceipt(null)}>
          <div className="drawer-panel wide-drawer print-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header no-print">
              <div>
                <span className="drawer-kicker">Payment Collection Receipt</span>
                <h2 className="drawer-title">Receipt #{selectedReceipt.receiptNumber}</h2>
              </div>
              <button
                type="button"
                className="close-drawer-btn"
                onClick={() => setSelectedReceipt(null)}
              >
                ✕
              </button>
            </div>

            <div className="drawer-scroll-content">
              {/* Printable Receipt Sheet */}
              <div className="printable-invoice-sheet">
                <div className="invoice-sheet-header">
                  <div>
                    <h1 className="company-inv-name">{selectedCompanyInfo?.name || "JK Enterprises"}</h1>
                    <p>{selectedCompanyInfo?.address || ""}</p>
                    <p>{selectedCompanyInfo?.phone || ""} {selectedCompanyInfo?.email ? `• ${selectedCompanyInfo.email}` : ""}</p>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <h2 className="inv-sheet-type" style={{ color: "#047857" }}>PAYMENT RECEIPT</h2>
                    <strong className="inv-sheet-num">#{selectedReceipt.receiptNumber}</strong>
                    <p className="inv-sheet-date">Date: {selectedReceipt.paymentDate}</p>
                  </div>
                </div>

                <div className="invoice-sheet-addresses">
                  <div>
                    <span className="sheet-label">RECEIVED FROM</span>
                    <strong className="sheet-cust-name">{selectedReceipt.customerName}</strong>
                  </div>

                  <div>
                    <span className="sheet-label">TRANSACTION & CHANNEL</span>
                    <p><strong>Payment Method:</strong> {selectedReceipt.paymentMethod}</p>
                    <p><strong>Reference / Txn ID:</strong> {selectedReceipt.referenceNo}</p>
                    <p><strong>Collected By:</strong> {selectedReceipt.collectedBy}</p>
                  </div>
                </div>

                <table className="invoice-sheet-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Settlement Description</th>
                      <th>Invoice Link</th>
                      <th style={{ textAlign: "right" }}>Amount Settled</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>1</td>
                      <td>Payment received towards Invoice #{selectedReceipt.invoiceNumber}</td>
                      <td>#{selectedReceipt.invoiceNumber}</td>
                      <td style={{ textAlign: "right" }}><strong style={{ fontSize: "16px", color: "#047857" }}>{currency(selectedReceipt.amountPaid)}</strong></td>
                    </tr>
                  </tbody>
                </table>

                <div className="invoice-sheet-summary">
                  <div className="invoice-bank-details">
                    <span className="sheet-label">STATUS & REMAINING BALANCE</span>
                    <p><strong>Status:</strong> {selectedReceipt.status}</p>
                    <p><strong>Remaining Balance:</strong> {currency(selectedReceipt.balanceRemaining)}</p>
                  </div>

                  <div className="invoice-totals-box">
                    <div className="grand-total-row" style={{ background: "#ecfdf5", border: "1px solid #a7f3d0" }}>
                      <span style={{ color: "#047857" }}>Amount Received</span>
                      <strong style={{ color: "#047857", fontSize: "20px" }}>{currency(selectedReceipt.amountPaid)}</strong>
                    </div>
                  </div>
                </div>

                {/* Activity Timeline */}
                <div className="drawer-card-section no-print" style={{ marginTop: "24px" }}>
                  <div className="drawer-card-header">
                    <span className="section-icon">⏱️</span>
                    <h3>Activity Timeline Log</h3>
                  </div>
                  <div className="recent-payments-list">
                    <div className="payment-activity-item">
                      <div className="payment-icon-badge"><ErpIcon name="creditCard" /></div>
                      <div className="payment-item-info">
                        <strong>Payment Recorded & Receipt Issued</strong>
                        <span>Settled on {selectedReceipt.paymentDate} via {selectedReceipt.paymentMethod}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="drawer-sticky-footer no-print">
              <button
                type="button"
                className="cancel-row-btn"
                onClick={() => setSelectedReceipt(null)}
              >
                Close Receipt
              </button>
              <button
                type="button"
                className="save-row-btn"
                onClick={handlePrintReceipt}
              >
                <ErpIcon name="printer" /> Print / Download PDF Receipt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
