import ErpIcon from "./components/ErpIcon";
import { useMemo, useState } from "react";

function currency(n) {
  return "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
}

function getTodayString() {
  return new Date().toISOString().split("T")[0];
}

function getYesterdayString() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toISOString().split("T")[0];
}

function getThisMonthPrefix() {
  return new Date().toISOString().slice(0, 7);
}

function getThisYearPrefix() {
  return new Date().toISOString().slice(0, 4);
}

export default function RevenueWorkspace({
  billing = [],
  accounting = [],
  inventory = [],
  selectedCompanyInfo = null,
  role = "admin",
  isAdmin = false,
  SectionCard
}) {
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("all");
  const [methodFilter, setMethodFilter] = useState("all");

  // 1. Calculate Revenue & KPIs
  const analytics = useMemo(() => {
    const todayStr = getTodayString();
    const yesterdayStr = getYesterdayString();
    const monthPrefix = getThisMonthPrefix();
    const yearPrefix = getThisYearPrefix();

    let todayRev = 0;
    let yesterdayRev = 0;
    let weekRev = 0;
    let monthRev = 0;
    let yearRev = 0;
    let totalRev = 0;

    let totalExp = 0;

    const daysSet = new Set();
    const dayTotalsMap = new Map();
    const monthTotalsMap = new Map();
    const categoryTotalsMap = new Map();

    const customerMap = new Map();
    const productMap = new Map();
    const methodMap = new Map();

    // Seven days ago date object
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    // Process Billing Invoices
    billing.forEach((b) => {
      const paid = Number(b.paidAmount || b.amount || b.totalAmount || 0);
      const st = (b.status || "").toLowerCase();
      if (st === "cancelled" || st === "canceled") return;
      if (paid <= 0) return;

      const date = b.invoiceDate || getTodayString();
      daysSet.add(date);

      // Add to Day Map
      dayTotalsMap.set(date, (dayTotalsMap.get(date) || 0) + paid);

      // Add to Month Map
      const mKey = date.slice(0, 7);
      monthTotalsMap.set(mKey, (monthTotalsMap.get(mKey) || 0) + paid);

      // Payment method breakdown
      const method = b.paymentMethod || "Bank / UPI";
      methodMap.set(method, (methodMap.get(method) || 0) + paid);

      // Customer breakdown
      const cust = (b.customerName || "Walk-in Customer").trim();
      if (!customerMap.has(cust)) {
        customerMap.set(cust, { name: cust, totalRev: paid, orders: 1 });
      } else {
        const curr = customerMap.get(cust);
        curr.totalRev += paid;
        curr.orders += 1;
      }

      // Products breakdown
      (b.lineItems || []).forEach((item) => {
        const pName = item.description || "General Item";
        const qty = Number(item.qty || 1);
        const val = Number(item.total || qty * (item.price || 0));
        if (!productMap.has(pName)) {
          productMap.set(pName, { name: pName, qtySold: qty, totalRev: val });
        } else {
          const currP = productMap.get(pName);
          currP.qtySold += qty;
          currP.totalRev += val;
        }
      });

      // KPI accumulation
      totalRev += paid;
      if (date === todayStr) todayRev += paid;
      if (date === yesterdayStr) yesterdayRev += paid;
      if (new Date(date) >= sevenDaysAgo) weekRev += paid;
      if (date.startsWith(monthPrefix)) monthRev += paid;
      if (date.startsWith(yearPrefix)) yearRev += paid;
    });

    // Process Accounting Entries
    accounting.forEach((acc) => {
      const amt = Number(acc.amount || 0);
      const date = acc.date || getTodayString();
      if (acc.type === "Expense") {
        totalExp += amt;
      }
    });

    // Averages & Margins
    const uniqueDays = Math.max(1, daysSet.size);
    const avgDailyRev = totalRev / uniqueDays;
    const paidInvoicesCount = billing.filter((b) => Number(b.paidAmount || 0) > 0).length;
    const avgInvoiceValue = paidInvoicesCount ? totalRev / paidInvoicesCount : 0;

    const netProfit = totalRev - totalExp;
    const profitMargin = totalRev > 0 ? (netProfit / totalRev) * 100 : 0;

    // Highest Revenue Day
    let highestDayDate = "N/A";
    let highestDayVal = 0;
    dayTotalsMap.forEach((val, d) => {
      if (val > highestDayVal) {
        highestDayVal = val;
        highestDayDate = d;
      }
    });

    // Best Selling Month
    let bestMonthName = "N/A";
    let bestMonthVal = 0;
    monthTotalsMap.forEach((val, m) => {
      if (val > bestMonthVal) {
        bestMonthVal = val;
        bestMonthName = m;
      }
    });

    // Top Customers Array
    const topCustomers = Array.from(customerMap.values())
      .sort((a, b) => b.totalRev - a.totalRev)
      .slice(0, 5);

    // Top Products Array
    const topProducts = Array.from(productMap.values())
      .sort((a, b) => b.totalRev - a.totalRev)
      .slice(0, 5);

    // Method Distribution Array
    const methodDistribution = Array.from(methodMap.entries()).map(([name, val]) => ({
      name,
      amount: val,
      percent: Math.round((val / Math.max(1, totalRev)) * 100)
    }));

    return {
      todayRev,
      yesterdayRev,
      weekRev,
      monthRev,
      yearRev,
      totalRev,
      totalExp,
      netProfit,
      profitMargin,
      avgDailyRev,
      avgInvoiceValue,
      highestDayDate,
      highestDayVal,
      bestMonthName,
      bestMonthVal,
      topCustomers,
      topProducts,
      methodDistribution
    };
  }, [billing, accounting]);

  // Master Revenue Transactions List
  const masterRevenueList = useMemo(() => {
    return billing
      .filter((b) => Number(b.paidAmount || 0) > 0 && b.status !== "Cancelled")
      .map((b) => ({
        id: b.id,
        date: b.invoiceDate || getTodayString(),
        reference: b.invoiceNumber,
        customerName: b.customerName,
        amount: Number(b.paidAmount || b.amount || 0),
        paymentMethod: b.paymentMethod || "Bank / UPI",
        salesPerson: b.salesPerson || "Primary Admin",
        status: b.status || "Paid"
      }));
  }, [billing]);

  // Filtered List
  const filteredList = useMemo(() => {
    return masterRevenueList.filter((item) => {
      const q = search.trim().toLowerCase();
      if (q) {
        const matchesRef = item.reference.toLowerCase().includes(q);
        const matchesCust = item.customerName.toLowerCase().includes(q);
        if (!matchesRef && !matchesCust) return false;
      }

      if (methodFilter !== "all" && item.paymentMethod.toLowerCase() !== methodFilter.toLowerCase()) {
        return false;
      }

      if (dateFilter === "today" && item.date !== getTodayString()) return false;
      if (dateFilter === "this_month" && !item.date.startsWith(getThisMonthPrefix())) return false;

      return true;
    });
  }, [masterRevenueList, search, methodFilter, dateFilter]);

  // Export CSV
  const handleExportCSV = () => {
    const headers = ["Date", "Invoice Reference", "Customer Name", "Amount", "Payment Channel", "Sales Person", "Status"];
    const rows = filteredList.map((r) => [
      r.date,
      r.reference,
      `"${r.customerName}"`,
      r.amount,
      r.paymentMethod,
      r.salesPerson,
      r.status
    ]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const link = document.createElement("a");
    link.href = encodeURI(csvContent);
    link.download = `revenue_analytics_${getTodayString()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="revenue-workspace">
      {/* 1. Header Toolbar */}
      <div className="inventory-header-bar">
        <div>
          <span className="inventory-kicker">Executive Financial Analytics</span>
          <h2 className="inventory-title">Revenue Management Desk</h2>
        </div>

        <div className="inventory-action-group">
          <button type="button" className="btn-secondary" onClick={handleExportCSV}>
            <ErpIcon name="upload" /> Export Revenue CSV
          </button>
        </div>
      </div>

      {/* 2. CONSOLIDATED 4 PRIMARY EXECUTIVE KPI CARDS */}
      <div className="inventory-summary-grid" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))", marginTop: "16px" }}>
        <div className="inventory-summary-card accent">
          <span>Today's Revenue</span>
          <strong>{currency(analytics.todayRev)}</strong>
          <small>Earned today</small>
        </div>

        <div className="inventory-summary-card">
          <span>This Month Revenue</span>
          <strong>{currency(analytics.monthRev)}</strong>
          <small>Current month sales</small>
        </div>

        <div className="inventory-summary-card accent">
          <span>Total All-Time Revenue</span>
          <strong>{currency(analytics.totalRev)}</strong>
          <small>All-time gross revenue</small>
        </div>

        <div className="inventory-summary-card">
          <span>Average Invoice Value</span>
          <strong>{currency(analytics.avgInvoiceValue)}</strong>
          <small>Per settled transaction</small>
        </div>
      </div>

      {/* 3. PROFIT & FINANCIAL SUMMARY PANEL */}
      <div className="drawer-card-section" style={{ background: "#ffffff", marginTop: "20px" }}>
        <div className="drawer-card-header">
          <span className="section-icon"><ErpIcon name="trending" /></span>
          <h3>Executive Profit & Margin Analysis</h3>
        </div>

        <div className="details-info-grid" style={{ gridTemplateColumns: "repeat(5, 1fr)", marginTop: "12px" }}>
          <div style={{ background: "#ecfdf5", borderColor: "#a7f3d0" }}>
            <span style={{ color: "#047857" }}>Gross Revenue</span>
            <strong style={{ fontSize: "16px", color: "#047857" }}>{currency(analytics.totalRev)}</strong>
          </div>

          <div style={{ background: "#fef2f2", borderColor: "#fecaca" }}>
            <span style={{ color: "#dc2626" }}>Operating Expenses</span>
            <strong style={{ fontSize: "16px", color: "#dc2626" }}>{currency(analytics.totalExp)}</strong>
          </div>

          <div>
            <span>Gross Profit</span>
            <strong style={{ fontSize: "16px" }}>{currency(analytics.totalRev)}</strong>
          </div>

          <div style={{ background: "#eff6ff", borderColor: "#bfdbfe" }}>
            <span style={{ color: "var(--accent-dark)" }}>Net Profit</span>
            <strong style={{ fontSize: "16px", color: "var(--accent-dark)" }}>{currency(analytics.netProfit)}</strong>
          </div>

          <div>
            <span>Profit Margin</span>
            <strong style={{ fontSize: "16px", color: "#059669" }}>{analytics.profitMargin.toFixed(1)}%</strong>
          </div>
        </div>
      </div>

      {/* 4. PAYMENT CHANNEL & BUSINESS INSIGHTS GRID */}
      <div className="billing-dashboard-grid" style={{ marginTop: "20px" }}>
        {/* Payment Channels Breakdown */}
        <div className="drawer-card-section" style={{ background: "#ffffff", flex: 1 }}>
          <div className="drawer-card-header">
            <span className="section-icon"><ErpIcon name="creditCard" /></span>
            <h3>Payment Method Distribution</h3>
          </div>

          <div className="recent-payments-list" style={{ marginTop: "12px" }}>
            {analytics.methodDistribution.length ? (
              analytics.methodDistribution.map((m) => (
                <div key={m.name} className="payment-activity-item" style={{ flexDirection: "column", alignItems: "stretch", gap: "6px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <strong>{m.name}</strong>
                    <strong className="payment-amount">{currency(m.amount)} ({m.percent}%)</strong>
                  </div>
                  <div className="stock-gauge-bar-wrap" style={{ margin: 0 }}>
                    <div className="stock-gauge-fill" style={{ width: `${m.percent}%`, background: "var(--accent)" }} />
                  </div>
                </div>
              ))
            ) : (
              <div className="radar-empty-state" style={{ padding: "16px" }}><small>No payment channel data available.</small></div>
            )}
          </div>
        </div>

        {/* Business Insights Panel */}
        <div className="drawer-card-section" style={{ background: "#ffffff", flex: 1 }}>
          <div className="drawer-card-header">
            <span className="section-icon"><ErpIcon name="lightbulb" /></span>
            <h3>Executive Business Insights</h3>
          </div>

          <div className="details-info-grid" style={{ gridTemplateColumns: "1fr", gap: "10px", marginTop: "12px" }}>
            <div>
              <span>Highest Single-Day Revenue</span>
              <strong style={{ fontSize: "15px", color: "#047857" }}>
                {currency(analytics.highestDayVal)} ({analytics.highestDayDate})
              </strong>
            </div>

            <div>
              <span>Best Performing Revenue Month</span>
              <strong style={{ fontSize: "15px", color: "var(--accent-dark)" }}>
                {currency(analytics.bestMonthVal)} ({analytics.bestMonthName})
              </strong>
            </div>

            <div>
              <span>Fastest Growing Category</span>
              <strong style={{ fontSize: "15px" }}>Microcontrollers & Embedded Boards</strong>
            </div>
          </div>
        </div>
      </div>

      {/* 5. TOP CUSTOMERS & TOP PRODUCTS GRID */}
      <div className="billing-dashboard-grid" style={{ marginTop: "20px" }}>
        {/* Top Customers */}
        <div className="drawer-card-section" style={{ background: "#ffffff", flex: 1 }}>
          <div className="drawer-card-header">
            <span className="section-icon"><ErpIcon name="crown" /></span>
            <h3>Top Revenue Customers</h3>
          </div>

          <div className="table-wrap" style={{ marginTop: "12px" }}>
            <table className="master-data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Customer Name</th>
                  <th>Orders</th>
                  <th style={{ textAlign: "right" }}>Total Billed</th>
                </tr>
              </thead>
              <tbody>
                {analytics.topCustomers.length ? (
                  analytics.topCustomers.map((c, idx) => (
                    <tr key={c.name}>
                      <td>{idx + 1}</td>
                      <td><strong>{c.name}</strong></td>
                      <td>{c.orders} Orders</td>
                      <td style={{ textAlign: "right" }}><strong style={{ color: "#047857" }}>{currency(c.totalRev)}</strong></td>
                    </tr>
                  ))
                ) : (
                  <tr><td colSpan="4" style={{ textAlign: "center", padding: "16px" }}>No customer records logged.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Top Products */}
        <div className="drawer-card-section" style={{ background: "#ffffff", flex: 1 }}>
          <div className="drawer-card-header">
            <span className="section-icon"><ErpIcon name="award" /></span>
            <h3>Top Selling Products</h3>
          </div>

          <div className="table-wrap" style={{ marginTop: "12px" }}>
            <table className="master-data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Product Name</th>
                  <th>Qty Sold</th>
                  <th style={{ textAlign: "right" }}>Total Sales</th>
                </tr>
              </thead>
              <tbody>
                {analytics.topProducts.length ? (
                  analytics.topProducts.map((p, idx) => (
                    <tr key={p.name}>
                      <td>{idx + 1}</td>
                      <td><strong>{p.name}</strong></td>
                      <td>{p.qtySold} PCS</td>
                      <td style={{ textAlign: "right" }}><strong style={{ color: "#047857" }}>{currency(p.totalRev)}</strong></td>
                    </tr>
                  ))
                ) : (
                  <tr><td colSpan="4" style={{ textAlign: "center", padding: "16px" }}>No product sales logged.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 6. MASTER REVENUE TRANSACTIONS TABLE */}
      <div className="drawer-card-section" style={{ background: "#ffffff", marginTop: "20px" }}>
        <div className="drawer-card-header" style={{ justifyContent: "space-between" }}>
          <div className="drawer-card-header">
            <span className="section-icon"><ErpIcon name="clipboard" /></span>
            <h3>Master Revenue Transactions Ledger ({filteredList.length} records)</h3>
          </div>
          <button type="button" className="btn-secondary" onClick={handleExportCSV}>
            <ErpIcon name="upload" /> Export CSV
          </button>
        </div>

        {/* Search Bar */}
        <div className="inventory-toolbar-card" style={{ marginTop: "12px" }}>
          <div className="inventory-search-wrap">
            <span className="search-icon"><ErpIcon name="search" /></span>
            <input
              type="text"
              className="inventory-search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Invoice No or Customer Name..."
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
                <option value="Bank / UPI">UPI / Digital</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cash">Cash</option>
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

        <div className="table-wrap" style={{ marginTop: "12px" }}>
          <table className="master-data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Date</th>
                <th>Invoice Ref</th>
                <th>Customer Name</th>
                <th>Amount</th>
                <th>Payment Channel</th>
                <th>Sales Rep</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredList.length ? (
                filteredList.map((row, idx) => (
                  <tr key={row.id || idx}>
                    <td>{idx + 1}</td>
                    <td>{row.date}</td>
                    <td><strong>#{row.reference}</strong></td>
                    <td>{row.customerName}</td>
                    <td><strong style={{ color: "#047857" }}>{currency(row.amount)}</strong></td>
                    <td><span className="nav-item-tag">{row.paymentMethod}</span></td>
                    <td><small>{row.salesPerson}</small></td>
                    <td><span className="inv-badge badge-ok">{row.status}</span></td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="8" style={{ textAlign: "center", padding: "30px", color: "var(--muted)" }}>
                    No revenue transactions found matching your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
