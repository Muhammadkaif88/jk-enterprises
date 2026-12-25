import ErpIcon from "./components/ErpIcon";
import { useMemo, useState, useEffect } from "react";
import { authFetch } from "./authFetch.js";

export default function MasterDataWorkspace({ inventory = [], billing = [], API_URL = "/api" }) {
  const [activeTab, setActiveTab] = useState("categories"); // 'categories' | 'suppliers' | 'units' | 'brands' | 'locations' | 'paymentMethods'
  const [search, setSearch] = useState("");

  // Store Master Data in State (Fetched from Backend)
  const [masterStore, setMasterStore] = useState({});
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchMasterData = async () => {
      try {
        const response = await authFetch(`${API_URL}/master-data`);
        if (response.ok) {
          const data = await response.json();
          setMasterStore(data);
        }
      } catch (err) {
        console.error("Failed to fetch master data:", err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchMasterData();
  }, [API_URL]);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState("add"); // 'add' | 'edit'
  const [editingId, setEditingId] = useState(null);
  const [formFields, setFormFields] = useState({});

  // Save Store helper
  const saveStore = async (newStore) => {
    // Optimistic UI update
    setMasterStore(newStore);
    try {
      const response = await authFetch(`${API_URL}/master-data`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newStore)
      });
      if (!response.ok) {
        console.error("Failed to save master data to backend");
      }
    } catch (e) {
      console.error("Error saving master data:", e);
    }
  };

  // Merge live categories & suppliers from inventory
  const currentList = useMemo(() => {
    const rawList = masterStore[activeTab] || [];

    if (activeTab === "categories") {
      const set = new Set(rawList.map((i) => i.name.toLowerCase()));
      const merged = [...rawList];
      inventory.forEach((item) => {
        if (item.category && !set.has(item.category.trim().toLowerCase())) {
          set.add(item.category.trim().toLowerCase());
          merged.push({
            id: `inv-cat-${Date.now()}-${Math.random()}`,
            name: item.category.trim(),
            desc: "Synced from inventory item",
            status: "Active"
          });
        }
      });
      return merged;
    }

    if (activeTab === "suppliers") {
      const set = new Set(rawList.map((i) => i.name.toLowerCase()));
      const merged = [...rawList];
      inventory.forEach((item) => {
        if (item.supplier && !set.has(item.supplier.trim().toLowerCase())) {
          set.add(item.supplier.trim().toLowerCase());
          merged.push({
            id: `inv-sup-${Date.now()}-${Math.random()}`,
            name: item.supplier.trim(),
            contact: "N/A",
            email: "",
            site: "",
            status: "Active"
          });
        }
      });
      return merged;
    }

    return rawList;
  }, [masterStore, activeTab, inventory]);

  // Filtered List
  const filteredList = useMemo(() => {
    if (!search.trim()) return currentList;
    const q = search.toLowerCase();
    return currentList.filter((item) => {
      const name = String(item.name || item.code || "").toLowerCase();
      const desc = String(item.desc || item.contact || item.shelf || "").toLowerCase();
      return name.includes(q) || desc.includes(q);
    });
  }, [currentList, search]);

  // Summary Metrics
  const metrics = useMemo(() => {
    const total = currentList.length;
    const active = currentList.filter((i) => (i.status || "Active").toLowerCase() === "active").length;
    const inactive = total - active;
    return { total, active, inactive };
  }, [currentList]);

  // Open Modal for Add
  const handleOpenAdd = () => {
    setModalMode("add");
    setEditingId(null);
    setFormFields({ status: "Active" });
    setIsModalOpen(true);
  };

  // Open Modal for Edit
  const handleOpenEdit = (item) => {
    setModalMode("edit");
    setEditingId(item.id);
    setFormFields({ ...item });
    setIsModalOpen(true);
  };

  // Delete Record
  const handleDelete = (id) => {
    if (!window.confirm("Are you sure you want to delete this master record?")) return;
    const updatedTabList = (masterStore[activeTab] || []).filter((item) => item.id !== id);
    saveStore({
      ...masterStore,
      [activeTab]: updatedTabList
    });
  };

  // Save Modal Form
  const handleSaveModal = (e) => {
    e.preventDefault();
    const tabList = [...(masterStore[activeTab] || [])];

    if (modalMode === "add") {
      const newEntry = {
        id: `${activeTab}-${Date.now()}`,
        ...formFields,
        status: formFields.status || "Active"
      };
      saveStore({
        ...masterStore,
        [activeTab]: [newEntry, ...tabList]
      });
    } else {
      const updated = tabList.map((item) => (item.id === editingId ? { ...item, ...formFields } : item));
      saveStore({
        ...masterStore,
        [activeTab]: updated
      });
    }

    setIsModalOpen(false);
  };

  const tabsConfig = [
    { id: "categories", icon: "package", label: "Categories", kicker: "Component Classification" },
    { id: "suppliers", icon: "building", label: "Suppliers", kicker: "Vendor Directory" },
    { id: "units", icon: "ruler", label: "Measurement Units", kicker: "Stock Units" },
    { id: "brands", icon: "tag", label: "Brands", kicker: "Manufacturers" },
    { id: "locations", icon: "factory", label: "Storage Locations", kicker: "Bin & Shelf Codes" },
    { id: "paymentMethods", icon: "creditCard", label: "Payment Methods", kicker: "Financial Channels" }
  ];

  return (
    <div className="master-data-workspace">
      {isLoading && (
        <div className="loading-state" style={{ padding: "40px", textAlign: "center", color: "var(--ink-light)" }}>
          <span className="spinner">⏳</span> Loading Master Data...
        </div>
      )}
      {!isLoading && (
        <>
          {/* 1. Sub-Tab Header Navigation */}
      <div className="master-subtab-bar">
        {tabsConfig.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`master-subtab-btn ${activeTab === t.id ? "active" : ""}`}
            onClick={() => {
              setActiveTab(t.id);
              setSearch("");
            }}
          >
            <span className="subtab-icon"><ErpIcon name={t.icon} size={15} /></span>
            <div className="subtab-text">
              <span className="subtab-kicker">{t.kicker}</span>
              <strong className="subtab-label">{t.label}</strong>
            </div>
          </button>
        ))}
      </div>

      {/* 2. Summary Metric Cards */}
      <div className="inventory-summary-grid" style={{ marginTop: "16px" }}>
        <div className="inventory-summary-card">
          <span>Total {tabsConfig.find((t) => t.id === activeTab)?.label}</span>
          <strong>{metrics.total}</strong>
          <small>Master records in database</small>
        </div>

        <div className="inventory-summary-card accent">
          <span>Active Status</span>
          <strong>{metrics.active}</strong>
          <small>Enabled for transactions</small>
        </div>

        <div className={`inventory-summary-card ${metrics.inactive > 0 ? "warning" : ""}`}>
          <span>Inactive / Archived</span>
          <strong>{metrics.inactive}</strong>
          <small>Disabled items</small>
        </div>
      </div>

      {/* 3. Toolbar & Add Button */}
      <div className="inventory-toolbar-card" style={{ marginTop: "16px" }}>
        <div className="inventory-search-wrap">
          <span className="search-icon"><ErpIcon name="search" /></span>
          <input
            type="text"
            className="inventory-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${tabsConfig.find((t) => t.id === activeTab)?.label.toLowerCase()}...`}
          />
          {search ? (
            <button type="button" className="clear-search-btn" onClick={() => setSearch("")}>✕</button>
          ) : null}
        </div>

        <button type="button" className="btn-primary" onClick={handleOpenAdd}>
          + Add New Record
        </button>
      </div>

      {/* 4. Master Data Table */}
      <div className="drawer-card-section" style={{ marginTop: "16px", background: "#ffffff" }}>
        <div className="table-wrap">
          <table className="master-data-table">
            <thead>
              <tr>
                <th style={{ width: "40px" }}>#</th>
                {activeTab === "units" || activeTab === "locations" ? (
                  <th style={{ width: "120px" }}>Code</th>
                ) : null}
                <th>Name / Title</th>
                {activeTab === "suppliers" ? (
                  <>
                    <th>Contact Phone</th>
                    <th>Email / Website</th>
                  </>
                ) : null}
                {activeTab === "brands" ? <th>Country of Origin</th> : null}
                {activeTab === "locations" ? (
                  <>
                    <th>Shelf</th>
                    <th>Bin</th>
                  </>
                ) : null}
                {activeTab === "paymentMethods" ? <th>Payment Type</th> : null}
                <th>Description / Details</th>
                <th style={{ width: "100px" }}>Status</th>
                <th style={{ width: "120px", textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredList.length ? (
                filteredList.map((row, idx) => (
                  <tr key={row.id || idx}>
                    <td>{idx + 1}</td>
                    {activeTab === "units" || activeTab === "locations" ? (
                      <td><strong>{row.code || row.id}</strong></td>
                    ) : null}
                    <td>
                      <strong>{row.name || row.code}</strong>
                    </td>
                    {activeTab === "suppliers" ? (
                      <>
                        <td>{row.contact || "-"}</td>
                        <td>{row.email || row.site || "-"}</td>
                      </>
                    ) : null}
                    {activeTab === "brands" ? <td>{row.origin || "-"}</td> : null}
                    {activeTab === "locations" ? (
                      <>
                        <td>{row.shelf || "-"}</td>
                        <td>{row.bin || "-"}</td>
                      </>
                    ) : null}
                    {activeTab === "paymentMethods" ? <td>{row.type || "General"}</td> : null}
                    <td>{row.desc || row.notes || "No remarks"}</td>
                    <td>
                      <span className={`inv-badge ${row.status === "Active" ? "badge-ok" : "badge-draft"}`}>
                        {row.status || "Active"}
                      </span>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <div className="table-quick-actions" style={{ justifyContent: "flex-end" }}>
                        <button
                          type="button"
                          className="quick-act-btn btn-details"
                          onClick={() => handleOpenEdit(row)}
                          title="Edit record"
                        >
                          <ErpIcon name="edit" /> Edit
                        </button>
                        <button
                          type="button"
                          className="quick-act-btn btn-stock-out"
                          onClick={() => handleDelete(row.id)}
                          title="Delete record"
                        >
                          <ErpIcon name="trash" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="8" style={{ textAlign: "center", padding: "30px", color: "var(--muted)" }}>
                    No master data records found matching your query. Click <strong>+ Add New Record</strong> to create one.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. Reusable CRUD Modal Dialog */}
      {isModalOpen && (
        <div className="modal-overlay z-modal-top" onClick={() => setIsModalOpen(false)}>
          <div className="modal-box category-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="category-dialog-header">
              <div className="category-dialog-title-group">
                <span className="category-dialog-kicker">Master Data Entry</span>
                <h2 className="category-dialog-title">
                  {modalMode === "add" ? `+ Add ${tabsConfig.find((t) => t.id === activeTab)?.label}` : (<><ErpIcon name="edit" /> Edit Record</>)}
                </h2>
              </div>
              <button
                type="button"
                className="close-drawer-btn"
                onClick={() => setIsModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveModal} className="category-dialog-form">
              {activeTab === "units" || activeTab === "locations" ? (
                <div className="form-group">
                  <label>Code *</label>
                  <input
                    type="text"
                    value={formFields.code || ""}
                    onChange={(e) => setFormFields({ ...formFields, code: e.target.value })}
                    placeholder="e.g. PCS / LOC-A1"
                    required
                    autoFocus
                  />
                </div>
              ) : null}

              <div className="form-group">
                <label>Name / Title *</label>
                <input
                  type="text"
                  value={formFields.name || ""}
                  onChange={(e) => setFormFields({ ...formFields, name: e.target.value })}
                  placeholder="e.g. Sensors & Actuators / Robocraze"
                  required
                  autoFocus={activeTab !== "units" && activeTab !== "locations"}
                />
              </div>

              {activeTab === "suppliers" && (
                <>
                  <div className="form-group">
                    <label>Contact Phone</label>
                    <input
                      type="text"
                      value={formFields.contact || ""}
                      onChange={(e) => setFormFields({ ...formFields, contact: e.target.value })}
                      placeholder="e.g. +91 9876543210"
                    />
                  </div>
                  <div className="form-group">
                    <label>Email / Website</label>
                    <input
                      type="text"
                      value={formFields.email || formFields.site || ""}
                      onChange={(e) => setFormFields({ ...formFields, email: e.target.value, site: e.target.value })}
                      placeholder="e.g. sales@vendor.com"
                    />
                  </div>
                </>
              )}

              {activeTab === "brands" && (
                <div className="form-group">
                  <label>Country of Origin</label>
                  <input
                    type="text"
                    value={formFields.origin || ""}
                    onChange={(e) => setFormFields({ ...formFields, origin: e.target.value })}
                    placeholder="e.g. Italy / USA"
                  />
                </div>
              )}

              {activeTab === "locations" && (
                <div className="form-group-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div className="form-group">
                    <label>Shelf</label>
                    <input
                      type="text"
                      value={formFields.shelf || ""}
                      onChange={(e) => setFormFields({ ...formFields, shelf: e.target.value })}
                      placeholder="e.g. Shelf A1"
                    />
                  </div>
                  <div className="form-group">
                    <label>Bin Code</label>
                    <input
                      type="text"
                      value={formFields.bin || ""}
                      onChange={(e) => setFormFields({ ...formFields, bin: e.target.value })}
                      placeholder="e.g. Bin 04"
                    />
                  </div>
                </div>
              )}

              {activeTab === "paymentMethods" && (
                <div className="form-group">
                  <label>Payment Channel Type</label>
                  <input
                    type="text"
                    value={formFields.type || ""}
                    onChange={(e) => setFormFields({ ...formFields, type: e.target.value })}
                    placeholder="e.g. Digital UPI / Bank Account / Cash"
                  />
                </div>
              )}

              <div className="form-group">
                <label>Description / Notes</label>
                <textarea
                  rows={2}
                  value={formFields.desc || formFields.notes || ""}
                  onChange={(e) => setFormFields({ ...formFields, desc: e.target.value, notes: e.target.value })}
                  placeholder="Optional details or internal notes..."
                />
              </div>

              <div className="form-group">
                <label>Status *</label>
                <select
                  value={formFields.status || "Active"}
                  onChange={(e) => setFormFields({ ...formFields, status: e.target.value })}
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>

              <div className="modal-footer-right">
                <button
                  type="button"
                  className="cancel-row-btn"
                  onClick={() => setIsModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="save-row-btn">
                  Save Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
