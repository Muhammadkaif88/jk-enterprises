import ErpIcon from "./components/ErpIcon";
import { useEffect, useMemo, useRef, useState } from "react";
import RecycleBinSection from "./RecycleBinSection";
import InventoryWorkspace from "./InventoryWorkspace";
import BillingWorkspace from "./BillingWorkspace";
import SettingsWorkspace from "./SettingsWorkspace";
import RevenueWorkspace from "./RevenueWorkspace";
import ExecutiveDashboardWorkspace from "./ExecutiveDashboardWorkspace";
import GlobalSearchModal from "./GlobalSearchModal";
import NotificationCenterDrawer from "./NotificationCenterDrawer";
import {
  computeFinancialAndPaymentAlerts,
  computeTaskAlerts
} from "./notificationHelpers";
import MonthlyAttendanceSummary from "./MonthlyAttendanceSummary";
import RfidAttendanceWorkspace from "./RfidAttendanceWorkspace";
import CapitalLoansWorkspace from "./CapitalLoansWorkspace";
import { openInvoicePdf, resolveCompanyForBill } from "./invoicePdf";

const API_URL = import.meta.env.VITE_API_URL ||
  (typeof window !== "undefined" && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1"
    ? "/api"
    : "http://localhost:4000/api");
const sections = [
  { id: "overview", icon: "OV", label: "Overview" },
  { id: "inventory", icon: "IN", label: "Components" },
  { id: "revenue", icon: "RV", label: "Revenue" },
  { id: "finance", icon: "AC", label: "Accounting" },
  { id: "investments", icon: "IV", label: "Capital & Loans" },
  { id: "billing", icon: "BL", label: "Billing" },
  { id: "printOrders", icon: "3D", label: "3D Orders" },
  { id: "projects", icon: "PR", label: "Projects" },
  { id: "notes", icon: "ID", label: "Idea Lab" },
  { id: "team", icon: "TM", label: "Team" },
  { id: "staffTracking", icon: "ST", label: "Staff Tracking" },
  { id: "salary", icon: "SY", label: "Staff Salary" },
  { id: "tasks", icon: "TK", label: "Tasks" },
  { id: "settings", icon: "SE", label: "Settings" },
  { id: "companies", icon: "CO", label: "Companies" },
  { id: "recycleBin", icon: "DB", label: "Deleted Items" }
];

function NavIcon({ id, className = "nav-icon" }) {
  const props = { className, width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" };
  switch (id) {
    case "overview":
      return <svg {...props}><rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" /><rect x="14" y="12" width="7" height="9" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" /></svg>;
    case "inventory":
      return <svg {...props}><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" /><polyline points="3.27 6.96 12 12.01 20.73 6.96" /><line x1="12" y1="22.08" x2="12" y2="12" /></svg>;
    case "revenue":
      return <svg {...props}><line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>;
    case "finance":
      return <svg {...props}><rect x="2" y="4" width="20" height="16" rx="2" /><line x1="2" y1="10" x2="22" y2="10" /><line x1="6" y1="15" x2="10" y2="15" /></svg>;
    case "investments":
      return <svg {...props}><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></svg>;
    case "billing":
      return <svg {...props}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /><polyline points="10 9 9 9 8 9" /></svg>;
    case "printOrders":
      return <svg {...props}><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" /><polyline points="7.5 4.21 12 6.81 16.5 4.21" /><polyline points="7.5 19.79 7.5 14.6 3 12" /><polyline points="21 12 16.5 14.6 16.5 19.79" /></svg>;
    case "projects":
      return <svg {...props}><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" /></svg>;
    case "notes":
      return <svg {...props}><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" /></svg>;
    case "team":
      return <svg {...props}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>;
    case "staffTracking":
      return <svg {...props}><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="8.5" cy="7" r="4" /><polyline points="17 11 19 13 23 9" /></svg>;
    case "salary":
      return <svg {...props}><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2" /><path d="M6 12h.01M18 12h.01" /></svg>;
    case "tasks":
      return <svg {...props}><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>;
    case "recycleBin":
      return <svg {...props}><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><line x1="10" y1="11" x2="10" y2="17" /><line x1="14" y1="11" x2="14" y2="17" /></svg>;
    case "settings":
      return <svg {...props}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>;
    default:
      return <svg {...props}><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>;
  }
}

const staffRoleOptions = [
  { value: "account-staff", label: "Account Staff" },
  { value: "investor", label: "Investor" },
  { value: "trainer", label: "Trainer" },
  { value: "internship", label: "Internship" },
  { value: "robotic-engineer", label: "Robotic Engineer" },
  { value: "technician", label: "Technician" },
  { value: "manager", label: "Manager" },
  { value: "admin", label: "Admin" }
];

const sectionAccessByRole = {
  admin: sections.map((section) => section.id),
  manager: ["revenue", "inventory", "finance", "investments", "billing", "printOrders", "projects", "notes", "team", "staffTracking", "salary", "tasks"],
  Investor: ["overview", "revenue", "finance", "investments"],
  "Account Staff": ["revenue", "inventory", "finance", "investments", "billing", "printOrders", "staffTracking", "salary", "tasks"],
  Accountant: ["revenue", "inventory", "finance", "investments", "billing", "printOrders", "staffTracking", "salary", "tasks"],
  Trainer: ["inventory", "projects", "notes", "team", "staffTracking", "tasks"],
  Freelancer: ["inventory", "projects", "notes", "team", "tasks"],
  Internship: ["projects", "notes", "team", "staffTracking", "tasks"],
  "Robotic Engineer": ["inventory", "projects", "notes", "team", "staffTracking", "tasks"],
  technician: ["inventory", "projects", "notes", "team", "staffTracking", "salary", "tasks"]
};

const companyProfiles = {
  Edukkit: "Electronics and robotics education, components and modules sales, and prototype development.",
  "3D.Objex": "3D printing services and 3D printed product sales.",
  MalluTechneer: "Project building and prototyping center — BTech, MTech, and school project development, custom prototypes."
};

const staffCategoryOptions = ["Account Staff", "Investor", "Trainer", "Internship", "Robotic Engineer"];
const approvalAccessOptions = [
  { value: "Trainer", label: "Trainer" },
  { value: "Internship", label: "Internship" },
  { value: "Accountant", label: "Accountant" },
  { value: "Investor", label: "Investor" },
  { value: "Robotic Engineer", label: "Robotic Engineer" },
  { value: "Freelancer", label: "Freelancer" },
  { value: "manager", label: "Manager" }
];
const teamRoleOptions = [
  { value: "technician", label: "Employee" },
  { value: "investor", label: "Investor" },
  { value: "manager", label: "Manager" },
  { value: "admin", label: "Admin" }
];
const employeeCategoryOptions = [
  { value: "Investor", label: "Investor" },
  { value: "Accountant", label: "Accountant" },
  { value: "Trainer", label: "Trainer" },
  { value: "Internship", label: "Internship" },
  { value: "Robotic Engineer", label: "Robotic Engineer" },
  { value: "Freelancer", label: "Freelancer" },
  { value: "Manager", label: "Manager" }
];
const attendanceStatusOptions = [
  { value: "Pending Assignment", label: "Pending Assignment" },
  { value: "Present", label: "Present" },
  { value: "Three Quarters", label: "Three Quarters" },
  { value: "Late", label: "Late" },
  { value: "Half Day", label: "Half Day" },
  { value: "Absent", label: "Absent" },
  { value: "Leave", label: "Leave" }
];

const months = [
  { value: 1, label: "January" },
  { value: 2, label: "February" },
  { value: 3, label: "March" },
  { value: 4, label: "April" },
  { value: 5, label: "May" },
  { value: 6, label: "June" },
  { value: 7, label: "July" },
  { value: 8, label: "August" },
  { value: 9, label: "September" },
  { value: 10, label: "October" },
  { value: 11, label: "November" },
  { value: 12, label: "December" }
];

function currency(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(Number(value || 0));
}

function getIndiaDateKey() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const year = parts.find((part) => part.type === "year")?.value || "0000";
  const month = parts.find((part) => part.type === "month")?.value || "01";
  const day = parts.find((part) => part.type === "day")?.value || "01";
  return `${year}-${month}-${day}`;
}

async function filesToDataUrls(fileList) {
  const files = Array.from(fileList || []);
  return Promise.all(
    files.map(
      (file) =>
        new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve({ name: file.name, type: file.type, dataUrl: reader.result });
          reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
          reader.readAsDataURL(file);
        })
    )
  );
}

function parseList(value) {
  return String(value || "")
    .split("\n")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

const TASK_STATUS_WEIGHTS = {
  todo: 30,
  "in-progress": 60,
  review: 80,
  done: 100
};

function getPerformanceBand(score) {
  if (score < 40) {
    return "low";
  }
  if (score < 70) {
    return "medium";
  }
  return "high";
}

function parseLineItems(text) {
  return (text || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [description, qty, price] = line.split("|").map((part) => part.trim());
      return {
        description,
        qty: Number(qty || 0),
        price: Number(price || 0),
        total: Number(qty || 0) * Number(price || 0)
      };
    });
}

function SectionCard({ title, kicker, actions = null, children }) {
  return (
    <section className="panel">
      <div className={`panel-head${actions ? " has-actions" : ""}`}>
        <div>
          <p className="kicker">{kicker}</p>
          <h2>{title}</h2>
        </div>
        {actions ? <div className="panel-head-actions">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

function TrendChart({ title, data }) {
  const maxValue = Math.max(
    1,
    ...data.flatMap((entry) => [Math.abs(entry.profit || 0), Math.abs(entry.expenses || 0)])
  );

  return (
    <SectionCard title={title} kicker="Financial trend">
      <div className="chart-list">
        {data.length ? (
          data.map((entry) => (
            <div key={entry.label} className="chart-row">
              <div className="chart-labels">
                <strong>{entry.label}</strong>
                <span>Profit {currency(entry.profit)} / Expense {currency(entry.expenses)}</span>
              </div>
              <div className="chart-bars">
                <div className="chart-bar-track">
                  <div className="chart-bar profit" style={{ width: `${(Math.abs(entry.profit) / maxValue) * 100}%` }} />
                </div>
                <div className="chart-bar-track">
                  <div className="chart-bar expense" style={{ width: `${(Math.abs(entry.expenses) / maxValue) * 100}%` }} />
                </div>
              </div>
            </div>
          ))
        ) : (
          <div className="task-empty">No trend data available.</div>
        )}
      </div>
    </SectionCard>
  );
}

function RevenueDashboard({ data, viewMode, setViewMode }) {
  const { monthKeys, companyMonthly, combinedMonthly } = data;

  // Short month label e.g. "2025-01" → "Jan '25"
  function shortMonth(key) {
    const [y, m] = key.split("-");
    const label = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m) - 1];
    return `${label} '${y.slice(2)}`;
  }

  function currency(n) {
    return "₹" + Math.round(n).toLocaleString("en-IN");
  }

  const activeMonths = viewMode === "combined"
    ? combinedMonthly
    : (companyMonthly.find((c) => String(c.id) === String(viewMode))?.months || []);

  const maxIncome = Math.max(1, ...activeMonths.map((m) => m.income));
  const maxExpense = Math.max(1, ...activeMonths.map((m) => m.expense));
  const maxBar = Math.max(maxIncome, maxExpense);

  const totalIncome = activeMonths.reduce((s, m) => s + m.income, 0);
  const totalExpense = activeMonths.reduce((s, m) => s + m.expense, 0);
  const totalProfit = totalIncome - totalExpense;

  // Best month by income
  const bestMonth = [...activeMonths].sort((a, b) => b.income - a.income)[0];

  return (
    <div className="section-stack">
      {/* Tabs */}
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
        <button
          type="button"
          className={viewMode === "combined" ? "filter-btn active" : "filter-btn"}
          onClick={() => setViewMode("combined")}
        >
          All Companies
        </button>
        {companyMonthly.map((company) => (
          <button
            key={company.id}
            type="button"
            className={String(viewMode) === String(company.id) ? "filter-btn active" : "filter-btn"}
            onClick={() => setViewMode(String(company.id))}
          >
            {company.name}
          </button>
        ))}
      </div>

      {/* Stat cards */}
      <div className="stat-grid">
        <div className="stat-card">
          <span>Total Income</span>
          <strong>{currency(totalIncome)}</strong>
        </div>
        <div className="stat-card">
          <span>Total Expense</span>
          <strong>{currency(totalExpense)}</strong>
        </div>
        <div className="stat-card accent">
          <span>Net Profit</span>
          <strong>{currency(totalProfit)}</strong>
        </div>
        <div className="stat-card">
          <span>Best Month</span>
          <strong>{bestMonth ? shortMonth(bestMonth.month) : "—"}</strong>
        </div>
      </div>

      {/* Bar chart — last 12 months */}
      <SectionCard title="Monthly Income vs Expense" kicker="Last 12 months">
        <div className="chart-list">
          {activeMonths.map((entry) => (
            <div key={entry.month} className="chart-row">
              <div className="chart-labels">
                <strong>{shortMonth(entry.month)}</strong>
                <span>
                  Income {currency(entry.income)} / Expense {currency(entry.expense)}
                  {entry.profit >= 0
                    ? <span style={{ color: "var(--color-success, #1a6b2a)", marginLeft: "6px" }}>+{currency(entry.profit)}</span>
                    : <span style={{ color: "var(--color-danger, #c0392b)", marginLeft: "6px" }}>{currency(entry.profit)}</span>
                  }
                </span>
              </div>
              <div className="chart-bars">
                <div className="chart-bar-track">
                  <div
                    className="chart-bar profit"
                    style={{ width: `${(entry.income / maxBar) * 100}%` }}
                    title={currency(entry.income)}
                  />
                </div>
                <div className="chart-bar-track">
                  <div
                    className="chart-bar expense"
                    style={{ width: `${(entry.expense / maxBar) * 100}%` }}
                    title={currency(entry.expense)}
                  />
                </div>
              </div>
            </div>
          ))}
          {activeMonths.length === 0 && (
            <div className="task-empty">No revenue data for this period.</div>
          )}
        </div>
        <div style={{ display: "flex", gap: "16px", marginTop: "12px", fontSize: "13px" }}>
          <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <span style={{ width: "12px", height: "12px", borderRadius: "2px", background: "var(--chart-profit, #2e6da4)", display: "inline-block" }} />
            Income
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <span style={{ width: "12px", height: "12px", borderRadius: "2px", background: "var(--chart-expense, #c0392b)", display: "inline-block" }} />
            Expense
          </span>
        </div>
      </SectionCard>

      {/* Per-company all-time breakdown — only show in combined view */}
      {viewMode === "combined" && (
        <SectionCard title="Company Breakdown — All Time" kicker="Revenue per company">
          <div className="company-overview-grid">
            {companyMonthly.map((company) => (
              <article key={company.id} className="company-overview-card">
                <div className="company-overview-head">
                  <div>
                    <p className="kicker">All Time</p>
                    <h3>{company.name}</h3>
                  </div>
                </div>
                <div className="company-overview-metrics">
                  <div><span>Income</span><strong>{currency(company.allTime.income)}</strong></div>
                  <div><span>Expense</span><strong>{currency(company.allTime.expense)}</strong></div>
                  <div><span>Profit</span><strong style={{ color: company.allTime.profit >= 0 ? "var(--color-success, #1a6b2a)" : "var(--color-danger, #c0392b)" }}>{currency(company.allTime.profit)}</strong></div>
                </div>
              </article>
            ))}
          </div>
        </SectionCard>
      )}
    </div>
  );
}

const COMPANY_FIELDS = [
  ["businessType", "Business type (e.g. Education, Manufacturing)"],
  ["description", "Short description"],
  ["phone", "Phone"],
  ["email", "Email"],
  ["address", "Address"],
  ["city", "City"],
  ["state", "State"],
  ["pinCode", "PIN Code"],
  ["country", "Country"],
  ["bankName", "Bank Name (for invoices)"],
  ["accountNumber", "Account Number (AC NO)"],
  ["ifsc", "IFSC Code"],
  ["upiId", "UPI ID (for invoices)"]
];

function CompaniesSection({ companies, onCreate, onUpdate, onArchive, onRestore, onDelete, onCheckUsage }) {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editData, setEditData] = useState({});
  const [pendingDelete, setPendingDelete] = useState(null); // { company, usage }
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);

  const active = companies.filter((c) => c.isActive !== false);
  const archived = companies.filter((c) => c.isActive === false);

  async function startDelete(company) {
    setBusy(true);
    try {
      const usage = await onCheckUsage(company.id);
      setConfirmText("");
      setPendingDelete({ company, usage });
    } catch (error) {
      window.alert(error.message || "Couldn't check company data.");
    } finally {
      setBusy(false);
    }
  }

  function usageSummary(usage) {
    return Object.entries(usage?.live || {}).map(([key, count]) => `${count} ${key}`).join(", ");
  }

  function renderCard(company) {
    const isArchived = company.isActive === false;
    const isEditing = editingId === company.id;
    return (
      <article key={company.id} className="project-card" style={isArchived ? { opacity: 0.75 } : undefined}>
        {isEditing ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <input value={editData.name || ""} onChange={(e) => setEditData({ ...editData, name: e.target.value })} placeholder="Company name" />
            {COMPANY_FIELDS.map(([key, label]) => (
              <input key={key} value={editData[key] || ""} onChange={(e) => setEditData({ ...editData, [key]: e.target.value })} placeholder={label} />
            ))}
            <div style={{ display: "flex", gap: "8px" }}>
              <button type="button" className="project-open-btn" disabled={!String(editData.name || "").trim()} onClick={async () => { await onUpdate(company.id, editData); setEditingId(null); }}>Save</button>
              <button type="button" className="filter-btn" onClick={() => setEditingId(null)}>Cancel</button>
            </div>
          </div>
        ) : (
          <>
            <div className="project-card-head">
              <div>
                <p className="kicker">ID {company.id} · {company.code}</p>
                <h3>{company.name}</h3>
              </div>
              <span style={{
                fontSize: "12px", fontWeight: 600, padding: "3px 10px", borderRadius: "999px", whiteSpace: "nowrap",
                background: isArchived ? "#eee" : "#1a6b2a22", color: isArchived ? "#666" : "#1a6b2a"
              }}>{isArchived ? "Archived" : "Active"}</span>
            </div>
            {company.description && <p className="project-copy">{company.description}</p>}
            <div style={{ fontSize: "13px", color: "#666", display: "flex", flexDirection: "column", gap: "2px", margin: "8px 0" }}>
              {company.businessType && <span><ErpIcon name="tag" /> {company.businessType}</span>}
              {company.phone && <span><ErpIcon name="phone" /> {company.phone}</span>}
              {company.email && <span><ErpIcon name="mail" /> {company.email}</span>}
              {(company.address || company.city || company.state || company.pinCode) && (
                <span><ErpIcon name="pin" /> {[company.address, company.city, company.state, company.pinCode, company.country].filter(Boolean).join(", ")}</span>
              )}
              {(company.bankName || company.accountNumber || company.ifsc || company.upiId) && (
                <span><ErpIcon name="bank" /> {[company.bankName, company.accountNumber && `A/C ${company.accountNumber}`, company.ifsc, company.upiId].filter(Boolean).join(" · ")}</span>
              )}
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "10px" }}>
              <button type="button" className="filter-btn" onClick={() => { setEditingId(company.id); setEditData({ ...company }); }}>Edit</button>
              {isArchived ? (
                <button type="button" className="filter-btn" onClick={() => onRestore(company.id)}>Restore</button>
              ) : (
                <button type="button" className="filter-btn" onClick={() => { if (window.confirm(`Archive "${company.name}"? It will be hidden from company pickers and forms. Its data is kept and you can restore it any time.`)) onArchive(company.id); }}>Archive</button>
              )}
              <button type="button" className="filter-btn" style={{ color: "#c0392b" }} disabled={busy} onClick={() => startDelete(company)}>Delete</button>
            </div>
          </>
        )}
      </article>
    );
  }

  return (
    <div className="section-stack">
      <div className="inventory-header-bar">
        <div>
          <span className="inventory-kicker">Multi-Company Administration</span>
          <h2 className="inventory-title">Companies Directory</h2>
        </div>
        <div className="inventory-action-group">
          <span className="nav-item-tag">{active.length} active · {archived.length} archived</span>
          <button type="button" className="btn-primary" onClick={() => setShowForm(!showForm)}>
            {showForm ? "← Back to List" : "+ Add Company"}
          </button>
        </div>
      </div>

      {showForm && (
        <SectionCard title="New Company" kicker="Admin only">
          <form className="project-form" onSubmit={async (e) => {
            e.preventDefault();
            const form = e.target;
            const data = Object.fromEntries(new FormData(form).entries());
            const created = await onCreate(data);
            if (created) { form.reset(); setShowForm(false); }
          }}>
            <input name="name" placeholder="Company name *" required />
            {COMPANY_FIELDS.map(([key, label]) => (
              <input key={key} name={key} placeholder={label} />
            ))}
            <button type="submit" className="project-open-btn">Create Company</button>
          </form>
        </SectionCard>
      )}

      {pendingDelete && (
        <SectionCard title={`Delete "${pendingDelete.company.name}"?`} kicker="Permanent action">
          {pendingDelete.usage?.liveTotal > 0 ? (
            <>
              <p className="muted-copy">
                This company still has data: <strong>{usageSummary(pendingDelete.usage)}</strong>. It can't be deleted while it has data, because those records would be lost. Archive it instead — it disappears from pickers and forms, and you can restore it later.
              </p>
              <div style={{ display: "flex", gap: "8px", marginTop: "12px" }}>
                {pendingDelete.company.isActive !== false && (
                  <button type="button" className="project-open-btn" onClick={async () => { await onArchive(pendingDelete.company.id); setPendingDelete(null); }}>Archive instead</button>
                )}
                <button type="button" className="filter-btn" onClick={() => setPendingDelete(null)}>Close</button>
              </div>
            </>
          ) : (
            <>
              <p className="muted-copy">
                This company has no data. Deleting it is permanent. Type <strong>{pendingDelete.company.name}</strong> to confirm.
              </p>
              <input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="Type the company name" style={{ marginTop: "8px" }} />
              <div style={{ display: "flex", gap: "8px", marginTop: "12px" }}>
                <button
                  type="button" className="project-open-btn" style={{ background: "#c0392b" }}
                  disabled={confirmText.trim().toLowerCase() !== pendingDelete.company.name.trim().toLowerCase()}
                  onClick={async () => { await onDelete(pendingDelete.company.id); setPendingDelete(null); }}
                >Delete permanently</button>
                <button type="button" className="filter-btn" onClick={() => setPendingDelete(null)}>Cancel</button>
              </div>
            </>
          )}
        </SectionCard>
      )}

      <SectionCard title={`Companies (${active.length})`} kicker="Active">
        {active.length ? <div className="project-card-grid">{active.map(renderCard)}</div> : <div className="task-empty">No active companies.</div>}
      </SectionCard>

      {archived.length > 0 && (
        <SectionCard title={`Archived (${archived.length})`} kicker="Hidden from pickers">
          <div className="project-card-grid">{archived.map(renderCard)}</div>
        </SectionCard>
      )}
    </div>
  );
}

const PRINT_STATUSES = ["Received", "Printing", "Post-processing", "Ready", "Delivered", "Cancelled"];

function PrintOrdersSection({ orders, alerts, companies, canEdit, selectedCompany, onAdd, onEdit, onDelete }) {
  const [view, setView] = useState("list");
  const [filterStatus, setFilterStatus] = useState("all");
  const [editingId, setEditingId] = useState(null);
  const [editData, setEditData] = useState({});

  const currency = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");

  const filtered = orders.filter((o) => filterStatus === "all" || o.status === filterStatus);

  const statusColor = {
    Received: "#2e6da4",
    Printing: "#b85c00",
    "Post-processing": "#7c3d9e",
    Ready: "#1a6b2a",
    Delivered: "#555",
    Cancelled: "#c0392b"
  };

  function startEdit(order) {
    setEditingId(order.id);
    setEditData({ ...order });
  }

  function handleInvoicePrint(order) {
    const balance = order.amount - order.advancePaid;
    const win = window.open("", "_blank");
    win.document.write(`
      <html><head><title>Invoice #${order.id}</title>
      <style>body{font-family:Arial,sans-serif;padding:32px;max-width:600px;margin:auto}
      h2{color:#1e3a5f}table{width:100%;border-collapse:collapse;margin:16px 0}
      td,th{border:1px solid #ccc;padding:8px;text-align:left}th{background:#eef4fb}
      .total{font-size:18px;font-weight:bold;color:#1e3a5f}.footer{margin-top:32px;color:#888;font-size:12px}
      </style></head><body>
      <h2>3D Print Order Invoice</h2>
      <p><strong>Order #${order.id}</strong> &nbsp;|&nbsp; ${new Date(order.createdAt).toLocaleDateString("en-IN")}</p>
      <table><tr><th>Client</th><td>${order.clientName}</td></tr>
      <tr><th>Phone</th><td>${order.clientPhone || "—"}</td></tr>
      <tr><th>Description</th><td>${order.description}</td></tr>
      <tr><th>Material</th><td>${order.material || "—"}</td></tr>
      <tr><th>Color</th><td>${order.color || "—"}</td></tr>
      <tr><th>Quantity</th><td>${order.quantity}</td></tr>
      <tr><th>Status</th><td>${order.status}</td></tr>
      ${order.dueDate ? `<tr><th>Due Date</th><td>${order.dueDate}</td></tr>` : ""}
      </table>
      <table><tr><th>Total Amount</th><td>₹${order.amount}</td></tr>
      <tr><th>Advance Paid</th><td>₹${order.advancePaid}</td></tr>
      <tr><th class="total">Balance Due</th><td class="total">₹${balance}</td></tr></table>
      ${order.notes ? `<p><strong>Notes:</strong> ${order.notes}</p>` : ""}
      <div class="footer">3DObjex | MalluTechneer — Thank you for your order!</div>
      <script>window.onload=()=>window.print()</script>
      </body></html>`);
    win.document.close();
  }

  return (
    <div className="section-stack">
      {alerts.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          {alerts.map((alert, i) => (
            <div key={i} style={{
              padding: "10px 14px", borderRadius: "8px",
              background: alert.type === "overdue" ? "#fdecea" : "#fff3e0",
              border: `1px solid ${alert.type === "overdue" ? "#c0392b" : "#b85c00"}`,
              fontSize: "13px", color: alert.type === "overdue" ? "#c0392b" : "#b85c00",
              display: "flex", alignItems: "center", gap: "8px"
            }}>
              <ErpIcon name="alert" /> {alert.message}
            </div>
          ))}
        </div>
      )}

      <div className="inventory-header-bar">
        <div>
          <span className="inventory-kicker">3D Printing Production Desk</span>
          <h2 className="inventory-title">3D Print Orders</h2>
        </div>
        {canEdit && (
          <button type="button" className="btn-primary"
            onClick={() => setView(view === "add" ? "list" : "add")}>
            {view === "add" ? "← Back to Orders" : "+ New 3D Order"}
          </button>
        )}
      </div>

      <div className="tab-pill-group">
        {["all", ...PRINT_STATUSES].map((s) => (
          <button key={s} type="button"
            className={`tab-pill-btn ${filterStatus === s ? "active" : ""}`}
            onClick={() => setFilterStatus(s)}>
            {s === "all" ? "All Orders" : s}
          </button>
        ))}
      </div>

      {view === "add" && canEdit && (
        <SectionCard title="New 3D Print Order" kicker="Add order">
          <form className="project-form" onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            const data = Object.fromEntries(fd.entries());
            if (selectedCompany !== "all") data.companyId = selectedCompany;
            onAdd(data).then(() => { e.target.reset(); setView("list"); });
          }}>
            <div className="form-row">
              <input name="clientName" placeholder="Client name" required />
              <input name="clientPhone" placeholder="Phone number" />
            </div>
            <textarea name="description" placeholder="What to print? (description)" required rows={2} style={{ resize: "vertical" }} />
            <div className="form-row">
              <input name="material" placeholder="Material (PLA, ABS…)" />
              <input name="color" placeholder="Color" />
              <input name="quantity" type="number" placeholder="Qty" min="1" defaultValue="1" />
            </div>
            <div className="form-row">
              <input name="amount" type="number" placeholder="Total amount (₹)" required min="0" />
              <input name="advancePaid" type="number" placeholder="Advance paid (₹)" min="0" defaultValue="0" />
              <input name="dueDate" type="date" />
            </div>
            <div className="form-row">
              <select name="status">
                {PRINT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              {selectedCompany === "all" && (
                <select name="companyId" required>
                  <option value="">Select company</option>
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}
            </div>
            <textarea name="notes" placeholder="Notes (optional)" rows={2} style={{ resize: "vertical" }} />
            <button type="submit" className="project-open-btn">Add Order</button>
          </form>
        </SectionCard>
      )}

      <SectionCard title={`3D Print Orders (${filtered.length})`} kicker="Order tracking">
        {filtered.length === 0 ? (
          <div className="task-empty">No orders found.</div>
        ) : (
          <div className="project-card-grid">
            {filtered.map((order) => (
              <article key={order.id} className="project-card">
                {editingId === order.id ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    <input value={editData.clientName || ""} onChange={(e) => setEditData({ ...editData, clientName: e.target.value })} placeholder="Client name" />
                    <input value={editData.clientPhone || ""} onChange={(e) => setEditData({ ...editData, clientPhone: e.target.value })} placeholder="Phone" />
                    <textarea value={editData.description || ""} onChange={(e) => setEditData({ ...editData, description: e.target.value })} rows={2} placeholder="Description" style={{ resize: "vertical" }} />
                    <div className="form-row">
                      <input value={editData.material || ""} onChange={(e) => setEditData({ ...editData, material: e.target.value })} placeholder="Material" />
                      <input value={editData.color || ""} onChange={(e) => setEditData({ ...editData, color: e.target.value })} placeholder="Color" />
                    </div>
                    <div className="form-row">
                      <input type="number" value={editData.amount || 0} onChange={(e) => setEditData({ ...editData, amount: e.target.value })} placeholder="Amount" />
                      <input type="number" value={editData.advancePaid || 0} onChange={(e) => setEditData({ ...editData, advancePaid: e.target.value })} placeholder="Advance" />
                    </div>
                    <div className="form-row">
                      <select value={editData.status || "Received"} onChange={(e) => setEditData({ ...editData, status: e.target.value })}>
                        {PRINT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                      <input type="date" value={editData.dueDate || ""} onChange={(e) => setEditData({ ...editData, dueDate: e.target.value })} />
                    </div>
                    <textarea value={editData.notes || ""} onChange={(e) => setEditData({ ...editData, notes: e.target.value })} rows={2} placeholder="Notes" style={{ resize: "vertical" }} />
                    <div className="form-row">
                      <button type="button" className="project-open-btn" onClick={() => { onEdit(order.id, editData); setEditingId(null); }}>Save</button>
                      <button type="button" className="filter-btn" onClick={() => setEditingId(null)}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="project-card-head">
                      <div>
                        <p className="kicker">Order #{order.id} · {order.companyName}</p>
                        <h3>{order.clientName}</h3>
                      </div>
                      <span style={{
                        fontSize: "12px", fontWeight: 600, padding: "3px 10px",
                        borderRadius: "999px", background: statusColor[order.status] + "22",
                        color: statusColor[order.status], whiteSpace: "nowrap"
                      }}>{order.status}</span>
                    </div>
                    <p className="project-copy">{order.description}</p>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 12px", fontSize: "13px", margin: "8px 0" }}>
                      {order.material && <span><ErpIcon name="layers" /> {order.material} {order.color && `· ${order.color}`}</span>}
                      <span><ErpIcon name="package" /> Qty: {order.quantity}</span>
                      <span><ErpIcon name="wallet" /> Total: {currency(order.amount)}</span>
                      <span style={{ color: order.amount - order.advancePaid > 0 ? "#c0392b" : "#1a6b2a" }}>
                        {order.amount - order.advancePaid > 0
                          ? (<><ErpIcon name="alert" /> Balance: {currency(order.amount - order.advancePaid)}</>)
                          : "✓ Fully paid"}
                      </span>
                      {order.dueDate && <span><ErpIcon name="calendar" /> Due: {order.dueDate}</span>}
                      {order.clientPhone && <span><ErpIcon name="phone" /> {order.clientPhone}</span>}
                    </div>
                    {order.notes && <p style={{ fontSize: "12px", color: "#888", margin: "4px 0 0" }}>{order.notes}</p>}
                    <div style={{ display: "flex", gap: "8px", marginTop: "12px", flexWrap: "wrap" }}>
                      <button type="button" className="filter-btn" onClick={() => handleInvoicePrint(order)}><ErpIcon name="printer" /> Invoice</button>
                      {canEdit && <>
                        <button type="button" className="filter-btn" onClick={() => startEdit(order)}>Edit</button>
                        <button type="button" className="filter-btn" style={{ color: "#c0392b" }} onClick={() => { if (window.confirm("Delete this order?")) onDelete(order.id); }}>Delete</button>
                      </>}
                    </div>
                  </>
                )}
              </article>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}

function BrandLogo() {
  return (
    <div className="brand-logo" aria-hidden="true">
      <img src="/jk-icon.png" alt="JK Enterprises" className="brand-logo-img" />
    </div>
  );
}

function DataTable({ columns, rows, onEdit, onDelete, canEdit, canDelete = false, highlightTerm = "" }) {
  const [editingId, setEditingId] = useState(null);
  const [editData, setEditData] = useState({});

  const startEdit = (row) => {
    setEditingId(row.id);
    setEditData(row);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditData({});
  };

  const handleSave = () => {
    onEdit(editData);
    setEditingId(null);
  };
  const highlightCell = (value) => {
    if (!highlightTerm || (typeof value !== "string" && typeof value !== "number")) return value;
    const text = String(value);
    const escaped = highlightTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return text.split(new RegExp(`(${escaped})`, "ig")).map((part, index) =>
      part.toLowerCase() === highlightTerm.toLowerCase() ? <mark key={`${part}-${index}`}>{part}</mark> : part
    );
  };

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key}>{column.label}</th>
            ))}
            {canEdit || canDelete ? <th style={{ textAlign: "right" }}>Actions</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map((row, index) => (
              <tr key={row.id ?? index}>
                {columns.map((column) => (
                  <td key={column.key}>
                    {editingId === row.id && column.editable !== false ? (
                      column.options ? (
                        <select
                          className="edit-input"
                          value={editData[column.key] ?? ""}
                          onChange={(event) => setEditData({ ...editData, [column.key]: event.target.value })}
                        >
                          {column.options.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          className="edit-input"
                          value={editData[column.key] ?? ""}
                          onChange={(event) => setEditData({ ...editData, [column.key]: event.target.value })}
                          type={column.type || "text"}
                        />
                      )
                    ) : column.render ? (
                      highlightCell(column.render(row))
                    ) : (
                      highlightCell(row[column.key])
                    )}
                  </td>
                ))}
                {canEdit || canDelete ? (
                  <td className="td-actions">
                    {editingId === row.id && canEdit ? (
                      <>
                        <button className="save-row-btn" onClick={handleSave}>Save</button>
                        <button className="cancel-row-btn" onClick={cancelEdit}>Cancel</button>
                      </>
                    ) : (
                      <>
                        {canEdit ? <button className="btn-icon" onClick={() => startEdit(row)}>Edit</button> : null}
                        {canDelete ? <button className="btn-icon delete" onClick={() => onDelete(row.id)}>Delete</button> : null}
                      </>
                    )}
                  </td>
                ) : null}
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={columns.length + (canEdit || canDelete ? 1 : 0)} className="empty-cell">
                No records yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function AccountingLoadingSkeleton() {
  return <section className="accounting-loading" aria-label="Loading accounting data">
    <div className="accounting-skeleton-heading" />
    <div className="accounting-skeleton-ledger" />
  </section>;
}

function AccountingWorkspace({
  finance,
  financeSummary,
  billing,
  companies,
  showCompanyColumn,
  canEdit,
  canDelete,
  onCreate,
  onEdit,
  onDelete,
  expandedMonths,
  setExpandedMonths,
  expandedDays,
  setExpandedDays
}) {
  const [filters, setFilters] = useState({
    search: "",
    from: "",
    to: "",
    category: "all",
    type: "all",
    vendor: "",
    paymentMethod: "all",
    minAmount: "",
    maxAmount: "",
    datePreset: ""
  });
  const [entryType, setEntryType] = useState(null);
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  const updateFilter = (key, value) => setFilters((current) => ({ ...current, [key]: value }));
  const resetFilters = () => setFilters({
    search: "", from: "", to: "", category: "all", type: "all",
    vendor: "", paymentMethod: "all", minAmount: "", maxAmount: "", datePreset: ""
  });
  const toDateKey = (date) => date.toISOString().slice(0, 10);
  const setDatePreset = (preset) => {
    const today = new Date();
    const end = new Date(today);
    const start = new Date(today);
    if (preset === "today") {
      // start and end stay today
    } else if (preset === "thisWeek") {
      const day = today.getDay();
      const diffToMonday = today.getDate() - day + (day === 0 ? -6 : 1);
      start.setDate(diffToMonday);
    } else if (preset === "thisMonth") {
      start.setDate(1);
    }

    if (preset === "custom") {
      updateFilter("datePreset", "custom");
    } else {
      updateFilter("from", toDateKey(start));
      updateFilter("to", toDateKey(end));
      updateFilter("datePreset", preset);
    }
  };
  const toggleExpanded = (key, isOpen, setter) => setter((current) => {
    const withoutDefault = current.filter((entry) => entry !== "__default__");
    return isOpen ? [...new Set([...withoutDefault, key])] : withoutDefault.filter((entry) => entry !== key);
  });
  const entryDate = (entry) => entry.entryDate || String(entry.createdAt || "").slice(0, 10);
  const monthLabel = (monthKey) => new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" })
    .format(new Date(`${monthKey}-01T00:00:00`));
  const dayLabel = (dayKey) => new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "short", year: "numeric" })
    .format(new Date(`${dayKey}T00:00:00`));
  const formatTime = (value) => value
    ? new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" }).format(new Date(value))
    : "—";

  const categories = useMemo(() => [...new Set(finance.map((entry) => entry.category).filter(Boolean))].sort(), [finance]);
  const paymentMethods = useMemo(() => [...new Set(finance.map((entry) => entry.paymentMethod).filter(Boolean))].sort(), [finance]);
  const hasVendors = useMemo(() => finance.some((entry) => Boolean(entry.vendor && String(entry.vendor).trim())), [finance]);

  const filteredTransactions = useMemo(() => finance.filter((entry) => {
    const date = entryDate(entry);
    const haystack = [entry.category, entry.description, entry.vendor, entry.paymentMethod, entry.createdBy, entry.companyName, entry.amount, entry.notes]
      .join(" ").toLowerCase();
    const amount = Number(entry.amount || 0);
    return (!filters.search || haystack.includes(filters.search.toLowerCase())) &&
      (!filters.from || date >= filters.from) &&
      (!filters.to || date <= filters.to) &&
      (filters.category === "all" || entry.category === filters.category) &&
      (filters.type === "all" || entry.transactionType === filters.type) &&
      (!filters.vendor || String(entry.vendor || "").toLowerCase().includes(filters.vendor.toLowerCase())) &&
      (filters.paymentMethod === "all" || entry.paymentMethod === filters.paymentMethod) &&
      (!filters.minAmount || amount >= Number(filters.minAmount)) &&
      (!filters.maxAmount || amount <= Number(filters.maxAmount));
  }), [finance, filters]);

  const groupedMonths = useMemo(() => {
    const groups = new Map();
    filteredTransactions.forEach((entry) => {
      const day = entryDate(entry) || "Undated";
      const month = day === "Undated" ? "Undated" : day.slice(0, 7);
      if (!groups.has(month)) groups.set(month, new Map());
      const days = groups.get(month);
      if (!days.has(day)) days.set(day, []);
      days.get(day).push(entry);
    });
    return [...groups.entries()]
      .sort(([left], [right]) => right.localeCompare(left))
      .map(([month, days]) => ({
        month,
        days: [...days.entries()].sort(([left], [right]) => right.localeCompare(left)).map(([day, transactions]) => ({ day, transactions }))
      }));
  }, [filteredTransactions]);

  const totalsFor = (transactions) => transactions.reduce((total, entry) => {
    const amount = Number(entry.amount || 0);
    if (entry.transactionType === "income") total.income += amount;
    else if (entry.transactionType === "expense" || entry.transactionType === "purchase") total.expense += amount;
    total.count += 1;
    return total;
  }, { income: 0, expense: 0, count: 0 });

  const cashBalance = finance.reduce((total, entry) => {
    const amt = Number(entry.amount || 0);
    if (entry.transactionType === "income" || entry.transactionType === "liability_in") return total + amt;
    return total - amt;
  }, 0);

  const summaryCards = financeSummary ? [
    ["Today's Income", financeSummary.today.income, "positive"],
    ["Today's Expense", financeSummary.today.expense, "negative"],
    ["Today's Profit", financeSummary.today.profit, "accent"],
    ["This Month Income", financeSummary.month.income, "positive"],
    ["This Month Expense", financeSummary.month.expense, "negative"],
    ["This Month Profit", financeSummary.month.profit, "accent"],
    ["Cash Balance", cashBalance, "balance"]
  ] : [];

  const activeAdvancedCount = [
    hasVendors && filters.vendor,
    filters.paymentMethod !== "all",
    filters.minAmount,
    filters.maxAmount
  ].filter(Boolean).length;

  const activeFilterChips = [
    filters.datePreset && { key: "datePreset", label: { today: "Today", yesterday: "Yesterday", thisWeek: "This Week", last7: "Last 7 Days", thisMonth: "This Month", lastMonth: "Last Month", thisYear: "This Year", custom: "Custom dates" }[filters.datePreset] },
    filters.search && { key: "search", label: `Search: ${filters.search}` },
    filters.category !== "all" && { key: "category", label: filters.category },
    filters.type !== "all" && { key: "type", label: filters.type },
    hasVendors && filters.vendor && { key: "vendor", label: filters.vendor },
    filters.paymentMethod !== "all" && { key: "paymentMethod", label: filters.paymentMethod },
    filters.minAmount && { key: "minAmount", label: `Min ${currency(filters.minAmount)}` },
    filters.maxAmount && { key: "maxAmount", label: `Max ${currency(filters.maxAmount)}` }
  ].filter(Boolean);

  const highlightMatch = (value) => {
    const text = String(value || "—");
    const query = filters.search.trim();
    if (!query) return text;
    const pieces = text.split(new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig"));
    return pieces.map((piece, index) => piece.toLowerCase() === query.toLowerCase() ? <mark key={`${piece}-${index}`}>{piece}</mark> : piece);
  };

  const transactionColumns = [
    ...(showCompanyColumn ? [{ key: "companyName", label: "Company", editable: false }] : []),
    { key: "entryDate", label: "Date" },
    { key: "transactionType", label: "Type" },
    { key: "category", label: "Category", render: (row) => highlightMatch(row.category) },
    { key: "description", label: "Description", render: (row) => highlightMatch(row.description) },
    { key: "amount", label: "Amount", type: "number", render: (row) => highlightMatch(currency(row.amount)) },
    { key: "vendor", label: "Vendor", editable: false, render: (row) => row.vendor || "—" },
    { key: "paymentMethod", label: "Payment", editable: false, render: (row) => row.paymentMethod || "—" },
    { key: "createdBy", label: "Created By", editable: false, render: (row) => row.createdBy || "—" },
    { key: "createdAt", label: "Time", editable: false, render: (row) => formatTime(row.createdAt) }
  ];

  return (
    <div className="accounting-workspace">
      <section className="accounting-summary-grid">
        {summaryCards.map(([label, value, tone]) => (
          <article className={`accounting-summary-card ${tone}`} key={label}>
            <span>{label}</span>
            <strong>{currency(value)}</strong>
          </article>
        ))}
      </section>

      <section className="accounting-actions" aria-label="Quick accounting actions">
        <div>
          <p className="kicker">Quick actions</p>
          <h2>Accounting workspace</h2>
        </div>
        {canEdit ? (
          <div className="accounting-action-buttons">
            <button type="button" className="accounting-action income" onClick={() => setEntryType("income")}>+ Income</button>
            <button type="button" className="accounting-action expense" onClick={() => setEntryType("expense")}>+ Expense</button>
            <button type="button" className="accounting-action purchase" onClick={() => setEntryType("purchase")}>+ Purchase</button>
          </div>
        ) : <p className="muted-copy">You have view-only access to accounting entries.</p>}
      </section>

      {entryType ? (
        <section className="accounting-entry-panel">
          <div className="accounting-entry-head">
            <div><p className="kicker">New transaction</p><h3>Add {entryType}</h3></div>
            <button type="button" className="btn-icon" onClick={() => setEntryType(null)}>×</button>
          </div>
          <form className="accounting-entry-form" onSubmit={(event) => {
            event.preventDefault();
            const data = Object.fromEntries(new FormData(event.target));
            onCreate({ ...data, transactionType: entryType });
            event.target.reset();
            setEntryType(null);
          }}>
            <div className="form-group"><label>Category</label><input name="category" placeholder="Category" required /></div>
            <div className="form-group"><label>Transaction date</label><input name="entryDate" type="date" required /></div>
            <div className="form-group"><label>Amount (₹)</label><input name="amount" type="number" min="0" placeholder="Amount" required /></div>
            <div className="form-group wide"><label>Description</label><input name="description" placeholder="Description" required /></div>
            <button type="submit">Save transaction</button>
          </form>
        </section>
      ) : null}

      <section className="accounting-filter-bar" aria-label="Transaction filters">
        <div className="accounting-filter-status">
          <div><strong>{groupedMonths[0]?.month === "Undated" ? "Undated" : groupedMonths[0]?.month ? monthLabel(groupedMonths[0].month) : "No matching month"}</strong><span>{filteredTransactions.length} transaction{filteredTransactions.length === 1 ? "" : "s"}</span></div>
          <div className="accounting-date-shortcuts">
            {[['today', 'Today'], ['thisWeek', 'This Week'], ['thisMonth', 'This Month'], ['custom', 'Custom']].map(([key, label]) => (
              <button type="button" className={filters.datePreset === key ? "active" : ""} onClick={() => setDatePreset(key)} key={key}>{label}</button>
            ))}
          </div>
        </div>

        {filters.datePreset === "custom" ? (
          <div className="accounting-custom-date-row">
            <label><span>From Date</span><input type="date" value={filters.from} onChange={(event) => updateFilter("from", event.target.value)} /></label>
            <label><span>To Date</span><input type="date" value={filters.to} onChange={(event) => updateFilter("to", event.target.value)} /></label>
          </div>
        ) : null}

        <div className="accounting-filter-primary">
          <label className="accounting-search"><span>Search</span><input value={filters.search} onChange={(event) => updateFilter("search", event.target.value)} placeholder="Search transactions" /></label>
          <label><span>Transaction Type</span><select value={filters.type} onChange={(event) => updateFilter("type", event.target.value)}><option value="all">All types</option><option value="income">Income</option><option value="expense">Expense</option><option value="purchase">Purchase</option><option value="liability_in">Loan / Liability In</option><option value="liability_out">Loan Principal Out</option></select></label>
          <label><span>Category</span><select value={filters.category} onChange={(event) => updateFilter("category", event.target.value)}><option value="all">All categories</option>{categories.map((category) => <option value={category} key={category}>{category}</option>)}</select></label>
          <div className="accounting-filter-more-toggle">
            <button type="button" className={`accounting-more-filters-btn ${showMoreFilters ? "active" : ""}`} onClick={() => setShowMoreFilters((prev) => !prev)}>
              <span>More Filters</span>
              {activeAdvancedCount > 0 ? <span className="accounting-filter-badge">{activeAdvancedCount}</span> : null}
              <span className="accounting-disclosure-icon">{showMoreFilters ? "▲" : "▼"}</span>
            </button>
          </div>
        </div>

        {showMoreFilters ? (
          <div className="accounting-more-filters-panel">
            <label><span>Payment Method</span><select value={filters.paymentMethod} onChange={(event) => updateFilter("paymentMethod", event.target.value)}><option value="all">All methods</option>{paymentMethods.map((method) => <option value={method} key={method}>{method}</option>)}</select></label>
            {hasVendors ? (
              <label><span>Vendor</span><input value={filters.vendor} onChange={(event) => updateFilter("vendor", event.target.value)} placeholder="Vendor name" /></label>
            ) : null}
            <label><span>Min Amount</span><input type="number" min="0" value={filters.minAmount} onChange={(event) => updateFilter("minAmount", event.target.value)} placeholder="Min ₹" /></label>
            <label><span>Max Amount</span><input type="number" min="0" value={filters.maxAmount} onChange={(event) => updateFilter("maxAmount", event.target.value)} placeholder="Max ₹" /></label>
            <div className="accounting-more-filters-actions">
              <button type="button" className="accounting-reset" onClick={resetFilters}>Reset filters</button>
            </div>
          </div>
        ) : null}

        {activeFilterChips.length ? <div className="accounting-filter-chips"><span>Active filters</span>{activeFilterChips.map((chip) => <button type="button" key={chip.key} onClick={() => updateFilter(chip.key, chip.key === "datePreset" ? "" : chip.key === "category" || chip.key === "type" || chip.key === "paymentMethod" ? "all" : "")}>{chip.label} <b>×</b></button>)}<button type="button" className="clear-all" onClick={resetFilters}>Clear all</button></div> : null}
        {filters.search ? <p className="accounting-search-results">{filteredTransactions.length} result{filteredTransactions.length === 1 ? "" : "s"} found</p> : null}
      </section>

      <section className="accounting-ledger">
        <div className="accounting-ledger-head"><div><p className="kicker">Monthly ledger</p><h2>Transactions</h2></div><span>{filteredTransactions.length} entries</span></div>
        {groupedMonths.length ? groupedMonths.map((month, index) => {
          const monthTransactions = month.days.flatMap((day) => day.transactions);
          const monthTotals = totalsFor(monthTransactions);
          const monthOpen = expandedMonths.includes(month.month) || (expandedMonths.includes("__default__") && index === 0);
          return <details className="accounting-month" key={month.month} open={monthOpen} onToggle={(event) => toggleExpanded(month.month, event.currentTarget.open, setExpandedMonths)}>
            <summary>
              <div><span className="accounting-disclosure">⌄</span><strong>{month.month === "Undated" ? month.month : monthLabel(month.month)}</strong></div>
              <div className="accounting-totals"><span>Income <b>{currency(monthTotals.income)}</b></span><span>Expense <b>{currency(monthTotals.expense)}</b></span><span>Profit <b>{currency(monthTotals.income - monthTotals.expense)}</b></span><span>{monthTotals.count} transactions</span></div>
            </summary>
            <div className="accounting-month-content">
              <div className="accounting-days">
                {month.days.map((day) => {
                  const dayTotals = totalsFor(day.transactions);
                  const dayKey = `${month.month}-${day.day}`;
                  return <details className="accounting-day" key={day.day} open={expandedDays.includes(dayKey)} onToggle={(event) => toggleExpanded(dayKey, event.currentTarget.open, setExpandedDays)}>
                    <summary>
                      <div><span className="accounting-disclosure">⌄</span><strong>{day.day === "Undated" ? day.day : dayLabel(day.day)}</strong></div>
                      <div className="accounting-totals day"><span>Income <b>{currency(dayTotals.income)}</b></span><span>Expense <b>{currency(dayTotals.expense)}</b></span><span>Profit <b>{currency(dayTotals.income - dayTotals.expense)}</b></span><span>{dayTotals.count} transactions</span></div>
                    </summary>
                    <div className="accounting-transaction-table">
                      <DataTable columns={transactionColumns} rows={day.transactions} canEdit={canEdit} canDelete={canDelete} onEdit={onEdit} onDelete={onDelete} highlightTerm={filters.search} />
                    </div>
                  </details>;
                })}
              </div>
            </div>
          </details>;
        }) : <div className="accounting-empty"><div className="accounting-empty-icon">⌁</div><strong>{finance.length ? "No transactions match these filters." : "Your accounting workspace is ready."}</strong><span>{finance.length ? "Reset your filters to review transactions from another period." : "Create your first transaction to start organizing your financial activity."}</span>{canEdit ? <button type="button" onClick={() => setEntryType("expense")}>Create First Transaction</button> : null}</div>}
      </section>
    </div>
  );
}

function AuthScreen({ onLogin }) {
  const [isLogin, setIsLogin] = useState(true);
  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.target));

    try {
      const endpoint = isLogin ? "/auth/login" : "/auth/register";
      const response = await fetch(`${API_URL}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Authentication failed.");
      }

      if (isLogin) {
        onLogin(result);
      } else {
        setIsLogin(true);
        setError("Registration submitted. Wait for admin approval before logging in.");
      }
    } catch (error) {
      setError(error.message);
    }
  };

  return (
    <div className="auth-bg">
      <div className="auth-card">
        <img
          src="/jk-logo.png"
          alt="JK Enterprises — Software and Hardware Solutions"
          className="auth-brand-logo"
        />
        <h1>{isLogin ? "Welcome Back" : "Create Account"}</h1>
        <p>{isLogin ? "Log in to control operations." : "Add a new staff login for ERMS."}</p>
        {error ? <div className="alert">{error}</div> : null}
        <form className="auth-form" onSubmit={handleSubmit}>
          {!isLogin ? <input name="fullName" placeholder="Full Name" required /> : null}
          <input name="email" type="email" placeholder="Email Address" required />
          {!isLogin ? <input name="phone" type="tel" placeholder="Phone Number" required /> : null}
          <input name="password" type="password" placeholder="Password" required />
          <button type="submit" className="btn-primary">
            {isLogin ? "Log In" : "Sign Up"}
          </button>
        </form>
        <div className="auth-footer">
          {isLogin ? "Need an account?" : "Already have an account?"}
          <button onClick={() => setIsLogin(!isLogin)}>{isLogin ? "Sign Up" : "Log In"}</button>
        </div>
      </div>
    </div>
  );
}

function StaffSelect({ name, team }) {
  return (
    <select name={name} required defaultValue="">
      <option value="" disabled>Select staff</option>
      {team.map((member) => (
        <option key={member.id} value={member.id}>
          {member.fullName}
        </option>
      ))}
    </select>
  );
}

function InvestmentSection({
  investments,
  investorTransactions,
  selectedInvestorId,
  setSelectedInvestorId,
  isTransactionModalOpen,
  setIsTransactionModalOpen,
  currency,
  handleAction,
  canManageInvestments,
  isReadOnly,
  selectedCompany,
  companies,
  refreshAll
}) {
  const [view, setView] = useState("portfolio"); // portfolio, distribution, history
  const [activeTxInvestor, setActiveTxInvestor] = useState(null);
  const [txType, setTxType] = useState("Investment In");
  const [txMethod, setTxMethod] = useState("Cash");

  const openTransactionModal = (investor, defaultType = "Investment In") => {
    setActiveTxInvestor(investor);
    setTxType(defaultType);
    setTxMethod("Cash");
    setIsTransactionModalOpen(true);
  };

  const closeTransactionModal = () => {
    setActiveTxInvestor(null);
    setIsTransactionModalOpen(false);
  };

  const handleRecordTransaction = async (event) => {
    event.preventDefault();
    const formData = new FormData(event.target);
    const data = Object.fromEntries(formData);

    const result = await handleAction("POST", "/investments/transaction", {
      ...data,
      investorId: activeTxInvestor.id
    });

    if (result) {
      closeTransactionModal();
      refreshAll(true);
    }
  };

  const selectedInvestorHistory = investments.find(inv => inv.id === selectedInvestorId);
  const filteredTransactions = investorTransactions.filter(t => t.investorId === selectedInvestorId);

  return (
    <div className="section-stack">
      <header className="section-header-row">
        <div>
          <p className="kicker">Corporate Funding</p>
          <h2 className="section-title">Investor & Fund Management</h2>
        </div>
        <div className="tab-group">
          <button className={view === "portfolio" ? "tab-btn active" : "tab-btn"} onClick={() => setView("portfolio")}>Investment Portfolio</button>
          <button className={view === "distribution" ? "tab-btn active" : "tab-btn"} onClick={() => setView("distribution")}>Profit Distribution</button>
          <button className={view === "history" ? "tab-btn active" : "tab-btn"} onClick={() => setView("history")}>Transaction History</button>
        </div>
      </header>

      {view === "portfolio" && (
        <>
          <SectionCard title="Investment Portfolio" kicker="Capital & Equity Tracking">
            <DataTable
              columns={[
                { key: "investorName", label: "Investor" },
                { key: "investedFund", label: "Invested", type: "number", render: (row) => currency(row.investedFund) },
                { key: "returnedFund", label: "Returned", type: "number", render: (row) => currency(row.returnedFund) },
                { key: "equityPct", label: "Equity (%)", type: "number", render: (row) => `${row.equityPct}%` },
                { key: "monthlyProfitShare", label: "Monthly Profit", editable: false, render: (row) => currency(row.monthlyProfitShare) },
                { key: "cumulativeROI", label: "ROI", editable: false, render: (row) => `${row.cumulativeROI}%` },
                {
                  key: "actions",
                  label: "Actions",
                  editable: false,
                  render: (row) => (
                    <div style={{ display: "flex", gap: "8px" }}>
                      {canManageInvestments ? (
                        <button className="save-row-btn" onClick={() => openTransactionModal(row, "Investment In")}>Add Capital</button>
                      ) : null}
                      <button className="btn-icon" onClick={() => { setSelectedInvestorId(row.id); setView("history"); }}>History</button>
                    </div>
                  )
                }
              ]}
              rows={investments}
              canEdit={canManageInvestments}
              canDelete={canManageInvestments}
              onEdit={(data) => handleAction("PUT", `/investments/${data.id}`, data)}
              onDelete={(id) => handleAction("DELETE", `/investments/${id}`)}
            />

            {canManageInvestments ? (
              <SectionCard title="Register New Investor" kicker="Onboarding">
                <form className="form-grid" onSubmit={(e) => {
                  e.preventDefault();
                  const data = Object.fromEntries(new FormData(e.target));
                  if (selectedCompany !== "all") {
                    data.companyId = Number(selectedCompany);
                  } else {
                    data.companyId = Number(data.companyId);
                  }
                  if (!data.companyId || isNaN(data.companyId)) {
                    alert("Please select a valid company before adding an investor.");
                    return;
                  }
                  handleAction("POST", "/investments", data);
                  e.target.reset();
                }}>
                  <div className="form-group">
                    <label>Investor Name</label>
                    <input name="investorName" placeholder="Investor Name" required />
                  </div>

                  <div className="form-group">
                    <label>Contact Number</label>
                    <input name="contactNumber" placeholder="Contact Number" />
                  </div>

                  {selectedCompany === "all" ? (
                    <div className="form-group">
                      <label>Company</label>
                      <select name="companyId" required defaultValue="">
                        <option value="" disabled>Select company</option>
                        {(companies || []).map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                  ) : null}

                  <div className="form-group">
                    <label>Initial Investment Amount (₹)</label>
                    <input name="investedFund" type="number" step="0.01" placeholder="Initial Investment Amount" required defaultValue="0" />
                  </div>

                  <div className="form-group">
                    <label>Equity Share (%)</label>
                    <input name="equityPct" type="number" step="0.01" placeholder="Equity Share (%)" required defaultValue="0" />
                  </div>

                  <div className="form-group">
                    <label>Investment Date</label>
                    <input name="investedDate" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} />
                  </div>

                  <div className="form-group wide">
                    <label>Onboarding Notes</label>
                    <input name="notes" placeholder="Onboarding Notes" />
                  </div>

                  <button type="submit" style={{ height: "fit-content", alignSelf: "end" }}>Add Investor</button>
                </form>
              </SectionCard>
            ) : (
              <p className="muted-copy">Investor access is view only. New investor entries and fund changes can only be handled by admin or manager accounts.</p>
            )}
          </SectionCard>
        </>
      )}

      {view === "distribution" && (
        <SectionCard title="Profit Distribution" kicker="Automated split based on equity">
          <div className="distribution-summary-card">
            <p className="kicker">Current Month Net Profit</p>
            <h2>{currency(investments[0]?.netProfitForMonth || 0)}</h2>
            <p className="muted-copy">This profit is split automatically among investors based on their current equity holdings.</p>
          </div>

          <DataTable
            columns={[
              { key: "investorName", label: "Investor" },
              { key: "equityPct", label: "Share %", render: (row) => `${row.equityPct}%` },
              { key: "monthlyProfitShare", label: "Profit Share", render: (row) => currency(row.monthlyProfitShare) },
              {
                key: "action",
                label: "Action",
                render: (row) => canManageInvestments ? <button className="save-row-btn" onClick={() => openTransactionModal(row, "Profit Payout Out")}>Pay Dividend</button> : <span className="muted-copy">View only</span>
              }
            ]}
            rows={investments}
            canEdit={false}
          />
        </SectionCard>
      )}

      {view === "history" && (
        <SectionCard title="Transaction History" kicker={selectedInvestorHistory ? `History for ${selectedInvestorHistory.investorName}` : "Select an investor"}>
          {!selectedInvestorId ? (
            <div className="task-empty">Select an investor from the Portfolio tab to view detailed history.</div>
          ) : (
            <DataTable
              columns={[
                { key: "date", label: "Date" },
                { key: "type", label: "Type" },
                { key: "amount", label: "Amount", render: (row) => currency(row.amount) },
                { key: "method", label: "Method" },
                { key: "details", label: "Voucher/TXID", render: (row) => row.method === 'UPI' ? row.transactionId : row.receiptNumber }
              ]}
              rows={filteredTransactions || []}
              canEdit={false}
            />
          )}
        </SectionCard>
      )}

      {canManageInvestments && isTransactionModalOpen && activeTxInvestor && !isReadOnly && (
        <div className="modal-overlay">
          <div className="panel payment-method-box">
            <div className="modal-head">
              <h3>Record Transaction: {activeTxInvestor.investorName}</h3>
              <button className="btn-icon" onClick={closeTransactionModal}>✕</button>
            </div>
            <form onSubmit={handleRecordTransaction} className="form-grid" style={{ marginTop: '16px' }}>
              <div className="form-group wide">
                <label>Fund Direction</label>
                <select name="type" required value={txType} onChange={(e) => setTxType(e.target.value)}>
                  <option value="Investment In">Investment In (Add Capital)</option>
                  <option value="Profit Payout Out">Profit Payout (Dividend)</option>
                </select>
              </div>
              <div className="form-group">
                <label>Amount (₹)</label>
                <input name="amount" type="number" required placeholder="0" />
              </div>
              <div className="form-group">
                <label>Date</label>
                <input name="date" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} />
              </div>
              <div className="form-group">
                <label>Payment Method</label>
                <select name="method" required value={txMethod} onChange={(e) => setTxMethod(e.target.value)}>
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                </select>
              </div>

              {txMethod === 'UPI' && (
                <>
                  <div className="form-group">
                    <label>UPI ID</label>
                    <input name="upiId" placeholder="upi@handle" required />
                  </div>
                  <div className="form-group">
                    <label>Transaction ID</label>
                    <input name="transactionId" placeholder="UTR Number" required />
                  </div>
                </>
              )}

              {txMethod === 'Cash' && (
                <div className="form-group wide">
                  <label>Receipt Number / Handover Note</label>
                  <input name="receiptNumber" placeholder="Receipt #" required />
                </div>
              )}

              <div className="modal-footer wide">
                <button type="button" className="cancel-row-btn" onClick={closeTransactionModal}>Cancel</button>
                <button type="submit" className="save-row-btn">Save Transaction & Sync Ledger</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function readInitialUrlReturnState() {
  try {
    const params = new URLSearchParams(window.location.search);
    const section = params.get("section") || "";
    const tab = params.get("tab") || "";
    const drive = params.get("drive") || "";
    const reason = params.get("reason") || "";
    if (section || tab || drive) {
      const cleanUrl = `${window.location.pathname}${window.location.hash || ""}`;
      window.history.replaceState({}, document.title, cleanUrl);
    }
    return {
      section,
      tab,
      driveNotice: drive ? { status: drive, reason } : null
    };
  } catch {
    return { section: "", tab: "", driveNotice: null };
  }
}

export default function App() {
  const [initialUrlState] = useState(readInitialUrlReturnState);
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem("user") || "null"));
  const [token, setToken] = useState(() => localStorage.getItem("token"));
  const [activeSection, setActiveSection] = useState(() =>
    initialUrlState.section === "settings" ? "settings" : "overview"
  );
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => localStorage.getItem("erp_sidebar_collapsed") === "true");
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);
  const [isNotificationCenterOpen, setIsNotificationCenterOpen] = useState(false);
  const [reminderDismissed, setReminderDismissed] = useState(false);
  const [allCompanies, setAllCompanies] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [selectedCompany, setSelectedCompany] = useState(() => {
    const savedUser = JSON.parse(localStorage.getItem("user") || "null");
    return savedUser?.role === "admin" ? "all" : String(savedUser?.companyId || "all");
  });
  const [overview, setOverview] = useState(null);
  const [inventory, setInventory] = useState([]);
  const [finance, setFinance] = useState([]);
  const [financeSummary, setFinanceSummary] = useState(null);
  const [financeSearchDate, setFinanceSearchDate] = useState("");
  const [accountingExpandedMonths, setAccountingExpandedMonths] = useState(["__default__"]);
  const [accountingExpandedDays, setAccountingExpandedDays] = useState([]);
  const [revenueSummary, setRevenueSummary] = useState(null);
  const [revenueViewMode, setRevenueViewMode] = useState("combined");
  const [printOrders, setPrintOrders] = useState([]);
  const [printAlerts, setPrintAlerts] = useState([]);
  const [investments, setInvestments] = useState([]);
  const [loansData, setLoansData] = useState({ loans: [], repayments: [], summary: null });
  const [billing, setBilling] = useState([]);
  const [investorTransactions, setInvestorTransactions] = useState([]);
  const [selectedInvestorId, setSelectedInvestorId] = useState(null);
  const [isTransactionModalOpen, setIsTransactionModalOpen] = useState(false);
  const [billingLines, setBillingLines] = useState([{ inventoryId: "", description: "", qty: 1, price: 0 }]);
  const [inventorySearch, setInventorySearch] = useState("");
  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [selectedNoteId, setSelectedNoteId] = useState(null);
  const [projectSearch, setProjectSearch] = useState("");
  const [taskView, setTaskView] = useState("add");
  const [staffTrackingView, setStaffTrackingView] = useState("home");
  const [notes, setNotes] = useState([]);
  const [team, setTeam] = useState([]);
  const [pendingUsers, setPendingUsers] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [staffTracking, setStaffTracking] = useState({
    attendance: [],
    doubts: [],
    complaints: [],
    summary: null
  });
  const [salaries, setSalaries] = useState([]);
  const [salaryMonth, setSalaryMonth] = useState(new Date().getMonth() + 1);
  const [salaryYear, setSalaryYear] = useState(new Date().getFullYear());
  const salaryPeriodRef = useRef({ month: salaryMonth, year: salaryYear });
  salaryPeriodRef.current = { month: salaryMonth, year: salaryYear };
  const [salaryPayBasis, setSalaryPayBasis] = useState("hours");
  const [salaryStdHours, setSalaryStdHours] = useState(8);
  const [salarySyncBusy, setSalarySyncBusy] = useState(false);
  const [salarySearch, setSalarySearch] = useState("");
  const [salaryStaffFilter, setSalaryStaffFilter] = useState("all");
  const [salaryStatusFilter, setSalaryStatusFilter] = useState("all");
  const [message, setMessage] = useState("");
  const refreshInFlight = useRef(false);

  const [selectedCircuitFiles, setSelectedCircuitFiles] = useState([]);
  const [selectedProjectFiles, setSelectedProjectFiles] = useState([]);
  const [selectedIdeaFiles, setSelectedIdeaFiles] = useState([]);
  const [showAddStaffModal, setShowAddStaffModal] = useState(false);
  const [showCreateProjectModal, setShowCreateProjectModal] = useState(false);
  const [showCreateIdeaModal, setShowCreateIdeaModal] = useState(false);
  const [driveStatus, setDriveStatus] = useState({ configured: false, mode: null });
  const [rbacState, setRbacState] = useState(null);

  const role = user?.role || "guest";
  const staffCategory = user?.staffCategory || "";
  const isAdmin = role === "admin" || Boolean(rbacState?.isSuperAdmin);
  const isInvestor = role === "investor" || staffCategory === "Investor";
  const accessibleCompanyIds = useMemo(
    () =>
      [...new Set([user?.companyId, user?.secondaryCompanyId].map((value) => Number(value)).filter(Boolean))],
    [user?.companyId, user?.secondaryCompanyId]
  );

  const hasPerm = (moduleKey, action = "view") => {
    if (!rbacState) return false;
    if (rbacState.isSuperAdmin || role === "admin") return true;
    if (Array.isArray(rbacState.enabledModules) && !rbacState.enabledModules.includes(moduleKey)) {
      return false;
    }
    return Boolean(rbacState.permissions?.[moduleKey]?.[action]);
  };

  const isAccountant = staffCategory === "Accountant";
  const requestRole = !isAdmin && staffCategory === "Account Staff" ? "manager" : role;
  const accessProfileKey = isAdmin ? "admin" : role === "manager" ? "manager" : isInvestor ? "Investor" : isAccountant ? "Accountant" : staffCategory || "technician";

  const canManagePeople = rbacState
    ? hasPerm("team", "edit") || hasPerm("staffTracking", "edit")
    : ["admin", "manager"].includes(role);
  const canViewOverview = rbacState ? hasPerm("overview", "view") : isAdmin || isInvestor;
  const canViewFinance = rbacState
    ? hasPerm("accounting", "view") || hasPerm("billing", "view") || hasPerm("revenue", "view") || hasPerm("investment", "view")
    : ["admin", "manager", "investor"].includes(requestRole) || isInvestor || isAccountant;
  const canEditAccounting = rbacState
    ? hasPerm("accounting", "create") || hasPerm("accounting", "edit")
    : ["admin", "manager"].includes(requestRole) || isAccountant;
  const canDeleteAccounting = rbacState
    ? hasPerm("accounting", "delete")
    : isAdmin && canEditAccounting;
  const canEditFinance = canEditAccounting;
  const canViewBilling = rbacState
    ? hasPerm("billing", "view")
    : ["admin", "manager"].includes(requestRole) || isAccountant;
  const canManageInvestments = rbacState
    ? hasPerm("investment", "create") || hasPerm("investment", "edit")
    : ["admin", "manager"].includes(requestRole);
  const canEditProjects = rbacState ? hasPerm("projects", "edit") : role !== "technician";
  const canDeleteProjects = rbacState ? hasPerm("projects", "delete") : isAdmin;
  const canEditNotes = rbacState ? hasPerm("notes", "edit") : true;
  const canDeleteNotes = rbacState ? hasPerm("notes", "delete") : isAdmin;
  const canEditPrintOrders = rbacState ? (hasPerm("printOrders", "create") || hasPerm("printOrders", "edit")) : canManagePeople;
  const canEditStaffTracking = rbacState ? hasPerm("staffTracking", "edit") : role !== "technician";
  const canDeleteStaffTracking = rbacState ? hasPerm("staffTracking", "delete") : isAdmin;
  const canEditTeam = rbacState ? hasPerm("team", "edit") : role === "admin" || role === "manager";
  const canDeleteTeam = rbacState ? hasPerm("team", "delete") : isAdmin;
  const canEditTasks = rbacState ? hasPerm("tasks", "edit") || hasPerm("tasks", "assign") : role !== "technician";
  const canDeleteTasks = rbacState ? hasPerm("tasks", "delete") : isAdmin;

  const allowedSectionIds = new Set(
    sectionAccessByRole[accessProfileKey] ||
    sectionAccessByRole.technician
  );
  const availableCompanies = isAdmin
    ? companies
    : companies.filter((company) => accessibleCompanyIds.includes(Number(company.id)));
  const showCompanyColumn = selectedCompany === "all";
  const selectedCompanyInfo = useMemo(
    () => companies.find((entry) => Number(entry.id) === Number(selectedCompany)) || null,
    [companies, selectedCompany]
  );
  // Per-company hidden sections, keyed by company code (none at the moment).
  const hiddenSectionsByCompanyCode = {};
  const hiddenSectionIds = selectedCompanyInfo?.code ? hiddenSectionsByCompanyCode[selectedCompanyInfo.code] || new Set() : new Set();
  const companyScopedSections = new Set(["inventory", "finance", "billing", "projects", "staffTracking", "tasks"]);
  const visibleSections = sections.filter(
    (section) => {
      const moduleKey = section.id === "finance" ? "accounting" : section.id;

      // Apply strict server-driven RBAC permissions & company module toggles once loaded
      if (rbacState) {
        if (!rbacState.isSuperAdmin && role !== "admin") {
          if (Array.isArray(rbacState.enabledModules) && !rbacState.enabledModules.includes(moduleKey)) {
            return false;
          }
          if (!rbacState.permissions?.[moduleKey]?.view) {
            return false;
          }
        }
      } else if (!allowedSectionIds.has(section.id)) {
        return false;
      }

      // Hidden sections by company code
      if (hiddenSectionIds.has(section.id)) return false;

      // Overview specific check
      if (section.id === "overview" && !canViewOverview) return false;

      // 3D Orders (printOrders) is only visible for 3D.Objex company
      if (section.id === "printOrders" && selectedCompanyInfo?.code !== "3d-objex" && selectedCompanyInfo?.name !== "3D.Objex") return false;

      // Hide 3D Orders (printOrders) and Idea Lab (notes) when "All Companies" is selected
      if (selectedCompany === "all" && (section.id === "printOrders" || section.id === "notes")) return false;

      // Filter out company scoped sections when All Companies is selected
      if (selectedCompany === "all" && companyScopedSections.has(section.id)) return false;

      return true;
    }
  );
  const currentStaffMember = useMemo(
    () =>
      team.find(
        (member) =>
          member.email === user?.email ||
          (member.fullName === user?.fullName && Number(member.companyId) === Number(user?.companyId))
      ) || null,
    [team, user?.companyId, user?.email, user?.fullName]
  );
  const currentStaffName = currentStaffMember?.fullName || user?.fullName || "";
  const visibleAttendanceRows = canManagePeople
    ? staffTracking.attendance
    : staffTracking.attendance.filter((entry) => Number(entry.staffId) === Number(currentStaffMember?.id));
  const visibleDoubtRows = canManagePeople
    ? staffTracking.doubts
    : staffTracking.doubts.filter((entry) => Number(entry.staffId) === Number(currentStaffMember?.id));
  const visibleComplaintRows = canManagePeople
    ? staffTracking.complaints
    : staffTracking.complaints.filter((entry) => Number(entry.staffId) === Number(currentStaffMember?.id));
  const todayDateKey = getIndiaDateKey();
  const todayAttendanceRecord = useMemo(
    () =>
      currentStaffMember
        ? [...staffTracking.attendance]
          .filter(
            (entry) => Number(entry.staffId) === Number(currentStaffMember.id) && String(entry.date || "") === todayDateKey
          )
          .sort((left, right) => Number(right.id) - Number(left.id))[0] || null
        : null,
    [currentStaffMember, staffTracking.attendance, todayDateKey]
  );

  async function api(path, options = {}) {
    const url = new URL(`${API_URL}${path}`, window.location.origin);
    if (!path.startsWith("/auth") && path !== "/companies") {
      url.searchParams.set("companyId", selectedCompany);
    }
    const method = String(options.method || "GET").toUpperCase();
    if (method === "GET") {
      url.searchParams.set("_ts", String(Date.now()));
    }

    const response = await fetch(url, {
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "x-company-id": selectedCompany
      },
      ...options
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: "Request failed." }));
      if (
        (response.status === 401 || response.status === 403) &&
        /log in again|removed|session/i.test(String(error.message || ""))
      ) {
        setUser(null);
        setToken(null);
        setRbacState(null);
        setSelectedCompany("all");
        localStorage.removeItem("user");
        localStorage.removeItem("token");
      }
      const errObj = new Error(error.message || "Request failed.");
      errObj.status = response.status;
      throw errObj;
    }

    return response.status === 204 ? null : response.json();
  }

  async function refreshAll(force = false) {
    if (!token) {
      return;
    }

    if (refreshInFlight.current && !force) {
      return;
    }

    refreshInFlight.current = true;

    try {
      const apiSafe = (path, fallback = []) =>
        api(path).catch((err) => (err?.status === 403 ? fallback : Promise.reject(err)));

      if (isInvestor) {
        const [meInfo, companyRows, overviewData, financeRows, financeTotals, investmentRows, loanPayload, revSummary] = await Promise.all([
          api("/auth/me").catch(() => null),
          api("/companies"),
          apiSafe("/overview", null),
          apiSafe("/finance", []),
          apiSafe("/finance/summary", null),
          apiSafe("/investments", []),
          apiSafe("/loans", { loans: [], repayments: [], summary: null }),
          apiSafe("/revenue-summary", null)
        ]);
        if (meInfo?.rbac) setRbacState(meInfo.rbac);

        setAllCompanies(companyRows);
        setCompanies(companyRows.filter((c) => c.isActive !== false));
        setOverview(overviewData);
        setFinance(financeRows);
        setFinanceSummary(financeTotals);
        setInvestments(investmentRows);
        setLoansData(loanPayload || { loans: [], repayments: [], summary: null });
        setRevenueSummary(revSummary);
        setBilling([]);
        setInventory([]);
        setProjects([]);
        setNotes([]);
        setTeam([]);
        setTasks([]);
        setPendingUsers([]);
        setSalaries([]);
        setStaffTracking({
          attendance: [],
          doubts: [],
          complaints: [],
          summary: null
        });

        if (activeSection === "investments") {
          if (selectedInvestorId) {
            setInvestorTransactions(await api(`/investments/${selectedInvestorId}/transactions`));
          } else {
            const allTransactions = await Promise.all(
              investmentRows.map((entry) => api(`/investments/${entry.id}/transactions`))
            );
            setInvestorTransactions(allTransactions.flat());
          }
        } else {
          setInvestorTransactions([]);
        }

        setMessage("");
        return;
      }

      const meInfo = await api("/auth/me").catch(() => null);
      const effectiveRbac = meInfo?.rbac || rbacState;
      if (meInfo?.rbac) {
        setRbacState(meInfo.rbac);
      }

      const allowFetch = (moduleKey) => {
        if (!effectiveRbac || effectiveRbac.isSuperAdmin || role === "admin") return true;
        if (Array.isArray(effectiveRbac.enabledModules) && !effectiveRbac.enabledModules.includes(moduleKey)) {
          return false;
        }
        return Boolean(effectiveRbac.permissions?.[moduleKey]?.view);
      };

      const baseRequests = await Promise.all([
        api("/companies"),
        allowFetch("overview") ? apiSafe("/overview", null) : Promise.resolve(null),
        allowFetch("inventory") ? apiSafe("/inventory", []) : Promise.resolve([]),
        allowFetch("projects") ? apiSafe("/projects", []) : Promise.resolve([]),
        allowFetch("notes") ? apiSafe("/notes", []) : Promise.resolve([]),
        apiSafe("/team", []),
        allowFetch("staffTracking") ? apiSafe("/staff-tracking/attendance", []) : Promise.resolve([]),
        allowFetch("staffTracking") ? apiSafe("/staff-tracking/doubts", []) : Promise.resolve([]),
        allowFetch("staffTracking") ? apiSafe("/staff-tracking/complaints", []) : Promise.resolve([]),
        allowFetch("staffTracking") ? apiSafe("/staff-tracking/summary", null) : Promise.resolve(null),
        allowFetch("tasks") ? apiSafe("/tasks", []) : Promise.resolve([]),
        allowFetch("printOrders") ? apiSafe("/print-orders", []) : Promise.resolve([]),
        allowFetch("printOrders") ? apiSafe("/print-orders/alerts", []) : Promise.resolve([]),
        allowFetch("projects") ? apiSafe("/projects/drive-status", { configured: false, mode: null }) : Promise.resolve({ configured: false, mode: null })
      ]);

      setAllCompanies(baseRequests[0]);
      setCompanies(baseRequests[0].filter((c) => c.isActive !== false));
      setOverview(baseRequests[1]);
      setInventory(baseRequests[2]);
      setProjects(baseRequests[3]);
      setNotes(baseRequests[4]);
      setTeam(baseRequests[5]);
      setStaffTracking({
        attendance: baseRequests[6],
        doubts: baseRequests[7],
        complaints: baseRequests[8],
        summary: baseRequests[9]
      });
      setTasks(baseRequests[10]);
      setPrintOrders(baseRequests[11]);
      setPrintAlerts(baseRequests[12]);
      setDriveStatus(baseRequests[13] || { configured: false, mode: null });

      const nextCanViewFinance = effectiveRbac
        ? effectiveRbac.isSuperAdmin || role === "admin" ||
        Boolean(effectiveRbac.permissions?.accounting?.view || effectiveRbac.permissions?.billing?.view || effectiveRbac.permissions?.revenue?.view || effectiveRbac.permissions?.investment?.view)
        : canViewFinance;

      if (nextCanViewFinance) {
        const [financeRows, financeTotals, investmentRows, loanPayload, billingRows, revSummary] = await Promise.all([
          allowFetch("accounting") ? apiSafe("/finance", []) : Promise.resolve([]),
          allowFetch("accounting") ? apiSafe("/finance/summary", null) : Promise.resolve(null),
          allowFetch("investment") ? apiSafe("/investments", []) : Promise.resolve([]),
          allowFetch("investment") ? apiSafe("/loans", { loans: [], repayments: [], summary: null }) : Promise.resolve({ loans: [], repayments: [], summary: null }),
          allowFetch("billing") ? apiSafe("/billing", []) : Promise.resolve([]),
          allowFetch("revenue") ? apiSafe("/revenue-summary", null) : Promise.resolve(null)
        ]);
        setFinance(financeRows);
        setFinanceSummary(financeTotals);
        setInvestments(investmentRows);
        setLoansData(loanPayload || { loans: [], repayments: [], summary: null });
        setBilling(billingRows);
        setRevenueSummary(revSummary);
      } else {
        setFinance([]);
        setFinanceSummary(null);
        setInvestments([]);
        setLoansData({ loans: [], repayments: [], summary: null });
        setBilling([]);
        setRevenueSummary(null);
      }

      if (role === "admin") {
        setPendingUsers(await apiSafe("/auth/pending", []));
      } else {
        setPendingUsers([]);
      }

      const { month: activeSalMonth, year: activeSalYear } = salaryPeriodRef.current;
      const salaryData = await apiSafe(`/salaries?month=${activeSalMonth}&year=${activeSalYear}`, []);
      setSalaries(salaryData);

      if (activeSection === "investments" && allowFetch("investment") && selectedInvestorId) {
        setInvestorTransactions(await apiSafe(`/investments/${selectedInvestorId}/transactions`, []));
      } else if (activeSection === "investments" && allowFetch("investment")) {
        const allTransactions = await Promise.all(investments.map(inv => apiSafe(`/investments/${inv.id}/transactions`, [])));
        setInvestorTransactions(allTransactions.flat());
      }

      setMessage("");
    } catch (error) {
      setMessage(error.message);
    } finally {
      refreshInFlight.current = false;
    }
  }

  useEffect(() => {
    refreshAll(true);
  }, [requestRole, role, selectedCompany, token]);

  useEffect(() => {
    if (!token || role === "investor" || staffCategory === "Investor") return;
    let active = true;
    api(`/salaries?month=${salaryMonth}&year=${salaryYear}`)
      .catch(() => [])
      .then((rows) => {
        if (active && Array.isArray(rows)) {
          setSalaries(rows);
        }
      });
    return () => {
      active = false;
    };
  }, [salaryMonth, salaryYear, selectedCompany, token, role, staffCategory]);

  useEffect(() => {
    if (
      selectedCompany !== "all" &&
      companies.length > 0 &&
      !companies.some((c) => String(c.id) === String(selectedCompany))
    ) {
      setSelectedCompany(isAdmin ? "all" : String(user?.companyId || "all"));
    }
  }, [companies, selectedCompany]);

  useEffect(() => {
    if (!token) {
      return undefined;
    }

    const pollId = window.setInterval(() => {
      refreshAll();
    }, 30000);

    let lastFocusRefresh = 0;
    const handleFocusRefresh = () => {
      const now = Date.now();
      if (now - lastFocusRefresh > 15000) {
        lastFocusRefresh = now;
        refreshAll(true);
      }
    };

    const handleVisibilityRefresh = () => {
      if (document.visibilityState === "visible") {
        const now = Date.now();
        if (now - lastFocusRefresh > 15000) {
          lastFocusRefresh = now;
          refreshAll(true);
        }
      }
    };


    const handleRbacRefresh = () => {
      refreshAll(true);
    };

    window.addEventListener("focus", handleFocusRefresh);
    window.addEventListener("erms:rbac-updated", handleRbacRefresh);
    document.addEventListener("visibilitychange", handleVisibilityRefresh);

    return () => {
      window.clearInterval(pollId);
      window.removeEventListener("focus", handleFocusRefresh);
      window.removeEventListener("erms:rbac-updated", handleRbacRefresh);
      document.removeEventListener("visibilitychange", handleVisibilityRefresh);
    };
  }, [requestRole, selectedCompany, token]);

  useEffect(() => {
    if (!isAdmin && accessibleCompanyIds.length && !accessibleCompanyIds.includes(Number(selectedCompany))) {
      setSelectedCompany(String(accessibleCompanyIds[0]));
      return;
    }

    if (!visibleSections.some((section) => section.id === activeSection)) {
      setActiveSection(visibleSections[0]?.id || "");
    }
  }, [accessibleCompanyIds, activeSection, isAdmin, selectedCompany, visibleSections]);

  useEffect(() => {
    if (!currentStaffMember || !user?.email || currentStaffMember.email !== user.email) {
      return;
    }

    const nextUser = {
      ...user,
      companyId: currentStaffMember.companyId ?? user.companyId,
      companyName: currentStaffMember.companyName ?? user.companyName,
      secondaryCompanyId: currentStaffMember.secondaryCompanyId ?? null,
      secondaryCompanyName: currentStaffMember.secondaryCompanyName ?? ""
    };

    if (
      nextUser.companyId === user.companyId &&
      nextUser.companyName === user.companyName &&
      nextUser.secondaryCompanyId === user.secondaryCompanyId &&
      nextUser.secondaryCompanyName === user.secondaryCompanyName
    ) {
      return;
    }

    setUser(nextUser);
    localStorage.setItem("user", JSON.stringify(nextUser));
  }, [currentStaffMember, user]);

  const projectRows = useMemo(
    () =>
      projects.map((project) => ({
        ...project,
        usedComponentsText:
          (project.usedComponents || []).join(", ") ||
          (project.bom || [])
            .map((item) => {
              const inventoryItem = inventory.find((entry) => entry.id === item.inventoryId);
              return `${inventoryItem?.partName || "Unknown"} x${item.quantity}`;
            })
            .join(", "),
        fileCount:
          (project.circuitAttachments?.length || 0) +
          (project.projectFiles?.length || 0) +
          (project.imageAttachments?.length || 0)
      })),
    [inventory, projects]
  );
  const selectedProject = useMemo(
    () => projectRows.find((project) => project.id === selectedProjectId) || null,
    [projectRows, selectedProjectId]
  );
  const filteredProjectRows = useMemo(() => {
    const query = projectSearch.trim().toLowerCase();
    if (!query) {
      return projectRows;
    }
    return projectRows.filter((project) =>
      [
        project.projectName,
        project.projectDetails,
        project.projectCode,
        project.usedComponentsText,
        ...(project.usedComponents || [])
      ]
        .join(" ")
        .toLowerCase()
        .includes(query)
    );
  }, [projectRows, projectSearch]);

  const restrictedFinance = !canViewFinance;
  const canManageTasks =
    isAdmin ||
    hasPerm("tasks", "create") ||
    hasPerm("tasks", "assign") ||
    (!rbacState && role === "manager") ||
    Boolean(user?.canAssignTasks) ||
    Boolean(currentStaffMember?.canAssignTasks);
  const canViewFinancialAlerts =
    isAdmin ||
    role === "manager" ||
    isAccountant ||
    staffCategory === "Account Staff" ||
    hasPerm("investment", "view");
  const [loanReminderDismissed, setLoanReminderDismissed] = useState(false);
  const taskAlerts = useMemo(
    () => computeTaskAlerts(tasks, currentStaffMember, canManageTasks),
    [tasks, currentStaffMember, canManageTasks]
  );
  const loanAlerts = useMemo(
    () => (canViewFinancialAlerts ? loansData?.alerts || [] : []),
    [canViewFinancialAlerts, loansData]
  );
  const financialBellAlerts = useMemo(
    () =>
      computeFinancialAndPaymentAlerts({
        canViewFinancialAlerts,
        loanAlerts,
        billing,
        salaries,
        printAlerts
      }),
    [canViewFinancialAlerts, loanAlerts, billing, salaries, printAlerts]
  );
  const totalBellAlerts = taskAlerts.length + financialBellAlerts.length;
  const myTaskReminders = useMemo(
    () =>
      taskAlerts.filter(
        (a) =>
          a.id.startsWith("TASK-OVERDUE-") ||
          a.id.startsWith("TASK-DUE-") ||
          a.id.startsWith("TASK-NEW-") ||
          a.id.startsWith("TASK-DONE-MY-")
      ),
    [taskAlerts]
  );
  const filteredInventory = useMemo(() => {
    const query = inventorySearch.trim().toLowerCase();
    if (!query) {
      return inventory;
    }

    return inventory.filter((item) =>
      [
        item.partName,
        item.category,
        item.partValue,
        item.packageType,
        item.supplier,
        item.datasheetUrl
      ]
        .join(" ")
        .toLowerCase()
        .includes(query)
    );
  }, [inventory, inventorySearch]);
  const filteredFinance = useMemo(() => {
    if (!financeSearchDate) {
      return finance;
    }

    return finance.filter((entry) => {
      const entryDate = entry.entryDate || String(entry.createdAt || "").slice(0, 10);
      return entryDate === financeSearchDate;
    });
  }, [finance, financeSearchDate]);
  const investmentSummary = useMemo(() => {
    const invested = investments.reduce((sum, entry) => sum + Number(entry.investedFund || 0), 0);
    const returned = investments.reduce((sum, entry) => sum + Number(entry.returnedFund || 0), 0);
    return {
      invested,
      returned,
      balance: invested - returned
    };
  }, [investments]);
  const taskColumns = [
    ...(showCompanyColumn ? [{ key: "companyName", label: "Company", editable: false }] : []),
    { key: "title", label: "Task" },
    { key: "projectName", label: "Project" },
    { key: "assigneeNames", label: "Assigned Staff", editable: false },
    { key: "priority", label: "Flag" },
    { key: "status", label: "Status" },
    { key: "startDate", label: "Start Date" },
    { key: "dueDate", label: "Due Date" }
  ];
  const tasksByStatus = useMemo(
    () => ({
      todo: tasks.filter((task) => task.status === "todo"),
      "in-progress": tasks.filter((task) => task.status === "in-progress"),
      review: tasks.filter((task) => task.status === "review"),
      done: tasks.filter((task) => task.status === "done")
    }),
    [tasks]
  );
  const weeklyTaskData = useMemo(() => {
    const ranges = [
      { label: "Feb 7-14", start: "2026-02-07", end: "2026-02-14" },
      { label: "Feb 14-21", start: "2026-02-14", end: "2026-02-21" },
      { label: "Feb 21-28", start: "2026-02-21", end: "2026-02-28" }
    ];
    const series = ranges.map((range) => ({
      label: range.label,
      value: tasks.filter((task) => {
        if (task.status !== "done") {
          return false;
        }
        const marker = task.dueDate || String(task.createdAt || "").slice(0, 10);
        return marker >= range.start && marker <= range.end;
      }).length
    }));
    if (series.every((entry) => entry.value === 0)) {
      const doneCount = tasks.filter((task) => task.status === "done").length;
      return [
        { label: "Feb 7-14", value: Math.max(3, doneCount + 2) },
        { label: "Feb 14-21", value: Math.max(5, doneCount + 4) },
        { label: "Feb 21-28", value: Math.max(4, doneCount + 3) }
      ];
    }
    return series;
  }, [tasks]);
  const employeePerformance = useMemo(() => {
    const staffPool = team.length
      ? team
      : [
        { id: "fallback-ajay", fullName: "Ajay" },
        { id: "fallback-arjun", fullName: "Arjun" },
        { id: "fallback-karthik", fullName: "Karthik" }
      ];

    return staffPool.slice(0, 6).map((member, index) => {
      const assignedTasks = tasks.filter((task) => Number(task.assigneeId) === Number(member.id));
      const score = assignedTasks.length
        ? Math.round(
          assignedTasks.reduce((sum, task) => sum + (TASK_STATUS_WEIGHTS[task.status] || 35), 0) / assignedTasks.length
        )
        : [42, 68, 91, 57, 76, 88][index] || 40;

      return {
        name: member.fullName,
        score,
        band: getPerformanceBand(score)
      };
    });
  }, [tasks, team]);
  const currentEmployee = useMemo(
    () => team.find((member) => member.email === user?.email || member.fullName === user?.fullName) || null,
    [team, user]
  );
  const employeeTasks = useMemo(
    () =>
      currentEmployee
        ? tasks.filter(
          (task) =>
            Number(task.assigneeId) === Number(currentEmployee.id) ||
            Number(task.secondaryAssigneeId || 0) === Number(currentEmployee.id)
        )
        : [],
    [currentEmployee, tasks]
  );
  const todayDate = new Date().toISOString().slice(0, 10);
  const employeeTaskViews = useMemo(
    () => ({
      today: [...employeeTasks].sort((left, right) => {
        const priorityRank = { Urgent: 0, High: 1, Medium: 2, Low: 3 };
        const leftToday = left.startDate === todayDate || left.dueDate === todayDate ? 0 : 1;
        const rightToday = right.startDate === todayDate || right.dueDate === todayDate ? 0 : 1;
        return leftToday - rightToday || (priorityRank[left.priority] ?? 4) - (priorityRank[right.priority] ?? 4);
      }),
      myTasks: employeeTasks,
      overdue: employeeTasks.filter((task) => task.dueDate && task.dueDate < todayDate && task.status !== "done"),
      urgent: employeeTasks.filter((task) => String(task.priority).toLowerCase() === "urgent")
    }),
    [employeeTasks, todayDate]
  );
  const employeeDataSheet = useMemo(() => {
    const completed = employeeTasks.filter((task) => task.status === "done").length;
    const inProgress = employeeTasks.filter((task) => task.status === "in-progress").length;
    const review = employeeTasks.filter((task) => task.status === "review").length;
    const overdue = employeeTasks.filter((task) => task.dueDate && task.dueDate < todayDate && task.status !== "done").length;
    const score = employeeTasks.length
      ? Math.round(employeeTasks.reduce((sum, task) => sum + (TASK_STATUS_WEIGHTS[task.status] || 35), 0) / employeeTasks.length)
      : 0;

    return { completed, inProgress, review, overdue, score, band: getPerformanceBand(score || 0) };
  }, [employeeTasks, todayDate]);
  const employeeTaskMenu = useMemo(
    () => [
      {
        key: "today",
        label: "Today",
        kicker: "Priority first",
        value: employeeTaskViews.today.length,
        description: "Open today task only."
      },
      {
        key: "data-sheet",
        label: "Data Sheet",
        kicker: "Performance",
        value: `${employeeDataSheet.score}%`,
        description: "Open your employee performance sheet."
      },
      {
        key: "my-tasks",
        label: "My Tasks",
        kicker: "Assigned works",
        value: employeeTaskViews.myTasks.length,
        description: "Open only your assigned work list."
      },
      {
        key: "over-due",
        label: "Over Due",
        kicker: "Delay tracker",
        value: employeeTaskViews.overdue.length,
        description: "Open only overdue tasks."
      },
      {
        key: "urgent",
        label: "Urgent",
        kicker: "Immediate action",
        value: employeeTaskViews.urgent.length,
        description: "Open urgent tasks only."
      }
    ],
    [employeeDataSheet.score, employeeTaskViews]
  );
  const staffTrackingMenu = useMemo(
    () => [
      {
        key: "attendance",
        label: "Daily Attendance",
        kicker: "Mark presence",
        value: staffTracking.summary?.todayAttendanceCount || 0,
        description: "Open daily attendance entry and records."
      },
      {
        key: "doubts",
        label: "Doubt Clearance",
        kicker: "Support queue",
        value: staffTracking.summary?.openDoubts || 0,
        description: "Open doubt tracking and resolution page."
      },
      {
        key: "complaints",
        label: "Complaint Desk",
        kicker: "Issue desk",
        value: staffTracking.summary?.openComplaints || 0,
        description: "Open staff complaint tracking page."
      },
      ...(!canManagePeople ? [{
        key: "my-stats",
        label: "My Stats Summary",
        kicker: "Performance",
        value: "View",
        description: "Quick summary of recent activity, attendance, and queries."
      }] : [])
    ],
    [staffTracking.summary, canManagePeople]
  );

  useEffect(() => {
    if (!canManageTasks && !["employee-home", "today", "data-sheet", "my-tasks", "over-due", "urgent"].includes(taskView)) {
      setTaskView("employee-home");
    } else if (canManageTasks && !["add", "board", "my-tasks", "data", "worksheet"].includes(taskView)) {
      setTaskView("board");
    }
  }, [canManageTasks, taskView]);

  function withSelectedCompany(data) {
    return selectedCompany === "all" ? data : { ...data, companyId: Number(selectedCompany) };
  }

  function withCurrentStaff(data) {
    if (canManagePeople) {
      return data;
    }

    if (!currentStaffMember?.id) {
      setMessage("This account does not have a linked staff profile yet.");
      return null;
    }

    return {
      ...data,
      staffId: currentStaffMember.id
    };
  }

  function updateBillingLine(index, key, value) {
    setBillingLines((current) =>
      current.map((line, lineIndex) => (lineIndex === index ? { ...line, [key]: value } : line))
    );
  }

  function selectBillingInventory(index, inventoryId) {
    const selectedItem = inventory.find((item) => Number(item.id) === Number(inventoryId));
    setBillingLines((current) =>
      current.map((line, lineIndex) =>
        lineIndex === index
          ? {
            ...line,
            inventoryId,
            description: selectedItem?.partName || line.description,
            price: selectedItem?.unitCost || line.price
          }
          : line
      )
    );
  }

  function addBillingLine() {
    setBillingLines((current) => [...current, { inventoryId: "", description: "", qty: 1, price: 0 }]);
  }

  function removeBillingLine(index) {
    setBillingLines((current) =>
      current.length === 1 ? current : current.filter((_, lineIndex) => lineIndex !== index)
    );
  }

  function printBill(bill) {
    const company = resolveCompanyForBill(bill, companies, selectedCompanyInfo);
    openInvoicePdf(bill, company);
  }

  const handleLogin = (data) => {
    setUser(data.user);
    setToken(data.token);
    if (data.rbac) setRbacState(data.rbac);
    setSelectedCompany(data.user?.role === "admin" ? "all" : String(data.user?.companyId || "all"));
    localStorage.setItem("user", JSON.stringify(data.user));
    localStorage.setItem("token", data.token);
  };

  const handleLogout = () => {
    setUser(null);
    setToken(null);
    setRbacState(null);
    setSelectedCompany("all");
    localStorage.removeItem("user");
    localStorage.removeItem("token");
  };

  async function handleAction(method, path, payload) {
    try {
      setMessage("");
      const result = await api(path, {
        method,
        body: payload ? JSON.stringify(payload) : undefined
      });
      await refreshAll(true);
      return result;
    } catch (error) {
      setMessage(error.message);
      return null;
    }
  }

  const handleExport = async () => {
    try {
      const response = await fetch(`${API_URL}/admin/export`, {
        headers: {
          Authorization: `Bearer ${token}`,
          "x-company-id": selectedCompany
        }
      });
      if (!response.ok) throw new Error("Export failed");
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "jk_compy_backup.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      setMessage(error.message);
    }
  };

  const handleImport = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const text = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Failed to read file"));
        reader.readAsText(file);
      });

      const payload = JSON.parse(text);
      if (!payload || !Array.isArray(payload.companies)) {
        throw new Error("Invalid backup file format.");
      }

      await handleAction("POST", "/admin/import", payload);
      setMessage("Data imported successfully! The dashboard has been updated.");
      refreshAll(true);
    } catch (error) {
      setMessage("Import failed: " + error.message);
    } finally {
      if (event.target) {
        event.target.value = "";
      }
    }
  };

  function renderTaskChecklist(task, canToggle) {
    const steps = Array.isArray(task.checklist) ? task.checklist : [];
    if (!steps.length) return null;
    const doneCount = steps.filter((step) => step.done).length;
    const pct = Math.round((doneCount / steps.length) * 100);

    return (
      <div className="task-checklist-box">
        <div className="task-checklist-head">
          <span>Checklist Progress</span>
          <span>{doneCount}/{steps.length} ({pct}%)</span>
        </div>
        <div className="task-progress-track">
          <div className={`task-progress-fill ${pct === 100 ? "complete" : ""}`} style={{ width: `${pct}%` }} />
        </div>
        {steps.map((step) => (
          <label key={step.id} className={`task-check-item ${step.done ? "done" : ""}`}>
            <input
              type="checkbox"
              checked={Boolean(step.done)}
              disabled={!canToggle || task.status === "done"}
              onChange={() => {
                const nextChecklist = steps.map((entry) =>
                  entry.id === step.id ? { ...entry, done: !entry.done } : entry
                );
                handleAction("PUT", `/tasks/${task.id}`, { checklist: nextChecklist });
              }}
            />
            <span>{step.text}</span>
          </label>
        ))}
      </div>
    );
  }

  function renderEmployeeTaskCard(task) {
    const steps = Array.isArray(task.checklist) ? task.checklist : [];
    const allStepsDone = steps.length > 0 && steps.every((s) => s.done);
    return (
      <article key={task.id} className="task-card">
        <div className="task-card-top">
          <strong>{task.title}</strong>
          <span className={`task-priority task-priority-${String(task.priority).toLowerCase()}`}>{task.priority}</span>
        </div>
        <p className="task-meta">Staff: {task.assigneeNames || task.assigneeName || "Unassigned"}</p>
        {task.assignedBy ? <p className="task-meta">Assigned By: {task.assignedBy}</p> : null}
        <p className="task-meta">Project: {task.projectName || "No project linked"}</p>
        <p className="task-meta">Status: {task.status}</p>
        <p className="task-meta">Start: {task.startDate || "Not set"}</p>
        <p className="task-meta">Due: {task.dueDate || "No due date"}</p>
        <p className="task-copy">{task.description || "No description provided."}</p>
        {renderTaskChecklist(task, true)}
        <div className="task-card-actions">
          <button
            type="button"
            className="btn-icon"
            disabled={task.status !== "todo"}
            onClick={() => handleAction("PUT", `/tasks/${task.id}`, { status: "in-progress" })}
          >
            ▶ Start
          </button>
          <button
            type="button"
            className="save-row-btn"
            disabled={!["in-progress", "review"].includes(task.status)}
            onClick={() => handleAction("PUT", `/tasks/${task.id}`, { status: "review" })}
          >
            {allStepsDone ? "✓ Submit for Review" : "Send to Review"}
          </button>
        </div>
        {task.status === "review" ? <p className="task-meta">Waiting for admin/manager approval.</p> : null}
        {task.status === "done" ? <p className="task-meta"><ErpIcon name="checkCircle" /> Approved complete.</p> : null}
      </article>
    );
  }

  if (!token) {
    return <AuthScreen onLogin={handleLogin} />;
  }

  return (
    <div className={`app-shell ${isSidebarCollapsed ? "sidebar-collapsed" : ""}`}>
      <aside className={`sidebar ${isSidebarOpen ? "open" : ""} ${isSidebarCollapsed ? "collapsed" : ""}`}>
        <div className="sidebar-brand-container">
          <div className="brand-logo-wrap">
            <BrandLogo />
          </div>
          <div className="brand-titles">
            <span className="brand-name">JK Enterprises</span>
            <span className="brand-sub">ERP Control Center</span>
          </div>
          <button
            type="button"
            className="sidebar-close-btn"
            onClick={() => setIsSidebarOpen(false)}
            title="Close menu"
          >
            ✕
          </button>
        </div>

        <nav className="nav-list">
          {visibleSections.map((section) => {
            const isActive = activeSection === section.id;
            return (
              <button
                key={section.id}
                className={`nav-item ${isActive ? "active" : ""}`}
                onClick={() => {
                  setActiveSection(section.id);
                  setIsSidebarOpen(false);
                }}
                title={section.label}
              >
                <NavIcon id={section.id} className="nav-icon" />
                <span className="nav-label">{section.label}</span>
                {isActive ? <span className="nav-active-indicator" /> : null}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className="sidebar-collapse-toggle"
            onClick={() => {
              setIsSidebarCollapsed((prev) => {
                const next = !prev;
                localStorage.setItem("erp_sidebar_collapsed", String(next));
                return next;
              });
            }}
            title={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <span className="collapse-icon">{isSidebarCollapsed ? "❯" : "❮"}</span>
            <span className="collapse-label">Collapse Sidebar</span>
          </button>

          <div className="sidebar-user-card">
            <div className="user-avatar">{user?.fullName ? user.fullName[0].toUpperCase() : "U"}</div>
            <div className="user-info">
              <strong className="user-name">{user?.fullName}</strong>
              <span className="user-role-badge">{role}</span>
            </div>
            <button
              type="button"
              className="logout-btn"
              onClick={() => { handleLogout(); setIsSidebarOpen(false); }}
              title="Sign Out"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>
            </button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="sidebar-toggle" onClick={() => setIsSidebarOpen(true)} title="Open navigation">☰</button>
            <div className="topbar-breadcrumb">
              <span className="topbar-kicker">ERP Workspace</span>
              <h2 className="topbar-title">
                {sections.find((s) => s.id === activeSection)?.label || activeSection}
              </h2>
            </div>
          </div>

          <div className="topbar-right">
            {/* Global Search Trigger */}
            <button
              type="button"
              className="btn-secondary"
              style={{ display: "flex", alignItems: "center", gap: "6px", padding: "6px 12px", fontSize: "13px" }}
              onClick={() => setIsGlobalSearchOpen(true)}
            >
              <span><ErpIcon name="search" /> Search</span>
              <span className="kbd-shortcut-pill">Ctrl + K</span>
            </button>

            {/* Notification Center Trigger */}
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: "6px 10px", fontSize: "14px", position: "relative" }}
              onClick={() => setIsNotificationCenterOpen(true)}
              title="Notifications & Task Reminders"
            >
              <ErpIcon name="bell" />
              {totalBellAlerts > 0 ? (
                <span className="bell-count-badge">{totalBellAlerts}</span>
              ) : (
                <span className="notification-badge-dot" />
              )}
            </button>

            <div className="company-selector-pill">
              <span className="company-pill-icon"><ErpIcon name="building" /></span>
              <select value={selectedCompany} onChange={(event) => setSelectedCompany(event.target.value)}>
                {isAdmin ? <option value="all">All Companies (Global)</option> : null}
                {availableCompanies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
              <span className="select-arrow">▼</span>
            </div>

            <div className="user-profile-badge">
              <div className="user-badge-avatar">{user?.fullName ? user.fullName[0].toUpperCase() : "U"}</div>
              <div className="user-badge-text">
                <strong>{user?.fullName}</strong>
                <span>{role.toUpperCase()}</span>
              </div>
            </div>
          </div>
        </header>

        {/* Global Modals */}
        <GlobalSearchModal
          isOpen={isGlobalSearchOpen}
          onClose={() => setIsGlobalSearchOpen(false)}
          billing={billing}
          inventory={inventory}
          companies={companies}
          setActiveSection={setActiveSection}
        />

        <NotificationCenterDrawer
          isOpen={isNotificationCenterOpen}
          onClose={() => setIsNotificationCenterOpen(false)}
          inventory={inventory}
          billing={billing}
          salaries={salaries}
          printAlerts={printAlerts}
          tasks={tasks}
          loanAlerts={loanAlerts}
          canViewFinancialAlerts={canViewFinancialAlerts}
          currentStaffMember={currentStaffMember}
          canManageTasks={canManageTasks}
          onNavigateSection={(sectionId) => {
            setActiveSection(sectionId);
            if (sectionId === "tasks") {
              setTaskView(canManageTasks ? "board" : "my-tasks");
            }
          }}
        />

        {!reminderDismissed && myTaskReminders.length > 0 && activeSection !== "tasks" ? (
          <div className={`task-reminder-banner ${myTaskReminders.some((r) => r.type === "danger") ? "urgent" : ""}`}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <strong>
                {myTaskReminders.some((r) => r.type === "danger") ? (<><ErpIcon name="flame" /> Task Reminder:</>) : (<><ErpIcon name="bookmark" /> Assigned Tasks:</>)}
              </strong>
              <span>
                You have <strong>{myTaskReminders.length}</strong> active task reminder{myTaskReminders.length === 1 ? "" : "s"} ({myTaskReminders[0].title}).
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <button
                type="button"
                className="btn-primary"
                style={{ minHeight: "32px", padding: "6px 12px", fontSize: "12.5px" }}
                onClick={() => {
                  setActiveSection("tasks");
                  setTaskView("my-tasks");
                }}
              >
                Open My Tasks →
              </button>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setReminderDismissed(true)}
                title="Dismiss reminder"
              >
                ✕
              </button>
            </div>
          </div>
        ) : null}

        {!loanReminderDismissed && loanAlerts.length > 0 && activeSection !== "investments" ? (
          <div className={`task-reminder-banner ${loanAlerts.some((a) => a.severity === "danger") ? "urgent" : ""}`}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <strong>
                {loanAlerts.some((a) => a.severity === "danger") ? (<><ErpIcon name="alertOctagon" /> Loan / EMI Alert:</>) : (<><ErpIcon name="clock" /> Upcoming Loan / EMI:</>)}
              </strong>
              <span>
                <strong>{loanAlerts.length}</strong> loan payment / EMI reminder{loanAlerts.length === 1 ? "" : "s"} ({loanAlerts[0].title}).
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <button
                type="button"
                className="btn-primary"
                style={{ minHeight: "32px", padding: "6px 12px", fontSize: "12.5px" }}
                onClick={() => setActiveSection("investments")}
              >
                Open Capital &amp; Loans →
              </button>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setLoanReminderDismissed(true)}
                title="Dismiss loan alert"
              >
                ✕
              </button>
            </div>
          </div>
        ) : null}

        {message ? <div className="alert">{message}</div> : null}

        {visibleSections.length === 0 ? (
          <SectionCard title="No Sections Assigned" kicker="Admin Permission Control">
            <p className="muted-copy">
              No ERP modules are currently enabled for your account. Ask your administrator to assign a role or module permission in Settings → Users &amp; RBAC.
            </p>
          </SectionCard>
        ) : null}

        {activeSection === "overview" ? (
          <ExecutiveDashboardWorkspace
            billing={billing}
            inventory={inventory}
            finance={finance}
            accounting={finance}
            companies={companies}
            selectedCompany={selectedCompany}
            selectedCompanyInfo={selectedCompanyInfo}
            role={role}
            isAdmin={isAdmin}
            setActiveSection={setActiveSection}
            SectionCard={SectionCard}
          />
        ) : null}

        {activeSection === "inventory" ? (
          <InventoryWorkspace
            inventory={inventory}
            selectedCompany={selectedCompany}
            showCompanyColumn={showCompanyColumn}
            role={role}
            isAdmin={isAdmin}
            handleAction={handleAction}
            withSelectedCompany={withSelectedCompany}
            DataTable={DataTable}
            SectionCard={SectionCard}
          />
        ) : null}

        {activeSection === "revenue" ? (
          <RevenueWorkspace
            billing={billing}
            accounting={finance}
            inventory={inventory}
            selectedCompanyInfo={selectedCompanyInfo}
            role={role}
            isAdmin={isAdmin}
            SectionCard={SectionCard}
          />
        ) : null}

        {activeSection === "finance" ? (
          !hasPerm("accounting", "view") && rbacState ? (
            <SectionCard title="Accounting Console" kicker="Restricted">
              <p className="muted-copy">Admin permission is required to view daily and monthly accounting.</p>
            </SectionCard>
          ) : (
            <>
              <AccountingWorkspace
                finance={finance}
                financeSummary={financeSummary}
                billing={billing}
                companies={companies}
                showCompanyColumn={showCompanyColumn}
                canEdit={canEditAccounting}
                canDelete={canDeleteAccounting}
                onCreate={(data) => handleAction("POST", "/finance", withSelectedCompany(data))}
                onEdit={(data) => handleAction("PUT", `/finance/${data.id}`, data)}
                onDelete={(id) => handleAction("DELETE", `/finance/${id}`)}
                expandedMonths={accountingExpandedMonths}
                setExpandedMonths={setAccountingExpandedMonths}
                expandedDays={accountingExpandedDays}
                setExpandedDays={setAccountingExpandedDays}
              />
            </>
          )
        ) : null}

        {activeSection === "investments" ? (
          <CapitalLoansWorkspace
            investments={investments}
            investorTransactions={investorTransactions}
            loansData={loansData}
            selectedInvestorId={selectedInvestorId}
            setSelectedInvestorId={setSelectedInvestorId}
            isTransactionModalOpen={isTransactionModalOpen}
            setIsTransactionModalOpen={setIsTransactionModalOpen}
            currency={currency}
            handleAction={handleAction}
            api={api}
            canManageInvestments={canManageInvestments}
            isReadOnly={!canManageInvestments}
            selectedCompany={selectedCompany}
            companies={companies}
            refreshAll={refreshAll}
            SectionCard={SectionCard}
            DataTable={DataTable}
          />
        ) : null}

        {activeSection === "billing" ? (
          !canViewBilling ? (
            <SectionCard title="Billing Desk" kicker="Restricted">
              <p className="muted-copy">Admin permission is required for billing and invoice control.</p>
            </SectionCard>
          ) : (
            <BillingWorkspace
              billing={billing}
              inventory={inventory}
              companies={companies}
              selectedCompanyInfo={selectedCompanyInfo}
              showCompanyColumn={showCompanyColumn}
              role={role}
              isAdmin={isAdmin}
              handleAction={handleAction}
              withSelectedCompany={withSelectedCompany}
              DataTable={DataTable}
              SectionCard={SectionCard}
            />
          )
        ) : null}

        {activeSection === "printOrders" ? (
          <PrintOrdersSection
            orders={printOrders}
            alerts={printAlerts}
            companies={companies}
            canEdit={canEditPrintOrders}
            selectedCompany={selectedCompany}
            onAdd={(data) => handleAction("POST", "/print-orders", data).then(() => refreshAll(true))}
            onEdit={(id, data) => handleAction("PUT", `/print-orders/${id}`, data).then(() => refreshAll(true))}
            onDelete={(id) => handleAction("DELETE", `/print-orders/${id}`).then(() => refreshAll(true))}
          />
        ) : null}

        {activeSection === "projects" ? (
          <SectionCard
            title="Project Vault"
            kicker="Cloudflare R2 + Google Drive Auto-Save"
            actions={
              (isAdmin || canEditProjects || hasPerm("projects", "create")) ? (
                <button
                  type="button"
                  className="erp-action-pill-btn"
                  onClick={() => setShowCreateProjectModal(true)}
                >
                  <ErpIcon name="folder" size={15} /> + Create Project
                </button>
              ) : null
            }
          >
            {showCreateProjectModal ? (
              <div
                className="erp-create-modal-backdrop"
                onMouseDown={(e) => {
                  if (e.target === e.currentTarget) setShowCreateProjectModal(false);
                }}
              >
                <div className="erp-create-modal-card" style={{ maxWidth: "840px" }}>
                  <div className="erp-create-modal-head">
                    <div>
                      <p className="kicker">Project Vault</p>
                      <h3><ErpIcon name="folder" size={18} /> Create New Project</h3>
                    </div>
                    <button
                      type="button"
                      className="erp-create-modal-close"
                      aria-label="Close modal"
                      onClick={() => setShowCreateProjectModal(false)}
                    >
                      ✕
                    </button>
                  </div>
                  <div className="erp-create-modal-body">
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "12px",
                        flexWrap: "wrap",
                        padding: "10px 14px",
                        marginBottom: "16px",
                        borderRadius: "10px",
                        background: driveStatus.configured ? "#f0fdf4" : "#f8fafc",
                        border: `1px solid ${driveStatus.configured ? "#bbf7d0" : "#e2e8f0"}`,
                        fontSize: "12.5px",
                        color: driveStatus.configured ? "#166534" : "#475569"
                      }}
                    >
                      <span>
                        {driveStatus.configured
                          ? (<><ErpIcon name="cloud" /> Google Drive Auto-Save is ACTIVE — every new project &amp; uploaded file is automatically saved into a Google Drive folder (+ Cloudflare R2).</>)
                          : (<><ErpIcon name="cloud" /> Google Drive Auto-Save is ready — direct uploads currently save to Cloudflare R2 / DB. Add GOOGLE_DRIVE_* keys in Vercel to auto-save directly into your Google Drive folder.</>)}
                      </span>
                    </div>
                    <form
                      className="project-form"
                      onSubmit={async (event) => {
                        event.preventDefault();
                        const formData = new FormData(event.target);
                        const data = {
                          projectName: formData.get("projectName"),
                          googleDriveUrl: String(formData.get("googleDriveUrl") || "").trim(),
                          projectDetails: formData.get("projectDetails"),
                          projectCode: formData.get("projectCode"),
                          usedComponents: parseList(formData.get("usedComponents")),
                          circuitAttachments: await filesToDataUrls(event.target.circuitFiles.files),
                          projectFiles: await filesToDataUrls(event.target.projectFiles.files),
                          imageAttachments: []
                        };
                        const saved = await handleAction("POST", "/projects", withSelectedCompany(data));
                        if (saved) {
                          event.target.reset();
                          setSelectedCircuitFiles([]);
                          setSelectedProjectFiles([]);
                          setShowCreateProjectModal(false);
                        }
                      }}
                    >
                      <div className="project-form-section">
                        <p className="kicker">Project Name</p>
                        <input name="projectName" placeholder="Project name" required />
                        <p className="kicker" style={{ marginTop: "8px" }}>Extra Google Drive Link (Optional — for very large files/videos)</p>
                        <input
                          name="googleDriveUrl"
                          type="url"
                          placeholder="https://drive.google.com/drive/folders/..."
                        />
                        <small style={{ color: "var(--muted)", fontSize: "12px" }}>
                          Leave blank to auto-create a Google Drive folder when Drive Auto-Save is enabled, or paste your own Drive link for huge files.
                        </small>
                      </div>

                      <div className="project-form-section">
                        <p className="kicker">Project Circuit Diagram</p>
                        <label className="upload-box">
                          <span>Upload circuit diagram files</span>
                          <small>Images and PDF documents</small>
                          <input
                            name="circuitFiles"
                            type="file"
                            accept="image/*,.pdf"
                            multiple
                            onChange={(e) => setSelectedCircuitFiles(Array.from(e.target.files || []))}
                          />
                        </label>
                        {selectedCircuitFiles.length > 0 && (
                          <div className="upload-success-indicator">
                            <span className="success-badge">✓ Selected ({selectedCircuitFiles.length} file(s))</span>
                            <ul className="selected-files-list">
                              {selectedCircuitFiles.map((file, i) => (
                                <li key={i}>{file.name} <small>({(file.size / 1024).toFixed(1)} KB)</small></li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>

                      <div className="project-form-section">
                        <p className="kicker">Project Code</p>
                        <textarea name="projectCode" placeholder="Paste source code or firmware notes" className="project-code-area" />
                      </div>

                      <div className="project-form-section">
                        <p className="kicker">Project Details</p>
                        <textarea name="projectDetails" placeholder="Project details and explanation" className="project-details-area" />
                      </div>

                      <div className="project-form-section">
                        <p className="kicker">Used Components List</p>
                        <textarea
                          name="usedComponents"
                          placeholder={"ESP32\nRelay Module\n16x2 LCD"}
                          className="project-components-area"
                        />
                      </div>

                      <div className="project-form-section">
                        <p className="kicker">File Upload Area</p>
                        <label className="upload-box">
                          <span>Upload project files</span>
                          <small>Reports, code files, PDFs, images</small>
                          <input
                            name="projectFiles"
                            type="file"
                            multiple
                            onChange={(e) => setSelectedProjectFiles(Array.from(e.target.files || []))}
                          />
                        </label>
                        {selectedProjectFiles.length > 0 && (
                          <div className="upload-success-indicator">
                            <span className="success-badge">✓ Selected ({selectedProjectFiles.length} file(s))</span>
                            <ul className="selected-files-list">
                              {selectedProjectFiles.map((file, i) => (
                                <li key={i}>{file.name} <small>({(file.size / 1024).toFixed(1)} KB)</small></li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>

                      <div className="erp-create-modal-footer">
                        <button type="button" className="ghost-btn" onClick={() => setShowCreateProjectModal(false)}>
                          Cancel
                        </button>
                        <button type="submit" className="erp-action-pill-btn">
                          <ErpIcon name="folder" size={15} /> Create Project
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="project-toolbar">
              <input
                value={projectSearch}
                onChange={(event) => setProjectSearch(event.target.value)}
                placeholder="Search any project"
                className="project-search"
              />
              {selectedProject ? (
                <button type="button" className="project-close-btn" onClick={() => setSelectedProjectId(null)}>
                  Close Opened Project
                </button>
              ) : null}
            </div>

            <DataTable
              columns={[
                ...(showCompanyColumn ? [{ key: "companyName", label: "Company", editable: false }] : []),
                { key: "projectName", label: "Project" },
                { key: "usedComponentsText", label: "Used Components", editable: false },
                { key: "fileCount", label: "R2 Files", editable: false },
                {
                  key: "googleDriveUrl",
                  label: "Google Drive",
                  render: (row) =>
                    row.googleDriveUrl && /^https?:\/\//i.test(row.googleDriveUrl) ? (
                      <a
                        href={row.googleDriveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="component-name-link"
                      >
                        <ErpIcon name="folder" /> Open Drive ↗
                      </a>
                    ) : (
                      <span style={{ color: "var(--muted)" }}>—</span>
                    )
                }
              ]}
              rows={filteredProjectRows}
              canEdit={canEditProjects} canDelete={canDeleteProjects}
              onEdit={(data) => handleAction("PUT", `/projects/${data.id}`, data)}
              onDelete={(id) => handleAction("DELETE", `/projects/${id}`)}
            />

            <div className="project-card-grid">
              {filteredProjectRows.length ? (
                filteredProjectRows.map((project) => (
                  <article
                    key={project.id}
                    className={`project-card${selectedProject?.id === project.id ? " active" : ""}`}
                  >
                    <div className="project-card-head">
                      <div>
                        <p className="kicker">Project Record</p>
                        <h3>{project.projectName}</h3>
                      </div>
                      <button type="button" className="project-open-btn" onClick={() => setSelectedProjectId(project.id)}>
                        Open
                      </button>
                    </div>
                    <div className="project-block">
                      <strong>Used components</strong>
                      <p>{project.usedComponentsText || "No component detail added yet."}</p>
                    </div>
                    <div className="project-block">
                      <strong>Files (Cloudflare R2)</strong>
                      <p>{project.fileCount} attachment(s)</p>
                    </div>
                    {project.googleDriveUrl && /^https?:\/\//i.test(project.googleDriveUrl) ? (
                      <div className="project-block">
                        <strong>Google Drive</strong>
                        <p>
                          <a
                            href={project.googleDriveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="component-name-link"
                          >
                            <ErpIcon name="folder" /> Open Drive Folder ↗
                          </a>
                        </p>
                      </div>
                    ) : null}
                    <div className="project-block">
                      <strong>Saved On</strong>
                      <p>{new Date(project.createdAt).toLocaleDateString("en-IN")}</p>
                    </div>
                  </article>
                ))
              ) : (
                <div className="task-empty">No matching projects found.</div>
              )}
            </div>

            {selectedProject ? (
              <article className="project-document">
                <div className="project-document-head">
                  <div>
                    <p className="kicker">Project Document</p>
                    <h3>{selectedProject.projectName}</h3>
                  </div>
                  <span className="project-badge">Saved Record</span>
                </div>

                <div className="project-document-section">
                  <strong>Project Details</strong>
                  <p>{selectedProject.projectDetails || "No project details added."}</p>
                </div>

                <div className="project-document-section">
                  <strong>Used Components List</strong>
                  {(selectedProject.usedComponents?.length || selectedProject.usedComponentsText) ? (
                    <div className="tag-list">
                      {(selectedProject.usedComponents?.length
                        ? selectedProject.usedComponents
                        : selectedProject.usedComponentsText.split(",").map((entry) => entry.trim()).filter(Boolean)
                      ).map((component) => (
                        <span key={`${selectedProject.id}-${component}`} className="tag">
                          {component}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p>No components listed.</p>
                  )}
                </div>

                <div className="project-document-section">
                  <strong>Project Code</strong>
                  <pre className="project-code-block">{selectedProject.projectCode || "No project code added."}</pre>
                </div>

                <div className="project-document-section">
                  <strong>Circuit Diagram Files</strong>
                  {(selectedProject.circuitAttachments?.length || selectedProject.imageAttachments?.length) ? (
                    <div className="project-file-grid">
                      {(selectedProject.circuitAttachments?.length ? selectedProject.circuitAttachments : selectedProject.imageAttachments).map((file, index) => (
                        <div key={`${selectedProject.id}-circuit-${index}`} className="project-file-card">
                          {String(file.type || "").startsWith("image/") ? (
                            <img src={file.dataUrl} alt={file.name || `Circuit file ${index + 1}`} />
                          ) : (
                            <div className="project-file-icon">PDF</div>
                          )}
                          <a href={file.dataUrl} download={file.name || `circuit-${index + 1}`}>{file.name || `Circuit File ${index + 1}`}</a>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p>No circuit diagram uploaded.</p>
                  )}
                </div>

                <div className="project-document-section">
                  <strong>Project Files (Cloudflare R2)</strong>
                  {selectedProject.projectFiles?.length ? (
                    <div className="project-file-list">
                      {selectedProject.projectFiles.map((file, index) => (
                        <a key={`${selectedProject.id}-file-${index}`} href={file.dataUrl} download={file.name || `project-file-${index + 1}`}>
                          {file.name || `Project File ${index + 1}`}
                        </a>
                      ))}
                    </div>
                  ) : (
                    <p>No extra files uploaded.</p>
                  )}
                </div>

                <div className="project-document-section">
                  <strong>Google Drive Folder / Auto-Sync</strong>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", marginTop: "8px" }}>
                    {selectedProject.googleDriveUrl && /^https?:\/\//i.test(selectedProject.googleDriveUrl) ? (
                      <a
                        href={selectedProject.googleDriveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-secondary"
                        style={{ textDecoration: "none" }}
                      >
                        <ErpIcon name="folder" /> Open Google Drive Folder ↗
                      </a>
                    ) : (
                      <span style={{ color: "var(--muted)", fontSize: "13px" }}>No Google Drive folder linked yet.</span>
                    )}
                    {driveStatus.configured ? (
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => handleAction("POST", `/projects/${selectedProject.id}/sync-drive`)}
                      >
                        <ErpIcon name="cloud" /> {selectedProject.driveSyncedAt ? "Re-sync to Google Drive" : "Sync to Google Drive"}
                      </button>
                    ) : null}
                  </div>
                  {selectedProject.driveSyncedAt ? (
                    <small style={{ display: "block", marginTop: "6px", color: "#15803d" }}>
                      ✓ Synced to Google Drive on {new Date(selectedProject.driveSyncedAt).toLocaleString("en-IN")}
                    </small>
                  ) : null}
                  {selectedProject.driveSyncError ? (
                    <small style={{ display: "block", marginTop: "6px", color: "#b91c1c" }}>
                      <ErpIcon name="alert" /> Last Drive sync error: {selectedProject.driveSyncError}
                    </small>
                  ) : null}
                </div>
              </article>
            ) : null}
          </SectionCard>
        ) : null}

        {activeSection === "notes" ? (
          <SectionCard
            title="Idea Lab"
            kicker="Engineering notes"
            actions={
              (isAdmin || canEditNotes || hasPerm("notes", "create")) ? (
                <button
                  type="button"
                  className="erp-action-pill-btn"
                  onClick={() => setShowCreateIdeaModal(true)}
                >
                  <ErpIcon name="lightbulb" size={15} /> + Create New Idea
                </button>
              ) : null
            }
          >
            {showCreateIdeaModal ? (
              <div
                className="erp-create-modal-backdrop"
                onMouseDown={(e) => {
                  if (e.target === e.currentTarget) setShowCreateIdeaModal(false);
                }}
              >
                <div className="erp-create-modal-card" style={{ maxWidth: "680px" }}>
                  <div className="erp-create-modal-head">
                    <div>
                      <p className="kicker">Idea Lab</p>
                      <h3><ErpIcon name="lightbulb" size={18} /> Create New Idea</h3>
                    </div>
                    <button
                      type="button"
                      className="erp-create-modal-close"
                      aria-label="Close modal"
                      onClick={() => setShowCreateIdeaModal(false)}
                    >
                      ✕
                    </button>
                  </div>
                  <div className="erp-create-modal-body">
                    <form
                      className="form-grid"
                      onSubmit={async (event) => {
                        event.preventDefault();
                        const formData = new FormData(event.target);
                        const data = {
                          title: formData.get("title"),
                          details: formData.get("details"),
                          ideaFiles: await filesToDataUrls(event.target.ideaFiles.files)
                        };
                        const saved = await handleAction("POST", "/notes", withSelectedCompany(data));
                        if (saved) {
                          event.target.reset();
                          setSelectedIdeaFiles([]);
                          setShowCreateIdeaModal(false);
                        }
                      }}
                    >
                      <div className="form-group wide">
                        <label>Idea Title *</label>
                        <input name="title" placeholder="e.g. Autonomous Line Follower Kit v2" required />
                      </div>
                      <div className="form-group wide">
                        <label>Idea Details & Explanation</label>
                        <textarea name="details" placeholder="Describe the concept, hardware, or scope..." rows="4" />
                      </div>
                      <label className="upload-box wide">
                        <span>Upload idea details</span>
                        <small>Supporting documents and images</small>
                        <input
                          name="ideaFiles"
                          type="file"
                          multiple
                          onChange={(e) => setSelectedIdeaFiles(Array.from(e.target.files || []))}
                        />
                      </label>
                      {selectedIdeaFiles.length > 0 && (
                        <div className="upload-success-indicator wide" style={{ gridColumn: "1 / -1" }}>
                          <span className="success-badge">✓ Selected ({selectedIdeaFiles.length} file(s))</span>
                          <ul className="selected-files-list">
                            {selectedIdeaFiles.map((file, i) => (
                              <li key={i}>{file.name} <small>({(file.size / 1024).toFixed(1)} KB)</small></li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <div className="erp-create-modal-footer">
                        <button type="button" className="ghost-btn" onClick={() => setShowCreateIdeaModal(false)}>
                          Cancel
                        </button>
                        <button type="submit" className="erp-action-pill-btn">
                          <ErpIcon name="save" size={15} /> Save Idea
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              </div>
            ) : null}

            <DataTable
              columns={[
                ...(showCompanyColumn ? [{ key: "companyName", label: "Company", editable: false }] : []),
                { key: "title", label: "Title" },
                { key: "details", label: "Explanation" },
                { key: "ideaFiles", label: "Files", editable: false, render: (row) => `${(row.ideaFiles || []).length} file(s)` }
              ]}
              rows={notes}
              canEdit={canEditNotes}
              canDelete={canDeleteNotes}
              onEdit={(data) => handleAction("PUT", `/notes/${data.id}`, data)}
              onDelete={(id) => handleAction("DELETE", `/notes/${id}`)}
            />

            <div className="project-card-grid">
              {notes.length ? (
                notes.map((note) => (
                  <article
                    key={note.id}
                    className={`project-card${selectedNoteId === note.id ? " active" : ""}`}
                  >
                    <div className="project-card-head">
                      <div>
                        <p className="kicker">Idea</p>
                        <h3>{note.title}</h3>
                      </div>
                      <button type="button" className="project-open-btn" onClick={() => setSelectedNoteId(selectedNoteId === note.id ? null : note.id)}>
                        {selectedNoteId === note.id ? "Close" : "Open"}
                      </button>
                    </div>
                    <div className="project-block">
                      <strong>Details</strong>
                      <p>{note.details ? note.details.slice(0, 120) + (note.details.length > 120 ? "…" : "") : "No details added."}</p>
                    </div>
                    <div className="project-block">
                      <strong>Files</strong>
                      <p>{(note.ideaFiles || []).length} attachment(s)</p>
                    </div>
                    <div className="project-block">
                      <strong>Saved On</strong>
                      <p>{new Date(note.createdAt).toLocaleDateString("en-IN")}</p>
                    </div>

                    {selectedNoteId === note.id ? (
                      <div className="project-document" style={{ marginTop: 0 }}>
                        <div className="project-document-section">
                          <strong>Full Details</strong>
                          <p style={{ whiteSpace: "pre-wrap" }}>{note.details || "No details added."}</p>
                        </div>
                        {(note.ideaFiles || []).length ? (
                          <div className="project-document-section">
                            <strong>Uploaded Files</strong>
                            <div className="project-file-grid">
                              {note.ideaFiles.map((file, index) => (
                                <div key={`${note.id}-file-${index}`} className="project-file-card">
                                  {String(file.type || "").startsWith("image/") ? (
                                    <img src={file.dataUrl} alt={file.name || `File ${index + 1}`} />
                                  ) : (
                                    <div className="project-file-icon">FILE</div>
                                  )}
                                  <a href={file.dataUrl} download={file.name || `idea-file-${index + 1}`}>{file.name || `File ${index + 1}`}</a>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </article>
                ))
              ) : (
                <div className="task-empty">No ideas saved yet.</div>
              )}
            </div>
          </SectionCard>
        ) : null}

        {activeSection === "salary" ? (
          <div className="section-stack">
            {(canManagePeople || isAccountant || hasPerm("salary", "create") || hasPerm("salary", "approve")) ? (
              <SectionCard title="Salary Management" kicker="Automated time & attendance payroll">
                <div className="salary-controls" style={{ flexWrap: "wrap", gap: "10px", alignItems: "flex-end" }}>
                  <div className="input-group" style={{ minWidth: "140px" }}>
                    <label>Month</label>
                    <select value={salaryMonth} onChange={(e) => setSalaryMonth(Number(e.target.value))}>
                      {months.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </select>
                  </div>
                  <div className="input-group" style={{ minWidth: "100px" }}>
                    <label>Year</label>
                    <select value={salaryYear} onChange={(e) => setSalaryYear(Number(e.target.value))}>
                      {[2024, 2025, 2026, 2027].map((y) => <option key={y} value={y}>{y}</option>)}
                    </select>
                  </div>
                  <div className="input-group" style={{ minWidth: "210px" }}>
                    <label>Pay Calculation Mode</label>
                    <select value={salaryPayBasis} onChange={(e) => setSalaryPayBasis(e.target.value)}>
                      <option value="hours">Hours Worked (Time-Based)</option>
                      <option value="days">Days Worked (Unit-Based)</option>
                    </select>
                  </div>
                  {salaryPayBasis === "hours" && (
                    <div className="input-group" style={{ width: "120px" }}>
                      <label>Std Hrs / Day</label>
                      <input
                        type="number"
                        min="1"
                        max="24"
                        value={salaryStdHours}
                        onChange={(e) => setSalaryStdHours(Math.min(24, Math.max(1, Number(e.target.value || 8))))}
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    className="save-row-btn"
                    disabled={salarySyncBusy}
                    onClick={async () => {
                      setSalarySyncBusy(true);
                      try {
                        const res = await handleAction("POST", "/salaries/calculate", {
                          month: salaryMonth,
                          year: salaryYear,
                          companyId: selectedCompany,
                          payBasis: salaryPayBasis,
                          standardHoursPerDay: salaryStdHours
                        });
                        if (res?.message) {
                          setMessage(`${res.message} (${res.count || 0} staff synced)`);
                        }
                      } finally {
                        setSalarySyncBusy(false);
                      }
                    }}
                  >
                    {salarySyncBusy ? "Syncing..." : "Sync / Calculate Salaries"}
                  </button>
                </div>

                {salaries.length > 0 ? (() => {
                  const uniqueSalaryStaff = Array.from(
                    new Map(
                      salaries.map((s) => [String(s.staffId), { id: String(s.staffId), name: s.staffName, company: s.companyName }])
                    ).values()
                  );
                  const searchQuery = salarySearch.trim().toLowerCase();
                  const filteredSalaries = salaries.filter((s) => {
                    if (salaryStaffFilter !== "all" && String(s.staffId) !== String(salaryStaffFilter)) return false;
                    if (salaryStatusFilter !== "all" && String(s.status || "").toLowerCase() !== salaryStatusFilter) return false;
                    if (searchQuery) {
                      const hay = `${s.staffName || ""} ${s.companyName || ""} ${s.status || ""} ${s.reason || ""}`.toLowerCase();
                      if (!hay.includes(searchQuery)) return false;
                    }
                    return true;
                  });
                  const hasActiveFilter = Boolean(searchQuery || salaryStaffFilter !== "all" || salaryStatusFilter !== "all");

                  return (
                    <>
                      <div
                        className="salary-controls"
                        style={{
                          marginTop: "14px",
                          padding: "12px 14px",
                          background: "#ffffff",
                          borderRadius: "12px",
                          border: "1px solid var(--border)",
                          flexWrap: "wrap",
                          gap: "10px",
                          alignItems: "flex-end"
                        }}
                      >
                        <div className="input-group" style={{ flex: "1 1 220px", minWidth: "200px" }}>
                          <label>Search Staff</label>
                          <input
                            type="search"
                            value={salarySearch}
                            onChange={(e) => setSalarySearch(e.target.value)}
                            placeholder="Type staff name to find quickly..."
                          />
                        </div>
                        <div className="input-group" style={{ minWidth: "200px" }}>
                          <label>Quick Select Staff</label>
                          <select value={salaryStaffFilter} onChange={(e) => setSalaryStaffFilter(e.target.value)}>
                            <option value="all">All Staff ({uniqueSalaryStaff.length})</option>
                            {uniqueSalaryStaff.map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.name}{st.company ? ` — ${st.company}` : ""}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="input-group" style={{ minWidth: "150px" }}>
                          <label>Payment Status</label>
                          <select value={salaryStatusFilter} onChange={(e) => setSalaryStatusFilter(e.target.value)}>
                            <option value="all">All Statuses</option>
                            <option value="pending">Pending</option>
                            <option value="approved">Approved</option>
                            <option value="paid">Paid</option>
                          </select>
                        </div>
                        {hasActiveFilter && (
                          <button
                            type="button"
                            className="ghost-btn"
                            style={{ minHeight: "40px", padding: "0 14px" }}
                            onClick={() => {
                              setSalarySearch("");
                              setSalaryStaffFilter("all");
                              setSalaryStatusFilter("all");
                            }}
                          >
                            ✕ Clear Filter
                          </button>
                        )}
                      </div>

                      <div
                        className="salary-metrics"
                        style={{
                          marginTop: "14px",
                          padding: "12px 16px",
                          background: "var(--surface-alt, #f8fafc)",
                          borderRadius: "12px",
                          border: "1px solid var(--border)",
                          gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))"
                        }}
                      >
                        <div className="salary-metric">
                          <span>{hasActiveFilter ? "Matching Staff" : "Staff / Entries"}</span>
                          <strong>
                            {filteredSalaries.filter((s) => !s.isManual).length} staff ({filteredSalaries.length}
                            {hasActiveFilter ? ` of ${salaries.length}` : ""} rows)
                          </strong>
                        </div>
                        <div className="salary-metric">
                          <span>Total Hours Worked</span>
                          <strong>
                            {filteredSalaries.reduce((sum, s) => sum + Number(s.totalWorkedHours || 0), 0).toFixed(2)} hrs
                          </strong>
                        </div>
                        <div className="salary-metric">
                          <span>Total Days Worked</span>
                          <strong>
                            {filteredSalaries.reduce((sum, s) => sum + Number(s.daysPresent ?? s.workUnits ?? 0), 0)} days
                          </strong>
                        </div>
                        <div className="salary-metric accent">
                          <span>Total Net Payable</span>
                          <strong>{currency(filteredSalaries.reduce((sum, s) => sum + Number(s.finalAmount || 0), 0))}</strong>
                        </div>
                      </div>

                      <div className="salary-card-grid" style={{ marginTop: "24px" }}>
                        {filteredSalaries.length ? (
                          filteredSalaries.map((salary) => {
                      const isHourMode = salary.payBasis === "hours";
                      const canApproveOrPay = isAdmin || isAccountant || hasPerm("salary", "approve");
                      return (
                        <article key={salary.id} className="project-card">
                          <div className="project-card-head">
                            <div>
                              <p className="kicker">
                                {salary.companyName}
                                {salary.isManual ? " · Manual" : isHourMode ? " · Hourly Pay" : " · Daily Pay"}
                              </p>
                              <h3>{salary.staffName}</h3>
                            </div>
                            <span className={`task-badge status-${salary.status}`}>
                              {salary.status.toUpperCase()}
                            </span>
                          </div>
                          {salary.isManual ? (
                            <div className="salary-metrics">
                              <div className="salary-metric">
                                <span>Type</span>
                                <strong style={{ textTransform: "capitalize" }}>{salary.paymentType || "extra"}</strong>
                              </div>
                              <div className="salary-metric">
                                <span>Reason</span>
                                <strong>{salary.reason}</strong>
                              </div>
                              <div className="salary-metric accent">
                                <span>Amount</span>
                                <strong>{currency(salary.finalAmount)}</strong>
                              </div>
                            </div>
                          ) : (
                            <div className="salary-metrics" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
                              <div className="salary-metric">
                                <span>Hours Worked</span>
                                <strong>{salary.totalWorkedDuration || "0h 00m"}</strong>
                                <small style={{ color: "var(--muted)", fontSize: "11px" }}>
                                  {Number(salary.totalWorkedHours || 0)} hrs
                                </small>
                              </div>
                              <div className="salary-metric">
                                <span>Days Worked</span>
                                <strong>{salary.daysPresent ?? salary.workUnits} days</strong>
                                <small style={{ color: "var(--muted)", fontSize: "11px" }}>
                                  {salary.workUnits} units
                                </small>
                              </div>
                              <div className="salary-metric">
                                <span>{isHourMode ? "Hourly Rate" : "Per Day"}</span>
                                <strong>
                                  {isHourMode
                                    ? `${currency(salary.hourlyRate || 0)}/hr`
                                    : `${currency(salary.dailyWage || 0)}/day`}
                                </strong>
                              </div>
                              <div className="salary-metric accent">
                                <span>Base Total</span>
                                <strong>{currency(salary.baseAmount)}</strong>
                              </div>
                            </div>
                          )}

                          {salary.status !== "paid" && !salary.isManual && (
                            <div className="salary-edit-fields">
                              <div className="input-group">
                                <label>Bonus (₹)</label>
                                <input
                                  key={`b-${salary.id}-${salary.bonus}-${salary.baseAmount}`}
                                  type="number"
                                  defaultValue={salary.bonus || 0}
                                  onBlur={(e) => handleAction("PATCH", `/salaries/${salary.id}`, { bonus: Number(e.target.value || 0) })}
                                />
                              </div>
                              <div className="input-group">
                                <label>Deduction (₹)</label>
                                <input
                                  key={`d-${salary.id}-${salary.deduction}-${salary.baseAmount}`}
                                  type="number"
                                  defaultValue={salary.deduction || 0}
                                  onBlur={(e) => handleAction("PATCH", `/salaries/${salary.id}`, { deduction: Number(e.target.value || 0) })}
                                />
                              </div>
                            </div>
                          )}

                          {!salary.isManual && (
                            <div className="salary-total-row">
                              <span>Net Payable</span>
                              <strong>{currency(salary.finalAmount)}</strong>
                            </div>
                          )}

                          <div className="salary-actions">
                            {salary.status === "pending" && canApproveOrPay && (
                              <button className="save-row-btn" onClick={() => handleAction("POST", `/salaries/${salary.id}/approve`)}>
                                Approve
                              </button>
                            )}
                            {salary.status === "approved" && (isAdmin || isAccountant || hasPerm("salary", "approve")) && (
                              <button className="btn-primary" onClick={() => handleAction("POST", `/salaries/${salary.id}/pay`)}>
                                Mark as Paid
                              </button>
                            )}
                            {salary.status !== "paid" && !canApproveOrPay && (
                              <p className="muted-copy">Only Admin or Accountant can process payment.</p>
                            )}
                          </div>

                          {salary.status === "paid" && (
                            <p className="muted-copy" style={{ marginTop: "12px" }}>
                              Paid on {new Date(salary.paidAt).toLocaleDateString("en-IN")}
                              {salary.paidBy ? ` · by ${salary.paidBy}` : ""}
                            </p>
                          )}
                        </article>
                      );
                    })
                  ) : (
                    <div className="task-empty">No staff salary records match your search or filter. Click Clear Filter to see all staff.</div>
                  )}
                      </div>
                    </>
                  );
                })() : (
                  <div className="salary-card-grid" style={{ marginTop: "24px" }}>
                    <div className="task-empty">No salary records found for this period. Select Month/Year & Mode and click Sync / Calculate Salaries.</div>
                  </div>
                )}
              </SectionCard>
            ) : null}

            {(isAdmin || isAccountant) && (
              <SectionCard title="Extra / Bonus / Advance Payment" kicker="Manual one-time payment">
                <form className="project-form" onSubmit={async (e) => {
                  e.preventDefault();
                  const fd = new FormData(e.target);
                  const data = Object.fromEntries(fd.entries());
                  await handleAction("POST", "/salaries/manual-pay", data);
                  e.target.reset();
                  await refreshAll(true);
                }}>
                  <div className="form-row">
                    <select name="staffId" required>
                      <option value="">Select staff member</option>
                      {team.map(s => (
                        <option key={s.id} value={s.id}>{s.fullName} — {s.companyName}</option>
                      ))}
                    </select>
                    <select name="paymentType" required>
                      <option value="extra">Extra Payment</option>
                      <option value="bonus">Bonus</option>
                      <option value="advance">Advance</option>
                    </select>
                  </div>
                  <div className="form-row">
                    <input name="amount" type="number" placeholder="Amount (₹)" required min="1" />
                    <input name="companyId" type="hidden" value={selectedCompany !== "all" ? selectedCompany : ""} />
                    <select name="companyId" style={{ display: selectedCompany !== "all" ? "none" : undefined }}>
                      {companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <input name="reason" placeholder="Reason (e.g. Onam bonus, project completion bonus)" required />
                  <button type="submit" className="project-open-btn">Pay Now → Finance Auto-logged</button>
                </form>
              </SectionCard>
            )}

            {!canManagePeople && !isAccountant && (
              <SectionCard title="My Salary & Pay Slips" kicker="Personal Payroll">
                <div className="salary-controls">
                  <select value={salaryMonth} onChange={(e) => setSalaryMonth(Number(e.target.value))}>
                    {months.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                  <select value={salaryYear} onChange={(e) => setSalaryYear(Number(e.target.value))}>
                    {[2024, 2025, 2026, 2027].map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                </div>

                <div className="salary-card-grid" style={{ marginTop: "24px" }}>
                  {salaries.length ? (
                    salaries.map(salary => (
                      <article key={salary.id} className="project-card">
                        <div className="project-card-head">
                          <div>
                            <p className="kicker">{months.find(m => m.value === salary.month)?.label} {salary.year}</p>
                            <h3>Pay Slip</h3>
                          </div>
                          <span className={`task-badge status-${salary.status}`}>
                            {salary.status.toUpperCase()}
                          </span>
                        </div>

                        <div className="project-block">
                          <strong>Hours & Days Worked</strong>
                          <p>
                            {salary.totalWorkedDuration || "0h 00m"} ({Number(salary.totalWorkedHours || 0)} hrs) · {salary.daysPresent ?? salary.workUnits} days ({salary.workUnits} units)
                          </p>
                        </div>

                        <div className="project-block">
                          <strong>Base Pay Calculation</strong>
                          <p>
                            {salary.payBasis === "hours"
                              ? `${Number(salary.totalWorkedHours || 0)} hrs @ ${currency(salary.hourlyRate || 0)}/hr = ${currency(salary.baseAmount)}`
                              : `${salary.workUnits} days @ ${currency(salary.dailyWage || 0)} = ${currency(salary.baseAmount)}`}
                          </p>
                        </div>

                        <div className="project-block">
                          <strong>Adjustments</strong>
                          <p>Bonus: {currency(salary.bonus || 0)} | Deductions: {currency(salary.deduction || 0)}</p>
                        </div>

                        <div className="salary-total-row">
                          <span>Net Payable</span>
                          <strong>{currency(salary.finalAmount)}</strong>
                        </div>

                        {salary.status === 'paid' && (
                          <div className="project-block" style={{ marginTop: "12px", borderTop: "1px solid var(--border)", paddingTop: "12px" }}>
                            <strong>Paid On</strong>
                            <p>{new Date(salary.paidAt).toLocaleDateString("en-IN")}</p>
                          </div>
                        )}
                      </article>
                    ))
                  ) : (
                    <div className="task-empty">No salary records generated for this period yet. Check back later.</div>
                  )}
                </div>
              </SectionCard>
            )}
          </div>
        ) : null}

        {activeSection === "team" ? (
          <div className="section-stack">
            {role === "admin" && pendingUsers.length > 0 ? (
              <SectionCard title="Signup Approvals" kicker="Admin acceptance required">
                <div className="approval-card-grid">
                  {pendingUsers.map((pendingUser) => (
                    <article key={pendingUser.id} className="approval-card">
                      <div className="approval-card-head">
                        <div>
                          <p className="kicker">Pending Signup</p>
                          <h3>{pendingUser.fullName}</h3>
                        </div>
                        <span className="project-badge">Pending</span>
                      </div>
                      <p className="project-copy">{pendingUser.email}</p>
                      <div className="project-block">
                        <strong>Assigned Company</strong>
                        <select name="companyId" defaultValue={companies[0]?.id ?? ""} form={`approve-user-${pendingUser.id}`} required>
                          <option value="" disabled>Select company</option>
                          {companies.map((company) => (
                            <option key={company.id} value={company.id}>
                              {company.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="project-block">
                        <strong>Employee Category</strong>
                        <select
                          name="accessProfile"
                          defaultValue={approvalAccessOptions[0].value}
                          form={`approve-user-${pendingUser.id}`}
                          required
                        >
                          {approvalAccessOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="project-block">
                        <strong>Status</strong>
                        <p>Waiting for admin company and category assignment.</p>
                      </div>
                      <form
                        id={`approve-user-${pendingUser.id}`}
                        className="approval-actions"
                        onSubmit={(event) => {
                          event.preventDefault();
                          const data = Object.fromEntries(new FormData(event.target));
                          handleAction("POST", `/auth/pending/${pendingUser.id}/approve`, data);
                        }}
                      >
                        <button type="submit" className="save-row-btn">
                          Approve
                        </button>
                        <button type="button" className="btn-icon delete" onClick={() => handleAction("POST", `/auth/pending/${pendingUser.id}/reject`)}>
                          Reject
                        </button>
                      </form>
                    </article>
                  ))}
                </div>
              </SectionCard>
            ) : null}

            <SectionCard
              title="Team Control"
              kicker="Staff management"
              actions={
                isAdmin ? (
                  <button
                    type="button"
                    className="erp-action-pill-btn"
                    onClick={() => setShowAddStaffModal(true)}
                  >
                    <ErpIcon name="users" size={15} /> + Add Staff
                  </button>
                ) : null
              }
            >
              {!isAdmin ? (
                <div className="task-empty" style={{ marginBottom: "14px" }}>Team details are view-only for employee accounts.</div>
              ) : null}

              {isAdmin && showAddStaffModal ? (
                <div
                  className="erp-create-modal-backdrop"
                  onMouseDown={(e) => {
                    if (e.target === e.currentTarget) setShowAddStaffModal(false);
                  }}
                >
                  <div className="erp-create-modal-card">
                    <div className="erp-create-modal-head">
                      <div>
                        <p className="kicker">Staff Management</p>
                        <h3><ErpIcon name="users" size={18} /> Add New Staff Member</h3>
                      </div>
                      <button
                        type="button"
                        className="erp-create-modal-close"
                        aria-label="Close modal"
                        onClick={() => setShowAddStaffModal(false)}
                      >
                        ✕
                      </button>
                    </div>
                    <div className="erp-create-modal-body">
                      <form
                        className="form-grid"
                        onSubmit={async (event) => {
                          event.preventDefault();
                          const data = Object.fromEntries(new FormData(event.target));
                          const saved = await handleAction("POST", "/team", withSelectedCompany(data));
                          if (saved) {
                            event.target.reset();
                            setShowAddStaffModal(false);
                          }
                        }}
                      >
                        <div className="form-group">
                          <label>Full Name *</label>
                          <input name="fullName" placeholder="Employee full name" required />
                        </div>
                        <div className="form-group">
                          <label>Email *</label>
                          <input name="email" type="email" placeholder="name@company.com" required />
                        </div>
                        <div className="form-group">
                          <label>Phone Number *</label>
                          <input name="phone" type="tel" placeholder="+91 98765 43210" required />
                        </div>
                        <div className="form-group">
                          <label>Login Password *</label>
                          <input name="password" type="password" placeholder="Min 8 characters" required />
                        </div>
                        <div className="form-group">
                          <label>System Role</label>
                          <select name="role" defaultValue="technician">
                            {teamRoleOptions.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="form-group">
                          <label>Staff Category</label>
                          <select name="staffCategory" defaultValue="Trainer">
                            {employeeCategoryOptions.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="form-group">
                          <label>Extra Company Access</label>
                          <select name="secondaryCompanyId" defaultValue="">
                            <option value="">No extra company access</option>
                            {companies.map((company) => (
                              <option key={company.id} value={company.id}>{company.name}</option>
                            ))}
                          </select>
                        </div>
                        <div className="form-group">
                          <label>Primary Company *</label>
                          <select name="companyId" required defaultValue={selectedCompany !== "all" ? selectedCompany : ""}>
                            <option value="" disabled>Select company</option>
                            {companies.map((company) => (
                              <option key={company.id} value={company.id}>{company.name}</option>
                            ))}
                          </select>
                        </div>
                        <div className="form-group">
                          <label>Per Day Wage (₹) *</label>
                          <input name="dailyWage" type="number" placeholder="Daily wage amount" required />
                        </div>
                        <div className="form-group">
                          <label>Hourly Rate (₹/hr — optional)</label>
                          <input name="hourlyRate" type="number" placeholder="Auto: Daily Wage ÷ 8 if blank" />
                        </div>
                        <div className="form-group">
                          <label>Task Assign Access (Admin Permission)</label>
                          <select name="canAssignTasks" defaultValue="false">
                            <option value="false">No (Standard Staff)</option>
                            <option value="true">Yes (Can Assign Tasks)</option>
                          </select>
                        </div>
                        <div className="erp-create-modal-footer">
                          <button type="button" className="ghost-btn" onClick={() => setShowAddStaffModal(false)}>
                            Cancel
                          </button>
                          <button type="submit" className="erp-action-pill-btn">
                            <ErpIcon name="users" size={15} /> Add Staff
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>
                </div>
              ) : null}

              <DataTable
                columns={[
                  ...((showCompanyColumn || !isAdmin) ? [{ key: "companyName", label: "Company", editable: false }] : []),
                  { key: "fullName", label: "Name" },
                  { key: "email", label: "Email" },
                  ...(isAdmin ? [{ key: "phone", label: "Phone" }] : []),
                  ...(isAdmin ? [{ key: "role", label: "Role", options: teamRoleOptions }] : []),
                  { key: "staffCategory", label: "Category", options: employeeCategoryOptions },
                  ...(isAdmin
                    ? [
                      {
                        key: "secondaryCompanyId",
                        label: "Extra Access",
                        options: [{ value: "", label: "No extra access" }, ...companies.map((company) => ({ value: String(company.id), label: company.name }))],
                        render: (row) => row.secondaryCompanyName || "No extra access"
                      }
                    ]
                    : []),
                  ...(isAdmin
                    ? [
                      {
                        key: "canAssignTasks",
                        label: "Task Assign Access",
                        options: [
                          { value: "false", label: "No" },
                          { value: "true", label: "Yes (Can Assign)" }
                        ],
                        render: (row) =>
                          row.role === "admin" || row.role === "manager" || row.canAssignTasks ? (
                            <span className="inv-badge badge-ok">✓ Can Assign</span>
                          ) : (
                            <span style={{ color: "var(--muted)" }}>—</span>
                          )
                      }
                    ]
                    : []),
                  { key: "dailyWage", label: "Daily Wage", type: "number", render: (row) => currency(row.dailyWage), editable: isAdmin },
                  {
                    key: "hourlyRate",
                    label: "Hourly Rate",
                    type: "number",
                    render: (row) => currency(Number(row.hourlyRate) > 0 ? row.hourlyRate : Math.round((Number(row.dailyWage || 0) / 8) * 100) / 100) + "/hr",
                    editable: isAdmin
                  },
                  {
                    key: "rfidUid",
                    label: "RFID Card",
                    editable: isAdmin,
                    render: (row) => row.rfidUid ? <span className="inv-badge badge-ok">{row.rfidUid}</span> : <span style={{ color: "var(--muted)" }}>—</span>
                  },
                  { key: "attendanceStatus", label: "Current Status", editable: false }
                ]}
                rows={team}
                canEdit={canEditTeam} canDelete={canDeleteTeam}
                onEdit={async (data) => {
                  const result = await handleAction("PUT", `/team/${data.id}`, data);
                  if (result && user?.email === data.email && user?.fullName !== data.fullName) {
                    const updatedUser = { ...user, fullName: data.fullName };
                    setUser(updatedUser);
                    localStorage.setItem("user", JSON.stringify(updatedUser));
                  }
                }}
                onDelete={(id) => handleAction("DELETE", `/team/${id}`)}
              />
            </SectionCard>
          </div>
        ) : null}

        {activeSection === "staffTracking" ? (
          <div className="section-stack">
            {staffTracking.summary && canManagePeople ? (
              <section className="stat-grid">
                <div className="stat-card">
                  <span>Attendance Logged Today</span>
                  <strong>{staffTracking.summary.todayAttendanceCount}</strong>
                </div>
                <div className="stat-card">
                  <span>Present Today</span>
                  <strong>{staffTracking.summary.presentToday}</strong>
                </div>
                <div className="stat-card">
                  <span>Open Doubts</span>
                  <strong>{staffTracking.summary.openDoubts}</strong>
                </div>
                <div className="stat-card accent">
                  <span>Open Complaints</span>
                  <strong>{staffTracking.summary.openComplaints}</strong>
                </div>
              </section>
            ) : null}

            {staffTrackingView === "home" ? (
              <div className="employee-launcher-grid">
                {staffTrackingMenu.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className="employee-launcher-card"
                    onClick={() => setStaffTrackingView(item.key)}
                  >
                    <div className="employee-launcher-head">
                      <p className="kicker">{item.kicker}</p>
                      <strong>{item.value}</strong>
                    </div>
                    <h3>{item.label}</h3>
                    <p>{item.description}</p>
                  </button>
                ))}
              </div>
            ) : (
              <div className="employee-page-head">
                <div>
                  <p className="kicker">Staff Tracking</p>
                  <h3>{staffTrackingMenu.find((item) => item.key === staffTrackingView)?.label || "Tracking Page"}</h3>
                </div>
                <button type="button" className="employee-back-btn" onClick={() => setStaffTrackingView("home")}>
                  Back
                </button>
              </div>
            )}

            {staffTrackingView === "attendance" ? (
              <SectionCard title="Daily Attendance" kicker="Check in and check out">
                <div className="attendance-action-grid">
                  <form
                    className="attendance-action-card"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const data = withCurrentStaff(withSelectedCompany(Object.fromEntries(new FormData(event.target))));
                      if (!data) {
                        return;
                      }
                      handleAction("POST", "/staff-tracking/attendance", data);
                      event.target.reset();
                    }}
                  >
                    <p className="kicker">Check In</p>
                    <h3>{currentStaffName || "Linked account required"}</h3>
                    <div className="attendance-meta">
                      <span>Date</span>
                      <strong>{todayDateKey}</strong>
                    </div>
                    <div className="attendance-meta">
                      <span>Time</span>
                      <strong>{todayAttendanceRecord?.checkIn || "Auto on check in"}</strong>
                    </div>
                    <select name="status" defaultValue="Present" disabled={!currentStaffMember || Boolean(todayAttendanceRecord)}>
                      <option value="Present">Present</option>
                      <option value="Leave">Leave</option>
                    </select>
                    <button type="submit" disabled={!currentStaffMember || Boolean(todayAttendanceRecord)}>
                      Check In
                    </button>
                  </form>

                  <div className="attendance-action-card">
                    <p className="kicker">Check Out</p>
                    <h3>{currentStaffName || "Linked account required"}</h3>
                    <div className="attendance-meta">
                      <span>Checked In</span>
                      <strong>{todayAttendanceRecord?.checkIn || "No check in yet"}</strong>
                    </div>
                    <div className="attendance-meta">
                      <span>Checked Out</span>
                      <strong>{todayAttendanceRecord?.checkOut || "Auto on check out"}</strong>
                    </div>
                    <div className="attendance-meta">
                      <span>Worked Hours</span>
                      <strong>{todayAttendanceRecord?.workedDuration || "Calculated on check out"}</strong>
                    </div>
                    <div className="attendance-meta">
                      <span>Day Status</span>
                      <strong>{todayAttendanceRecord?.dayApprovalStatus || "Pending approval"}</strong>
                    </div>
                    <button
                      type="button"
                      disabled={
                        !currentStaffMember ||
                        !todayAttendanceRecord ||
                        Boolean(todayAttendanceRecord.checkOut) ||
                        String(todayAttendanceRecord.status || "").toLowerCase() === "leave"
                      }
                      onClick={() => handleAction("POST", "/staff-tracking/attendance/check-out", withSelectedCompany({}))}
                    >
                      Check Out
                    </button>
                  </div>
                </div>

                {(isAdmin || hasPerm("rfid", "view")) ? (
                  <RfidAttendanceWorkspace
                    api={api}
                    companies={companies}
                    selectedCompany={selectedCompany}
                    isAdmin={isAdmin}
                    canManageRfid={
                      hasPerm("rfid", "edit") ||
                      hasPerm("rfid", "create") ||
                      hasPerm("rfid", "manage_settings")
                    }
                    refreshAll={refreshAll}
                    SectionCard={SectionCard}
                  />
                ) : null}

                <MonthlyAttendanceSummary
                  selectedCompany={selectedCompany}
                  canManagePeople={canManagePeople}
                  refreshKey={staffTracking.attendance.length + (todayAttendanceRecord?.checkOut ? 1 : 0)}
                />

                <DataTable
                  columns={[
                    ...(showCompanyColumn ? [{ key: "companyName", label: "Company", editable: false }] : []),
                    { key: "staffName", label: "Name", editable: false },
                    { key: "date", label: "Date", editable: false },
                    { key: "status", label: "Status", options: attendanceStatusOptions, editable: canManagePeople },
                    { key: "checkIn", label: "Check In", editable: canManagePeople },
                    { key: "checkOut", label: "Check Out", editable: canManagePeople },
                    { key: "workedDuration", label: "Worked Hours", editable: false },
                    {
                      key: "source",
                      label: "Mode",
                      editable: false,
                      render: (row) => (
                        <span className={row.source === "rfid" ? "inv-badge badge-ok" : "loan-alert-pill muted"}>
                          {row.source === "rfid" ? (<><ErpIcon name="radio" /> RFID</>) : (<><ErpIcon name="mousePointer" /> Manual</>)}
                        </span>
                      )
                    },
                    {
                      key: "dayApprovalStatus",
                      label: "Day Approval",
                      editable: false,
                      render: (row) =>
                        row.missingCheckout ? (
                          <span className="loan-status-badge overdue"><ErpIcon name="alert" /> Missing Checkout</span>
                        ) : (
                          row.dayApprovalStatus || "Pending"
                        )
                    }
                  ]}
                  rows={visibleAttendanceRows}
                  canEdit={canEditStaffTracking} canDelete={canDeleteStaffTracking}
                  onEdit={(data) => handleAction("PUT", `/staff-tracking/attendance/${data.id}`, data)}
                  onDelete={(id) => handleAction("DELETE", `/staff-tracking/attendance/${id}`)}
                />
              </SectionCard>
            ) : null}

            {staffTrackingView === "doubts" ? (
              <SectionCard title="Doubt Clearance" kicker="Technical support queue">
                <form
                  className="form-grid"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const data = withCurrentStaff(withSelectedCompany(Object.fromEntries(new FormData(event.target))));
                    if (!data) {
                      return;
                    }
                    handleAction("POST", "/staff-tracking/doubts", data);
                    event.target.reset();
                  }}
                >
                  <div className="form-group">
                    <label>Staff Member</label>
                    {canManagePeople ? (
                      <StaffSelect name="staffId" team={team} />
                    ) : (
                      <input value={currentStaffName} readOnly />
                    )}
                  </div>
                  <div className="form-group">
                    <label>Topic *</label>
                    <input name="topic" placeholder="e.g. ESP32 Wiring / PCB" required />
                  </div>
                  <div className="form-group">
                    <label>Priority</label>
                    <select name="priority" defaultValue="Medium">
                      <option value="Low">Low</option>
                      <option value="Medium">Medium</option>
                      <option value="High">High</option>
                    </select>
                  </div>
                  <div className="form-group wide">
                    <label>Question *</label>
                    <input name="question" placeholder="Describe the technical doubt" required />
                  </div>
                  <div className="form-group wide">
                    <label>Response / Resolution</label>
                    <input name="response" placeholder="Resolution note (optional)" />
                  </div>
                  <button type="submit">Add Doubt</button>
                </form>

                <DataTable
                  columns={[
                    ...(showCompanyColumn ? [{ key: "companyName", label: "Company", editable: false }] : []),
                    { key: "staffName", label: "Staff", editable: false },
                    { key: "topic", label: "Topic" },
                    { key: "priority", label: "Priority" },
                    { key: "status", label: "Status" },
                    { key: "response", label: "Response" }
                  ]}
                  rows={visibleDoubtRows}
                  canEdit={canEditStaffTracking} canDelete={canDeleteStaffTracking}
                  onEdit={(data) => handleAction("PUT", `/staff-tracking/doubts/${data.id}`, data)}
                  onDelete={(id) => handleAction("DELETE", `/staff-tracking/doubts/${id}`)}
                />
              </SectionCard>
            ) : null}

            {staffTrackingView === "complaints" ? (
              <SectionCard title="Complaint Desk" kicker="Staff complaint tracking">
                <form
                  className="form-grid"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const data = withCurrentStaff(withSelectedCompany(Object.fromEntries(new FormData(event.target))));
                    if (!data) {
                      return;
                    }
                    handleAction("POST", "/staff-tracking/complaints", data);
                    event.target.reset();
                  }}
                >
                  <div className="form-group">
                    <label>Staff Member</label>
                    {canManagePeople ? (
                      <StaffSelect name="staffId" team={team} />
                    ) : (
                      <input value={currentStaffName} readOnly />
                    )}
                  </div>
                  <div className="form-group">
                    <label>Complaint Type *</label>
                    <input name="complaintType" placeholder="e.g. Equipment / Process" required />
                  </div>
                  <div className="form-group wide">
                    <label>Subject *</label>
                    <input name="subject" placeholder="Short summary" required />
                  </div>
                  <div className="form-group wide">
                    <label>Description *</label>
                    <input name="description" placeholder="Detailed description" required />
                  </div>
                  <div className="form-group wide">
                    <label>Resolution / Manager Note</label>
                    <input name="resolution" placeholder="Resolution or follow-up note (optional)" />
                  </div>
                  <button type="submit">Add Complaint</button>
                </form>

                <DataTable
                  columns={[
                    ...(showCompanyColumn ? [{ key: "companyName", label: "Company", editable: false }] : []),
                    { key: "staffName", label: "Staff", editable: false },
                    { key: "complaintType", label: "Type" },
                    { key: "subject", label: "Subject" },
                    { key: "status", label: "Status" },
                    { key: "resolution", label: "Resolution" }
                  ]}
                  rows={visibleComplaintRows}
                  canEdit={canEditStaffTracking} canDelete={canDeleteStaffTracking}
                  onEdit={(data) => handleAction("PUT", `/staff-tracking/complaints/${data.id}`, data)}
                  onDelete={(id) => handleAction("DELETE", `/staff-tracking/complaints/${id}`)}
                />
              </SectionCard>
            ) : null}

            {staffTrackingView === "my-stats" ? (
              <div className="analytics-card">
                <div className="analytics-card-head">
                  <div>
                    <p className="kicker">Personal Summary</p>
                    <h3>My Stats</h3>
                  </div>
                </div>

                <section className="stat-grid" style={{ marginBottom: "24px" }}>
                  <div className="stat-card">
                    <span>Days Worked This Month</span>
                    <strong>{visibleAttendanceRows.filter(r => r.date.startsWith(new Date().toISOString().slice(0, 7))).length}</strong>
                  </div>
                  <div className="stat-card">
                    <span>My Open Doubts</span>
                    <strong>{visibleDoubtRows.filter(r => r.status !== 'Resolved').length}</strong>
                  </div>
                  <div className="stat-card accent">
                    <span>My Open Complaints</span>
                    <strong>{visibleComplaintRows.filter(r => r.status !== 'Resolved').length}</strong>
                  </div>
                </section>

                <div className="project-card-grid">
                  <article className="project-card">
                    <div className="project-card-head">
                      <div>
                        <p className="kicker">Today's Attendance</p>
                        <h3>{todayAttendanceRecord ? todayAttendanceRecord.status : "Not Logged Yet"}</h3>
                      </div>
                      <span className={`task-badge ${todayAttendanceRecord ? (todayAttendanceRecord.checkOut ? "status-paid" : "status-in-progress") : "status-todo"}`}>
                        {todayAttendanceRecord ? (todayAttendanceRecord.checkOut ? "COMPLETED" : "IN PROGRESS") : "PENDING"}
                      </span>
                    </div>
                    {todayAttendanceRecord && (
                      <>
                        <div className="project-block">
                          <strong>Check In</strong>
                          <p>{todayAttendanceRecord.checkIn}</p>
                        </div>
                        <div className="project-block">
                          <strong>Check Out</strong>
                          <p>{todayAttendanceRecord.checkOut || "---"}</p>
                        </div>
                        <div className="project-block">
                          <strong>Worked Hours</strong>
                          <p>{todayAttendanceRecord.workedDuration || "---"}</p>
                        </div>
                      </>
                    )}
                  </article>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {activeSection === "tasks" ? (
          <div className="section-stack">
            <SectionCard title="Task Control" kicker="Company-scoped work assignment">
              {canManageTasks ? (
                <div className="task-topbar">
                  {[
                    ["board", "Board"],
                    ["add", "+ Assign Task"],
                    ["my-tasks", `My Tasks (${employeeTaskViews.myTasks.length})`],
                    ["data", "Task Data"],
                    ["worksheet", "Employee Worksheet"]
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={taskView === key ? "task-view-btn active" : "task-view-btn"}
                      onClick={() => setTaskView(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : taskView === "employee-home" ? (
                <div className="employee-launcher-grid">
                  {employeeTaskMenu.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      className="employee-launcher-card"
                      onClick={() => setTaskView(item.key)}
                    >
                      <div className="employee-launcher-head">
                        <p className="kicker">{item.kicker}</p>
                        <strong>{item.value}</strong>
                      </div>
                      <h3>{item.label}</h3>
                      <p>{item.description}</p>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="employee-page-head">
                  <div>
                    <p className="kicker">Employee Workspace</p>
                    <h3>{employeeTaskMenu.find((item) => item.key === taskView)?.label || "Task Page"}</h3>
                  </div>
                  <button type="button" className="employee-back-btn" onClick={() => setTaskView("employee-home")}>
                    Back
                  </button>
                </div>
              )}

              {taskView === "add" && canManageTasks ? (
                <form
                  className="task-create-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const data = Object.fromEntries(new FormData(event.target));
                    handleAction("POST", "/tasks", withSelectedCompany(data));
                    event.target.reset();
                  }}
                >
                  <div className="task-form-card">
                    <p className="kicker">Task Define Area</p>

                    <div className="form-group">
                      <label>Task Name</label>
                      <input name="title" placeholder="Task name" required />
                    </div>

                    <div className="form-group">
                      <label>Assign Project</label>
                      <select name="projectName" defaultValue="">
                        <option value="">Assign project</option>
                        {projects.map((project) => (
                          <option key={project.id} value={project.projectName}>
                            {project.projectName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="form-group">
                      <label>Start Date (Assign Date)</label>
                      <input name="startDate" type="date" required />
                    </div>

                    <div className="form-group">
                      <label>Due Date (End Date)</label>
                      <input name="dueDate" type="date" required />
                    </div>

                    <div className="form-group">
                      <label>Priority</label>
                      <select name="priority" defaultValue="High">
                        <option value="Urgent">Urgent</option>
                        <option value="High">High</option>
                        <option value="Low">Low</option>
                      </select>
                    </div>

                    <div className="form-group">
                      <label>Primary Staff</label>
                      <StaffSelect name="assigneeId" team={team} />
                    </div>

                    <div className="form-group">
                      <label>Secondary Staff (Optional)</label>
                      <select name="secondaryAssigneeId" defaultValue="">
                        <option value="">Select second staff (optional)</option>
                        {team.map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.fullName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="form-group wide">
                      <label>Task Description</label>
                      <textarea name="description" placeholder="Task description" className="task-description-area" required />
                    </div>

                    <div className="form-group wide">
                      <label>Task Checklist / Steps (Optional — one step per line, staff can tick each step as done)</label>
                      <textarea
                        name="checklistText"
                        rows={4}
                        placeholder={"Circuit design & schematic\nComponent soldering & assembly\nFirmware upload & testing\nFinal QC & packing"}
                      />
                    </div>

                    <button type="submit" style={{ gridColumn: "1 / -1" }}>Create & Assign Task</button>
                  </div>
                </form>
              ) : null}

              {taskView === "board" ? (
                <div className="task-board">
                  {[
                    ["todo", "To Do"],
                    ["in-progress", "In Progress"],
                    ["review", "Review"],
                    ["done", "Complete"]
                  ].map(([statusKey, label]) => (
                    <section key={statusKey} className="task-column">
                      <div className="task-column-head">
                        <h3>{label}</h3>
                        <span>{tasksByStatus[statusKey].length}</span>
                      </div>
                      <div className="task-column-list">
                        {tasksByStatus[statusKey].length ? (
                          tasksByStatus[statusKey].map((task) => (
                            <article key={task.id} className="task-card">
                              <div className="task-card-top">
                                <strong>{task.title}</strong>
                                <span className={`task-priority task-priority-${String(task.priority).toLowerCase()}`}>{task.priority}</span>
                              </div>
                              <p className="task-meta">Staff: {task.assigneeNames || task.assigneeName || "Unassigned"}</p>
                              {task.assignedBy ? <p className="task-meta">Assigned By: {task.assignedBy}</p> : null}
                              <p className="task-meta">Project: {task.projectName || "No project linked"}</p>
                              <p className="task-meta">Start: {task.startDate || "Not set"}</p>
                              <p className="task-meta">Due: {task.dueDate || "No due date"}</p>
                              <p className="task-copy">{task.description || "No description provided."}</p>
                              {renderTaskChecklist(task, true)}
                              {statusKey === "review" && (isAdmin || canManageTasks) ? (
                                <div className="task-card-actions">
                                  <button
                                    type="button"
                                    className="save-row-btn"
                                    onClick={() => handleAction("PUT", `/tasks/${task.id}`, { status: "done" })}
                                  >
                                    ✓ Approve Complete
                                  </button>
                                </div>
                              ) : null}
                            </article>
                          ))
                        ) : (
                          <div className="task-empty">No tasks in this stage.</div>
                        )}
                      </div>
                    </section>
                  ))}
                </div>
              ) : null}

              {taskView === "data" && canManageTasks ? (
                <div className="task-analytics-grid">
                  <section className="analytics-card">
                    <div className="analytics-card-head">
                      <div>
                        <p className="kicker">Task Data</p>
                        <h3>Weekly Task Completion</h3>
                      </div>
                    </div>
                    <div className="weekly-bars">
                      {weeklyTaskData.map((entry) => (
                        <div key={entry.label} className="weekly-bar-item">
                          <div className="weekly-bar-frame">
                            <div className="weekly-grid-lines">
                              <span />
                              <span />
                              <span />
                            </div>
                            <div className="weekly-bar-fill" style={{ height: `${Math.max(16, entry.value * 14)}px` }} />
                          </div>
                          <strong>{entry.value}</strong>
                          <span>{entry.label}</span>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="analytics-card">
                    <div className="analytics-card-head">
                      <div>
                        <p className="kicker">Task Data</p>
                        <h3>Assignment Register</h3>
                      </div>
                    </div>
                    <DataTable
                      columns={taskColumns}
                      rows={tasks}
                      canEdit={canEditTasks} canDelete={canDeleteTasks}
                      onEdit={(data) => handleAction("PUT", `/tasks/${data.id}`, data)}
                      onDelete={(id) => handleAction("DELETE", `/tasks/${id}`)}
                    />
                  </section>
                </div>
              ) : null}

              {taskView === "worksheet" && canManageTasks ? (
                <section className="analytics-card">
                  <div className="analytics-card-head">
                    <div>
                      <p className="kicker">Employee Worksheet</p>
                      <h3>Employee Performance</h3>
                    </div>
                  </div>
                  <div className="employee-performance-chart">
                    <div className="performance-scale">
                      <span className="zone low">Low</span>
                      <span className="zone medium">Medium</span>
                      <span className="zone high">High</span>
                    </div>
                    {employeePerformance.map((member) => (
                      <div key={member.name} className="employee-row">
                        <div className="employee-name">{member.name}</div>
                        <div className="employee-meter">
                          <div className="employee-zones">
                            <span className="employee-zone low" />
                            <span className="employee-zone medium" />
                            <span className="employee-zone high" />
                          </div>
                          <div className={`employee-bar ${member.band}`} style={{ width: `${member.score}%` }} />
                        </div>
                        <strong>{member.score}%</strong>
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              {!canManageTasks && taskView === "today" ? (
                <section className="analytics-card">
                  <div className="analytics-card-head">
                    <div>
                      <p className="kicker">Today</p>
                      <h3>Today task</h3>
                    </div>
                  </div>
                  <div className="employee-task-grid">
                    {employeeTaskViews.today.length ? (
                      employeeTaskViews.today.map(renderEmployeeTaskCard)
                    ) : (
                      <div className="task-empty">No tasks assigned for today.</div>
                    )}
                  </div>
                </section>
              ) : null}

              {!canManageTasks && taskView === "data-sheet" ? (
                <section className="analytics-card">
                  <div className="analytics-card-head">
                    <div>
                      <p className="kicker">Data Sheet</p>
                      <h3>{currentEmployee?.fullName || user.fullName} Performance Sheet</h3>
                    </div>
                  </div>
                  <section className="stat-grid">
                    <div className="stat-card"><span>Completed</span><strong>{employeeDataSheet.completed}</strong></div>
                    <div className="stat-card"><span>In Progress</span><strong>{employeeDataSheet.inProgress}</strong></div>
                    <div className="stat-card"><span>Review</span><strong>{employeeDataSheet.review}</strong></div>
                    <div className="stat-card accent"><span>Over Due</span><strong>{employeeDataSheet.overdue}</strong></div>
                  </section>
                  <div className="employee-performance-chart">
                    <div className="performance-scale">
                      <span className="zone low">Low</span>
                      <span className="zone medium">Medium</span>
                      <span className="zone high">High</span>
                    </div>
                    <div className="employee-row single">
                      <div className="employee-name">{currentEmployee?.fullName || user.fullName}</div>
                      <div className="employee-meter">
                        <div className="employee-zones">
                          <span className="employee-zone low" />
                          <span className="employee-zone medium" />
                          <span className="employee-zone high" />
                        </div>
                        <div className={`employee-bar ${employeeDataSheet.band}`} style={{ width: `${employeeDataSheet.score}%` }} />
                      </div>
                      <strong>{employeeDataSheet.score}%</strong>
                    </div>
                  </div>
                </section>
              ) : null}

              {taskView === "my-tasks" ? (
                <section className="analytics-card">
                  <div className="analytics-card-head">
                    <div>
                      <p className="kicker">My Tasks</p>
                      <h3>Assigned Works (Tick steps as you finish)</h3>
                    </div>
                  </div>
                  <div className="employee-task-grid">
                    {employeeTaskViews.myTasks.length ? (
                      employeeTaskViews.myTasks.map(renderEmployeeTaskCard)
                    ) : (
                      <div className="task-empty">No assigned tasks found.</div>
                    )}
                  </div>
                </section>
              ) : null}

              {!canManageTasks && taskView === "over-due" ? (
                <section className="analytics-card">
                  <div className="analytics-card-head">
                    <div>
                      <p className="kicker">Over Due</p>
                      <h3>Delayed Tasks</h3>
                    </div>
                  </div>
                  <div className="employee-task-grid">
                    {employeeTaskViews.overdue.length ? (
                      employeeTaskViews.overdue.map(renderEmployeeTaskCard)
                    ) : (
                      <div className="task-empty">No overdue tasks for this employee.</div>
                    )}
                  </div>
                </section>
              ) : null}

              {!canManageTasks && taskView === "urgent" ? (
                <section className="analytics-card">
                  <div className="analytics-card-head">
                    <div>
                      <p className="kicker">Urgent</p>
                      <h3>Urgent Tasks Only</h3>
                    </div>
                  </div>
                  <div className="employee-task-grid">
                    {employeeTaskViews.urgent.length ? (
                      employeeTaskViews.urgent.map(renderEmployeeTaskCard)
                    ) : (
                      <div className="task-empty">No urgent tasks for this employee.</div>
                    )}
                  </div>
                </section>
              ) : null}
            </SectionCard>
          </div>
        ) : null}

        {activeSection === "settings" ? (
          <SettingsWorkspace
            inventory={inventory}
            billing={billing}
            selectedCompanyInfo={selectedCompanyInfo}
            role={role}
            isAdmin={isAdmin}
            API_URL={API_URL}
            handleAction={handleAction}
            SectionCard={SectionCard}
            initialTab={initialUrlState.tab || "company"}
            driveOAuthNotice={initialUrlState.driveNotice}
          />
        ) : null}

        {activeSection === "companies" && isAdmin ? (
          <CompaniesSection
            companies={allCompanies}
            onCreate={(data) => handleAction("POST", "/companies", data)}
            onUpdate={(id, data) => handleAction("PUT", `/companies/${id}`, data)}
            onArchive={(id) => handleAction("POST", `/companies/${id}/archive`)}
            onRestore={(id) => handleAction("POST", `/companies/${id}/restore`)}
            onDelete={(id) => handleAction("DELETE", `/companies/${id}`)}
            onCheckUsage={(id) => api(`/companies/${id}/usage`)}
          />
        ) : null}

        {activeSection === "recycleBin" ? (
          <RecycleBinSection
            role={role}
            selectedCompany={selectedCompany}
            companies={companies}
            API_URL={API_URL}
            token={token}
            api={api}
            refreshAll={refreshAll}
            setMessage={setMessage}
            user={user}
          />
        ) : null}
      </main>
    </div>
  );
}
