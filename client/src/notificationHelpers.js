function isWithinRecentDays(isoString, days = 7) {
  if (!isoString) return true;
  const ts = Date.parse(isoString);
  if (!Number.isFinite(ts)) return false;
  return Date.now() - ts <= days * 24 * 60 * 60 * 1000;
}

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

    if (isAssignedToMe) {
      if (status === "done") {
        if (isWithinRecentDays(task.approvedAt || task.completedAt || task.updatedAt, 7)) {
          alerts.push({
            id: `TASK-DONE-MY-${task.id}`,
            category: "task",
            type: "success",
            icon: "checkCircle",
            title: `Task Approved / Completed: ${task.title}`,
            desc: `${task.approvedBy ? `Approved by ${task.approvedBy}` : "Marked completed"}${task.projectName ? ` • ${task.projectName}` : ""}${stepSummary}`,
            time: (task.approvedAt || task.completedAt || "").slice(0, 10) || "Completed",
            targetSection: "tasks"
          });
        }
      } else if (task.dueDate && task.dueDate < today) {
        alerts.push({
          id: `TASK-OVERDUE-${task.id}`,
          category: "task",
          type: "danger",
          icon: "flame",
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
          icon: "clock",
          title: `Task Reminder (${task.dueDate === today ? "Due Today" : "Due Tomorrow"}): ${task.title}`,
          desc: `${task.priority || "Normal"} priority${task.projectName ? ` • ${task.projectName}` : ""}${stepSummary}`,
          time: task.dueDate === today ? "Today" : "Tomorrow",
          targetSection: "tasks"
        });
      } else if (status === "todo" || status === "in-progress") {
        alerts.push({
          id: `TASK-NEW-${task.id}`,
          category: "task",
          type: "info",
          icon: "bookmark",
          title: `${status === "in-progress" ? "Active Assigned Task" : "Assigned Task"}: ${task.title}`,
          desc: `${task.assignedBy ? `Assigned by ${task.assignedBy}` : "Assigned work"}${task.dueDate ? ` • Due ${task.dueDate}` : ""}${stepSummary}`,
          time: task.startDate || (task.assignedAt || task.createdAt || "").slice(0, 10) || "Assigned",
          targetSection: "tasks"
        });
      }
    }

    if (canManageTasks) {
      if (status === "review") {
        alerts.push({
          id: `TASK-REVIEW-${task.id}`,
          category: "task",
          type: "success",
          icon: "checkCircle",
          title: `Ready for Review: ${task.title}`,
          desc: `${task.assigneeNames || task.assigneeName || "Staff"} submitted this task for approval${stepSummary}.`,
          time: "Awaiting approval",
          targetSection: "tasks"
        });
      } else if (
        status === "done" &&
        !isAssignedToMe &&
        isWithinRecentDays(task.completedAt || task.approvedAt || task.updatedAt, 7)
      ) {
        alerts.push({
          id: `TASK-DONE-MGR-${task.id}`,
          category: "task",
          type: "success",
          icon: "flag",
          title: `Task Completed: ${task.title}`,
          desc: `Assignee: ${task.assigneeNames || task.assigneeName || "Staff"}${task.approvedBy ? ` • Approved by ${task.approvedBy}` : ""}${stepSummary}`,
          time: (task.completedAt || task.approvedAt || "").slice(0, 10) || "Completed",
          targetSection: "tasks"
        });
      }
    }
  });

  return alerts;
}

export function computeFinancialAndPaymentAlerts({
  canViewFinancialAlerts = false,
  loanAlerts = [],
  billing = [],
  salaries = [],
  printAlerts = []
}) {
  if (!canViewFinancialAlerts) {
    return [];
  }

  const alerts = [];

  // 1. Company Loans & Monthly EMI Date Alerts (Admin, Manager, Accountant only)
  (loanAlerts || []).forEach((alert) => {
    alerts.push({
      id: alert.id,
      category: "loan",
      type: alert.severity === "danger" ? "danger" : "warning",
      icon: alert.severity === "danger" ? "alertOctagon" : "clock",
      title: alert.title,
      desc: alert.message,
      time: alert.dueDate ? `Due ${alert.dueDate}` : "Reminder",
      targetSection: "investments"
    });
  });

  // 2. Pending / Partially Paid Invoices
  (billing || []).forEach((b) => {
    if (b.isDeleted) return;
    if (b.status === "Pending" || b.status === "Partially Paid") {
      alerts.push({
        id: `NOTIF-INV-${b.id}`,
        category: "finance",
        type: "info",
        icon: "wallet",
        title: `Pending Collection: Invoice #${b.invoiceNumber}`,
        desc: `Customer ${b.customerName} has pending balance due.`,
        time: b.dueDate || b.invoiceDate || "Pending",
        targetSection: "billing"
      });
    }
  });

  // 3. Pending / Unpaid Salary Payrolls
  (salaries || []).forEach((s) => {
    if (s.status === "pending" || s.status === "approved") {
      alerts.push({
        id: `NOTIF-SAL-${s.id}`,
        category: "finance",
        type: s.status === "approved" ? "warning" : "info",
        icon: "briefcase",
        title: `Salary ${s.status === "approved" ? "Ready to Pay" : "Pending Approval"}: ${s.staffName}`,
        desc: `${s.month}/${s.year} • Net Pay: ₹${Math.round(Number(s.finalAmount || 0)).toLocaleString("en-IN")}`,
        time: `${s.month}/${s.year}`,
        targetSection: "salary"
      });
    }
  });

  // 4. 3D Print Order Overdue / Balance Alerts
  (printAlerts || []).forEach((pa, idx) => {
    alerts.push({
      id: `NOTIF-3D-${pa.orderId || idx}`,
      category: "finance",
      type: pa.type === "overdue" ? "danger" : "warning",
      icon: "printer",
      title: `3D Order Alert #${pa.orderId || ""}`,
      desc: pa.message,
      time: pa.type === "overdue" ? "Overdue" : "Balance Due",
      targetSection: "printOrders"
    });
  });

  return alerts;
}
