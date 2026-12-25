import ErpIcon from "./components/ErpIcon";
import { useMemo, useState } from "react";
import { API_URL, authFetch } from "./authFetch.js";
import { openInvoicePdf, resolveCompanyForBill } from "./invoicePdf";

function currency(n) {
  return "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
}

function getTodayString() {
  return new Date().toISOString().split("T")[0];
}

function getThisMonthPrefix() {
  return new Date().toISOString().slice(0, 7);
}

export default function InvoiceListWorkspace({
  billing = [],
  inventory = [],
  companies = [],
  selectedCompanyInfo = null,
  role = "admin",
  isAdmin = false,
  handleAction,
  withSelectedCompany,
  onNewInvoice,
  onEditInvoice
}) {
  const canManage = isAdmin || role === "admin" || role === "manager";

  // Filter & Search State
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("all");
  const [salesPersonFilter, setSalesPersonFilter] = useState("all");

  // Sorting & Pagination State
  const [sortField, setSortField] = useState("invoiceNumber");
  const [sortOrder, setSortOrder] = useState("desc");
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  // Bulk Selection State
  const [selectedIds, setSelectedIds] = useState([]);

  // Drawers & Modals
  const [selectedInvoiceDetails, setSelectedInvoiceDetails] = useState(null);
  const [paymentModalInvoice, setPaymentModalInvoice] = useState(null);
  const [paymentInputAmount, setPaymentInputAmount] = useState(0);
  const [paymentInputMethod, setPaymentInputMethod] = useState("Bank / UPI");

  // 7 Metric Summary Cards
  const metrics = useMemo(() => {
    const todayStr = getTodayString();
    const monthPrefix = getThisMonthPrefix();

    let total = billing.length;
    let draft = 0;
    let pendingAmount = 0;
    let paidCount = 0;
    let cancelled = 0;
    let todaySales = 0;
    let monthSales = 0;

    billing.forEach((b) => {
      const amount = Number(b.amount || b.totalAmount || 0);
      const paid = Number(b.paidAmount || 0);
      const due = Math.max(0, amount - paid);
      const status = (b.status || "Draft").toLowerCase();
      const invDate = b.invoiceDate || "";
      const createdAt = b.createdAt || "";

      if (status === "draft") draft += 1;
      else if (status === "paid") paidCount += 1;
      else if (status === "cancelled" || status === "canceled") cancelled += 1;

      if (status !== "paid" && status !== "cancelled" && status !== "canceled") {
        pendingAmount += due;
      }

      if (invDate === todayStr || createdAt.startsWith(todayStr)) {
        todaySales += amount;
      }
      if (invDate.startsWith(monthPrefix) || createdAt.startsWith(monthPrefix)) {
        monthSales += amount;
      }
    });

    return { total, draft, pendingAmount, paidCount, cancelled, todaySales, monthSales };
  }, [billing]);

  // Filtered & Sorted Invoices
  const processedInvoices = useMemo(() => {
    let result = billing.filter((b) => {
      const q = search.trim().toLowerCase();
      if (q) {
        const matchesNum = String(b.invoiceNumber || "").toLowerCase().includes(q);
        const matchesCust = String(b.customerName || "").toLowerCase().includes(q);
        const matchesPhone = String(b.customerPhone || "").toLowerCase().includes(q);
        if (!matchesNum && !matchesCust && !matchesPhone) return false;
      }

      if (statusFilter !== "all") {
        const st = (b.status || "Draft").toLowerCase();
        if (st !== statusFilter.toLowerCase()) return false;
      }

      if (dateFilter === "today") {
        const todayStr = getTodayString();
        if (b.invoiceDate !== todayStr && (!b.createdAt || !b.createdAt.startsWith(todayStr))) {
          return false;
        }
      } else if (dateFilter === "this_month") {
        const monthPrefix = getThisMonthPrefix();
        if (!b.invoiceDate?.startsWith(monthPrefix) && !b.createdAt?.startsWith(monthPrefix)) {
          return false;
        }
      }

      if (salesPersonFilter !== "all" && b.salesPerson !== salesPersonFilter) {
        return false;
      }

      return true;
    });

    // Sorting
    result.sort((a, b) => {
      let valA = a[sortField] || "";
      let valB = b[sortField] || "";

      if (sortField === "amount") {
        valA = Number(a.amount || a.totalAmount || 0);
        valB = Number(b.amount || b.totalAmount || 0);
      }

      if (valA < valB) return sortOrder === "asc" ? -1 : 1;
      if (valA > valB) return sortOrder === "asc" ? 1 : -1;
      return 0;
    });

    return result;
  }, [billing, search, statusFilter, dateFilter, salesPersonFilter, sortField, sortOrder]);

  // Pagination Slice
  const paginatedInvoices = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return processedInvoices.slice(start, start + pageSize);
  }, [processedInvoices, currentPage, pageSize]);

  const totalPages = Math.ceil(processedInvoices.length / pageSize) || 1;

  // Header Click Sorting Handler
  const handleSort = (field) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortOrder("asc");
    }
  };

  // Checkbox Toggle Helpers
  const toggleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedIds(paginatedInvoices.map((i) => i.id));
    } else {
      setSelectedIds([]);
    }
  };

  const toggleSelectRow = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  };

  // Bulk Actions
  const handleBulkPrint = () => {
    alert(`Printing ${selectedIds.length} selected invoices...`);
    window.print();
  };

  const handleBulkExportCSV = () => {
    const selectedRows = billing.filter((b) => selectedIds.includes(b.id));
    const headers = ["Invoice No", "Date", "Customer", "Amount", "Paid", "Status"];
    const rows = selectedRows.map((b) => [
      b.invoiceNumber,
      b.invoiceDate,
      `"${b.customerName}"`,
      b.amount || b.totalAmount,
      b.paidAmount || 0,
      b.status
    ]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const link = document.createElement("a");
    link.href = encodeURI(csvContent);
    link.download = `bulk_invoices_${getTodayString()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleBulkMarkPaid = () => {
    selectedIds.forEach((id) => {
      const inv = billing.find((b) => b.id === id);
      if (inv) {
        handleAction("PUT", `/billing/${id}`, { ...inv, status: "Paid", paidAmount: Number(inv.amount || 0) });
      }
    });
    setSelectedIds([]);
  };

  const handleBulkCancel = () => {
    selectedIds.forEach((id) => {
      const inv = billing.find((b) => b.id === id);
      if (inv) {
        handleAction("PUT", `/billing/${id}`, { ...inv, status: "Cancelled" });

        // Automatic Stock Restoration on Cancellation
        (inv.lineItems || []).forEach((item) => {
          if (item.inventoryId) {
            const invItem = inventory.find((i) => Number(i.id) === Number(item.inventoryId));
            const currentStock = Number(invItem?.initialQty || invItem?.quantity || 0);
            const restoredStock = currentStock + Number(item.qty || 0);

            handleAction("PUT", `/inventory/${item.inventoryId}`, {
              initialQty: restoredStock,
              quantity: restoredStock
            });

            // Log Stock Movement on Server
            authFetch(`${API_URL}/stock-movements`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                companyId: selectedCompanyInfo?.id || inv.companyId || 1,
                inventoryItemId: String(item.inventoryId),
                itemName: item.description,
                movementType: "return",
                quantityDelta: Number(item.qty || 0),
                prevQty: currentStock,
                newQty: restoredStock,
                referenceType: "invoice_cancel",
                referenceId: String(inv.invoiceNumber || inv.id || ""),
                reason: `Sales Return / Cancellation Inv #${inv.invoiceNumber}`
              })
            }).catch(() => {});
          }
        });

        // Automatic Accounting Entry Reversal on Cancellation
        const accPayload = {
          date: getTodayString(),
          description: `Reversal - Invoice Cancelled #${inv.invoiceNumber} (${inv.customerName})`,
          type: "Expense",
          category: "Sales Return Reversal",
          amount: Number(inv.paidAmount || inv.amount || 0),
          paymentMethod: inv.paymentMethod || "Credit",
          reference: inv.invoiceNumber,
          customerName: inv.customerName
        };
        handleAction("POST", "/accounting", withSelectedCompany ? withSelectedCompany(accPayload) : accPayload);

        authFetch(`${API_URL}/accounting-ledger`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            companyId: selectedCompanyInfo?.id || inv.companyId || 1,
            entryDate: getTodayString(),
            reference: inv.invoiceNumber,
            partyName: inv.customerName,
            description: `Reversal Entry for Cancelled Invoice #${inv.invoiceNumber}`,
            debit: 0,
            credit: Number(inv.paidAmount || inv.amount || 0),
            paymentMethod: inv.paymentMethod || "Credit",
            sourceModule: "billing"
          })
        }).catch(() => {});
      }
    });
    setSelectedIds([]);
  };

  const handleBulkDelete = () => {
    if (!window.confirm(`Delete ${selectedIds.length} selected invoices permanently?`)) return;
    selectedIds.forEach((id) => {
      handleAction("DELETE", `/billing/${id}`);
    });
    setSelectedIds([]);
  };

  // Record Payment Handler
  const handleRecordPaymentSubmit = (e) => {
    e.preventDefault();
    if (!paymentModalInvoice) return;
    const amountToPay = Number(paymentInputAmount || 0);
    const existingPaid = Number(paymentModalInvoice.paidAmount || 0);
    const totalPaid = existingPaid + amountToPay;
    const invAmount = Number(paymentModalInvoice.amount || paymentModalInvoice.totalAmount || 0);

    const newStatus = totalPaid >= invAmount ? "Paid" : totalPaid > 0 ? "Partially Paid" : "Pending";

    handleAction("PUT", `/billing/${paymentModalInvoice.id}`, {
      ...paymentModalInvoice,
      paidAmount: totalPaid,
      status: newStatus,
      paymentMethod: paymentInputMethod
    });

    setPaymentModalInvoice(null);
  };

  return (
    <div className="invoice-list-workspace">
      {/* 1. Header Bar */}
      <div className="inventory-header-bar">
        <div>
          <span className="inventory-kicker">Sales & Invoicing Ledger</span>
          <h2 className="inventory-title">Invoice Management Desk</h2>
        </div>

        <div className="inventory-action-group">
          {canManage ? (
            <button type="button" className="btn-primary" onClick={onNewInvoice}>
              + New Invoice
            </button>
          ) : null}

          <button type="button" className="btn-secondary" onClick={handleBulkExportCSV}>
            <ErpIcon name="upload" /> Export CSV
          </button>
        </div>
      </div>

      {/* 2. TOP SUMMARY CARDS (7 METRICS) */}
      <div className="inventory-summary-grid seven-cols" style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: "10px", marginTop: "16px" }}>
        <div className="inventory-summary-card">
          <span>Total Invoices</span>
          <strong>{metrics.total}</strong>
          <small>All time bills</small>
        </div>

        <div className="inventory-summary-card">
          <span>Draft Invoices</span>
          <strong>{metrics.draft}</strong>
          <small>Unsaved drafts</small>
        </div>

        <div className={`inventory-summary-card ${metrics.pendingAmount > 0 ? "warning" : ""}`}>
          <span>Pending Payments</span>
          <strong>{currency(metrics.pendingAmount)}</strong>
          <small>Outstanding due</small>
        </div>

        <div className="inventory-summary-card accent">
          <span>Paid Invoices</span>
          <strong>{metrics.paidCount}</strong>
          <small>Settled accounts</small>
        </div>

        <div className="inventory-summary-card danger">
          <span>Cancelled</span>
          <strong>{metrics.cancelled}</strong>
          <small>Voided bills</small>
        </div>

        <div className="inventory-summary-card">
          <span>Today's Sales</span>
          <strong>{currency(metrics.todaySales)}</strong>
          <small>Issued today</small>
        </div>

        <div className="inventory-summary-card">
          <span>This Month Sales</span>
          <strong>{currency(metrics.monthSales)}</strong>
          <small>Monthly revenue</small>
        </div>
      </div>

      {/* 3. BULK ACTIONS BAR (Visible when 1+ selected) */}
      {selectedIds.length > 0 && (
        <div className="billing-quick-action-bar" style={{ background: "#eff6ff", borderColor: "var(--accent)", marginTop: "16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span className="inv-badge badge-ok">{selectedIds.length} Selected</span>
            <span style={{ fontSize: "13px", fontWeight: "600" }}>Bulk Action Operations</span>
          </div>

          <div className="billing-quick-btn-group">
            <button type="button" className="btn-secondary" onClick={handleBulkPrint}><ErpIcon name="printer" /> Print Selected</button>
            <button type="button" className="btn-secondary" onClick={handleBulkExportCSV}><ErpIcon name="upload" /> Export Selected</button>
            <button type="button" className="btn-secondary" onClick={handleBulkMarkPaid}><ErpIcon name="checkCircle" /> Mark as Paid</button>
            <button type="button" className="btn-secondary" onClick={handleBulkCancel}><ErpIcon name="ban" /> Cancel Selected</button>
            {isAdmin ? (
              <button type="button" className="quick-act-btn btn-stock-out" onClick={handleBulkDelete}><ErpIcon name="trash" /> Delete Selected</button>
            ) : null}
          </div>
        </div>
      )}

      {/* 4. SEARCH & STICKY FILTER TOOLBAR */}
      <div className="inventory-toolbar-card" style={{ marginTop: "16px" }}>
        <div className="inventory-search-wrap">
          <span className="search-icon"><ErpIcon name="search" /></span>
          <input
            type="text"
            className="inventory-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Invoice No, Customer Name, or Phone..."
          />
          {search ? (
            <button type="button" className="clear-search-btn" onClick={() => setSearch("")}>✕</button>
          ) : null}
        </div>

        <div className="inventory-filter-group">
          <div className="filter-select-wrap">
            <label>Status Filter</label>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All Statuses</option>
              <option value="Paid">Paid</option>
              <option value="Pending">Pending</option>
              <option value="Partially Paid">Partially Paid</option>
              <option value="Draft">Draft</option>
              <option value="Cancelled">Cancelled</option>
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

          <div className="filter-select-wrap">
            <label>Rows per page</label>
            <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}>
              <option value={10}>10 Rows</option>
              <option value={25}>25 Rows</option>
              <option value={50}>50 Rows</option>
              <option value={100}>100 Rows</option>
            </select>
          </div>
        </div>
      </div>

      {/* 5. MASTER INVOICE TABLE */}
      <div className="drawer-card-section" style={{ marginTop: "16px", background: "#ffffff" }}>
        <div className="table-wrap">
          <table className="master-data-table">
            <thead>
              <tr>
                <th style={{ width: "40px" }}>
                  <input
                    type="checkbox"
                    checked={selectedIds.length > 0 && selectedIds.length === paginatedInvoices.length}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th style={{ cursor: "pointer" }} onClick={() => handleSort("invoiceNumber")}>
                  Invoice No {sortField === "invoiceNumber" ? (sortOrder === "asc" ? "▲" : "▼") : ""}
                </th>
                <th style={{ cursor: "pointer" }} onClick={() => handleSort("invoiceDate")}>
                  Date {sortField === "invoiceDate" ? (sortOrder === "asc" ? "▲" : "▼") : ""}
                </th>
                <th style={{ cursor: "pointer" }} onClick={() => handleSort("customerName")}>
                  Customer {sortField === "customerName" ? (sortOrder === "asc" ? "▲" : "▼") : ""}
                </th>
                <th>Phone</th>
                <th>Items</th>
                <th style={{ cursor: "pointer" }} onClick={() => handleSort("amount")}>
                  Total Amount {sortField === "amount" ? (sortOrder === "asc" ? "▲" : "▼") : ""}
                </th>
                <th>Paid Amount</th>
                <th>Balance Due</th>
                <th>Method</th>
                <th style={{ cursor: "pointer" }} onClick={() => handleSort("status")}>
                  Status {sortField === "status" ? (sortOrder === "asc" ? "▲" : "▼") : ""}
                </th>
                <th style={{ textAlign: "right", minWidth: "160px" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedInvoices.length ? (
                paginatedInvoices.map((bill) => {
                  const isChecked = selectedIds.includes(bill.id);
                  const st = (bill.status || "Draft").toLowerCase();
                  const total = Number(bill.amount || bill.totalAmount || 0);
                  const paid = Number(bill.paidAmount || 0);
                  const balance = Math.max(0, total - paid);
                  const itemsCount = (bill.lineItems || []).length || 1;

                  return (
                    <tr key={bill.id} style={{ background: isChecked ? "#f0f9ff" : "transparent" }}>
                      <td>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectRow(bill.id)}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="component-name-link"
                          onClick={() => setSelectedInvoiceDetails(bill)}
                        >
                          <strong>{bill.invoiceNumber}</strong>
                        </button>
                      </td>
                      <td>{bill.invoiceDate}</td>
                      <td><strong>{bill.customerName}</strong></td>
                      <td>{bill.customerPhone || "-"}</td>
                      <td><span className="nav-item-tag">{itemsCount} Items</span></td>
                      <td><strong>{currency(total)}</strong></td>
                      <td>{currency(paid)}</td>
                      <td>
                        {balance > 0 ? (
                          <strong style={{ color: "#dc2626" }}>{currency(balance)}</strong>
                        ) : (
                          <span style={{ color: "#059669" }}>₹0</span>
                        )}
                      </td>
                      <td><small>{bill.paymentMethod || "Bank / UPI"}</small></td>
                      <td>
                        <span className={`inv-badge ${st === "paid" ? "badge-ok" : st === "pending" || st === "partially paid" ? "badge-low" : st === "cancelled" ? "badge-out" : "badge-draft"}`}>
                          {bill.status || "Draft"}
                        </span>
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div className="table-quick-actions" style={{ justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            className="quick-act-btn btn-details"
                            onClick={() => setSelectedInvoiceDetails(bill)}
                            title="View Invoice Details"
                          >
                            <ErpIcon name="eye" /> View
                          </button>

                          <button
                            type="button"
                            className="quick-act-btn btn-stock-in"
                            onClick={() => openInvoicePdf(bill, resolveCompanyForBill(bill, companies, selectedCompanyInfo))}
                            title="Download PDF / Print Invoice"
                          >
                            <ErpIcon name="printer" /> PDF
                          </button>

                          {balance > 0 && canManage ? (
                            <button
                              type="button"
                              className="quick-act-btn btn-stock-in"
                              onClick={() => {
                                setPaymentModalInvoice(bill);
                                setPaymentInputAmount(balance);
                              }}
                              title="Record Payment"
                            >
                              <ErpIcon name="creditCard" /> Pay
                            </button>
                          ) : null}

                          {isAdmin ? (
                            <button
                              type="button"
                              className="quick-act-btn btn-stock-out"
                              onClick={() => handleAction("DELETE", `/billing/${bill.id}`)}
                              title="Delete Invoice"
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
                  <td colSpan="12" style={{ textAlign: "center", padding: "40px", color: "var(--muted)" }}>
                    No invoices match your query. Click <strong>+ New Invoice</strong> to issue a new bill.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 0 0" }}>
          <small className="muted-copy">
            Showing Page {currentPage} of {totalPages} ({processedInvoices.length} total entries)
          </small>
          <div className="tab-pill-group">
            <button
              type="button"
              className="tab-pill-btn"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
            >
              ◀ Previous
            </button>
            <button
              type="button"
              className="tab-pill-btn"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
            >
              Next ▶
            </button>
          </div>
        </div>
      </div>

      {/* 6. INVOICE DETAILS & ACTIVITY TIMELINE DRAWER */}
      {selectedInvoiceDetails && (
        <div className="drawer-backdrop" onClick={() => setSelectedInvoiceDetails(null)}>
          <div className="drawer-panel wide-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <div>
                <span className="drawer-kicker">Tax Invoice File #{selectedInvoiceDetails.invoiceNumber}</span>
                <h2 className="drawer-title">{selectedInvoiceDetails.customerName}</h2>
              </div>
              <button type="button" className="close-drawer-btn" onClick={() => setSelectedInvoiceDetails(null)}>✕</button>
            </div>

            <div className="drawer-scroll-content">
              {/* SECTION 1: Invoice Information */}
              <div className="drawer-card-section">
                <div className="drawer-card-header">
                  <span className="section-icon"><ErpIcon name="history" /></span>
                  <h3>1. Invoice Overview</h3>
                </div>
                <div className="details-info-grid">
                  <div><span>Invoice No</span><strong>#{selectedInvoiceDetails.invoiceNumber}</strong></div>
                  <div><span>Invoice Date</span><strong>{selectedInvoiceDetails.invoiceDate}</strong></div>
                  <div><span>Due Date</span><strong>{selectedInvoiceDetails.dueDate || "Immediate"}</strong></div>
                  <div><span>Invoice Type</span><strong>{selectedInvoiceDetails.billType || "Tax Invoice"}</strong></div>
                  <div><span>Status</span><strong style={{ color: "var(--accent-dark)" }}>{selectedInvoiceDetails.status}</strong></div>
                  <div><span>Sales Representative</span><strong>{selectedInvoiceDetails.salesPerson || "Admin"}</strong></div>
                </div>
              </div>

              {/* SECTION 2: Customer Information */}
              <div className="drawer-card-section">
                <div className="drawer-card-header">
                  <span className="section-icon"><ErpIcon name="user" /></span>
                  <h3>2. Customer Details</h3>
                </div>
                <div className="details-info-grid">
                  <div><span>Client Name</span><strong>{selectedInvoiceDetails.customerName}</strong></div>
                  <div><span>Phone</span><strong>{selectedInvoiceDetails.customerPhone || "N/A"}</strong></div>
                  <div><span>Address</span><strong>{selectedInvoiceDetails.customerAddress || "N/A"}</strong></div>
                </div>
              </div>

              {/* SECTION 3: Product Line Items List */}
              <div className="drawer-card-section">
                <div className="drawer-card-header">
                  <span className="section-icon"><ErpIcon name="package" /></span>
                  <h3>3. Purchased Products</h3>
                </div>
                <div className="table-wrap">
                  <table className="master-data-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Item Description</th>
                        <th>Qty</th>
                        <th>Unit Price</th>
                        <th>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(selectedInvoiceDetails.lineItems || []).map((item, idx) => (
                        <tr key={idx}>
                          <td>{idx + 1}</td>
                          <td><strong>{item.description}</strong></td>
                          <td>{item.qty} {item.unit || "PCS"}</td>
                          <td>{currency(item.price)}</td>
                          <td><strong>{currency(item.total || item.qty * item.price)}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* SECTION 4: Financial & Payment Receipts */}
              <div className="drawer-card-section">
                <div className="drawer-card-header">
                  <span className="section-icon"><ErpIcon name="wallet" /></span>
                  <h3>4. Settlement & Payments</h3>
                </div>
                <div className="details-info-grid">
                  <div><span>Subtotal</span><strong>{currency(selectedInvoiceDetails.subtotal || selectedInvoiceDetails.amount)}</strong></div>
                  <div><span>Grand Total</span><strong style={{ fontSize: "15px", color: "var(--accent-dark)" }}>{currency(selectedInvoiceDetails.amount || selectedInvoiceDetails.totalAmount)}</strong></div>
                  <div><span>Paid Amount</span><strong style={{ color: "#059669" }}>{currency(selectedInvoiceDetails.paidAmount || 0)}</strong></div>
                  <div>
                    <span>Balance Due</span>
                    <strong style={{ color: (selectedInvoiceDetails.amount - selectedInvoiceDetails.paidAmount) > 0 ? "#dc2626" : "#059669" }}>
                      {currency(Math.max(0, (selectedInvoiceDetails.amount || 0) - (selectedInvoiceDetails.paidAmount || 0)))}
                    </strong>
                  </div>
                </div>
              </div>

              {/* SECTION 5: Activity Timeline Log */}
              <div className="drawer-card-section">
                <div className="drawer-card-header">
                  <span className="section-icon">⏱️</span>
                  <h3>5. Activity Timeline Log</h3>
                </div>
                <div className="recent-payments-list">
                  <div className="payment-activity-item">
                    <div className="payment-icon-badge"><ErpIcon name="sparkles" /></div>
                    <div className="payment-item-info">
                      <strong>Invoice Created</strong>
                      <span>Generated on {selectedInvoiceDetails.invoiceDate} by {selectedInvoiceDetails.salesPerson || "Admin"}</span>
                    </div>
                  </div>
                  {Number(selectedInvoiceDetails.paidAmount || 0) > 0 && (
                    <div className="payment-activity-item">
                      <div className="payment-icon-badge"><ErpIcon name="creditCard" /></div>
                      <div className="payment-item-info">
                        <strong>Payment Recorded ({currency(selectedInvoiceDetails.paidAmount)})</strong>
                        <span>Settled via {selectedInvoiceDetails.paymentMethod || "Bank / UPI"}</span>
                      </div>
                    </div>
                  )}
                  {selectedInvoiceDetails.status === "Cancelled" && (
                    <div className="payment-activity-item" style={{ background: "#fef2f2" }}>
                      <div className="payment-icon-badge" style={{ background: "#fee2e2", color: "#dc2626" }}><ErpIcon name="ban" /></div>
                      <div className="payment-item-info">
                        <strong style={{ color: "#dc2626" }}>Invoice Voided / Cancelled</strong>
                        <span>Status updated to Cancelled</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* SECTION 6: Notes */}
              <div className="drawer-card-section">
                <div className="drawer-card-header">
                  <span className="section-icon"><ErpIcon name="edit" /></span>
                  <h3>6. Notes & Instructions</h3>
                </div>
                <p className="details-notes-text">{selectedInvoiceDetails.customerNotes || "Thank you for doing business with us!"}</p>
              </div>
            </div>

            <div className="drawer-sticky-footer">
              <button type="button" className="cancel-row-btn" onClick={() => setSelectedInvoiceDetails(null)}>Close</button>
              <button
                type="button"
                className="save-row-btn"
                onClick={() =>
                  openInvoicePdf(
                    selectedInvoiceDetails,
                    resolveCompanyForBill(selectedInvoiceDetails, companies, selectedCompanyInfo)
                  )
                }
              >
                <ErpIcon name="printer" /> Print / Download PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. RECORD PAYMENT MODAL */}
      {paymentModalInvoice && (
        <div className="modal-overlay z-modal-top" onClick={() => setPaymentModalInvoice(null)}>
          <div className="modal-box small-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <span className="kicker">Record Payment Settlement</span>
                <h2><ErpIcon name="creditCard" /> Pay Invoice #{paymentModalInvoice.invoiceNumber}</h2>
              </div>
              <button type="button" className="close-modal-btn" onClick={() => setPaymentModalInvoice(null)}>✕</button>
            </div>

            <form onSubmit={handleRecordPaymentSubmit} className="small-category-form">
              <div className="form-group">
                <label>Customer Name</label>
                <input value={paymentModalInvoice.customerName} disabled readOnly />
              </div>

              <div className="form-group">
                <label>Payment Settlement Amount (₹) *</label>
                <input
                  type="number"
                  min="1"
                  max={Number(paymentModalInvoice.amount || 0) - Number(paymentModalInvoice.paidAmount || 0)}
                  value={paymentInputAmount}
                  onChange={(e) => setPaymentInputAmount(Number(e.target.value))}
                  required
                />
              </div>

              <div className="form-group">
                <label>Payment Method Channel</label>
                <select
                  value={paymentInputMethod}
                  onChange={(e) => setPaymentInputMethod(e.target.value)}
                >
                  <option value="Bank / UPI">Digital UPI (GPay/PhonePe)</option>
                  <option value="Bank Transfer">Bank Transfer (NEFT/RTGS)</option>
                  <option value="Cash">Physical Cash</option>
                  <option value="Cheque">Bank Cheque</option>
                </select>
              </div>

              <div className="modal-footer-right">
                <button type="button" className="cancel-row-btn" onClick={() => setPaymentModalInvoice(null)}>
                  Cancel
                </button>
                <button type="submit" className="save-row-btn">
                  Confirm Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
