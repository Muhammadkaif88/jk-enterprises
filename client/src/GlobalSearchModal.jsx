import ErpIcon from "./components/ErpIcon";
import { useEffect, useMemo, useState } from "react";

export default function GlobalSearchModal({
  isOpen,
  onClose,
  billing = [],
  inventory = [],
  companies = [],
  setActiveSection
}) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (isOpen) onClose();
        else setQuery("");
      }
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];

    const results = [];

    // 1. Navigation shortcuts
    const navItems = [
      { label: "Executive Dashboard", section: "overview", category: "Navigation" },
      { label: "Inventory Components", section: "inventory", category: "Navigation" },
      { label: "Billing & Invoicing", section: "billing", category: "Navigation" },
      { label: "Revenue Analytics", section: "revenue", category: "Navigation" },
      { label: "Accounting Console", section: "finance", category: "Navigation" },
      { label: "Settings & Configuration", section: "settings", category: "Navigation" }
    ];

    navItems.forEach((n) => {
      if (n.label.toLowerCase().includes(q)) {
        results.push({ ...n, id: `NAV-${n.section}` });
      }
    });

    // 2. Billing Invoices
    billing.forEach((inv) => {
      const matchInv = (inv.invoiceNumber || "").toLowerCase().includes(q);
      const matchCust = (inv.customerName || "").toLowerCase().includes(q);
      if (matchInv || matchCust) {
        results.push({
          id: `INV-${inv.id}`,
          label: `Invoice #${inv.invoiceNumber}`,
          sub: `${inv.customerName} • ₹${inv.paidAmount || inv.amount || 0}`,
          section: "billing",
          category: "Invoices"
        });
      }
    });

    // 3. Inventory Items
    inventory.forEach((item) => {
      const name = item.name || item.partName || "";
      const cat = item.category || "";
      if (name.toLowerCase().includes(q) || cat.toLowerCase().includes(q)) {
        results.push({
          id: `INV-ITEM-${item.id}`,
          label: name,
          sub: `Category: ${cat} • Stock: ${item.quantity || item.initialQty || 0} PCS`,
          section: "inventory",
          category: "Components"
        });
      }
    });

    return results.slice(0, 10);
  }, [query, billing, inventory]);

  if (!isOpen) return null;

  return (
    <div className="drawer-backdrop" onClick={onClose} style={{ zIndex: 9999 }}>
      <div
        className="drawer-panel"
        style={{
          maxWidth: "650px",
          width: "90%",
          margin: "80px auto auto auto",
          borderRadius: "16px",
          overflow: "hidden",
          maxHeight: "80vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)"
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="inventory-search-wrap" style={{ padding: "16px", background: "#faf8f5", borderBottom: "1px solid var(--border)" }}>
          <span className="search-icon" style={{ fontSize: "18px" }}><ErpIcon name="search" /></span>
          <input
            type="text"
            className="inventory-search-input"
            style={{ fontSize: "16px", padding: "10px 12px 10px 36px" }}
            placeholder="Type to search invoices, customers, components, settings..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
          <span className="kbd-shortcut-pill" style={{ marginLeft: "8px" }}>ESC to close</span>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "16px" }}>
          {searchResults.length ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {searchResults.map((res) => (
                <div
                  key={res.id}
                  className="payment-activity-item"
                  style={{ cursor: "pointer", borderRadius: "10px", padding: "12px 16px" }}
                  onClick={() => {
                    setActiveSection(res.section);
                    onClose();
                  }}
                >
                  <span className="payment-activity-icon">
                    {res.category === "Navigation" ? <ErpIcon name="pin" /> : res.category === "Invoices" ? <ErpIcon name="file" /> : <ErpIcon name="package" />}
                  </span>
                  <div className="payment-activity-details">
                    <strong>{res.label}</strong>
                    {res.sub ? <small>{res.sub}</small> : null}
                  </div>
                  <span className="nav-item-tag">{res.category}</span>
                </div>
              ))}
            </div>
          ) : query.trim() ? (
            <div className="radar-empty-state" style={{ padding: "30px", textAlign: "center" }}>
              <p>No results matching "{query}".</p>
            </div>
          ) : (
            <div className="radar-empty-state" style={{ padding: "30px", textAlign: "center" }}>
              <p style={{ color: "var(--muted)" }}>Quick search across ERP. Try searching for <strong>Arduino</strong>, <strong>INV-2026</strong>, or <strong>Settings</strong>.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
