import ErpIcon from "./components/ErpIcon";
import { useEffect, useMemo, useState } from "react";
import { API_URL, authFetch } from "./authFetch.js";
import { openInvoicePdf, resolveCompanyForBill } from "./invoicePdf";

function currency(n) {
  return "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
}

function getTodayString() {
  return new Date().toISOString().split("T")[0];
}

function getFutureDate(days = 15) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split("T")[0];
}

export default function InvoiceBuilderWorkspace({
  inventory = [],
  billing = [],
  companies = [],
  selectedCompanyInfo = null,
  handleAction,
  withSelectedCompany,
  onClose
}) {
  const activeCompanies = useMemo(
    () => (companies || []).filter((c) => !c.isArchived),
    [companies]
  );
  const [targetCompanyId, setTargetCompanyId] = useState(
    () => selectedCompanyInfo?.id || activeCompanies[0]?.id || ""
  );
  const activeCompany = useMemo(
    () =>
      activeCompanies.find((c) => Number(c.id) === Number(targetCompanyId)) ||
      selectedCompanyInfo ||
      activeCompanies[0] ||
      null,
    [activeCompanies, targetCompanyId, selectedCompanyInfo]
  );

  // Preview number (server assigns exact sequential number like 2026041 on save)
  const [invoiceNumber] = useState(() => {
    const year = String(new Date().getFullYear());
    const nums = billing
      .map((entry) => Number(String(entry.invoiceNumber || "").replace(/\D/g, "")))
      .filter((n) => Number.isFinite(n) && String(n).startsWith(year));
    const max = nums.length ? Math.max(...nums) : Number(`${year}0000`);
    return String(max + 1);
  });
  const [invoiceDate, setInvoiceDate] = useState(getTodayString());
  const [dueDate, setDueDate] = useState(getTodayString());
  const [billType, setBillType] = useState("Tax Invoice");
  const [salesPerson, setSalesPerson] = useState("Primary Admin");
  const [saving, setSaving] = useState(false);

  // Customer Selection State
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [isQuickCustomerOpen, setIsQuickCustomerOpen] = useState(false);
  const [quickCustomerForm, setQuickCustomerForm] = useState({ name: "", phone: "", address: "" });

  // Server-backed customers for this company
  const [serverCustomers, setServerCustomers] = useState([]);

  useEffect(() => {
    let active = true;
    const loadServerCustomers = async () => {
      try {
        const q = activeCompany?.id ? `?companyId=${activeCompany.id}` : "";
        const res = await authFetch(`${API_URL}/customers${q}`);
        if (res.ok && active) {
          setServerCustomers(await res.json());
        }
      } catch {
        // Ignore transient network errors
      }
    };
    loadServerCustomers();
    return () => {
      active = false;
    };
  }, [activeCompany?.id]);

  // Extract unique customers
  const customers = useMemo(() => {
    const map = new Map();
    serverCustomers.forEach((c) => {
      if (c?.name) map.set(c.name, c);
    });

    billing.forEach((b) => {
      if (b.customerName && !map.has(b.customerName)) {
        map.set(b.customerName, {
          name: b.customerName,
          phone: b.customerPhone || "N/A",
          address: b.customerAddress || "N/A",
          outstandingDue: 0
        });
      }
    });

    return Array.from(map.values());
  }, [serverCustomers, billing]);

  // Product Line Items State
  const [lineItems, setLineItems] = useState([
    {
      id: "line-1",
      inventoryId: "",
      productName: "",
      sku: "",
      unit: "PCS",
      availableStock: 100,
      qty: 1,
      price: 0,
      discount: 0,
      tax: 0
    }
  ]);

  // Product Search Query
  const [productSearch, setProductSearch] = useState("");

  // Summary State
  const [shippingCharge, setShippingCharge] = useState(0);
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [paidAmount, setPaidAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState("Bank / UPI");

  // Notes State
  const [customerNotes, setCustomerNotes] = useState("Thank you for doing business with us!");
  const [internalNotes, setInternalNotes] = useState("");
  const [terms, setTerms] = useState("1. Payment due within specified period.\n2. Goods once sold are subject to store warranty policy.");

  // Filtered inventory search results
  const filteredProducts = useMemo(() => {
    if (!productSearch.trim()) return [];
    const q = productSearch.toLowerCase();
    return inventory.filter((item) => {
      const name = String(item.partName || "").toLowerCase();
      const val = String(item.partValue || "").toLowerCase();
      const cat = String(item.category || "").toLowerCase();
      return name.includes(q) || val.includes(q) || cat.includes(q);
    }).slice(0, 6);
  }, [inventory, productSearch]);

  // Add Product to Table
  const addInventoryItemToTable = (item) => {
    const newLine = {
      id: `line-${Date.now()}-${Math.random()}`,
      inventoryId: item.id,
      productName: `${item.partName} ${item.partValue ? `(${item.partValue})` : ""}`.trim(),
      sku: `SKU-${item.id}`,
      unit: "PCS",
      availableStock: Number(item.stockQty ?? item.initialQty ?? item.quantity ?? 0),
      qty: 1,
      price: Number(item.unitCost || 0),
      discount: 0,
      tax: 0
    };
    setLineItems((prev) => {
      if (prev.length === 1 && !prev[0].productName.trim() && Number(prev[0].price || 0) === 0) {
        return [newLine];
      }
      return [...prev, newLine];
    });
    setProductSearch("");
  };

  // Line item actions
  const addEmptyRow = () => {
    setLineItems((prev) => [
      ...prev,
      {
        id: `line-${Date.now()}`,
        inventoryId: "",
        productName: "",
        sku: "",
        unit: "PCS",
        availableStock: 99,
        qty: 1,
        price: 0,
        discount: 0,
        tax: 0
      }
    ]);
  };

  const duplicateRow = (index) => {
    const target = lineItems[index];
    const dup = { ...target, id: `line-${Date.now()}` };
    setLineItems((prev) => [...prev.slice(0, index + 1), dup, ...prev.slice(index + 1)]);
  };

  const deleteRow = (index) => {
    if (lineItems.length <= 1) return;
    setLineItems((prev) => prev.filter((_, i) => i !== index));
  };

  const updateLineField = (index, field, value) => {
    setLineItems((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  // Real-Time Calculations
  const calculatedItems = useMemo(() => {
    return lineItems.map((item) => {
      const qty = Math.max(0, Number(item.qty || 0));
      const price = Math.max(0, Number(item.price || 0));
      const discount = Math.max(0, Number(item.discount || 0));
      const tax = Math.max(0, Number(item.tax || 0));

      const rawTotal = qty * price;
      const discAmt = rawTotal * (discount / 100);
      const taxable = rawTotal - discAmt;
      const taxAmt = taxable * (tax / 100);
      const lineTotal = taxable + taxAmt;

      const isStockLow = qty > Number(item.availableStock || 0);

      return {
        ...item,
        qty,
        price,
        lineTotal,
        isStockLow
      };
    });
  }, [lineItems]);

  const subtotal = useMemo(() => {
    return calculatedItems.reduce((sum, i) => sum + i.lineTotal, 0);
  }, [calculatedItems]);

  const grandTotal = useMemo(() => {
    return Math.max(0, subtotal + Number(shippingCharge || 0) - Number(globalDiscount || 0));
  }, [subtotal, shippingCharge, globalDiscount]);

  const balanceDue = useMemo(() => {
    return Math.max(0, grandTotal - Number(paidAmount || 0));
  }, [grandTotal, paidAmount]);

  const hasStockDeficit = useMemo(() => {
    return calculatedItems.some((i) => i.isStockLow && i.inventoryId);
  }, [calculatedItems]);

  const buildPayload = (status = "Paid") => {
    const validItems = calculatedItems.filter((i) => String(i.productName || "").trim());
    const effectivePaid =
      status === "Paid" && Number(paidAmount || 0) === 0
        ? grandTotal
        : Number(paidAmount || 0);
    const effectiveBalance = Math.max(0, grandTotal - effectivePaid);
    const base = {
      invoiceNumber,
      customerName: selectedCustomer?.name || "",
      customerPhone: selectedCustomer?.phone || "",
      customerAddress: selectedCustomer?.address || "",
      invoiceDate,
      dueDate,
      billType,
      salesPerson,
      paymentMethod,
      status,
      subtotal,
      discount: Number(globalDiscount || 0),
      shipping: Number(shippingCharge || 0),
      amount: grandTotal,
      paidAmount: effectivePaid,
      balanceDue: effectiveBalance,
      customerNotes,
      internalNotes,
      terms,
      lineItems: validItems.map((i) => ({
        inventoryId: i.inventoryId ? Number(i.inventoryId) : null,
        description: i.productName,
        qty: i.qty,
        unit: i.unit,
        price: i.price,
        discount: i.discount,
        tax: i.tax,
        total: i.lineTotal
      }))
    };
    const withCompany = withSelectedCompany ? withSelectedCompany(base) : base;
    if (!withCompany.companyId && activeCompany?.id) {
      withCompany.companyId = Number(activeCompany.id);
    }
    return withCompany;
  };

  const handlePreviewPdf = () => {
    const draftBill = buildPayload("Paid");
    const company = resolveCompanyForBill(draftBill, companies, activeCompany);
    openInvoicePdf(draftBill, company);
  };

  // Submit Invoice
  const handleSaveInvoice = async (status = "Paid", openPdfAfter = false) => {
    if (!selectedCustomer) {
      alert("Please select or quick-add a customer before saving the invoice.");
      return;
    }

    const validItems = calculatedItems.filter((i) => String(i.productName || "").trim());
    if (!validItems.length) {
      alert("Please add at least one valid product line item.");
      return;
    }

    if (status !== "Draft" && hasStockDeficit) {
      alert("Cannot confirm invoice: Requested quantity for one or more items exceeds available stock. Please reduce quantity or Save as Draft.");
      return;
    }

    const payload = buildPayload(status);
    if (!payload.companyId) {
      alert("Please select a company before saving the invoice.");
      return;
    }

    setSaving(true);
    try {
      const savedBill = await handleAction("POST", "/billing", payload);
      if (!savedBill) return;

      if (openPdfAfter) {
        const company = resolveCompanyForBill(savedBill, companies, activeCompany);
        openInvoicePdf(savedBill, company);
      }

      if (onClose) onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleQuickCustomerSave = async (e) => {
    e.preventDefault();
    if (!quickCustomerForm.name.trim()) return;
    const newCust = {
      name: quickCustomerForm.name.trim(),
      phone: quickCustomerForm.phone.trim() || "N/A",
      address: quickCustomerForm.address.trim() || "N/A",
      outstandingDue: 0
    };
    try {
      const res = await authFetch(`${API_URL}/customers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: activeCompany?.id || selectedCompanyInfo?.id || 1,
          name: newCust.name,
          phone: quickCustomerForm.phone.trim(),
          address: quickCustomerForm.address.trim(),
          customerType: "Retail"
        })
      });
      if (res.ok) {
        const saved = await res.json();
        setServerCustomers((prev) => [saved, ...prev]);
        setSelectedCustomer(saved);
      } else {
        setSelectedCustomer(newCust);
      }
    } catch {
      setSelectedCustomer(newCust);
    }
    setIsQuickCustomerOpen(false);
    setQuickCustomerForm({ name: "", phone: "", address: "" });
  };

  return (
    <div className="invoice-builder-workspace">
      {/* 1. Header Toolbar */}
      <div className="inventory-header-bar" style={{ marginBottom: "16px" }}>
        <div>
          <div className="settings-breadcrumb" style={{ marginBottom: "4px" }}>
            <span>Billing</span>
            <span>/</span>
            <span>Invoices</span>
            <span>/</span>
            <strong>Create Invoice #{invoiceNumber}</strong>
          </div>
          <h2 className="inventory-title">Professional Invoice Builder</h2>
        </div>

        <div className="inventory-action-group">
          <button type="button" className="cancel-row-btn" onClick={onClose} disabled={saving}>
            ✕ Cancel
          </button>
          <button type="button" className="btn-secondary" onClick={handlePreviewPdf} disabled={saving}>
            <ErpIcon name="eye" /> Preview PDF
          </button>
          <button type="button" className="btn-secondary" onClick={() => handleSaveInvoice("Draft", false)} disabled={saving}>
            <ErpIcon name="save" /> Save Draft
          </button>
          <button type="button" className="btn-primary" onClick={() => handleSaveInvoice("Paid", true)} disabled={saving}>
            {saving ? "Saving..." : (<><ErpIcon name="send" /> Save & Download PDF</>)}
          </button>
        </div>
      </div>

      {/* 2. Main 70% / 30% Two-Column Layout */}
      <div className="billing-dashboard-grid" style={{ alignItems: "flex-start" }}>
        {/* LEFT COLUMN — INVOICE BUILDER */}
        <div className="builder-left-col" style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {/* SECTION 1: Invoice Information */}
          <div className="drawer-card-section" style={{ background: "#ffffff" }}>
            <div className="drawer-card-header">
              <span className="section-icon"><ErpIcon name="history" /></span>
              <h3>Section 1: Invoice Information</h3>
            </div>

            <div className="form-group-grid" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
              {activeCompanies.length > 0 ? (
                <div className="form-group">
                  <label>Company *</label>
                  <select
                    value={targetCompanyId}
                    onChange={(e) => setTargetCompanyId(Number(e.target.value))}
                  >
                    {activeCompanies.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div className="form-group">
                <label>Invoice Number *</label>
                <input value={invoiceNumber} disabled readOnly style={{ background: "#f8fafc", fontWeight: "700" }} />
              </div>

              <div className="form-group">
                <label>Invoice Date *</label>
                <input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} required />
              </div>

              <div className="form-group">
                <label>Due Date</label>
                <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </div>

              <div className="form-group">
                <label>Invoice Type *</label>
                <select value={billType} onChange={(e) => setBillType(e.target.value)}>
                  <option value="Tax Invoice">Tax Invoice</option>
                  <option value="Proforma Invoice">Proforma Invoice</option>
                  <option value="Bill of Supply">Bill of Supply</option>
                  <option value="Retail Invoice">Retail Invoice</option>
                </select>
              </div>

              <div className="form-group">
                <label>Sales Representative</label>
                <select value={salesPerson} onChange={(e) => setSalesPerson(e.target.value)}>
                  <option value="Primary Admin">Primary Admin</option>
                  <option value="Store Manager">Store Manager</option>
                  <option value="Tech Sales Lead">Tech Sales Lead</option>
                </select>
              </div>
            </div>
          </div>

          {/* SECTION 2: Customer Selection */}
          <div className="drawer-card-section" style={{ background: "#ffffff" }}>
            <div className="drawer-card-header" style={{ justifyContent: "space-between" }}>
              <div className="drawer-card-header">
                <span className="section-icon"><ErpIcon name="user" /></span>
                <h3>Section 2: Customer Selection</h3>
              </div>
              <button
                type="button"
                className="quick-act-btn btn-stock-in"
                onClick={() => setIsQuickCustomerOpen(true)}
              >
                + Quick Add Customer
              </button>
            </div>

            <div className="form-group" style={{ marginBottom: "12px" }}>
              <label>Select Existing Customer *</label>
              <select
                value={selectedCustomer?.name || ""}
                onChange={(e) => {
                  const found = customers.find((c) => c.name === e.target.value);
                  setSelectedCustomer(found || null);
                }}
              >
                <option value="">-- Choose Client / Business Account --</option>
                {customers.map((c) => (
                  <option key={c.name} value={c.name}>{c.name} ({c.phone || "No phone"})</option>
                ))}
              </select>
            </div>

            {selectedCustomer ? (
              <div className="company-logo-upload-wrap" style={{ background: "#f1f5f9", marginTop: "8px" }}>
                <div className="company-logo-preview" style={{ fontSize: "28px" }}><ErpIcon name="user" /></div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <strong style={{ fontSize: "15px", color: "var(--ink)" }}>{selectedCustomer.name}</strong>
                    <span className="inv-badge badge-ok">Selected Client</span>
                  </div>
                  <p style={{ margin: "4px 0 0", fontSize: "12px", color: "var(--muted)" }}>
                    <ErpIcon name="phone" /> {selectedCustomer.phone || "N/A"} • <ErpIcon name="pin" /> {selectedCustomer.address || "No address specified"}
                  </p>
                </div>
              </div>
            ) : (
              <div className="radar-empty-state" style={{ padding: "16px" }}>
                <small>Select a customer above or click <strong>+ Quick Add Customer</strong> to bill a new client.</small>
              </div>
            )}
          </div>

          {/* SECTION 3: Product Search & Modern Line Items Table */}
          <div className="drawer-card-section" style={{ background: "#ffffff" }}>
            <div className="drawer-card-header" style={{ justifyContent: "space-between" }}>
              <div className="drawer-card-header">
                <span className="section-icon"><ErpIcon name="package" /></span>
                <h3>Section 3: Product Search & Line Items Table</h3>
              </div>
              <button type="button" className="quick-act-btn btn-stock-in" onClick={addEmptyRow}>
                + Add Empty Row
              </button>
            </div>

            {/* Product Quick Search Bar */}
            <div className="inventory-search-wrap" style={{ marginBottom: "16px", position: "relative" }}>
              <span className="search-icon"><ErpIcon name="search" /></span>
              <input
                type="text"
                className="inventory-search-input"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Search products by Name, SKU, or Category to add row..."
              />

              {filteredProducts.length > 0 && (
                <div className="product-search-dropdown-menu">
                  {filteredProducts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="product-search-dropdown-item"
                      onClick={() => addInventoryItemToTable(p)}
                    >
                      <div className="dropdown-item-info">
                        <strong>{p.partName} {p.partValue ? `(${p.partValue})` : ""}</strong>
                        <small>{p.category || "General"} • Stock: {p.stockQty ?? p.initialQty ?? p.quantity ?? 0} PCS</small>
                      </div>
                      <strong className="dropdown-item-price">{currency(p.unitCost || 0)}</strong>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Modern Line Items Table */}
            <div className="line-table-wrap">
              <table className="master-data-table invoice-line-table">
                <thead>
                  <tr>
                    <th style={{ width: "36px", textAlign: "center" }}>#</th>
                    <th style={{ minWidth: "210px" }}>Product / Item Description</th>
                    <th style={{ width: "80px", textAlign: "center" }}>Stock</th>
                    <th style={{ width: "70px", textAlign: "right" }}>Qty</th>
                    <th style={{ width: "84px" }}>Unit</th>
                    <th style={{ width: "96px", textAlign: "right" }}>Price (₹)</th>
                    <th style={{ width: "70px", textAlign: "right" }}>Disc %</th>
                    <th style={{ width: "70px", textAlign: "right" }}>Tax %</th>
                    <th style={{ width: "96px", textAlign: "right" }}>Total</th>
                    <th style={{ width: "76px", textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {calculatedItems.map((item, idx) => (
                    <tr key={item.id}>
                      <td style={{ textAlign: "center" }}>{idx + 1}</td>
                      <td>
                        <input
                          type="text"
                          className="line-input"
                          value={item.productName}
                          onChange={(e) => updateLineField(idx, "productName", e.target.value)}
                          placeholder="Item name / specification"
                          required
                        />
                      </td>
                      <td style={{ textAlign: "center" }}>
                        <span className={`inv-badge ${item.isStockLow ? "badge-out" : "badge-ok"}`}>
                          {item.availableStock} PCS
                        </span>
                      </td>
                      <td>
                        <input
                          type="number"
                          min="1"
                          className={`line-input ${item.isStockLow ? "input-warning" : ""}`}
                          value={item.qty}
                          onChange={(e) => updateLineField(idx, "qty", Number(e.target.value))}
                          required
                        />
                      </td>
                      <td>
                        <select
                          className="line-select"
                          value={item.unit}
                          onChange={(e) => updateLineField(idx, "unit", e.target.value)}
                        >
                          <option value="PCS">PCS</option>
                          <option value="MTR">MTR</option>
                          <option value="ROL">ROL</option>
                          <option value="SET">SET</option>
                          <option value="KG">KG</option>
                        </select>
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          className="line-input"
                          value={item.price}
                          onChange={(e) => updateLineField(idx, "price", Number(e.target.value))}
                          required
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          className="line-input"
                          value={item.discount}
                          onChange={(e) => updateLineField(idx, "discount", Number(e.target.value))}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          className="line-input"
                          value={item.tax}
                          onChange={(e) => updateLineField(idx, "tax", Number(e.target.value))}
                        />
                      </td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        <strong>{currency(item.lineTotal)}</strong>
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div className="table-quick-actions" style={{ justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            className="quick-act-btn btn-stock-in"
                            onClick={() => duplicateRow(idx)}
                            title="Duplicate Row"
                          >
                            <ErpIcon name="clipboard" />
                          </button>
                          {calculatedItems.length > 1 ? (
                            <button
                              type="button"
                              className="quick-act-btn btn-stock-out"
                              onClick={() => deleteRow(idx)}
                              title="Delete Row"
                            >
                              <ErpIcon name="trash" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* SECTION 4: Notes & Terms */}
          <div className="drawer-card-section" style={{ background: "#ffffff" }}>
            <div className="drawer-card-header">
              <span className="section-icon"><ErpIcon name="edit" /></span>
              <h3>Section 4: Notes & Terms</h3>
            </div>

            <div className="form-group-grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
              <div className="form-group">
                <label>Customer Notes (Visible on Invoice)</label>
                <textarea
                  rows={2}
                  value={customerNotes}
                  onChange={(e) => setCustomerNotes(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Internal Office Notes (Private)</label>
                <textarea
                  rows={2}
                  value={internalNotes}
                  onChange={(e) => setInternalNotes(e.target.value)}
                  placeholder="Internal comments..."
                />
              </div>
            </div>

            <div className="form-group full-width" style={{ marginTop: "12px" }}>
              <label>Terms & Conditions</label>
              <textarea
                rows={2}
                value={terms}
                onChange={(e) => setTerms(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN — INVOICE SUMMARY & PAYMENT */}
        <div className="builder-right-sticky" style={{ position: "sticky", top: "16px" }}>
          <div className="drawer-card-section" style={{ background: "#ffffff", boxShadow: "var(--shadow-md)" }}>
            <div className="drawer-card-header">
              <span className="section-icon"><ErpIcon name="wallet" /></span>
              <h3>Invoice Summary</h3>
            </div>

            {/* Financial Summary Breakdown */}
            <div className="invoice-totals-box" style={{ width: "100%", marginTop: "12px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0" }}>
                <span>Line Items Subtotal</span>
                <strong>{currency(subtotal)}</strong>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 0" }}>
                <span>Global Discount (₹)</span>
                <input
                  type="number"
                  min="0"
                  className="line-input"
                  style={{ width: "100px" }}
                  value={globalDiscount}
                  onChange={(e) => setGlobalDiscount(Number(e.target.value))}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 0" }}>
                <span>Shipping Charge (₹)</span>
                <input
                  type="number"
                  min="0"
                  className="line-input"
                  style={{ width: "100px" }}
                  value={shippingCharge}
                  onChange={(e) => setShippingCharge(Number(e.target.value))}
                />
              </div>

              <div className="grand-total-row" style={{ marginTop: "12px", padding: "12px", background: "var(--accent-light)", borderRadius: "var(--radius-md)" }}>
                <span style={{ fontSize: "14px", fontWeight: "700" }}>Grand Total</span>
                <strong style={{ fontSize: "20px", color: "var(--accent-dark)" }}>{currency(grandTotal)}</strong>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0 4px" }}>
                <span>Paid Amount (₹)</span>
                <input
                  type="number"
                  min="0"
                  className="line-input"
                  style={{ width: "110px", fontWeight: "700" }}
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(Number(e.target.value))}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderTop: "1px dashed var(--line)" }}>
                <span>Balance Due</span>
                <strong style={{ color: balanceDue > 0 ? "#dc2626" : "#059669", fontSize: "16px" }}>
                  {currency(balanceDue)}
                </strong>
              </div>
            </div>

            {/* Payment Method Selector */}
            <div className="form-group" style={{ marginTop: "16px" }}>
              <label>Payment Settlement Channel</label>
              <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                <option value="Bank / UPI">Digital UPI (GPay/PhonePe)</option>
                <option value="Bank Transfer">Bank Transfer (NEFT/RTGS)</option>
                <option value="Cash">Physical Cash</option>
                <option value="Credit">Credit / Account Due</option>
                <option value="Cheque">Bank Cheque</option>
              </select>
            </div>

            {/* Action Buttons Stack */}
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "18px", paddingTop: "14px", borderTop: "1px solid #e2e8f0" }}>
              <button
                type="button"
                className="btn-primary"
                style={{ width: "100%", justifyContent: "center", padding: "12px" }}
                onClick={() => handleSaveInvoice("Paid", true)}
                disabled={saving}
              >
                {saving ? "Saving..." : (<><ErpIcon name="send" /> Save & Download PDF</>)}
              </button>

              <button
                type="button"
                className="btn-secondary"
                style={{ width: "100%", justifyContent: "center" }}
                onClick={() => handleSaveInvoice("Paid", false)}
                disabled={saving}
              >
                <ErpIcon name="checkCircle" /> Save Invoice Only
              </button>

              <button
                type="button"
                className="btn-secondary"
                style={{ width: "100%", justifyContent: "center" }}
                onClick={() => handleSaveInvoice("Draft", false)}
                disabled={saving}
              >
                <ErpIcon name="save" /> Save as Draft
              </button>

              <button
                type="button"
                className="cancel-row-btn"
                style={{ width: "100%", justifyContent: "center" }}
                onClick={onClose}
                disabled={saving}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Customer Registration Modal */}
      {isQuickCustomerOpen && (
        <div className="modal-overlay z-modal-top" onClick={() => setIsQuickCustomerOpen(false)}>
          <div className="modal-box small-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <span className="kicker">Quick Client Registration</span>
                <h2><ErpIcon name="user" /> + Quick Add Customer</h2>
              </div>
              <button type="button" className="close-modal-btn" onClick={() => setIsQuickCustomerOpen(false)}>✕</button>
            </div>
            <form onSubmit={handleQuickCustomerSave} className="small-category-form">
              <div className="form-group">
                <label>Customer Name *</label>
                <input
                  value={quickCustomerForm.name}
                  onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, name: e.target.value })}
                  placeholder="e.g. Acme Corp / John Doe"
                  required
                  autoFocus
                />
              </div>
              <div className="form-group">
                <label>Phone Number</label>
                <input
                  value={quickCustomerForm.phone}
                  onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, phone: e.target.value })}
                  placeholder="+91 9876543210"
                />
              </div>
              <div className="form-group">
                <label>Address</label>
                <input
                  value={quickCustomerForm.address}
                  onChange={(e) => setQuickCustomerForm({ ...quickCustomerForm, address: e.target.value })}
                  placeholder="Street, City..."
                />
              </div>
              <div className="modal-footer-right">
                <button type="button" className="cancel-row-btn" onClick={() => setIsQuickCustomerOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="save-row-btn">
                  Save & Select
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
