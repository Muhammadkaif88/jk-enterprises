import ErpIcon from "./components/ErpIcon";
import { useMemo } from "react";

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

export default function ExecutiveDashboardWorkspace({
  billing = [],
  inventory = [],
  finance = [],
  accounting = [],
  companies = [],
  selectedCompany = "all",
  selectedCompanyInfo = null,
  role = "admin",
  isAdmin = false,
  setActiveSection,
  SectionCard
}) {
  const isAllCompanies = selectedCompany === "all";
  const todayStr = getTodayString();
  const yesterdayStr = getYesterdayString();
  const monthPrefix = new Date().toISOString().slice(0, 7);
  const yearPrefix = new Date().toISOString().slice(0, 4);

  const allFinanceEntries = useMemo(() => {
    return [...finance, ...accounting];
  }, [finance, accounting]);

  // 1. Single Company Operational Metrics
  const singleMetrics = useMemo(() => {
    let todayRev = 0;
    let yesterdayRev = 0;
    let weekRev = 0;
    let monthRev = 0;
    let yearRev = 0;
    let totalRev = 0;

    let todayExp = 0;
    let totalExp = 0;

    let cashBal = 0;
    let bankBal = 0;
    let upiBal = 0;
    let cardBal = 0;
    let walletBal = 0;
    let creditBal = 0;

    let pendingColl = 0;
    let outstandingReceiv = 0;

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const customerMap = new Map();
    const productMap = new Map();

    let invoicesTodayCount = 0;
    let paidCount = 0;
    let pendingCount = 0;
    let cancelledCount = 0;

    billing.forEach((b) => {
      const st = (b.status || "").toLowerCase();
      const date = b.invoiceDate || todayStr;
      const amount = Number(b.amount || b.totalAmount || 0);
      const paid = Number(b.paidAmount || 0);
      const due = Math.max(0, amount - paid);

      if (date === todayStr) invoicesTodayCount += 1;

      if (st === "cancelled" || st === "canceled") {
        cancelledCount += 1;
        return;
      }

      if (st === "paid") paidCount += 1;
      else pendingCount += 1;

      if (due > 0) pendingColl += due;
      if (paid <= 0) return;

      totalRev += paid;
      if (date === todayStr) todayRev += paid;
      if (date === yesterdayStr) yesterdayRev += paid;
      if (new Date(date) >= sevenDaysAgo) weekRev += paid;
      if (date.startsWith(monthPrefix)) monthRev += paid;
      if (date.startsWith(yearPrefix)) yearRev += paid;

      const method = (b.paymentMethod || "Bank Transfer").toLowerCase();
      if (method.includes("cash")) cashBal += paid;
      else if (method.includes("upi")) upiBal += paid;
      else if (method.includes("bank")) bankBal += paid;
      else if (method.includes("card")) cardBal += paid;
      else if (method.includes("wallet")) walletBal += paid;
      else creditBal += paid;

      const cust = (b.customerName || "Walk-in Customer").trim();
      if (!customerMap.has(cust)) {
        customerMap.set(cust, { name: cust, totalRev: paid, due, lastDate: date });
      } else {
        const curr = customerMap.get(cust);
        curr.totalRev += paid;
        curr.due += due;
        if (date > curr.lastDate) curr.lastDate = date;
      }

      (b.lineItems || []).forEach((item) => {
        const pName = item.description || "Component Product";
        const qty = Number(item.qty || 1);
        const val = Number(item.total || qty * (item.price || 0));
        if (!productMap.has(pName)) {
          productMap.set(pName, { name: pName, qtySold: qty, totalRev: val, invId: item.inventoryId });
        } else {
          const currP = productMap.get(pName);
          currP.qtySold += qty;
          currP.totalRev += val;
        }
      });
    });

    customerMap.forEach((c) => {
      outstandingReceiv += c.due;
    });

    allFinanceEntries.forEach((entry) => {
      const amt = Number(entry.amount || 0);
      const date = entry.date || todayStr;
      const type = (entry.type || "").toLowerCase();

      if (type === "expense" || type === "debit") {
        totalExp += amt;
        if (date === todayStr) todayExp += amt;
      }
    });

    const todayProfit = todayRev - todayExp;
    const netProfit = totalRev - totalExp;
    const profitMargin = totalRev > 0 ? (netProfit / totalRev) * 100 : 0;
    const avgInvoiceValue = paidCount ? totalRev / paidCount : 0;

    let totalProducts = inventory.length;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let totalInvValue = 0;

    inventory.forEach((i) => {
      const q = Number(i.quantity || i.initialQty || 0);
      const price = Number(i.unitPrice || i.costPrice || i.sellingPrice || 100);
      totalInvValue += q * price;
      const minS = Number(i.minStock || 5);
      if (q <= 0) outOfStockCount += 1;
      else if (q <= minS) lowStockCount += 1;
    });

    const topCustomers = Array.from(customerMap.values())
      .sort((a, b) => b.totalRev - a.totalRev)
      .slice(0, 5);

    const topProducts = Array.from(productMap.values())
      .sort((a, b) => b.totalRev - a.totalRev)
      .slice(0, 5)
      .map((p) => {
        const invMatch = inventory.find((i) => Number(i.id) === Number(p.invId) || i.name === p.name);
        return {
          ...p,
          currentStock: Number(invMatch?.initialQty || invMatch?.quantity || 0)
        };
      });

    return {
      todayRev,
      yesterdayRev,
      weekRev,
      monthRev,
      yearRev,
      totalRev,
      todayExp,
      totalExp,
      todayProfit,
      netProfit,
      profitMargin,
      avgInvoiceValue,
      cashBal,
      bankBal,
      upiBal,
      cardBal,
      walletBal,
      creditBal,
      pendingColl,
      outstandingReceiv,
      totalProducts,
      lowStockCount,
      outOfStockCount,
      totalInvValue,
      invoicesTodayCount,
      paidCount,
      pendingCount,
      cancelledCount,
      topCustomers,
      topProducts
    };
  }, [billing, inventory, allFinanceEntries]);

  // 2. All-Companies Group Executive Analytics
  const groupMetrics = useMemo(() => {
    let combinedRev = 0;
    let combinedExp = 0;
    let combinedCash = 0;
    let combinedPending = 0;
    let combinedInvVal = 0;
    let totalInvoicesCount = 0;

    billing.forEach((b) => {
      const paid = Number(b.paidAmount || 0);
      const amount = Number(b.amount || b.totalAmount || 0);
      const due = Math.max(0, amount - paid);
      const st = (b.status || "").toLowerCase();

      if (st !== "cancelled") {
        combinedRev += paid;
        combinedPending += due;
        totalInvoicesCount += 1;
        const method = (b.paymentMethod || "").toLowerCase();
        if (method.includes("cash")) combinedCash += paid;
      }
    });

    allFinanceEntries.forEach((entry) => {
      const amt = Number(entry.amount || 0);
      const type = (entry.type || "").toLowerCase();
      if (type === "expense" || type === "debit") combinedExp += amt;
    });

    inventory.forEach((i) => {
      const q = Number(i.quantity || i.initialQty || 0);
      const price = Number(i.unitPrice || i.costPrice || 100);
      combinedInvVal += q * price;
    });

    const combinedProfit = combinedRev - combinedExp;

    const companyCards = companies.map((c) => {
      let compRev = 0;
      let compExp = 0;
      let compInvoices = 0;
      let compDue = 0;

      billing.forEach((b) => {
        if (Number(b.companyId) === Number(c.id) || b.companyName === c.name) {
          const paid = Number(b.paidAmount || 0);
          const amt = Number(b.amount || b.totalAmount || 0);
          const st = (b.status || "").toLowerCase();
          if (st !== "cancelled") {
            compRev += paid;
            compInvoices += 1;
            compDue += Math.max(0, amt - paid);
          }
        }
      });

      allFinanceEntries.forEach((entry) => {
        if (Number(entry.companyId) === Number(c.id) || entry.companyName === c.name) {
          const amt = Number(entry.amount || 0);
          const type = (entry.type || "").toLowerCase();
          if (type === "expense" || type === "debit") compExp += amt;
        }
      });

      const compProfit = compRev - compExp;
      const statusBadge = compProfit > 0 ? "Profitable" : compRev > 0 ? "High Growth" : "Active";

      return {
        id: c.id,
        name: c.name,
        revenue: compRev,
        expenses: compExp,
        profit: compProfit,
        invoices: compInvoices,
        outstanding: compDue,
        status: statusBadge
      };
    }).sort((a, b) => b.revenue - a.revenue);

    return {
      totalCompaniesCount: companies.length,
      combinedRev,
      combinedExp,
      combinedProfit,
      combinedCash,
      combinedPending,
      combinedInvVal,
      totalInvoicesCount,
      companyCards
    };
  }, [billing, inventory, allFinanceEntries, companies]);

  // Recent Activity Stream
  const recentActivities = useMemo(() => {
    const stream = [];
    billing.slice(0, 4).forEach((b) => {
      stream.push({
        id: `ACT-INV-${b.id}`,
        icon: "file",
        title: `Invoice #${b.invoiceNumber} (${b.companyName || selectedCompanyInfo?.name || "ERP"})`,
        sub: `Customer: ${b.customerName} | ${currency(b.amount || b.paidAmount)}`,
        date: b.invoiceDate || todayStr,
        badge: b.status || "Paid"
      });
    });

    allFinanceEntries.slice(0, 3).forEach((f) => {
      stream.push({
        id: `ACT-FIN-${f.id}`,
        icon: f.type === "Expense" ? "wallet" : "creditCard",
        title: `${f.type || "Finance"} Logged: ${f.description || f.category}`,
        sub: `Amount: ${currency(f.amount)} via ${f.paymentMethod || "Bank"}`,
        date: f.date || todayStr,
        badge: f.type || "Income"
      });
    });

    return stream.slice(0, 6);
  }, [billing, allFinanceEntries, selectedCompanyInfo]);

  // System Notifications
  const systemAlerts = useMemo(() => {
    const alerts = [];
    if (singleMetrics.outOfStockCount > 0) {
      alerts.push({
        id: "ALT-OUT-STOCK",
        type: "danger",
        title: "Critical Out of Stock Alert",
        desc: `${singleMetrics.outOfStockCount} inventory component(s) are completely out of stock.`
      });
    }

    if (singleMetrics.lowStockCount > 0) {
      alerts.push({
        id: "ALT-LOW-STOCK",
        type: "warning",
        title: "Low Stock Reorder Warning",
        desc: `${singleMetrics.lowStockCount} item(s) dropped below reorder threshold.`
      });
    }

    if (singleMetrics.pendingColl > 0) {
      alerts.push({
        id: "ALT-PENDING-PMT",
        type: "info",
        title: "Pending Collections Reminder",
        desc: `You have ${currency(singleMetrics.pendingColl)} across ${singleMetrics.pendingCount} unpaid invoice(s).`
      });
    }

    alerts.push({
      id: "ALT-SYS-BACKUP",
      type: "success",
      title: "Automated Data Protection Active",
      desc: "All multi-company databases and ledger stores are safely encrypted."
    });

    return alerts;
  }, [singleMetrics]);

  return (
    <div className="executive-dashboard-workspace">
      {/* HEADER TOOLBAR */}
      <div className="inventory-header-bar">
        <div>
          <span className="inventory-kicker">
            {isAllCompanies
              ? "All Companies Group Overview • Enterprise Control Center"
              : `${selectedCompanyInfo ? selectedCompanyInfo.name : "Primary Company"} • Operational Control`}
          </span>
          <h2 className="inventory-title">
            {isAllCompanies ? "Group Executive Business Intelligence" : "Executive Dashboard"}
          </h2>
        </div>

        {/* LIGHTWEIGHT QUICK ACTIONS */}
        <div className="inventory-action-group">
          {isAllCompanies ? (
            <>
              <button type="button" className="btn-primary" onClick={() => setActiveSection && setActiveSection("settings")}>
                <ErpIcon name="building" /> Manage Companies
              </button>
              <button type="button" className="btn-secondary" onClick={() => setActiveSection && setActiveSection("revenue")}>
                <ErpIcon name="trending" /> Revenue Reports
              </button>
              <button type="button" className="btn-secondary" onClick={() => setActiveSection && setActiveSection("revenue")}>
                <ErpIcon name="files" /> Executive Reports
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn-primary" onClick={() => setActiveSection && setActiveSection("billing")}>
                + Create Invoice
              </button>
              <button type="button" className="btn-secondary" onClick={() => setActiveSection && setActiveSection("billing")}>
                <ErpIcon name="creditCard" /> Record Payment
              </button>
              <button type="button" className="btn-secondary" onClick={() => setActiveSection && setActiveSection("finance")}>
                + Add Expense
              </button>
              <button type="button" className="btn-secondary" onClick={() => setActiveSection && setActiveSection("inventory")}>
                + Add Component
              </button>
            </>
          )}
        </div>
      </div>

      {/* MODE 2: ALL COMPANIES EXECUTIVE DASHBOARD */}
      {isAllCompanies ? (
        <>
          {/* COMBINED HERO KPI GRID */}
          <div className="inventory-summary-grid" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))", marginTop: "16px" }}>
            <div className="inventory-summary-card accent">
              <span>Combined Total Revenue</span>
              <strong>{currency(groupMetrics.combinedRev)}</strong>
              <small>Across {groupMetrics.totalCompaniesCount} active companies</small>
            </div>

            <div className="inventory-summary-card">
              <span>Combined Operating Expenses</span>
              <strong>{currency(groupMetrics.combinedExp)}</strong>
              <small>Group operational outflow</small>
            </div>

            <div className="inventory-summary-card accent">
              <span>Combined Net Profit</span>
              <strong>{currency(groupMetrics.combinedProfit)}</strong>
              <small>Net group profit</small>
            </div>

            <div className="inventory-summary-card warning">
              <span>Combined Pending Collections</span>
              <strong>{currency(groupMetrics.combinedPending)}</strong>
              <small>Group receivables due</small>
            </div>
          </div>

          {/* COMPANY PERFORMANCE CARDS GRID */}
          <div className="drawer-card-section" style={{ background: "#ffffff", marginTop: "20px" }}>
            <div className="drawer-card-header">
              <span className="section-icon"><ErpIcon name="building" /></span>
              <h3>Company Performance Cards Grid ({groupMetrics.companyCards.length} Units)</h3>
            </div>

            <div className="inventory-summary-grid" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))", marginTop: "16px" }}>
              {groupMetrics.companyCards.map((comp) => (
                <div key={comp.id} className="inventory-summary-card" style={{ background: "#ffffff", borderColor: "var(--border)", padding: "16px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                    <h4 style={{ margin: 0, fontSize: "16px" }}>{comp.name}</h4>
                    <span className="inv-badge badge-ok">{comp.status}</span>
                  </div>

                  <div className="details-info-grid" style={{ gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                    <div>
                      <span>Revenue</span>
                      <strong style={{ color: "#047857" }}>{currency(comp.revenue)}</strong>
                    </div>
                    <div>
                      <span>Net Profit</span>
                      <strong style={{ color: "var(--accent-dark)" }}>{currency(comp.profit)}</strong>
                    </div>
                    <div>
                      <span>Invoices Issued</span>
                      <strong>{comp.invoices} Invoices</strong>
                    </div>
                    <div>
                      <span>Outstanding</span>
                      <strong style={{ color: comp.outstanding > 0 ? "#dc2626" : "var(--muted)" }}>{currency(comp.outstanding)}</strong>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      ) : (
        /* MODE 1: SINGLE COMPANY OPERATIONAL DASHBOARD (POLISHED 3-TIER HIERARCHY) */
        <>
          {/* PRIMARY TIER: 4 HERO KPI CARDS (ANSWERING: EARN TODAY, SPEND TODAY, PROFIT TODAY, PENDING) */}
          <div className="inventory-summary-grid" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))", marginTop: "16px" }}>
            <div className="inventory-summary-card accent">
              <span>Today's Revenue</span>
              <strong>{currency(singleMetrics.todayRev)}</strong>
              <small>Earned today</small>
            </div>

            <div className="inventory-summary-card">
              <span>Today's Expenses</span>
              <strong>{currency(singleMetrics.todayExp)}</strong>
              <small>Spent today</small>
            </div>

            <div className="inventory-summary-card accent">
              <span>Today's Net Profit</span>
              <strong>{currency(singleMetrics.todayProfit)}</strong>
              <small>Profit today</small>
            </div>

            <div className="inventory-summary-card warning">
              <span>Pending Collections</span>
              <strong>{currency(singleMetrics.pendingColl)}</strong>
              <small>{singleMetrics.pendingCount} unpaid invoice(s)</small>
            </div>
          </div>

          {/* SECONDARY TIER: REVENUE ANALYTICS & PROFIT SUMMARY */}
          <div className="billing-dashboard-grid" style={{ marginTop: "20px" }}>
            <div className="drawer-card-section" style={{ background: "#ffffff", flex: 1 }}>
              <div className="drawer-card-header">
                <span className="section-icon"><ErpIcon name="trending" /></span>
                <h3>Revenue Performance Trend</h3>
              </div>

              <div className="details-info-grid" style={{ gridTemplateColumns: "repeat(2, 1fr)", marginTop: "12px", gap: "12px" }}>
                <div>
                  <span>Revenue Today</span>
                  <strong style={{ fontSize: "16px", color: "var(--accent-dark)" }}>{currency(singleMetrics.todayRev)}</strong>
                </div>

                <div>
                  <span>Revenue This Week</span>
                  <strong style={{ fontSize: "16px" }}>{currency(singleMetrics.weekRev)}</strong>
                </div>

                <div>
                  <span>Revenue This Month</span>
                  <strong style={{ fontSize: "16px", color: "#047857" }}>{currency(singleMetrics.monthRev)}</strong>
                </div>

                <div>
                  <span>Revenue This Year</span>
                  <strong style={{ fontSize: "16px" }}>{currency(singleMetrics.yearRev)}</strong>
                </div>
              </div>
            </div>

            {/* SECONDARY TIER: RECENT BUSINESS ACTIVITY STREAM */}
            <div className="drawer-card-section" style={{ background: "#ffffff", flex: 1 }}>
              <div className="drawer-card-header">
                <span className="section-icon"><ErpIcon name="clock" /></span>
                <h3>Recent Activity Stream</h3>
              </div>

              <div className="recent-payments-list" style={{ marginTop: "12px" }}>
                {recentActivities.map((act) => (
                  <div key={act.id} className="payment-activity-item">
                    <span className="payment-activity-icon"><ErpIcon name={act.icon} size={15} /></span>
                    <div className="payment-activity-details">
                      <strong>{act.title}</strong>
                      <small>{act.sub} • {act.date}</small>
                    </div>
                    <span className="inv-badge badge-ok">{act.badge}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* TERTIARY TIER: TOP CUSTOMERS & TOP PRODUCTS WITH ACTIONABLE EMPTY STATES */}
          <div className="billing-dashboard-grid" style={{ marginTop: "20px" }}>
            <div className="drawer-card-section" style={{ background: "#ffffff", flex: 1 }}>
              <div className="drawer-card-header">
                <span className="section-icon"><ErpIcon name="crown" /></span>
                <h3>Top Customers</h3>
              </div>

              <div className="table-wrap" style={{ marginTop: "12px" }}>
                <table className="master-data-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Customer</th>
                      <th>Total Purchase</th>
                      <th>Outstanding</th>
                    </tr>
                  </thead>
                  <tbody>
                    {singleMetrics.topCustomers.length ? (
                      singleMetrics.topCustomers.map((c, idx) => (
                        <tr key={c.name}>
                          <td>{idx + 1}</td>
                          <td><strong>{c.name}</strong></td>
                          <td><strong style={{ color: "#047857" }}>{currency(c.totalRev)}</strong></td>
                          <td><strong style={{ color: c.due > 0 ? "#dc2626" : "var(--muted)" }}>{currency(c.due)}</strong></td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="4" style={{ textAlign: "center", padding: "20px" }}>
                          <p style={{ color: "var(--muted)", margin: "0 0 10px 0" }}>No customer records found.</p>
                          <button type="button" className="btn-secondary" onClick={() => setActiveSection && setActiveSection("billing")}>
                            + Create First Invoice
                          </button>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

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
                      <th>Product</th>
                      <th>Units Sold</th>
                      <th>Revenue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {singleMetrics.topProducts.length ? (
                      singleMetrics.topProducts.map((p, idx) => (
                        <tr key={p.name}>
                          <td>{idx + 1}</td>
                          <td><strong>{p.name}</strong></td>
                          <td>{p.qtySold} PCS</td>
                          <td><strong style={{ color: "#047857" }}>{currency(p.totalRev)}</strong></td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="4" style={{ textAlign: "center", padding: "20px" }}>
                          <p style={{ color: "var(--muted)", margin: "0 0 10px 0" }}>No product sales found.</p>
                          <button type="button" className="btn-secondary" onClick={() => setActiveSection && setActiveSection("inventory")}>
                            + Add First Component
                          </button>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
