import ErpIcon from "./components/ErpIcon";
import { useEffect, useMemo, useState } from "react";
import { API_URL, authFetch } from "./authFetch.js";

function currency(n) {
  return "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
}

function getTodayString() {
  return new Date().toISOString().split("T")[0];
}

export default function CustomerManagementWorkspace({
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

  // Server-backed Customer Store scoped by companyId
  const [customerStore, setCustomerStore] = useState([]);

  useEffect(() => {
    let active = true;
    const loadCustomers = async () => {
      try {
        const query = selectedCompanyInfo?.id ? `?companyId=${selectedCompanyInfo.id}` : "";
        const res = await authFetch(`${API_URL}/customers${query}`);
        if (res.ok && active) {
          const rows = await res.json();
          setCustomerStore(
            rows.map((c) => ({
              ...c,
              type: c.customerType || c.type || "Retail",
              status: c.status || "Active"
            }))
          );
          return;
        }
      } catch {
        // Fall through on offline/transient error
      }
    };
    loadCustomers();
    return () => {
      active = false;
    };
  }, [companyId, selectedCompanyInfo?.id]);

  // Filters & State
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [cityFilter, setCityFilter] = useState("all");

  // Slide-over Drawers State
  const [isFormDrawerOpen, setIsFormDrawerOpen] = useState(false);
  const [formMode, setFormMode] = useState("add"); // 'add' | 'edit'
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState({});

  const [selectedProfileCustomer, setSelectedProfileCustomer] = useState(null);
  const [profileActiveTab, setProfileActiveTab] = useState("overview"); // 'overview' | 'invoices' | 'payments' | 'outstanding' | 'notes'

  // Extract unique cities
  const cities = useMemo(() => {
    const set = new Set();
    customerStore.forEach((c) => {
      if (c.city) set.add(c.city.trim());
    });
    return Array.from(set).sort();
  }, [customerStore]);

  // Combined List with Billing Records
  const allCustomers = useMemo(() => {
    const map = new Map();

    // Load custom customer store
    customerStore.forEach((c) => {
      map.set(c.name.toLowerCase().trim(), { ...c });
    });

    // Merge billing records
    billing.forEach((b) => {
      const name = (b.customerName || "Walk-in Customer").trim();
      const key = name.toLowerCase();
      const amount = Number(b.amount || b.totalAmount || 0);
      const paid = Number(b.paidAmount || 0);
      const due = Math.max(0, amount - paid);

      if (!map.has(key)) {
        map.set(key, {
          id: `CUST-AUTO-${b.id || Date.now()}`,
          name,
          type: "Retail",
          phone: b.customerPhone || "N/A",
          email: "",
          city: "Default",
          status: "Active",
          createdAt: b.invoiceDate || getTodayString(),
          totalInvoices: 1,
          totalBilled: amount,
          totalPaid: paid,
          outstandingDue: due
        });
      } else {
        const existing = map.get(key);
        existing.totalInvoices = (existing.totalInvoices || 0) + 1;
        existing.totalBilled = (existing.totalBilled || 0) + amount;
        existing.totalPaid = (existing.totalPaid || 0) + paid;
        existing.outstandingDue = (existing.outstandingDue || 0) + due;
        if (!existing.phone || existing.phone === "N/A") {
          if (b.customerPhone) existing.phone = b.customerPhone;
        }
      }
    });

    return Array.from(map.values());
  }, [customerStore, billing]);

  // Compute Summary Metrics
  const metrics = useMemo(() => {
    const monthPrefix = new Date().toISOString().slice(0, 7);
    const total = allCustomers.length;
    const active = allCustomers.filter((c) => (c.status || "Active").toLowerCase() === "active").length;
    const newThisMonth = allCustomers.filter((c) => (c.createdAt || "").startsWith(monthPrefix)).length;
    const totalOutstanding = allCustomers.reduce((sum, c) => sum + Number(c.outstandingDue || 0), 0);

    return { total, active, newThisMonth, totalOutstanding };
  }, [allCustomers]);

  // Filtered List
  const filteredCustomers = useMemo(() => {
    return allCustomers.filter((c) => {
      const q = search.trim().toLowerCase();
      if (q) {
        const matchesName = String(c.name || "").toLowerCase().includes(q);
        const matchesPhone = String(c.phone || "").toLowerCase().includes(q);
        const matchesEmail = String(c.email || "").toLowerCase().includes(q);
        const matchesCity = String(c.city || "").toLowerCase().includes(q);
        if (!matchesName && !matchesPhone && !matchesEmail && !matchesCity) return false;
      }

      if (statusFilter !== "all" && (c.status || "Active").toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }

      if (typeFilter !== "all" && (c.type || "Retail").toLowerCase() !== typeFilter.toLowerCase()) {
        return false;
      }

      if (cityFilter !== "all" && c.city !== cityFilter) {
        return false;
      }

      return true;
    });
  }, [allCustomers, search, statusFilter, typeFilter, cityFilter]);

  // Open Drawer for Add Customer
  const handleOpenAdd = () => {
    setFormMode("add");
    setEditingId(null);
    setFormData({
      type: "Retail",
      country: "India",
      creditLimit: 50000,
      openingBalance: 0,
      paymentTerms: "Immediate",
      status: "Active"
    });
    setIsFormDrawerOpen(true);
  };

  // Open Drawer for Edit Customer
  const handleOpenEdit = (customer) => {
    setFormMode("edit");
    setEditingId(customer.id);
    setFormData({ ...customer });
    setIsFormDrawerOpen(true);
  };

  // Delete Customer
  const handleDelete = async (id) => {
    if (!window.confirm("Are you sure you want to delete this customer account?")) return;
    try {
      if (typeof id === "number" || /^\d+$/.test(String(id))) {
        const res = await authFetch(`${API_URL}/customers/${id}`, { method: "DELETE" });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.message || "Delete failed.");
        }
      }
      setCustomerStore((prev) => prev.filter((c) => c.id !== id));
    } catch (err) {
      alert(err.message || "Could not delete customer.");
    }
  };

  // Save Customer Form
  const handleSaveForm = async (e) => {
    e.preventDefault();
    if (!formData.name?.trim() || !formData.phone?.trim()) {
      alert("Please provide Customer Name and Phone Number.");
      return;
    }

    const payload = {
      ...formData,
      companyId: selectedCompanyInfo?.id || 1,
      customerType: formData.type || formData.customerType || "Retail",
      name: formData.name.trim()
    };

    try {
      if (formMode === "add") {
        const res = await authFetch(`${API_URL}/customers`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || "Could not create customer.");
        setCustomerStore((prev) => [{ ...data, type: data.customerType || "Retail", status: "Active" }, ...prev]);
      } else {
        const res = await authFetch(`${API_URL}/customers/${editingId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || "Could not update customer.");
        setCustomerStore((prev) =>
          prev.map((c) => (c.id === editingId ? { ...c, ...data, type: data.customerType || c.type } : c))
        );
      }
      setIsFormDrawerOpen(false);
    } catch (err) {
      alert(err.message || "Could not save customer.");
    }
  };

  // Export Customers to CSV
  const handleExportCSV = () => {
    const headers = ["Customer ID", "Name", "Type", "Phone", "Email", "City", "Status", "Credit Limit"];
    const rows = allCustomers.map((c) => [
      c.id,
      `"${c.name}"`,
      c.type || "Retail",
      c.phone || "",
      c.email || "",
      c.city || "",
      c.status || "Active",
      c.creditLimit || 0
    ]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `customers_export_${getTodayString()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Get Invoices for specific customer profile
  const customerInvoices = useMemo(() => {
    if (!selectedProfileCustomer) return [];
    return billing.filter(
      (b) => (b.customerName || "").toLowerCase().trim() === selectedProfileCustomer.name.toLowerCase().trim()
    );
  }, [billing, selectedProfileCustomer]);

  return (
    <div className="customer-workspace">
      {/* 1. Header & Actions Toolbar */}
      <div className="inventory-header-bar">
        <div>
          <span className="inventory-kicker">Client Ledger & Directory</span>
          <h2 className="inventory-title">Customer Management Desk</h2>
        </div>

        <div className="inventory-action-group">
          {canManage ? (
            <button type="button" className="btn-primary" onClick={handleOpenAdd}>
              + Add Customer
            </button>
          ) : null}

          <button
            type="button"
            className="btn-secondary"
            onClick={() => alert("Import Customers CSV feature coming in next update!")}
          >
            <ErpIcon name="download" /> Import Customers
          </button>

          <button type="button" className="btn-secondary" onClick={handleExportCSV}>
            <ErpIcon name="upload" /> Export CSV
          </button>
        </div>
      </div>

      {/* 2. Top Summary Cards (4 Cards) */}
      <div className="inventory-summary-grid">
        <div className="inventory-summary-card">
          <span>Total Customers</span>
          <strong>{metrics.total}</strong>
          <small>Registered client accounts</small>
        </div>

        <div className="inventory-summary-card accent">
          <span>Active Customers</span>
          <strong>{metrics.active}</strong>
          <small>Active billing status</small>
        </div>

        <div className="inventory-summary-card">
          <span>New This Month</span>
          <strong>{metrics.newThisMonth}</strong>
          <small>Added in current month</small>
        </div>

        <div className={`inventory-summary-card ${metrics.totalOutstanding > 0 ? "warning" : ""}`}>
          <span>Outstanding Balance</span>
          <strong>{currency(metrics.totalOutstanding)}</strong>
          <small>Total unpaid balance</small>
        </div>
      </div>

      {/* 3. Search & Filter Bar */}
      <div className="inventory-toolbar-card" style={{ marginTop: "16px" }}>
        <div className="inventory-search-wrap">
          <span className="search-icon"><ErpIcon name="search" /></span>
          <input
            type="text"
            className="inventory-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customers by name, phone, email, or city..."
          />
          {search ? (
            <button type="button" className="clear-search-btn" onClick={() => setSearch("")}>✕</button>
          ) : null}
        </div>

        <div className="inventory-filter-group">
          <div className="filter-select-wrap">
            <label>Status</label>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
              <option value="Blocked">Blocked</option>
            </select>
          </div>

          <div className="filter-select-wrap">
            <label>Customer Type</label>
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              <option value="all">All Types</option>
              <option value="Retail">Retail</option>
              <option value="Wholesale">Wholesale</option>
              <option value="Business">Business</option>
              <option value="Distributor">Distributor</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div className="filter-select-wrap">
            <label>City</label>
            <select value={cityFilter} onChange={(e) => setCityFilter(e.target.value)}>
              <option value="all">All Cities ({cities.length})</option>
              {cities.map((city) => (
                <option key={city} value={city}>{city}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* 4. Customer Directory Master Table */}
      <div className="drawer-card-section" style={{ marginTop: "16px", background: "#ffffff" }}>
        <div className="table-wrap">
          <table className="master-data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Customer ID</th>
                <th>Customer Name</th>
                <th>Type</th>
                <th>Phone</th>
                <th>Email</th>
                <th>City</th>
                <th>Outstanding Balance</th>
                <th>Status</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredCustomers.length ? (
                filteredCustomers.map((cust, idx) => {
                  const st = (cust.status || "Active").toLowerCase();
                  return (
                    <tr key={cust.id || idx}>
                      <td>{idx + 1}</td>
                      <td><strong>{cust.id}</strong></td>
                      <td>
                        <button
                          type="button"
                          className="component-name-link"
                          onClick={() => {
                            setSelectedProfileCustomer(cust);
                            setProfileActiveTab("overview");
                          }}
                        >
                          <strong>{cust.name}</strong>
                        </button>
                      </td>
                      <td><span className="nav-item-tag">{cust.type || "Retail"}</span></td>
                      <td>{cust.phone}</td>
                      <td>{cust.email || "N/A"}</td>
                      <td>{cust.city || "N/A"}</td>
                      <td>
                        {Number(cust.outstandingDue) > 0 ? (
                          <strong style={{ color: "#dc2626" }}>{currency(cust.outstandingDue)}</strong>
                        ) : (
                          <span style={{ color: "#059669" }}>₹0</span>
                        )}
                      </td>
                      <td>
                        <span className={`inv-badge ${st === "active" ? "badge-ok" : st === "blocked" ? "badge-out" : "badge-draft"}`}>
                          {cust.status || "Active"}
                        </span>
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div className="table-quick-actions" style={{ justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            className="quick-act-btn btn-details"
                            onClick={() => {
                              setSelectedProfileCustomer(cust);
                              setProfileActiveTab("overview");
                            }}
                            title="View Customer Profile"
                          >
                            <ErpIcon name="eye" /> Profile
                          </button>
                          {canManage ? (
                            <>
                              <button
                                type="button"
                                className="quick-act-btn btn-stock-in"
                                onClick={() => handleOpenEdit(cust)}
                                title="Edit Customer"
                              >
                                <ErpIcon name="edit" />
                              </button>
                              <button
                                type="button"
                                className="quick-act-btn btn-stock-out"
                                onClick={() => handleDelete(cust.id)}
                                title="Delete Customer"
                              >
                                <ErpIcon name="trash" />
                              </button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan="10" style={{ textAlign: "center", padding: "30px", color: "var(--muted)" }}>
                    No customer accounts found. Click <strong>+ Add Customer</strong> to register a new client.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. Add / Edit Customer Slide-Over Drawer */}
      {isFormDrawerOpen && (
        <div className="drawer-backdrop" onClick={() => setIsFormDrawerOpen(false)}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <div>
                <span className="drawer-kicker">Client Registration</span>
                <h2 className="drawer-title">{formMode === "add" ? "+ Add New Customer" : (<><ErpIcon name="edit" /> Edit Customer Profile</>)}</h2>
              </div>
              <button
                type="button"
                className="close-drawer-btn"
                onClick={() => setIsFormDrawerOpen(false)}
              >
                ✕
              </button>
            </div>

            <form className="drawer-form-body" onSubmit={handleSaveForm}>
              <div className="drawer-scroll-content">
                {/* SECTION 1: Basic Information */}
                <div className="drawer-card-section">
                  <div className="drawer-card-header">
                    <span className="section-icon"><ErpIcon name="user" /></span>
                    <h3>Basic Information</h3>
                  </div>
                  <div className="form-group-grid">
                    <div className="form-group">
                      <label>Customer Name *</label>
                      <input
                        type="text"
                        value={formData.name || ""}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        placeholder="e.g. Acme Corp / John Doe"
                        required
                        autoFocus
                      />
                    </div>

                    <div className="form-group">
                      <label>Customer Type *</label>
                      <select
                        value={formData.type || "Retail"}
                        onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                      >
                        <option value="Retail">Retail</option>
                        <option value="Wholesale">Wholesale</option>
                        <option value="Business">Business</option>
                        <option value="Distributor">Distributor</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>

                    <div className="form-group">
                      <label>Company Name (Optional)</label>
                      <input
                        type="text"
                        value={formData.companyName || ""}
                        onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
                        placeholder="e.g. Acme Industries Ltd"
                      />
                    </div>

                    <div className="form-group">
                      <label>GST Number (Optional)</label>
                      <input
                        type="text"
                        value={formData.gstNumber || ""}
                        onChange={(e) => setFormData({ ...formData, gstNumber: e.target.value })}
                        placeholder="e.g. 27AAACR1234F1Z1"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION 2: Contact Information */}
                <div className="drawer-card-section">
                  <div className="drawer-card-header">
                    <span className="section-icon"><ErpIcon name="phone" /></span>
                    <h3>Contact Information</h3>
                  </div>
                  <div className="form-group-grid">
                    <div className="form-group">
                      <label>Phone Number *</label>
                      <input
                        type="text"
                        value={formData.phone || ""}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        placeholder="+91 9876543210"
                        required
                      />
                    </div>

                    <div className="form-group">
                      <label>Alternative Phone</label>
                      <input
                        type="text"
                        value={formData.altPhone || ""}
                        onChange={(e) => setFormData({ ...formData, altPhone: e.target.value })}
                        placeholder="+91 9876543211"
                      />
                    </div>

                    <div className="form-group">
                      <label>Email Address</label>
                      <input
                        type="email"
                        value={formData.email || ""}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        placeholder="client@company.com"
                      />
                    </div>

                    <div className="form-group">
                      <label>Website</label>
                      <input
                        type="text"
                        value={formData.website || ""}
                        onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                        placeholder="https://company.com"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION 3: Address */}
                <div className="drawer-card-section">
                  <div className="drawer-card-header">
                    <span className="section-icon"><ErpIcon name="pin" /></span>
                    <h3>Address Details</h3>
                  </div>
                  <div className="form-group-grid">
                    <div className="form-group full-width">
                      <label>Address Line</label>
                      <input
                        type="text"
                        value={formData.address || ""}
                        onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                        placeholder="Street, Building, Suite..."
                      />
                    </div>

                    <div className="form-group">
                      <label>City</label>
                      <input
                        type="text"
                        value={formData.city || ""}
                        onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                        placeholder="e.g. Bangalore"
                      />
                    </div>

                    <div className="form-group">
                      <label>State</label>
                      <input
                        type="text"
                        value={formData.state || ""}
                        onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                        placeholder="e.g. Karnataka"
                      />
                    </div>

                    <div className="form-group">
                      <label>Country</label>
                      <input
                        type="text"
                        value={formData.country || "India"}
                        onChange={(e) => setFormData({ ...formData, country: e.target.value })}
                        placeholder="India"
                      />
                    </div>

                    <div className="form-group">
                      <label>PIN Code</label>
                      <input
                        type="text"
                        value={formData.pinCode || ""}
                        onChange={(e) => setFormData({ ...formData, pinCode: e.target.value })}
                        placeholder="560034"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION 4: Credit Information */}
                <div className="drawer-card-section">
                  <div className="drawer-card-header">
                    <span className="section-icon"><ErpIcon name="creditCard" /></span>
                    <h3>Credit & Account Terms</h3>
                  </div>
                  <div className="form-group-grid">
                    <div className="form-group">
                      <label>Credit Limit (₹)</label>
                      <input
                        type="number"
                        min="0"
                        value={formData.creditLimit || 50000}
                        onChange={(e) => setFormData({ ...formData, creditLimit: Number(e.target.value) })}
                      />
                    </div>

                    <div className="form-group">
                      <label>Opening Balance (₹)</label>
                      <input
                        type="number"
                        min="0"
                        value={formData.openingBalance || 0}
                        onChange={(e) => setFormData({ ...formData, openingBalance: Number(e.target.value) })}
                      />
                    </div>

                    <div className="form-group">
                      <label>Payment Terms</label>
                      <select
                        value={formData.paymentTerms || "Immediate"}
                        onChange={(e) => setFormData({ ...formData, paymentTerms: e.target.value })}
                      >
                        <option value="Immediate">Immediate / Due on Receipt</option>
                        <option value="Net 15">Net 15 Days</option>
                        <option value="Net 30">Net 30 Days</option>
                        <option value="Net 60">Net 60 Days</option>
                      </select>
                    </div>

                    <div className="form-group">
                      <label>Account Status</label>
                      <select
                        value={formData.status || "Active"}
                        onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                      >
                        <option value="Active">Active</option>
                        <option value="Inactive">Inactive</option>
                        <option value="Blocked">Blocked</option>
                      </select>
                    </div>
                  </div>

                  <div className="form-group full-width" style={{ marginTop: "12px" }}>
                    <label>Internal Customer Notes</label>
                    <textarea
                      rows={2}
                      value={formData.notes || ""}
                      onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                      placeholder="Special instructions, remarks..."
                    />
                  </div>
                </div>
              </div>

              {/* Sticky Action Footer */}
              <div className="drawer-sticky-footer">
                <button
                  type="button"
                  className="cancel-row-btn"
                  onClick={() => setIsFormDrawerOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="save-row-btn">
                  Save Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. Customer Profile Slide-Over Drawer */}
      {selectedProfileCustomer && (
        <div className="drawer-backdrop" onClick={() => setSelectedProfileCustomer(null)}>
          <div className="drawer-panel wide-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <div>
                <span className="drawer-kicker">Client Master Account ({selectedProfileCustomer.id})</span>
                <h2 className="drawer-title">{selectedProfileCustomer.name}</h2>
              </div>
              <button
                type="button"
                className="close-drawer-btn"
                onClick={() => setSelectedProfileCustomer(null)}
              >
                ✕
              </button>
            </div>

            {/* Profile Sub-Tabs Navigation */}
            <div className="customer-profile-tab-bar" style={{ padding: "0 24px 12px" }}>
              <div className="tab-pill-group">
                <button
                  type="button"
                  className={`tab-pill-btn ${profileActiveTab === "overview" ? "active" : ""}`}
                  onClick={() => setProfileActiveTab("overview")}
                >
                  <ErpIcon name="chart" /> Overview
                </button>
                <button
                  type="button"
                  className={`tab-pill-btn ${profileActiveTab === "invoices" ? "active" : ""}`}
                  onClick={() => setProfileActiveTab("invoices")}
                >
                  <ErpIcon name="file" /> Invoices ({customerInvoices.length})
                </button>
                <button
                  type="button"
                  className={`tab-pill-btn ${profileActiveTab === "payments" ? "active" : ""}`}
                  onClick={() => setProfileActiveTab("payments")}
                >
                  <ErpIcon name="creditCard" /> Payments
                </button>
                <button
                  type="button"
                  className={`tab-pill-btn ${profileActiveTab === "outstanding" ? "active" : ""}`}
                  onClick={() => setProfileActiveTab("outstanding")}
                >
                  <ErpIcon name="alert" /> Outstanding ({currency(selectedProfileCustomer.outstandingDue || 0)})
                </button>
                <button
                  type="button"
                  className={`tab-pill-btn ${profileActiveTab === "notes" ? "active" : ""}`}
                  onClick={() => setProfileActiveTab("notes")}
                >
                  <ErpIcon name="edit" /> Notes
                </button>
              </div>
            </div>

            <div className="drawer-scroll-content">
              {/* TAB 1: OVERVIEW */}
              {profileActiveTab === "overview" && (
                <div className="customer-profile-stack">
                  {/* Credit Bar & Balance Banner */}
                  <div className="details-stock-card">
                    <div className="details-stock-top">
                      <div>
                        <span className="radar-kicker">Outstanding Ledger Balance</span>
                        <strong className="details-stock-qty" style={{ color: Number(selectedProfileCustomer.outstandingDue) > 0 ? "#dc2626" : "#059669" }}>
                          {currency(selectedProfileCustomer.outstandingDue || 0)}
                        </strong>
                      </div>
                      <span className={`inv-badge ${selectedProfileCustomer.status === "Active" ? "badge-ok" : "badge-out"}`}>
                        {selectedProfileCustomer.status || "Active"}
                      </span>
                    </div>

                    <div className="stock-gauge-bar-wrap">
                      <div
                        className="stock-gauge-fill"
                        style={{
                          width: `${Math.min(100, (Number(selectedProfileCustomer.outstandingDue || 0) / Math.max(1, Number(selectedProfileCustomer.creditLimit || 50000))) * 100)}%`,
                          background: Number(selectedProfileCustomer.outstandingDue) > Number(selectedProfileCustomer.creditLimit || 50000) ? "#dc2626" : "var(--accent)"
                        }}
                      />
                    </div>
                    <div className="stock-gauge-labels">
                      <span>₹0 Balance</span>
                      <span>Credit Limit: {currency(selectedProfileCustomer.creditLimit || 50000)}</span>
                    </div>
                  </div>

                  {/* Customer Information Grid */}
                  <div className="drawer-card-section">
                    <div className="drawer-card-header">
                      <span className="section-icon"><ErpIcon name="user" /></span>
                      <h3>Client Credentials & Contact Details</h3>
                    </div>
                    <div className="details-info-grid">
                      <div><span>Customer Type</span><strong>{selectedProfileCustomer.type || "Retail"}</strong></div>
                      <div><span>Company Name</span><strong>{selectedProfileCustomer.companyName || "N/A"}</strong></div>
                      <div><span>GSTIN</span><strong>{selectedProfileCustomer.gstNumber || "N/A"}</strong></div>
                      <div><span>Payment Terms</span><strong>{selectedProfileCustomer.paymentTerms || "Immediate"}</strong></div>
                      <div><span>Phone Number</span><strong>{selectedProfileCustomer.phone || "N/A"}</strong></div>
                      <div><span>Alt Phone</span><strong>{selectedProfileCustomer.altPhone || "N/A"}</strong></div>
                      <div><span>Email Address</span><strong>{selectedProfileCustomer.email || "N/A"}</strong></div>
                      <div><span>Website</span><strong>{selectedProfileCustomer.website || "N/A"}</strong></div>
                    </div>
                  </div>

                  {/* Address Grid */}
                  <div className="drawer-card-section">
                    <div className="drawer-card-header">
                      <span className="section-icon"><ErpIcon name="pin" /></span>
                      <h3>Billing Address</h3>
                    </div>
                    <p className="details-notes-text">
                      {selectedProfileCustomer.address || "No street address recorded."}<br />
                      {selectedProfileCustomer.city ? `${selectedProfileCustomer.city}, ` : ""}{selectedProfileCustomer.state || ""} {selectedProfileCustomer.pinCode || ""}
                    </p>
                  </div>
                </div>
              )}

              {/* TAB 2: INVOICES */}
              {profileActiveTab === "invoices" && (
                <div className="drawer-card-section">
                  <div className="table-wrap">
                    <table className="master-data-table">
                      <thead>
                        <tr>
                          <th>Invoice No</th>
                          <th>Date</th>
                          <th>Amount</th>
                          <th>Paid</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {customerInvoices.length ? (
                          customerInvoices.map((inv) => (
                            <tr key={inv.id}>
                              <td><strong>#{inv.invoiceNumber}</strong></td>
                              <td>{inv.invoiceDate}</td>
                              <td><strong>{currency(inv.amount || inv.totalAmount)}</strong></td>
                              <td>{currency(inv.paidAmount || 0)}</td>
                              <td><span className="inv-badge badge-ok">{inv.status}</span></td>
                            </tr>
                          ))
                        ) : (
                          <tr><td colSpan="5" style={{ textAlign: "center", padding: "20px" }}>No billing invoices found for this customer.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 3: PAYMENTS */}
              {profileActiveTab === "payments" && (
                <div className="drawer-card-section">
                  <div className="table-wrap">
                    <table className="master-data-table">
                      <thead>
                        <tr>
                          <th>Invoice No</th>
                          <th>Date</th>
                          <th>Settled Amount</th>
                          <th>Method</th>
                        </tr>
                      </thead>
                      <tbody>
                        {customerInvoices.filter((i) => Number(i.paidAmount || 0) > 0).length ? (
                          customerInvoices.filter((i) => Number(i.paidAmount || 0) > 0).map((inv) => (
                            <tr key={inv.id}>
                              <td><strong>#{inv.invoiceNumber}</strong></td>
                              <td>{inv.invoiceDate}</td>
                              <td><strong style={{ color: "#059669" }}>{currency(inv.paidAmount)}</strong></td>
                              <td><span className="inv-badge badge-ok">{inv.paymentMethod || "Bank / UPI"}</span></td>
                            </tr>
                          ))
                        ) : (
                          <tr><td colSpan="4" style={{ textAlign: "center", padding: "20px" }}>No payment receipts recorded for this customer yet.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 4: OUTSTANDING */}
              {profileActiveTab === "outstanding" && (
                <div className="drawer-card-section">
                  <div className="table-wrap">
                    <table className="master-data-table">
                      <thead>
                        <tr>
                          <th>Invoice No</th>
                          <th>Due Date</th>
                          <th>Total Amount</th>
                          <th>Balance Due</th>
                        </tr>
                      </thead>
                      <tbody>
                        {customerInvoices.filter((i) => (Number(i.amount || 0) - Number(i.paidAmount || 0)) > 0).length ? (
                          customerInvoices.filter((i) => (Number(i.amount || 0) - Number(i.paidAmount || 0)) > 0).map((inv) => (
                            <tr key={inv.id}>
                              <td><strong>#{inv.invoiceNumber}</strong></td>
                              <td>{inv.dueDate || "N/A"}</td>
                              <td>{currency(inv.amount)}</td>
                              <td><strong style={{ color: "#dc2626" }}>{currency((inv.amount || 0) - (inv.paidAmount || 0))}</strong></td>
                            </tr>
                          ))
                        ) : (
                          <tr><td colSpan="4" style={{ textAlign: "center", padding: "20px", color: "#059669" }}><ErpIcon name="checkCircle" /> Customer account has zero outstanding balance. All bills paid!</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 5: NOTES */}
              {profileActiveTab === "notes" && (
                <div className="drawer-card-section">
                  <p className="details-notes-text">
                    {selectedProfileCustomer.notes || "No specific customer remarks recorded."}
                  </p>
                </div>
              )}
            </div>

            <div className="drawer-sticky-footer">
              <button
                type="button"
                className="cancel-row-btn"
                onClick={() => setSelectedProfileCustomer(null)}
              >
                Close File
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
