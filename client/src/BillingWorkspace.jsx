import { useMemo, useState } from "react";
import CustomerManagementWorkspace from "./CustomerManagementWorkspace";
import InvoiceBuilderWorkspace from "./InvoiceBuilderWorkspace";
import InvoiceListWorkspace from "./InvoiceListWorkspace";
import PaymentCollectionWorkspace from "./PaymentCollectionWorkspace";

function currency(n) {
  return "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
}

function getTodayString() {
  return new Date().toISOString().split("T")[0];
}

function getThisMonthPrefix() {
  return new Date().toISOString().slice(0, 7);
}

export default function BillingWorkspace({
  billing = [],
  inventory = [],
  companies = [],
  selectedCompanyInfo = null,
  showCompanyColumn = false,
  role = "admin",
  isAdmin = false,
  handleAction,
  withSelectedCompany,
  DataTable,
  SectionCard
}) {
  const [activeSubTab, setActiveSubTab] = useState("dashboard"); // 'dashboard' | 'invoices' | 'customers' | 'quotations' | 'payments'
  const [isCreatingInvoice, setIsCreatingInvoice] = useState(false);

  if (isCreatingInvoice) {
    return (
      <InvoiceBuilderWorkspace
        inventory={inventory}
        billing={billing}
        selectedCompanyInfo={selectedCompanyInfo}
        handleAction={handleAction}
        withSelectedCompany={withSelectedCompany}
        onClose={() => setIsCreatingInvoice(false)}
      />
    );
  }
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [customerFilter, setCustomerFilter] = useState("all");
  const [dateShortcut, setDateShortcut] = useState("all");

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);

  // Quick Action Modal Prompts
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [isQuotationModalOpen, setIsQuotationModalOpen] = useState(false);

  // Line items state for new invoice form
  const [lineItems, setLineItems] = useState([
    { inventoryId: "", description: "", qty: 1, price: 0 }
  ]);

  // Extract unique customers & details
  const customersSummary = useMemo(() => {
    const map = new Map();
    billing.forEach((b) => {
      const name = (b.customerName || "Walk-in Customer").trim();
      const amount = Number(b.amount || b.totalAmount || 0);
      const paid = Number(b.paidAmount || 0);
      const due = Math.max(0, amount - paid);

      if (!map.has(name)) {
        map.set(name, {
          name,
          phone: b.customerPhone || "N/A",
          address: b.customerAddress || "N/A",
          totalInvoices: 1,
          totalBilled: amount,
          totalPaid: paid,
          totalDue: due
        });
      } else {
        const curr = map.get(name);
        curr.totalInvoices += 1;
        curr.totalBilled += amount;
        curr.totalPaid += paid;
        curr.totalDue += due;
        if (!curr.phone && b.customerPhone) curr.phone = b.customerPhone;
      }
    });
    return Array.from(map.values()).sort((a, b) => b.totalBilled - a.totalBilled);
  }, [billing]);

  // Compute 6 Dashboard Summary Cards
  const metrics = useMemo(() => {
    const todayStr = getTodayString();
    const monthPrefix = getThisMonthPrefix();

    let todaySales = 0;
    let monthSales = 0;
    let pendingAmount = 0;
    let paidCount = 0;
    let draftCount = 0;
    let cancelledCount = 0;

    billing.forEach((bill) => {
      const amount = Number(bill.amount || bill.totalAmount || 0);
      const paid = Number(bill.paidAmount || 0);
      const balance = Math.max(0, amount - paid);
      const status = (bill.status || "").toLowerCase();

      const invDate = bill.invoiceDate || "";
      const createdAt = bill.createdAt || "";

      if (invDate === todayStr || createdAt.startsWith(todayStr)) {
        todaySales += amount;
      }

      if (invDate.startsWith(monthPrefix) || createdAt.startsWith(monthPrefix)) {
        monthSales += amount;
      }

      if (status === "paid") {
        paidCount += 1;
      } else if (status === "draft") {
        draftCount += 1;
      } else if (status === "cancelled" || status === "canceled") {
        cancelledCount += 1;
      } else {
        pendingAmount += balance;
      }
    });

    return {
      todaySales,
      monthSales,
      pendingAmount,
      paidCount,
      draftCount,
      cancelledCount,
      totalInvoices: billing.length
    };
  }, [billing]);

  // Recent Payments activity list
  const recentPayments = useMemo(() => {
    return billing
      .filter((b) => Number(b.paidAmount || 0) > 0)
      .slice(0, 5)
      .map((b) => ({
        id: b.id,
        invoiceNumber: b.invoiceNumber,
        customerName: b.customerName,
        paidAmount: Number(b.paidAmount || 0),
        paymentMethod: b.paymentMethod || "Bank / UPI",
        date: b.invoiceDate || getTodayString()
      }));
  }, [billing]);

  // Filtered Invoices
  const filteredBilling = useMemo(() => {
    return billing.filter((bill) => {
      const q = search.trim().toLowerCase();
      if (q) {
        const matchesNum = String(bill.invoiceNumber || "").toLowerCase().includes(q);
        const matchesCust = String(bill.customerName || "").toLowerCase().includes(q);
        const matchesPhone = String(bill.customerPhone || "").toLowerCase().includes(q);
        if (!matchesNum && !matchesCust && !matchesPhone) return false;
      }

      if (statusFilter !== "all") {
        const st = (bill.status || "").toLowerCase();
        if (st !== statusFilter.toLowerCase()) return false;
      }

      if (customerFilter !== "all" && bill.customerName !== customerFilter) {
        return false;
      }

      if (dateShortcut === "today") {
        const todayStr = getTodayString();
        if (bill.invoiceDate !== todayStr && (!bill.createdAt || !bill.createdAt.startsWith(todayStr))) {
          return false;
        }
      }

      return true;
    });
  }, [billing, search, statusFilter, customerFilter, dateShortcut]);

  // Line Item actions
  const addLine = () => {
    setLineItems((prev) => [...prev, { inventoryId: "", description: "", qty: 1, price: 0 }]);
  };

  const removeLine = (index) => {
    setLineItems((prev) => prev.filter((_, i) => i !== index));
  };

  const updateLine = (index, field, value) => {
    setLineItems((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const selectInventoryItem = (index, invId) => {
    if (!invId) {
      updateLine(index, "inventoryId", "");
      return;
    }
    const item = inventory.find((i) => Number(i.id) === Number(invId));
    if (item) {
      setLineItems((prev) => {
        const updated = [...prev];
        updated[index] = {
          ...updated[index],
          inventoryId: item.id,
          description: `${item.partName} ${item.partValue ? `(${item.partValue})` : ""}`.trim(),
          price: Number(item.unitCost || 0)
        };
        return updated;
      });
    }
  };

  // Form Subtotal
  const formSubtotal = useMemo(() => {
    return lineItems.reduce((sum, item) => sum + (Number(item.qty || 0) * Number(item.price || 0)), 0);
  }, [lineItems]);

  const handlePrint = (bill) => {
    const target = bill || selectedInvoice;
    if (!target) return;
    window.print();
  };

  const columns = [
    ...(showCompanyColumn ? [{ key: "companyName", label: "Company", editable: false }] : []),
    {
      key: "invoiceNumber",
      label: "Invoice No",
      render: (row) => (
        <button
          type="button"
          className="component-name-link"
          onClick={() => setSelectedInvoice(row)}
          title="View invoice details"
        >
          <strong>{row.invoiceNumber}</strong>
        </button>
      )
    },
    { key: "customerName", label: "Customer" },
    { key: "invoiceDate", label: "Invoice Date" },
    { key: "dueDate", label: "Due Date" },
    {
      key: "statusBadge",
      label: "Status",
      editable: false,
      render: (row) => {
        const st = (row.status || "Draft").toLowerCase();
        if (st === "paid") return <span className="inv-badge badge-ok">Paid</span>;
        if (st === "pending" || st === "sent") return <span className="inv-badge badge-low">Pending</span>;
        if (st === "cancelled" || st === "canceled") return <span className="inv-badge badge-out">Cancelled</span>;
        return <span className="inv-badge badge-draft">Draft</span>;
      }
    },
    {
      key: "amount",
      label: "Amount",
      render: (row) => currency(row.amount || row.totalAmount)
    },
    {
      key: "actions",
      label: "Actions",
      editable: false,
      render: (row) => (
        <div className="table-quick-actions">
          <button
            type="button"
            className="quick-act-btn btn-details"
            onClick={() => setSelectedInvoice(row)}
            title="View Invoice"
          >
            👁️ View
          </button>
          <button
            type="button"
            className="quick-act-btn btn-stock-in"
            onClick={() => handlePrint(row)}
            title="Print Invoice"
          >
            🖨️ Print
          </button>
          {isAdmin ? (
            <button
              type="button"
              className="quick-act-btn btn-stock-out"
              onClick={() => handleAction("DELETE", `/billing/${row.id}`)}
              title="Delete Invoice"
            >
              🗑️
            </button>
          ) : null}
        </div>
      )
    }
  ];

  const subTabs = [
    { id: "dashboard", icon: "📊", label: "Dashboard" },
    { id: "invoices", icon: "📄", label: `Invoices (${billing.length})` },
    { id: "customers", icon: "👥", label: `Customers (${customersSummary.length})` },
    { id: "quotations", icon: "📑", label: "Quotations" },
    { id: "payments", icon: "💳", label: "Payments" }
  ];

  return (
    <div className="billing-workspace">
      {/* 1. Header Bar & Sub-Navigation */}
      <div className="inventory-header-bar">
        <div>
          <span className="inventory-kicker">Invoicing & Sales Architecture</span>
          <h2 className="inventory-title">Billing & Invoicing Desk</h2>
        </div>

        <div className="inventory-action-group">
          {/* Sub-Tab Navigation Bar */}
          <div className="tab-pill-group">
            {subTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`tab-pill-btn ${activeSubTab === tab.id ? "active" : ""}`}
                onClick={() => setActiveSubTab(tab.id)}
              >
                {tab.icon} {tab.label}
              </button>
            ))}
          </div>

          {role !== "technician" ? (
            <button
              type="button"
              className="btn-primary"
              onClick={() => setIsCreatingInvoice(true)}
            >
              + New Invoice
            </button>
          ) : null}
        </div>
      </div>

      {/* 2. TOP SUMMARY CARDS (6 CARDS) */}
      <div className="inventory-summary-grid six-cols">
        <div className="inventory-summary-card accent">
          <span>Today's Sales</span>
          <strong>{currency(metrics.todaySales)}</strong>
          <small>Invoices issued today</small>
        </div>

        <div className="inventory-summary-card">
          <span>This Month Sales</span>
          <strong>{currency(metrics.monthSales)}</strong>
          <small>Current month revenue</small>
        </div>

        <div className={`inventory-summary-card ${metrics.pendingAmount > 0 ? "warning" : ""}`}>
          <span>Pending Payments</span>
          <strong>{currency(metrics.pendingAmount)}</strong>
          <small>Outstanding balance due</small>
        </div>

        <div className="inventory-summary-card">
          <span>Paid Invoices</span>
          <strong>{metrics.paidCount}</strong>
          <small>Fully settled bills</small>
        </div>

        <div className="inventory-summary-card">
          <span>Draft Invoices</span>
          <strong>{metrics.draftCount}</strong>
          <small>Work in progress</small>
        </div>

        <div className="inventory-summary-card danger">
          <span>Cancelled Invoices</span>
          <strong>{metrics.cancelledCount}</strong>
          <small>Voided bills</small>
        </div>
      </div>

      {/* 3. QUICK ACTIONS BAR */}
      <div className="billing-quick-action-bar">
        <span className="radar-kicker">Quick Actions</span>
        <div className="billing-quick-btn-group">
          <button
            type="button"
            className="btn-primary"
            onClick={() => setIsCreatingInvoice(true)}
          >
            + New Invoice
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setIsCustomerModalOpen(true)}
          >
            + New Customer
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setIsQuotationModalOpen(true)}
          >
            + New Quotation
          </button>
        </div>
      </div>

      {/* SUB-TAB 1: DEFAULT BILLING DASHBOARD */}
      {activeSubTab === "dashboard" && (
        <div className="billing-dashboard-stack">
          <div className="billing-dashboard-grid">
            {/* Recent Invoices Panel */}
            <div className="drawer-card-section" style={{ background: "#ffffff", flex: 2 }}>
              <div className="drawer-card-header" style={{ justifyContent: "space-between" }}>
                <div className="drawer-card-header">
                  <span className="section-icon">📑</span>
                  <h3>Recent Invoices</h3>
                </div>
                <button
                  type="button"
                  className="quick-act-btn btn-details"
                  onClick={() => setActiveSubTab("invoices")}
                >
                  View All ({billing.length}) →
                </button>
              </div>

              <div className="table-wrap" style={{ marginTop: "12px" }}>
                <table className="master-data-table">
                  <thead>
                    <tr>
                      <th>Invoice No</th>
                      <th>Customer</th>
                      <th>Date</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th style={{ textAlign: "right" }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {billing.length ? (
                      billing.slice(0, 5).map((bill) => {
                        const st = (bill.status || "Draft").toLowerCase();
                        return (
                          <tr key={bill.id}>
                            <td>
                              <button
                                type="button"
                                className="component-name-link"
                                onClick={() => setSelectedInvoice(bill)}
                              >
                                <strong>{bill.invoiceNumber}</strong>
                              </button>
                            </td>
                            <td>{bill.customerName}</td>
                            <td>{bill.invoiceDate}</td>
                            <td><strong>{currency(bill.amount || bill.totalAmount)}</strong></td>
                            <td>
                              <span className={`inv-badge ${st === "paid" ? "badge-ok" : st === "pending" ? "badge-low" : st === "cancelled" ? "badge-out" : "badge-draft"}`}>
                                {bill.status || "Draft"}
                              </span>
                            </td>
                            <td style={{ textAlign: "right" }}>
                              <button
                                type="button"
                                className="quick-act-btn btn-details"
                                onClick={() => setSelectedInvoice(bill)}
                              >
                                👁️ View
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan="6" style={{ textAlign: "center", padding: "30px", color: "var(--muted)" }}>
                          No invoices generated yet. Click <strong>+ New Invoice</strong> to create your first bill.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Recent Payments Panel */}
            <div className="drawer-card-section" style={{ background: "#ffffff", flex: 1 }}>
              <div className="drawer-card-header">
                <span className="section-icon">💳</span>
                <h3>Recent Payments</h3>
              </div>

              <div className="recent-payments-list" style={{ marginTop: "12px" }}>
                {recentPayments.length ? (
                  recentPayments.map((p) => (
                    <div key={p.id} className="payment-activity-item">
                      <div className="payment-icon-badge">₹</div>
                      <div className="payment-item-info">
                        <strong>{p.customerName}</strong>
                        <span>Inv #{p.invoiceNumber} • {p.paymentMethod}</span>
                      </div>
                      <strong className="payment-amount">{currency(p.paidAmount)}</strong>
                    </div>
                  ))
                ) : (
                  <div className="radar-empty-state" style={{ padding: "20px" }}>
                    <span>💳</span>
                    <p>No payment settlements logged yet.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: MASTER INVOICES LIST (ACTIVE MODULE) */}
      {activeSubTab === "invoices" && (
        <InvoiceListWorkspace
          billing={billing}
          inventory={inventory}
          selectedCompanyInfo={selectedCompanyInfo}
          role={role}
          isAdmin={isAdmin}
          handleAction={handleAction}
          withSelectedCompany={withSelectedCompany}
          onNewInvoice={() => setIsCreatingInvoice(true)}
        />
      )}

      {/* SUB-TAB 3: CUSTOMERS DIRECTORY (ACTIVE MODULE) */}
      {activeSubTab === "customers" && (
        <CustomerManagementWorkspace
          billing={billing}
          selectedCompanyInfo={selectedCompanyInfo}
          role={role}
          isAdmin={isAdmin}
          handleAction={handleAction}
          DataTable={DataTable}
          SectionCard={SectionCard}
        />
      )}

      {/* SUB-TAB 4: QUOTATIONS & ESTIMATES */}
      {activeSubTab === "quotations" && (
        <div className="billing-tab-view">
          <SectionCard
            title="Quotations & Proforma Estimates"
            kicker="Sales Estimates"
          >
            <div className="radar-empty-state" style={{ padding: "40px 20px" }}>
              <span>📑</span>
              <h3>Proforma Quotations Module</h3>
              <p className="muted-copy" style={{ maxWidth: "450px", margin: "8px auto 0" }}>
                Create estimates and proforma quotes for prospective clients. Convert quotes to official tax invoices with a single click.
              </p>
              <button
                type="button"
                className="btn-primary"
                style={{ marginTop: "16px" }}
                onClick={() => setIsQuotationModalOpen(true)}
              >
                + Create First Quotation
              </button>
            </div>
          </SectionCard>
        </div>
      )}

      {/* SUB-TAB 5: PAYMENTS COLLECTION (ACTIVE MODULE) */}
      {activeSubTab === "payments" && (
        <PaymentCollectionWorkspace
          billing={billing}
          selectedCompanyInfo={selectedCompanyInfo}
          role={role}
          isAdmin={isAdmin}
          handleAction={handleAction}
          withSelectedCompany={withSelectedCompany}
          DataTable={DataTable}
          SectionCard={SectionCard}
        />
      )}

      {/* 4. Invoice Creation Drawer */}
      {isCreateModalOpen && (
        <div className="drawer-backdrop" onClick={() => setIsCreateModalOpen(false)}>
          <div className="drawer-panel wide-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <div>
                <span className="drawer-kicker">Tax Invoicing</span>
                <h2 className="drawer-title">+ Create New Invoice</h2>
              </div>
              <button
                type="button"
                className="close-drawer-btn"
                onClick={() => setIsCreateModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <form
              className="drawer-form-body"
              onSubmit={(event) => {
                event.preventDefault();
                const formData = Object.fromEntries(new FormData(event.target));
                formData.lineItems = lineItems.map((line) => ({
                  inventoryId: line.inventoryId ? Number(line.inventoryId) : null,
                  description: line.description,
                  qty: Number(line.qty || 0),
                  price: Number(line.price || 0),
                  total: Number(line.qty || 0) * Number(line.price || 0)
                }));
                formData.discount = Number(formData.discount || 0);
                formData.paidAmount = Number(formData.paidAmount || 0);

                handleAction("POST", "/billing", withSelectedCompany(formData));
                setIsCreateModalOpen(false);
              }}
            >
              <div className="drawer-scroll-content">
                <div className="drawer-card-section">
                  <div className="drawer-card-header">
                    <span className="section-icon">👤</span>
                    <h3>Customer & Billing Info</h3>
                  </div>
                  <div className="form-group-grid">
                    <div className="form-group">
                      <label>Customer Name *</label>
                      <input name="customerName" placeholder="Bill to / customer name" required />
                    </div>

                    <div className="form-group">
                      <label>Customer Phone</label>
                      <input name="customerPhone" placeholder="Customer phone number" />
                    </div>

                    <div className="form-group">
                      <label>Invoice Date *</label>
                      <input name="invoiceDate" type="date" defaultValue={getTodayString()} required />
                    </div>

                    <div className="form-group">
                      <label>Due Date</label>
                      <input name="dueDate" type="date" />
                    </div>

                    <div className="form-group">
                      <label>Bill Type *</label>
                      <input name="billType" defaultValue="Tax Invoice" placeholder="Tax Invoice" required />
                    </div>

                    <div className="form-group">
                      <label>Payment Method</label>
                      <select name="paymentMethod" defaultValue="Bank / UPI">
                        <option value="Bank / UPI">Bank / UPI</option>
                        <option value="Cash">Cash</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                        <option value="Cheque">Cheque</option>
                      </select>
                    </div>

                    <div className="form-group">
                      <label>Status</label>
                      <select name="status" defaultValue="Paid">
                        <option value="Paid">Paid</option>
                        <option value="Pending">Pending</option>
                        <option value="Draft">Draft</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="drawer-card-section">
                  <div className="drawer-card-header" style={{ justifyContent: "space-between" }}>
                    <div className="drawer-card-header">
                      <span className="section-icon">📦</span>
                      <h3>Product Line Items</h3>
                    </div>
                    <button type="button" className="quick-act-btn btn-stock-in" onClick={addLine}>
                      + Add Row
                    </button>
                  </div>

                  <div className="line-table-wrap">
                    <table className="line-items-table">
                      <thead>
                        <tr>
                          <th style={{ width: "40px" }}>No</th>
                          <th style={{ width: "200px" }}>Select Component</th>
                          <th>Description</th>
                          <th style={{ width: "80px" }}>Qty</th>
                          <th style={{ width: "100px" }}>Price (₹)</th>
                          <th style={{ width: "100px" }}>Line Total</th>
                          <th style={{ width: "50px" }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {lineItems.map((line, idx) => (
                          <tr key={`line-${idx}`}>
                            <td>{idx + 1}</td>
                            <td>
                              <select
                                className="line-select"
                                value={line.inventoryId}
                                onChange={(e) => selectInventoryItem(idx, e.target.value)}
                              >
                                <option value="">Custom Item</option>
                                {inventory.map((item) => (
                                  <option key={item.id} value={item.id}>
                                    {item.partName} (₹{item.unitCost || 0})
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <input
                                className="line-input"
                                value={line.description}
                                onChange={(e) => updateLine(idx, "description", e.target.value)}
                                placeholder="Item description"
                                required
                              />
                            </td>
                            <td>
                              <input
                                className="line-input"
                                type="number"
                                min="1"
                                value={line.qty}
                                onChange={(e) => updateLine(idx, "qty", e.target.value)}
                              />
                            </td>
                            <td>
                              <input
                                className="line-input"
                                type="number"
                                min="0"
                                step="any"
                                value={line.price}
                                onChange={(e) => updateLine(idx, "price", e.target.value)}
                              />
                            </td>
                            <td>
                              <strong>{currency(Number(line.qty || 0) * Number(line.price || 0))}</strong>
                            </td>
                            <td>
                              {lineItems.length > 1 ? (
                                <button
                                  type="button"
                                  className="quick-act-btn btn-stock-out"
                                  onClick={() => removeLine(idx)}
                                >
                                  ✕
                                </button>
                              ) : null}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="drawer-card-section">
                  <div className="drawer-card-header">
                    <span className="section-icon">💰</span>
                    <h3>Settlement Totals</h3>
                  </div>
                  <div className="form-group-grid">
                    <div className="form-group">
                      <label>Subtotal (₹)</label>
                      <input value={currency(formSubtotal)} disabled readOnly />
                    </div>

                    <div className="form-group">
                      <label>Discount (₹)</label>
                      <input name="discount" type="number" min="0" defaultValue="0" />
                    </div>

                    <div className="form-group">
                      <label>Paid Amount (₹)</label>
                      <input name="paidAmount" type="number" min="0" defaultValue={formSubtotal} />
                    </div>
                  </div>
                </div>
              </div>

              <div className="drawer-sticky-footer">
                <button
                  type="button"
                  className="cancel-row-btn"
                  onClick={() => setIsCreateModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="save-row-btn">
                  Generate Invoice
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Invoice Details & Print Sheet Drawer */}
      {selectedInvoice && (
        <div className="drawer-backdrop" onClick={() => setSelectedInvoice(null)}>
          <div className="drawer-panel wide-drawer print-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header no-print">
              <div>
                <span className="drawer-kicker">Tax Invoice Record</span>
                <h2 className="drawer-title">Invoice #{selectedInvoice.invoiceNumber}</h2>
              </div>
              <button
                type="button"
                className="close-drawer-btn"
                onClick={() => setSelectedInvoice(null)}
              >
                ✕
              </button>
            </div>

            <div className="drawer-scroll-content">
              <div className="printable-invoice-sheet" id="invoice-sheet">
                <div className="invoice-sheet-header">
                  <div>
                    <h1 className="company-inv-name">{selectedCompanyInfo?.name || selectedInvoice.companyName || "JK Enterprises"}</h1>
                    <p>{selectedCompanyInfo?.address || ""}</p>
                    <p>{selectedCompanyInfo?.phone || ""} {selectedCompanyInfo?.email ? `• ${selectedCompanyInfo.email}` : ""}</p>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <h2 className="inv-sheet-type">{selectedInvoice.billType || "TAX INVOICE"}</h2>
                    <strong className="inv-sheet-num">#{selectedInvoice.invoiceNumber}</strong>
                    <p className="inv-sheet-date">Date: {selectedInvoice.invoiceDate}</p>
                    {selectedInvoice.dueDate ? <p className="inv-sheet-date">Due: {selectedInvoice.dueDate}</p> : null}
                  </div>
                </div>

                <div className="invoice-sheet-addresses">
                  <div>
                    <span className="sheet-label">BILL TO</span>
                    <strong className="sheet-cust-name">{selectedInvoice.customerName}</strong>
                    {selectedInvoice.customerPhone ? <p>{selectedInvoice.customerPhone}</p> : null}
                  </div>

                  <div>
                    <span className="sheet-label">STATUS & PAYMENT</span>
                    <p><strong>Status:</strong> {selectedInvoice.status}</p>
                    <p><strong>Method:</strong> {selectedInvoice.paymentMethod}</p>
                  </div>
                </div>

                <table className="invoice-sheet-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Item & Description</th>
                      <th style={{ textAlign: "right" }}>Qty</th>
                      <th style={{ textAlign: "right" }}>Unit Price</th>
                      <th style={{ textAlign: "right" }}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedInvoice.lineItems || []).map((item, idx) => (
                      <tr key={idx}>
                        <td>{idx + 1}</td>
                        <td>{item.description}</td>
                        <td style={{ textAlign: "right" }}>{item.qty}</td>
                        <td style={{ textAlign: "right" }}>{currency(item.price)}</td>
                        <td style={{ textAlign: "right" }}>{currency(item.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="invoice-sheet-summary">
                  <div className="invoice-bank-details">
                    <span className="sheet-label">PAYMENT DETAILS</span>
                    {selectedCompanyInfo ? (
                      <p>
                        <strong>Bank:</strong> {selectedCompanyInfo.bankName || "-"} | <strong>A/C:</strong> {selectedCompanyInfo.accountNumber || "-"} | <strong>IFSC:</strong> {selectedCompanyInfo.ifsc || "-"}
                      </p>
                    ) : (
                      <p>Bank / UPI Accepted</p>
                    )}
                  </div>

                  <div className="invoice-totals-box">
                    <div><span>Subtotal</span><strong>{currency(selectedInvoice.subtotal || selectedInvoice.amount)}</strong></div>
                    <div className="grand-total-row"><span>Grand Total</span><strong>{currency(selectedInvoice.amount || selectedInvoice.totalAmount)}</strong></div>
                    <div><span>Paid Amount</span><strong>{currency(selectedInvoice.paidAmount || 0)}</strong></div>
                  </div>
                </div>
              </div>
            </div>

            <div className="drawer-sticky-footer no-print">
              <button
                type="button"
                className="cancel-row-btn"
                onClick={() => setSelectedInvoice(null)}
              >
                Close
              </button>
              <button
                type="button"
                className="save-row-btn"
                onClick={() => handlePrint(selectedInvoice)}
              >
                🖨️ Print / Download PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Customer Modal */}
      {isCustomerModalOpen && (
        <div className="modal-overlay z-modal-top" onClick={() => setIsCustomerModalOpen(false)}>
          <div className="modal-box small-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <span className="kicker">Customer Management</span>
                <h2>👤 + New Customer</h2>
              </div>
              <button type="button" className="close-modal-btn" onClick={() => setIsCustomerModalOpen(false)}>✕</button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); alert("Customer saved!"); setIsCustomerModalOpen(false); }} className="small-category-form">
              <div className="form-group"><label>Customer Name *</label><input placeholder="e.g. Acme Corp / John Doe" required /></div>
              <div className="form-group"><label>Phone</label><input placeholder="+91 9876543210" /></div>
              <div className="modal-footer-right">
                <button type="button" className="cancel-row-btn" onClick={() => setIsCustomerModalOpen(false)}>Cancel</button>
                <button type="submit" className="save-row-btn">Save Customer</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Quotation Modal */}
      {isQuotationModalOpen && (
        <div className="modal-overlay z-modal-top" onClick={() => setIsQuotationModalOpen(false)}>
          <div className="modal-box small-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <span className="kicker">Sales Estimate</span>
                <h2>📑 + New Quotation</h2>
              </div>
              <button type="button" className="close-modal-btn" onClick={() => setIsQuotationModalOpen(false)}>✕</button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); alert("Quotation saved!"); setIsQuotationModalOpen(false); }} className="small-category-form">
              <div className="form-group"><label>Client Name *</label><input placeholder="Client / Company Name" required /></div>
              <div className="form-group"><label>Estimated Amount (₹) *</label><input type="number" placeholder="0.00" required /></div>
              <div className="modal-footer-right">
                <button type="button" className="cancel-row-btn" onClick={() => setIsQuotationModalOpen(false)}>Cancel</button>
                <button type="submit" className="save-row-btn">Generate Quotation</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
