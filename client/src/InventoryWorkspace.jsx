import ErpIcon from "./components/ErpIcon";
import { useEffect, useMemo, useRef, useState } from "react";
import { API_URL, authFetch } from "./authFetch.js";

function currency(n) {
  return "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
}

function formatDate(isoString) {
  if (!isoString) return "";
  try {
    const d = new Date(isoString);
    return d.toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return isoString;
  }
}

export function SearchableSelect({
  name,
  value,
  onChange,
  options = [],
  placeholder = "Search or select...",
  required = false,
  onAddNew,
  addNewLabel = "➕ Add New Option",
  emptyStateLabel = "No options found",
  emptyStateButtonLabel = "➕ Create First Option"
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const containerRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredOptions = useMemo(() => {
    if (!searchQuery.trim()) return options;
    const q = searchQuery.toLowerCase();
    return options.filter((opt) => String(opt).toLowerCase().includes(q));
  }, [options, searchQuery]);

  const handleSelect = (val) => {
    onChange(val);
    setSearchQuery("");
    setIsOpen(false);
  };

  return (
    <div className="searchable-select-container" ref={containerRef}>
      <input type="hidden" name={name} value={value || ""} required={required} />
      <div
        className={`searchable-select-trigger ${isOpen ? "open" : ""}`}
        onClick={() => setIsOpen(!isOpen)}
      >
        <input
          type="text"
          className="searchable-select-input"
          value={isOpen ? searchQuery : (value || "")}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          onFocus={() => {
            setIsOpen(true);
            setSearchQuery("");
          }}
          placeholder={placeholder}
          required={required && !value}
        />
        <span className="select-dropdown-arrow">▼</span>
      </div>

      {isOpen && (
        <div className="searchable-select-dropdown">
          <div className="searchable-select-options">
            {filteredOptions.length > 0 ? (
              filteredOptions.map((opt) => (
                <div
                  key={opt}
                  className={`searchable-select-option ${value === opt ? "selected" : ""}`}
                  onClick={() => handleSelect(opt)}
                >
                  <span>{opt}</span>
                  {value === opt ? <span className="check-mark">✓</span> : null}
                </div>
              ))
            ) : (
              <div className="searchable-select-empty">
                <span>{emptyStateLabel}</span>
                {onAddNew ? (
                  <button
                    type="button"
                    className="btn-add-new-category inline"
                    onClick={() => {
                      setIsOpen(false);
                      onAddNew();
                    }}
                  >
                    {emptyStateButtonLabel}
                  </button>
                ) : null}
              </div>
            )}
          </div>

          {onAddNew && filteredOptions.length > 0 ? (
            <div className="searchable-select-footer">
              <button
                type="button"
                className="btn-add-new-category"
                onClick={() => {
                  setIsOpen(false);
                  onAddNew();
                }}
              >
                {addNewLabel}
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

export default function InventoryWorkspace({
  inventory = [],
  selectedCompany = "all",
  showCompanyColumn = false,
  role = "admin",
  isAdmin = false,
  handleAction,
  withSelectedCompany,
  DataTable,
  SectionCard
}) {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [quickRadarOnly, setQuickRadarOnly] = useState(false);
  const [activeTab, setActiveTab] = useState("ledger"); // 'ledger' | 'history'

  // Component Details Drawer State
  const [selectedDetailsItem, setSelectedDetailsItem] = useState(null);

  // Quick Stock In / Stock Out Modal State
  const [stockActionTarget, setStockActionTarget] = useState(null); // { item, mode: 'in' | 'out' }
  const [stockActionQty, setStockActionQty] = useState(1);
  const [stockActionNote, setStockActionNote] = useState("");

  // Server-backed Stock Movement History Logs
  const scopedCompanyId = selectedCompany && selectedCompany !== "all" ? Number(selectedCompany) : null;
  const [stockLogs, setStockLogs] = useState([]);

  useEffect(() => {
    let active = true;
    const loadMovements = async () => {
      try {
        const query = scopedCompanyId ? `?companyId=${scopedCompanyId}` : "";
        const res = await authFetch(`${API_URL}/stock-movements${query}`);
        if (res.ok && active) {
          const rows = await res.json();
          setStockLogs(
            rows.map((m) => ({
              id: m.id,
              timestamp: m.createdAt,
              partId: m.inventoryItemId,
              partName: m.itemName,
              changeType: m.movementType,
              qtyChange: m.quantityDelta,
              newQty: m.newQty,
              note: m.reason
            }))
          );
        }
      } catch {
        // Keep empty on transient network error
      }
    };
    loadMovements();
    return () => {
      active = false;
    };
  }, [scopedCompanyId]);

  const logMovement = (partId, partName, changeType, qtyChange, newQty, note = "") => {
    const entry = {
      id: Date.now() + Math.random(),
      timestamp: new Date().toISOString(),
      partId,
      partName,
      changeType, // 'in' | 'out' | 'created'
      qtyChange,
      newQty,
      note
    };
    setStockLogs((prev) => [entry, ...prev].slice(0, 200));

    authFetch(`${API_URL}/stock-movements`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyId: scopedCompanyId || 1,
        inventoryItemId: String(partId || ""),
        itemName: partName,
        movementType: changeType,
        quantityDelta: Number(qtyChange || 0),
        newQty: Number(newQty || 0),
        referenceType: "inventory",
        reason: note
      })
    }).catch(() => {});
  };

  // SearchableSelect State
  const [selectedCategory, setSelectedCategory] = useState("");
  const [customCategories, setCustomCategories] = useState([]);
  const [isNewCategoryModalOpen, setIsNewCategoryModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");

  const [selectedSupplier, setSelectedSupplier] = useState("");
  const [customSuppliers, setCustomSuppliers] = useState([]);

  // Extract unique categories
  const categories = useMemo(() => {
    const set = new Set(customCategories);
    inventory.forEach((item) => {
      if (item.category) set.add(item.category.trim());
    });
    return Array.from(set).sort();
  }, [inventory, customCategories]);

  // Extract unique suppliers
  const suppliers = useMemo(() => {
    const set = new Set(customSuppliers);
    inventory.forEach((item) => {
      if (item.supplier) set.add(item.supplier.trim());
    });
    return Array.from(set).sort();
  }, [inventory, customSuppliers]);

  // Duplicate Category check
  const isDuplicateCategory = useMemo(() => {
    if (!newCategoryName.trim()) return false;
    const target = newCategoryName.trim().toLowerCase();
    return categories.some((c) => String(c).toLowerCase() === target);
  }, [newCategoryName, categories]);

  // Handle New Category Creation
  const handleCreateCategory = (e) => {
    e.preventDefault();
    if (!newCategoryName.trim() || isDuplicateCategory) return;
    const formatted = newCategoryName.trim();
    setCustomCategories((prev) => [...prev, formatted]);
    setSelectedCategory(formatted);
    setNewCategoryName("");
    setIsNewCategoryModalOpen(false);
  };

  // Execute Quick Stock In / Stock Out
  const handleConfirmStockAction = async (e) => {
    e.preventDefault();
    if (!stockActionTarget || !stockActionTarget.item) return;
    const { item, mode } = stockActionTarget;
    const delta = Math.max(1, Number(stockActionQty) || 1);
    const currentQty = Number(item.stockQty) || 0;
    const newQty = mode === "in" ? currentQty + delta : Math.max(0, currentQty - delta);

    const updatedData = { ...item, stockQty: newQty };
    await handleAction("PUT", `/inventory/${item.id}`, updatedData);

    logMovement(
      item.id,
      item.partName,
      mode,
      mode === "in" ? delta : -delta,
      newQty,
      stockActionNote.trim() || (mode === "in" ? "Quick Stock In" : "Quick Stock Out")
    );

    // Refresh details drawer if open
    if (selectedDetailsItem && selectedDetailsItem.id === item.id) {
      setSelectedDetailsItem(updatedData);
    }

    setStockActionTarget(null);
    setStockActionQty(1);
    setStockActionNote("");
  };

  // Compute Summary Metrics
  const metrics = useMemo(() => {
    const totalItems = inventory.length;
    const totalStockQty = inventory.reduce((sum, item) => sum + (Number(item.stockQty) || 0), 0);
    const totalValuation = inventory.reduce(
      (sum, item) => sum + (Number(item.stockQty) || 0) * (Number(item.unitCost) || 0),
      0
    );
    const lowStockCount = inventory.filter(
      (item) => Number(item.stockQty) <= Number(item.lowStockThreshold || 0)
    ).length;
    const outOfStockCount = inventory.filter((item) => Number(item.stockQty) === 0).length;
    const totalCategories = categories.length;
    const totalSuppliers = suppliers.length;

    return {
      totalItems,
      totalStockQty,
      totalValuation,
      lowStockCount,
      outOfStockCount,
      totalCategories,
      totalSuppliers
    };
  }, [inventory, categories, suppliers]);

  // Low stock items list for the radar
  const lowStockItems = useMemo(() => {
    return inventory.filter((item) => Number(item.stockQty) <= Number(item.lowStockThreshold || 0));
  }, [inventory]);

  // Filtered inventory rows
  const filteredInventory = useMemo(() => {
    return inventory.filter((item) => {
      const q = search.trim().toLowerCase();
      if (q) {
        const matchesName = String(item.partName || "").toLowerCase().includes(q);
        const matchesCategory = String(item.category || "").toLowerCase().includes(q);
        const matchesValue = String(item.partValue || "").toLowerCase().includes(q);
        const matchesSupplier = String(item.supplier || "").toLowerCase().includes(q);
        if (!matchesName && !matchesCategory && !matchesValue && !matchesSupplier) return false;
      }

      if (categoryFilter !== "all" && item.category !== categoryFilter) {
        return false;
      }

      const qty = Number(item.stockQty) || 0;
      const limit = Number(item.lowStockThreshold) || 0;

      if (quickRadarOnly) {
        if (qty > limit) return false;
      }

      if (statusFilter === "in-stock" && qty <= limit) return false;
      if (statusFilter === "low-stock" && (qty > limit || qty === 0)) return false;
      if (statusFilter === "out-of-stock" && qty > 0) return false;

      return true;
    });
  }, [inventory, search, categoryFilter, statusFilter, quickRadarOnly]);

  // Master Table Columns with Quick Actions
  const columns = [
    ...(showCompanyColumn ? [{ key: "companyName", label: "Company", editable: false }] : []),
    {
      key: "partName",
      label: "Component Name",
      render: (row) => (
        <button
          type="button"
          className="component-name-link"
          onClick={() => setSelectedDetailsItem(row)}
          title="Click to view full component details & movement timeline"
        >
          <strong>{row.partName}</strong>
        </button>
      )
    },
    { key: "category", label: "Category" },
    { key: "partValue", label: "Model / Spec" },
    { key: "stockQty", label: "Stock Qty", type: "number" },
    { key: "lowStockThreshold", label: "Min Alert", type: "number" },
    {
      key: "statusBadge",
      label: "Stock Status",
      editable: false,
      render: (row) => {
        const qty = Number(row.stockQty) || 0;
        const limit = Number(row.lowStockThreshold) || 0;
        if (qty === 0) {
          return <span className="inv-badge badge-out">Out of Stock</span>;
        }
        if (qty <= limit) {
          return <span className="inv-badge badge-low">Low Stock</span>;
        }
        return <span className="inv-badge badge-ok">In Stock</span>;
      }
    },
    {
      key: "unitCost",
      label: "Unit Cost",
      type: "number",
      render: (row) => currency(row.unitCost)
    },
    {
      key: "lineValuation",
      label: "Total Value",
      editable: false,
      render: (row) => currency((Number(row.stockQty) || 0) * (Number(row.unitCost) || 0))
    },
    {
      key: "quickStockActions",
      label: "Stock Actions",
      editable: false,
      render: (row) => (
        <div className="table-quick-actions">
          <button
            type="button"
            className="quick-act-btn btn-stock-in"
            onClick={() => {
              setStockActionTarget({ item: row, mode: "in" });
              setStockActionQty(1);
            }}
            title="Stock In (+)"
          >
            ➕ In
          </button>
          <button
            type="button"
            className="quick-act-btn btn-stock-out"
            onClick={() => {
              setStockActionTarget({ item: row, mode: "out" });
              setStockActionQty(1);
            }}
            title="Stock Out (-)"
          >
            ➖ Out
          </button>
          <button
            type="button"
            className="quick-act-btn btn-details"
            onClick={() => setSelectedDetailsItem(row)}
            title="View Component Details & History"
          >
            <ErpIcon name="eye" /> Details
          </button>
        </div>
      )
    }
  ];

  return (
    <div className="inventory-workspace">
      {/* 1. Header & Quick Action Buttons */}
      <div className="inventory-header-bar">
        <div>
          <span className="inventory-kicker">Stock & Warehouse Control</span>
          <h2 className="inventory-title">Inventory Management System</h2>
        </div>
        <div className="inventory-action-group">
          {role !== "technician" ? (
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setSelectedCategory("");
                setSelectedSupplier("");
                setIsAddModalOpen(true);
              }}
            >
              + Add Component
            </button>
          ) : null}

          <div className="tab-pill-group">
            <button
              type="button"
              className={`tab-pill-btn ${activeTab === "ledger" ? "active" : ""}`}
              onClick={() => setActiveTab("ledger")}
            >
              <ErpIcon name="clipboard" /> Master Ledger
            </button>
            <button
              type="button"
              className={`tab-pill-btn ${activeTab === "history" ? "active" : ""}`}
              onClick={() => setActiveTab("history")}
            >
              <ErpIcon name="history" /> Stock History ({stockLogs.length})
            </button>
          </div>

          <button
            type="button"
            className={`btn-secondary ${quickRadarOnly ? "active" : ""}`}
            onClick={() => {
              setQuickRadarOnly(!quickRadarOnly);
              setActiveTab("ledger");
            }}
          >
            <ErpIcon name="alert" /> Low Stock Radar ({metrics.lowStockCount})
          </button>
          {(search || categoryFilter !== "all" || statusFilter !== "all" || quickRadarOnly) ? (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setSearch("");
                setCategoryFilter("all");
                setStatusFilter("all");
                setQuickRadarOnly(false);
              }}
            >
              Reset Filters
            </button>
          ) : null}
        </div>
      </div>

      {/* 2. 6-Card Summary Dashboard */}
      <div className="inventory-summary-grid">
        <div className="inventory-summary-card">
          <span>Total Components</span>
          <strong>{metrics.totalItems}</strong>
          <small>{metrics.totalCategories} Categories</small>
        </div>

        <div className="inventory-summary-card accent">
          <span>Inventory Value</span>
          <strong>{currency(metrics.totalValuation)}</strong>
          <small>{metrics.totalStockQty.toLocaleString()} units in stock</small>
        </div>

        <div className={`inventory-summary-card ${metrics.lowStockCount > 0 ? "warning" : ""}`}>
          <span>Low Stock</span>
          <strong>{metrics.lowStockCount}</strong>
          <small>Reorder threshold alert</small>
        </div>

        <div className={`inventory-summary-card ${metrics.outOfStockCount > 0 ? "danger" : ""}`}>
          <span>Out of Stock</span>
          <strong>{metrics.outOfStockCount}</strong>
          <small>Zero stock level</small>
        </div>

        <div className="inventory-summary-card">
          <span>Categories</span>
          <strong>{metrics.totalCategories}</strong>
          <small>Component types</small>
        </div>

        <div className="inventory-summary-card">
          <span>Suppliers</span>
          <strong>{metrics.totalSuppliers}</strong>
          <small>Active vendors</small>
        </div>
      </div>

      {activeTab === "ledger" ? (
        <>
          {/* 3. Toolbar: Search & Filters */}
          <div className="inventory-toolbar-card">
            <div className="inventory-search-wrap">
              <span className="search-icon"><ErpIcon name="search" /></span>
              <input
                type="text"
                className="inventory-search-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search component by part name, category, model spec or supplier..."
              />
              {search ? (
                <button type="button" className="clear-search-btn" onClick={() => setSearch("")}>✕</button>
              ) : null}
            </div>

            <div className="inventory-filter-group">
              <div className="filter-select-wrap">
                <label>Category</label>
                <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                  <option value="all">All Categories ({categories.length})</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="filter-select-wrap">
                <label>Stock Status</label>
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="all">All Statuses</option>
                  <option value="in-stock">In Stock</option>
                  <option value="low-stock">Low Stock Limit</option>
                  <option value="out-of-stock">Out of Stock (0)</option>
                </select>
              </div>
            </div>
          </div>

          {/* 4. Side-by-Side Radar & Breakdown Panels */}
          <div className="inventory-radar-grid">
            {/* Low Stock Radar Panel */}
            <div className="inventory-radar-panel">
              <div className="panel-title-bar">
                <div>
                  <span className="radar-kicker">Reorder Watchlist</span>
                  <h3>Low Stock Alert Radar</h3>
                </div>
                <span className="radar-count-badge">{lowStockItems.length} Items</span>
              </div>

              <div className="radar-item-list">
                {lowStockItems.length ? (
                  lowStockItems.slice(0, 5).map((item) => {
                    const qty = Number(item.stockQty) || 0;
                    const limit = Number(item.lowStockThreshold) || 0;
                    return (
                      <div key={item.id} className="radar-item-row">
                        <div className="radar-item-info">
                          <strong>{item.partName}</strong>
                          <span>{item.category} • {item.partValue || "N/A"}</span>
                        </div>
                        <div className="radar-item-metrics">
                          <span className={`stock-status-pill ${qty === 0 ? "out" : "low"}`}>
                            {qty === 0 ? "Out of Stock" : `Qty: ${qty} / Min: ${limit}`}
                          </span>
                          <button
                            type="button"
                            className="quick-act-btn btn-stock-in inline"
                            onClick={() => setStockActionTarget({ item, mode: "in" })}
                            title="Quick Stock In"
                          >
                            + Stock In
                          </button>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="radar-empty-state">
                    <span><ErpIcon name="checkCircle" /></span>
                    <p>All stock levels are optimal. No low stock alerts.</p>
                  </div>
                )}
              </div>
            </div>

            {/* Quick Category Summary */}
            <div className="inventory-radar-panel">
              <div className="panel-title-bar">
                <div>
                  <span className="radar-kicker">Stock Distribution</span>
                  <h3>Categories Valuation Overview</h3>
                </div>
                <span className="radar-count-badge">{categories.length} Types</span>
              </div>

              <div className="category-breakdown-list">
                {categories.length ? (
                  categories.slice(0, 5).map((cat) => {
                    const itemsInCat = inventory.filter((i) => i.category === cat);
                    const totalQtyInCat = itemsInCat.reduce((sum, i) => sum + (Number(i.stockQty) || 0), 0);
                    const totalValInCat = itemsInCat.reduce((sum, i) => sum + (Number(i.stockQty) || 0) * (Number(i.unitCost) || 0), 0);
                    return (
                      <div key={cat} className="category-row">
                        <div className="category-info">
                          <strong>{cat}</strong>
                          <span>{itemsInCat.length} components • {totalQtyInCat} units</span>
                        </div>
                        <strong className="category-val">{currency(totalValInCat)}</strong>
                      </div>
                    );
                  })
                ) : (
                  <div className="radar-empty-state">
                    <p>No category data available.</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 5. Master Component Table */}
          <SectionCard
            title={`Component Master Ledger (${filteredInventory.length} items)`}
            kicker="Warehouse Master Catalog"
          >
            <DataTable
              columns={columns}
              rows={filteredInventory}
              canEdit={role !== "technician"}
              canDelete={isAdmin}
              onEdit={(data) => handleAction("PUT", `/inventory/${data.id}`, data)}
              onDelete={(id) => handleAction("DELETE", `/inventory/${id}`)}
              highlightTerm={search}
            />
          </SectionCard>
        </>
      ) : (
        /* Stock History Movement Timeline View */
        <SectionCard
          title={`Stock Movement History (${stockLogs.length} logs)`}
          kicker="Inventory Audit & Movement Timeline"
        >
          {stockLogs.length ? (
            <div className="stock-timeline-list">
              {stockLogs.map((log) => (
                <div key={log.id} className="stock-timeline-item">
                  <div className={`timeline-badge-icon ${log.changeType}`}>
                    {log.changeType === "in" ? "➕" : log.changeType === "out" ? "➖" : <ErpIcon name="edit" />}
                  </div>
                  <div className="timeline-content">
                    <div className="timeline-top-row">
                      <strong>{log.partName}</strong>
                      <span className={`timeline-type-pill ${log.changeType}`}>
                        {log.changeType === "in" ? `+${log.qtyChange} Stock In` : log.changeType === "out" ? `${log.qtyChange} Stock Out` : "Created"}
                      </span>
                    </div>
                    <p className="timeline-meta-text">
                      New Balance: <strong>{log.newQty} units</strong> • {formatDate(log.timestamp)}
                    </p>
                    {log.note ? <p className="timeline-note">"{log.note}"</p> : null}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="radar-empty-state">
              <span><ErpIcon name="history" /></span>
              <p>No stock movement history recorded yet. Perform a <strong>Stock In</strong> or <strong>Stock Out</strong> action to log movement timeline entries.</p>
            </div>
          )}
        </SectionCard>
      )}

      {/* 6. Add Component Slide-Over Drawer */}
      {isAddModalOpen && (
        <div className="drawer-backdrop" onClick={() => setIsAddModalOpen(false)}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <div>
                <span className="drawer-kicker">Inventory Registration</span>
                <h2 className="drawer-title">+ Add New Component</h2>
              </div>
              <button
                type="button"
                className="close-drawer-btn"
                onClick={() => setIsAddModalOpen(false)}
                title="Close drawer"
              >
                ✕
              </button>
            </div>

            <form
              className="drawer-form-body"
              onSubmit={(event) => {
                event.preventDefault();
                const data = Object.fromEntries(new FormData(event.target));
                if (selectedCategory) data.category = selectedCategory;
                if (selectedSupplier) data.supplier = selectedSupplier;
                handleAction("POST", "/inventory", withSelectedCompany(data));
                logMovement(
                  Date.now(),
                  data.partName || "New Component",
                  "created",
                  Number(data.stockQty) || 1,
                  Number(data.stockQty) || 1,
                  "Initial Stock Registration"
                );
                setIsAddModalOpen(false);
              }}
            >
              <div className="drawer-scroll-content">
                {/* <ErpIcon name="package" /> Basic Information */}
                <div className="drawer-card-section">
                  <div className="drawer-card-header">
                    <span className="section-icon"><ErpIcon name="package" /></span>
                    <h3>Basic Information</h3>
                  </div>
                  <div className="form-group-grid">
                    <div className="form-group">
                      <label>Component Name *</label>
                      <input name="partName" placeholder="e.g. Arduino Uno R3" required />
                    </div>

                    <div className="form-group">
                      <label>Category *</label>
                      <SearchableSelect
                        name="category"
                        value={selectedCategory}
                        onChange={(val) => setSelectedCategory(val)}
                        options={categories}
                        placeholder="Search or select category..."
                        required
                        onAddNew={() => setIsNewCategoryModalOpen(true)}
                        addNewLabel="➕ Add New Category"
                        emptyStateLabel="No categories found"
                        emptyStateButtonLabel="➕ Create First Category"
                      />
                    </div>

                    <div className="form-group full-width">
                      <label>Model / Specification</label>
                      <input name="partValue" placeholder="e.g. ATmega328P 16MHz DIP-28, 5V Logic" />
                    </div>
                  </div>
                </div>

                {/* <ErpIcon name="chart" /> Inventory & <ErpIcon name="wallet" /> Pricing (Side-by-side cards) */}
                <div className="drawer-two-card-row">
                  {/* <ErpIcon name="chart" /> Inventory */}
                  <div className="drawer-card-section">
                    <div className="drawer-card-header">
                      <span className="section-icon"><ErpIcon name="chart" /></span>
                      <h3>Inventory</h3>
                    </div>
                    <div className="form-group-grid single-col">
                      <div className="form-group">
                        <label>Initial Stock *</label>
                        <input name="stockQty" type="number" placeholder="0" defaultValue="1" required min="0" />
                      </div>

                      <div className="form-group">
                        <label>Low Stock Alert *</label>
                        <input name="lowStockThreshold" type="number" placeholder="5" defaultValue="5" required min="0" />
                      </div>
                    </div>
                  </div>

                  {/* <ErpIcon name="wallet" /> Pricing */}
                  <div className="drawer-card-section">
                    <div className="drawer-card-header">
                      <span className="section-icon"><ErpIcon name="wallet" /></span>
                      <h3>Pricing</h3>
                    </div>
                    <div className="form-group-grid single-col">
                      <div className="form-group">
                        <label>Purchase Cost (₹) *</label>
                        <input name="unitCost" type="number" placeholder="0.00" required min="0" step="any" />
                      </div>
                    </div>
                  </div>
                </div>

                {/* <ErpIcon name="building" /> Supplier */}
                <div className="drawer-card-section">
                  <div className="drawer-card-header">
                    <span className="section-icon"><ErpIcon name="building" /></span>
                    <h3>Supplier (Optional)</h3>
                  </div>
                  <div className="form-group-grid">
                    <div className="form-group">
                      <label>Supplier Name</label>
                      <SearchableSelect
                        name="supplier"
                        value={selectedSupplier}
                        onChange={(val) => setSelectedSupplier(val)}
                        options={suppliers}
                        placeholder="Search or select supplier..."
                        onAddNew={() => {
                          const val = prompt("Enter supplier name:");
                          if (val && val.trim()) {
                            const formatted = val.trim();
                            setCustomSuppliers((prev) => [...prev, formatted]);
                            setSelectedSupplier(formatted);
                          }
                        }}
                        addNewLabel="➕ Add New Supplier"
                        emptyStateLabel="No suppliers found"
                        emptyStateButtonLabel="➕ Add First Supplier"
                      />
                    </div>

                    <div className="form-group">
                      <label>Package / Footprint</label>
                      <input name="package" placeholder="e.g. DIP-28 / SMD 0805" />
                    </div>
                  </div>
                </div>

                {/* <ErpIcon name="edit" /> Notes */}
                <div className="drawer-card-section">
                  <div className="drawer-card-header">
                    <span className="section-icon"><ErpIcon name="edit" /></span>
                    <h3>Notes (Optional)</h3>
                  </div>
                  <div className="form-group full-width">
                    <textarea
                      name="notes"
                      rows={2}
                      placeholder="Enter bin location (e.g. Shelf B2), datasheet link, or internal remarks..."
                      style={{ resize: "vertical" }}
                    />
                  </div>
                </div>
              </div>

              {/* Sticky Action Footer */}
              <div className="drawer-sticky-footer">
                <button
                  type="button"
                  className="cancel-row-btn"
                  onClick={() => setIsAddModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="save-row-btn">
                  Save Component
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 7. Component Details Slide-Over Drawer */}
      {selectedDetailsItem && (
        <div className="drawer-backdrop" onClick={() => setSelectedDetailsItem(null)}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <div>
                <span className="drawer-kicker">Component Master File</span>
                <h2 className="drawer-title">{selectedDetailsItem.partName}</h2>
              </div>
              <button
                type="button"
                className="close-drawer-btn"
                onClick={() => setSelectedDetailsItem(null)}
                title="Close drawer"
              >
                ✕
              </button>
            </div>

            <div className="drawer-scroll-content">
              {/* Status & Stock Gauge Banner */}
              <div className="details-stock-card">
                <div className="details-stock-top">
                  <div>
                    <span className="radar-kicker">Current Warehouse Stock</span>
                    <strong className="details-stock-qty">{selectedDetailsItem.stockQty} Units</strong>
                  </div>
                  <span className={`inv-badge ${Number(selectedDetailsItem.stockQty) === 0 ? "badge-out" : Number(selectedDetailsItem.stockQty) <= Number(selectedDetailsItem.lowStockThreshold || 0) ? "badge-low" : "badge-ok"}`}>
                    {Number(selectedDetailsItem.stockQty) === 0 ? "Out of Stock" : Number(selectedDetailsItem.stockQty) <= Number(selectedDetailsItem.lowStockThreshold || 0) ? "Low Stock Alert" : "Optimal Stock"}
                  </span>
                </div>

                <div className="stock-gauge-bar-wrap">
                  <div
                    className="stock-gauge-fill"
                    style={{
                      width: `${Math.min(100, (Number(selectedDetailsItem.stockQty) / Math.max(1, (Number(selectedDetailsItem.lowStockThreshold) || 5) * 3)) * 100)}%`
                    }}
                  />
                </div>
                <div className="stock-gauge-labels">
                  <span>0 Units</span>
                  <span>Min Alert: {selectedDetailsItem.lowStockThreshold || 0}</span>
                </div>
              </div>

              {/* Quick Stock Action Buttons inside Details Drawer */}
              <div className="details-quick-actions">
                <button
                  type="button"
                  className="btn-primary flex-1"
                  onClick={() => setStockActionTarget({ item: selectedDetailsItem, mode: "in" })}
                >
                  ➕ Quick Stock In
                </button>
                <button
                  type="button"
                  className="btn-secondary flex-1"
                  onClick={() => setStockActionTarget({ item: selectedDetailsItem, mode: "out" })}
                >
                  ➖ Quick Stock Out
                </button>
              </div>

              {/* Specifications Card */}
              <div className="drawer-card-section">
                <div className="drawer-card-header">
                  <span className="section-icon"><ErpIcon name="package" /></span>
                  <h3>Component Specifications</h3>
                </div>
                <div className="details-info-grid">
                  <div><span>Category</span><strong>{selectedDetailsItem.category || "Uncategorized"}</strong></div>
                  <div><span>Model / Spec</span><strong>{selectedDetailsItem.partValue || "N/A"}</strong></div>
                  <div><span>Package / Footprint</span><strong>{selectedDetailsItem.package || "Standard"}</strong></div>
                  <div><span>Company</span><strong>{selectedDetailsItem.companyName || "Default"}</strong></div>
                </div>
              </div>

              {/* Pricing & Asset Valuation Card */}
              <div className="drawer-card-section">
                <div className="drawer-card-header">
                  <span className="section-icon"><ErpIcon name="wallet" /></span>
                  <h3>Pricing & Asset Valuation</h3>
                </div>
                <div className="details-info-grid">
                  <div><span>Unit Cost</span><strong>{currency(selectedDetailsItem.unitCost)}</strong></div>
                  <div><span>Total Asset Value</span><strong>{currency((Number(selectedDetailsItem.stockQty) || 0) * (Number(selectedDetailsItem.unitCost) || 0))}</strong></div>
                </div>
              </div>

              {/* Supplier Card */}
              <div className="drawer-card-section">
                <div className="drawer-card-header">
                  <span className="section-icon"><ErpIcon name="building" /></span>
                  <h3>Supplier Details</h3>
                </div>
                <div className="details-info-grid">
                  <div><span>Supplier</span><strong>{selectedDetailsItem.supplier || "Not specified"}</strong></div>
                </div>
              </div>

              {/* Notes Card */}
              {selectedDetailsItem.notes ? (
                <div className="drawer-card-section">
                  <div className="drawer-card-header">
                    <span className="section-icon"><ErpIcon name="edit" /></span>
                    <h3>Internal Remarks & Storage Notes</h3>
                  </div>
                  <p className="details-notes-text">{selectedDetailsItem.notes}</p>
                </div>
              ) : null}

              {/* Component Movement History */}
              <div className="drawer-card-section">
                <div className="drawer-card-header">
                  <span className="section-icon"><ErpIcon name="history" /></span>
                  <h3>Item Movement History</h3>
                </div>

                {stockLogs.filter((l) => Number(l.partId) === Number(selectedDetailsItem.id) || l.partName === selectedDetailsItem.partName).length ? (
                  <div className="stock-timeline-list compact">
                    {stockLogs
                      .filter((l) => Number(l.partId) === Number(selectedDetailsItem.id) || l.partName === selectedDetailsItem.partName)
                      .map((log) => (
                        <div key={log.id} className="stock-timeline-item">
                          <div className={`timeline-badge-icon ${log.changeType}`}>
                            {log.changeType === "in" ? "➕" : log.changeType === "out" ? "➖" : <ErpIcon name="edit" />}
                          </div>
                          <div className="timeline-content">
                            <div className="timeline-top-row">
                              <span className={`timeline-type-pill ${log.changeType}`}>
                                {log.changeType === "in" ? `+${log.qtyChange} Stock In` : log.changeType === "out" ? `${log.qtyChange} Stock Out` : "Created"}
                              </span>
                              <small>{formatDate(log.timestamp)}</small>
                            </div>
                            <p className="timeline-meta-text">New Stock: <strong>{log.newQty} units</strong></p>
                            {log.note ? <p className="timeline-note">"{log.note}"</p> : null}
                          </div>
                        </div>
                      ))}
                  </div>
                ) : (
                  <p className="muted-copy">No stock movement entries recorded for this component yet.</p>
                )}
              </div>
            </div>

            <div className="drawer-sticky-footer">
              <button
                type="button"
                className="cancel-row-btn"
                onClick={() => setSelectedDetailsItem(null)}
              >
                Close File
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. Quick Stock In / Stock Out Modal Dialog */}
      {stockActionTarget && (
        <div className="modal-overlay z-modal-top" onClick={() => setStockActionTarget(null)}>
          <div className="modal-box small-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <span className="kicker">Stock Adjustment</span>
                <h2>{stockActionTarget.mode === "in" ? "➕ Quick Stock In" : "➖ Quick Stock Out"}</h2>
              </div>
              <button
                type="button"
                className="close-modal-btn"
                onClick={() => setStockActionTarget(null)}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleConfirmStockAction} className="small-category-form">
              <div className="stock-action-header-info">
                <strong>{stockActionTarget.item.partName}</strong>
                <span>Current Stock: <strong>{stockActionTarget.item.stockQty} units</strong></span>
              </div>

              <div className="form-group">
                <label>
                  {stockActionTarget.mode === "in" ? "Quantity to Add (+)" : "Quantity to Remove (-)"} *
                </label>
                <input
                  type="number"
                  min="1"
                  value={stockActionQty}
                  onChange={(e) => setStockActionQty(e.target.value)}
                  placeholder="1"
                  required
                  autoFocus
                />
              </div>

              <div className="form-group">
                <label>Reference / Note (Optional)</label>
                <input
                  type="text"
                  value={stockActionNote}
                  onChange={(e) => setStockActionNote(e.target.value)}
                  placeholder={stockActionTarget.mode === "in" ? "e.g. Received shipment PO-104" : "e.g. Used for 3D printer maintenance"}
                />
              </div>

              <div className="modal-footer-right">
                <button
                  type="button"
                  className="cancel-row-btn"
                  onClick={() => setStockActionTarget(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="save-row-btn">
                  Confirm {stockActionTarget.mode === "in" ? "Stock In" : "Stock Out"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 9. New Category Creation Dialog */}
      {isNewCategoryModalOpen && (
        <div className="modal-overlay z-modal-top" onClick={() => setIsNewCategoryModalOpen(false)}>
          <div className="modal-box category-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="category-dialog-header">
              <div className="category-dialog-title-group">
                <span className="category-dialog-kicker">Inventory Management</span>
                <h2 className="category-dialog-title"><ErpIcon name="folder" /> New Category</h2>
                <p className="category-dialog-sub">Create a category for organizing inventory components.</p>
              </div>
              <button
                type="button"
                className="close-drawer-btn"
                onClick={() => setIsNewCategoryModalOpen(false)}
                title="Close dialog"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateCategory} className="category-dialog-form">
              <div className="form-group">
                <label>Category Name *</label>
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="e.g. Sensors & Actuators"
                  required
                  autoFocus
                  className={isDuplicateCategory ? "input-error" : ""}
                />
                {isDuplicateCategory ? (
                  <p className="field-warning-text"><ErpIcon name="alert" /> This category already exists.</p>
                ) : null}
              </div>

              {/* Existing Categories Preview Chips */}
              {categories.length > 0 ? (
                <div className="existing-categories-section">
                  <span className="existing-cat-label">Existing Categories ({categories.length})</span>
                  <div className="existing-cat-chips">
                    {categories.slice(0, 6).map((cat) => (
                      <span
                        key={cat}
                        className="cat-chip"
                        onClick={() => {
                          setSelectedCategory(cat);
                          setIsNewCategoryModalOpen(false);
                        }}
                        title="Select existing category"
                      >
                        {cat}
                      </span>
                    ))}
                    {categories.length > 6 ? (
                      <span className="cat-chip-more">+{categories.length - 6} more</span>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="modal-footer-right">
                <button
                  type="button"
                  className="cancel-row-btn"
                  onClick={() => setIsNewCategoryModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="save-row-btn"
                  disabled={isDuplicateCategory || !newCategoryName.trim()}
                >
                  + Save Category
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
