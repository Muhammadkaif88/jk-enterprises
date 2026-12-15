import { useMemo, useState } from "react";

export function computeTaskAlerts(tasks = [], currentStaffMember = null, canManageTasks = false) {
  const today = new Date().toISOString().slice(0, 10);
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrow = tomorrowDate.toISOString().slice(0, 10);

  const alerts = [];
  const staffId = currentStaffMember ? Number(currentStaffMember.id) : 0;

  (tasks || []).forEach((task) => {
    if (!task || task.isDeleted) return;
    const status = String(task.status || "todo").toLowerCase();
    const isAssignedToMe =
      staffId > 0 &&
      (Number(task.assigneeId) === staffId || Number(task.secondaryAssigneeId || 0) === staffId);

    const steps = Array.isArray(task.checklist) ? task.checklist : [];
    const doneSteps = steps.filter((s) => s.done).length;
    const stepSummary = steps.length ? ` • ${doneSteps}/${steps.length} steps done` : "";

    if (isAssignedToMe && status !== "done") {
      if (task.dueDate && task.dueDate < today) {
        alerts.push({
          id: `TASK-OVERDUE-${task.id}`,
          category: "task",
          type: "danger",
          icon: "🔥",
          title: `Overdue Task: ${task.title}`,
          desc: `Due ${task.dueDate} (${task.priority || "Normal"} priority)${stepSummary}`,
          time: `Due ${task.dueDate}`,
          targetSection: "tasks"
        });
      } else if (task.dueDate && (task.dueDate === today || task.dueDate === tomorrow)) {
        alerts.push({
          id: `TASK-DUE-${task.id}`,
          category: "task",
          type: "warning",
          icon: "⏰",
          title: `Task Reminder (${task.dueDate === today ? "Due Today" : "Due Tomorrow"}): ${task.title}`,
          desc: `${task.priority || "Normal"} priority${task.projectName ? ` • ${task.projectName}` : ""}${stepSummary}`,
          time: task.dueDate === today ? "Today" : "Tomorrow",
          targetSection: "tasks"
        });
      } else if (status === "todo") {
        alerts.push({
          id: `TASK-NEW-${task.id}`,
          category: "task",
          type: "info",
          icon: "📌",
          title: `Assigned Task: ${task.title}`,
          desc: `${task.assignedBy ? `Assigned by ${task.assignedBy}` : "New work assigned"}${task.dueDate ? ` • Due ${task.dueDate}` : ""}${stepSummary}`,
          time: task.startDate || "New",
          targetSection: "tasks"
        });
      }
    }

    if (canManageTasks && status === "review") {
      alerts.push({
        id: `TASK-REVIEW-${task.id}`,
        category: "task",
        type: "success",
        icon: "✅",
        title: `Ready for Review: ${task.title}`,
        desc: `${task.assigneeNames || task.assigneeName || "Staff"} submitted this task for approval${stepSummary}.`,
        time: "Awaiting approval",
        targetSection: "tasks"
      });
    }
  });

  return alerts;
}

export default function NotificationCenterDrawer({
  isOpen,
  onClose,
  inventory = [],
  billing = [],
  accounting = [],
  tasks = [],
  loanAlerts = [],
  currentStaffMember = null,
  canManageTasks = false,
  onNavigateSection
}) {
  const [readIds, setReadIds] = useState(new Set());

  const notifications = useMemo(() => {
    const list = [];

    // 1. Assigned Task Notifications & Reminders (highest priority)
    list.push(...computeTaskAlerts(tasks, currentStaffMember, canManageTasks));

    // 1b. Loan Payment Ending & Monthly EMI Alerts
    (loanAlerts || []).forEach((alert) => {
      list.push({
        id: alert.id,
        category: "loan",
        type: alert.severity === "danger" ? "danger" : "warning",
        icon: alert.severity === "danger" ? "🚨" : "⏰",
        title: alert.title,
        desc: alert.message,
        time: alert.dueDate ? `Due ${alert.dueDate}` : "Reminder",
        targetSection: "investments"
      });
    });

    // 2. Out of stock & Low stock
    inventory.forEach((i) => {
      const q = Number(i.stockQty ?? i.quantity ?? i.initialQty ?? 0);
      const minS = Number(i.minStock || 5);
      if (q <= 0) {
        list.push({
          id: `NOTIF-OUT-${i.id}`,
          type: "danger",
          icon: "🚨",
          title: `Out of Stock: ${i.name || i.partName}`,
          desc: `Stock is 0 PCS. Stock replenishment required immediately.`,
          time: "Just now",
          targetSection: "inventory"
        });
      } else if (q <= minS) {
        list.push({
          id: `NOTIF-LOW-${i.id}`,
          type: "warning",
          icon: "⚠️",
          title: `Low Stock Reorder: ${i.name || i.partName}`,
          desc: `Current stock ${q} PCS is below reorder threshold (${minS} PCS).`,
          time: "Today",
          targetSection: "inventory"
        });
      }
    });

    // 3. Pending Invoices
    billing.forEach((b) => {
      if (b.status === "Pending" || b.status === "Partially Paid") {
        list.push({
          id: `NOTIF-INV-${b.id}`,
          type: "info",
          icon: "💸",
          title: `Pending Collection: Invoice #${b.invoiceNumber}`,
          desc: `Customer ${b.customerName} has pending balance due.`,
          time: b.invoiceDate || "Today",
          targetSection: "billing"
        });
      }
    });

    // 4. System Data Protection Notice
    list.push({
      id: "NOTIF-SYS-DATA",
      type: "success",
      icon: "🛡️",
      title: "System Data Backup Ready",
      desc: "All ERP records are backed up and isolated per company environment.",
      time: "System"
    });

    return list;
  }, [tasks, loanAlerts, currentStaffMember, canManageTasks, inventory, billing]);

  const unreadList = useMemo(() => {
    return notifications.filter((n) => !readIds.has(n.id));
  }, [notifications, readIds]);

  const handleMarkAllRead = () => {
    setReadIds(new Set(notifications.map((n) => n.id)));
  };

  if (!isOpen) return null;

  return (
    <div className="drawer-backdrop" onClick={onClose} style={{ zIndex: 9999 }}>
      <div
        className="drawer-panel"
        style={{ maxWidth: "480px", width: "100%", height: "100vh", borderRadius: 0, display: "flex", flexDirection: "column" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-header" style={{ padding: "24px 24px 20px", display: "flex", flexDirection: "column", gap: "20px", flexShrink: 0, borderBottom: "1px solid var(--line)", background: "#ffffff", zIndex: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", width: "100%" }}>
            <div>
              <span className="drawer-kicker">Unified Alerts & Task Reminders</span>
              <h2 className="drawer-title" style={{ margin: 0, fontSize: "20px", fontWeight: "700" }}>Notification Center</h2>
            </div>
            <button type="button" className="close-drawer-btn" onClick={onClose} style={{ marginTop: "-4px", marginRight: "-8px", padding: "8px", cursor: "pointer" }}>
              ✕
            </button>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
            <span style={{ color: "var(--ink)", fontSize: "13px", fontWeight: "600", whiteSpace: "nowrap", paddingRight: "16px" }}>
              {unreadList.length} unread notification{unreadList.length !== 1 ? "s" : ""}
            </span>
            <button type="button" className="btn-secondary" style={{ padding: "6px 14px", fontSize: "12px", whiteSpace: "nowrap", cursor: "pointer" }} onClick={handleMarkAllRead}>
              ✓ Mark All Read
            </button>
          </div>
        </div>

        <div className="drawer-scroll-body" style={{ flex: 1, overflowY: "auto", padding: "20px 24px 24px" }}>
          {unreadList.length ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {unreadList.map((notif) => (
                <div
                  key={notif.id}
                  className={`inventory-summary-card ${notif.type === "danger" || notif.type === "warning" ? "warning" : ""}`}
                  style={{
                    padding: "16px",
                    position: "relative",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                    cursor: notif.targetSection && onNavigateSection ? "pointer" : "default"
                  }}
                  onClick={() => {
                    if (notif.targetSection && onNavigateSection) {
                      onNavigateSection(notif.targetSection);
                      onClose();
                    }
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}>
                    <strong style={{ fontSize: "14px", display: "flex", alignItems: "center", gap: "8px", color: "var(--ink)", lineHeight: "1.4" }}>
                      <span>{notif.icon}</span> <span>{notif.title}</span>
                    </strong>
                    <button
                      type="button"
                      className="clear-search-btn"
                      style={{ position: "static", flexShrink: 0, marginTop: "-4px", marginRight: "-4px", padding: "4px", cursor: "pointer" }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setReadIds((prev) => new Set([...prev, notif.id]));
                      }}
                    >
                      ✕
                    </button>
                  </div>
                  <div style={{ color: "var(--text-dark)", fontSize: "13px", lineHeight: "1.5" }}>{notif.desc}</div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "2px" }}>
                    <span style={{ color: "var(--muted)", fontSize: "11px", fontWeight: "600" }}>{notif.time}</span>
                    {notif.targetSection && onNavigateSection ? (
                      <span style={{ color: "var(--accent)", fontSize: "11.5px", fontWeight: "700" }}>Open →</span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="radar-empty-state" style={{ padding: "40px", textAlign: "center" }}>
              <span style={{ fontSize: "32px", display: "block", marginBottom: "8px" }}>🎉</span>
              <strong>All Caught Up!</strong>
              <p style={{ color: "var(--muted)", marginTop: "4px" }}>No new unread notifications at this time.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
