import { Router } from "express";
import { requirePermission } from "../middleware/rbac.js";
import { can } from "../security/permissions.js";
import { nextId, readDb, writeDb } from "../data/store.js";
import { getRequestedCompanyId, resolveCompany, scopeRecords } from "../services/companyScope.js";

function withAssignee(db, assigneeId) {
  const member = db.staff.find((entry) => entry.id === Number(assigneeId));
  return member?.fullName || "Unassigned";
}

function buildAssigneeData(db, primaryId, secondaryId) {
  const normalizedPrimaryId = Number(primaryId || 0);
  const normalizedSecondaryId = Number(secondaryId || 0);
  const safeSecondaryId = normalizedSecondaryId && normalizedSecondaryId !== normalizedPrimaryId ? normalizedSecondaryId : 0;
  const assigneeNames = [withAssignee(db, normalizedPrimaryId), safeSecondaryId ? withAssignee(db, safeSecondaryId) : ""]
    .filter((name) => name && name !== "Unassigned");

  return {
    assigneeId: normalizedPrimaryId,
    assigneeName: withAssignee(db, normalizedPrimaryId),
    secondaryAssigneeId: safeSecondaryId,
    secondaryAssigneeName: safeSecondaryId ? withAssignee(db, safeSecondaryId) : "",
    assigneeNames: assigneeNames.join(", ")
  };
}

function resolveRequestStaff(db, req) {
  const email = String(req.user?.email || "").trim().toLowerCase();
  const fullName = String(req.user?.fullName || "").trim();

  return db.staff.find((entry) => {
    if (email && String(entry.email || "").trim().toLowerCase() === email) {
      return true;
    }
    return fullName && entry.fullName === fullName;
  });
}

function hasTaskAssignPermission(db, req) {
  if (req.user?.role === "admin" || req.user?.isSuperAdmin === true) {
    return true;
  }
  const createCheck = can(db, req.user, "tasks", "create", { companyId: req.user?.companyId });
  const assignCheck = can(db, req.user, "tasks", "assign", { companyId: req.user?.companyId });
  if (createCheck.reason === "user_deny_override" || assignCheck.reason === "user_deny_override") {
    return false;
  }
  if (createCheck.allowed || assignCheck.allowed) {
    return true;
  }
  if (req.user?.hasExplicitRoles === true) {
    return false;
  }
  if (req.user?.canAssignTasks === true) {
    return true;
  }
  const staff = resolveRequestStaff(db, req);
  return Boolean(staff?.canAssignTasks);
}

function normalizeChecklistInput(raw) {
  if (Array.isArray(raw)) {
    return raw
      .map((item, idx) => {
        const text = String(item?.text ?? item ?? "").trim();
        if (!text) return null;
        return {
          id: String(item?.id || `step-${idx + 1}`),
          text,
          done: Boolean(item?.done)
        };
      })
      .filter(Boolean);
  }
  if (typeof raw === "string") {
    return raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((text, idx) => ({
        id: `step-${idx + 1}`,
        text,
        done: false
      }));
  }
  return [];
}

export const tasksRouter = Router();

tasksRouter.get("/", requirePermission("tasks", "view"), (req, res) => {
  const db = readDb();
  const active = db.tasks.filter((entry) => !entry.isDeleted);
  res.json(scopeRecords(active, getRequestedCompanyId(req)));
});

tasksRouter.post("/", requirePermission("tasks", "view"), (req, res) => {
  const db = readDb();
  if (!hasTaskAssignPermission(db, req)) {
    return res.status(403).json({
      message: "Only admins, managers, or staff granted task-assignment access can assign tasks."
    });
  }

  const company = resolveCompany(db, req.body.companyId);
  if (!company) {
    return res.status(400).json({ message: "Select a valid company before creating a task." });
  }

  const checklist = normalizeChecklistInput(req.body.checklist ?? req.body.checklistText);

  const task = {
    id: nextId(db.tasks),
    companyId: company.id,
    companyName: company.name,
    title: req.body.title,
    projectName: req.body.projectName || "",
    description: req.body.description || "",
    priority: req.body.priority || "Low",
    status: req.body.status || "todo",
    startDate: req.body.startDate || "",
    dueDate: req.body.dueDate || "",
    checklist,
    assignedBy: req.user?.fullName || "Admin",
    assignedAt: new Date().toISOString(),
    ...buildAssigneeData(db, req.body.assigneeId, req.body.secondaryAssigneeId),
    createdAt: new Date().toISOString()
  };

  db.tasks.unshift(task);
  writeDb(db);
  res.status(201).json(task);
});

tasksRouter.put("/:id", requirePermission("tasks", "view"), (req, res) => {
  const db = readDb();
  const task = db.tasks.find((entry) => entry.id === Number(req.params.id));
  if (!task) {
    return res.status(404).json({ message: "Task not found." });
  }

  const canManage = hasTaskAssignPermission(db, req);

  if (!canManage) {
    const currentStaff = resolveRequestStaff(db, req);
    const isAssigned =
      currentStaff &&
      (Number(task.assigneeId) === Number(currentStaff.id) ||
        Number(task.secondaryAssigneeId || 0) === Number(currentStaff.id));

    if (!isAssigned) {
      return res.status(403).json({ message: "You can only update tasks assigned to your account." });
    }

    // Allow assigned staff to tick/untick existing checklist steps (cannot rename or add/remove steps)
    let checklistChanged = false;
    if (Array.isArray(req.body.checklist) && Array.isArray(task.checklist)) {
      const doneById = new Map(req.body.checklist.map((item) => [String(item?.id), Boolean(item?.done)]));
      task.checklist = task.checklist.map((step) =>
        doneById.has(String(step.id)) ? { ...step, done: doneById.get(String(step.id)) } : step
      );
      checklistChanged = true;
    }

    if (req.body.status !== undefined) {
      const nextStatus = String(req.body.status || "");
      if (!["in-progress", "review"].includes(nextStatus)) {
        return res.status(403).json({ message: "Employee accounts can only move tasks to In Progress or Review." });
      }
      task.status = nextStatus;
      if (nextStatus === "review") {
        task.submittedAt = new Date().toISOString();
        task.submittedBy = req.user?.fullName || req.user?.email || "Staff";
      }
    } else if (checklistChanged) {
      // Auto-move from 'todo' to 'in-progress' when the first step is checked off
      const anyDone = (task.checklist || []).some((step) => step.done);
      if (anyDone && task.status === "todo") {
        task.status = "in-progress";
      }
    } else {
      return res.status(403).json({ message: "Employee accounts can only update task progress or checklist." });
    }

    task.updatedAt = new Date().toISOString();
    writeDb(db);
    return res.json(task);
  }

  const nextCompany = req.body.companyId ? resolveCompany(db, req.body.companyId) : null;
  const prevStatus = task.status;
  const nextStatus = req.body.status ?? task.status;
  const nowIso = new Date().toISOString();
  const actorName = req.user?.fullName || req.user?.email || "Admin";

  Object.assign(task, {
    companyId: nextCompany ? nextCompany.id : task.companyId,
    companyName: nextCompany ? nextCompany.name : task.companyName,
    title: req.body.title ?? task.title,
    projectName: req.body.projectName ?? task.projectName,
    description: req.body.description ?? task.description,
    priority: req.body.priority ?? task.priority,
    status: nextStatus,
    startDate: req.body.startDate ?? task.startDate,
    dueDate: req.body.dueDate ?? task.dueDate,
    updatedAt: nowIso,
    ...(nextStatus === "done" && prevStatus !== "done"
      ? {
          completedAt: nowIso,
          completedBy: actorName,
          approvedAt: nowIso,
          approvedBy: actorName
        }
      : {}),
    ...(nextStatus !== "done" && prevStatus === "done"
      ? {
          completedAt: null,
          completedBy: "",
          approvedAt: null,
          approvedBy: ""
        }
      : {}),
    ...(req.body.checklist !== undefined || req.body.checklistText !== undefined
      ? { checklist: normalizeChecklistInput(req.body.checklist ?? req.body.checklistText) }
      : {}),
    ...(req.body.assigneeId !== undefined || req.body.secondaryAssigneeId !== undefined
      ? buildAssigneeData(
          db,
          req.body.assigneeId !== undefined ? req.body.assigneeId : task.assigneeId,
          req.body.secondaryAssigneeId !== undefined ? req.body.secondaryAssigneeId : task.secondaryAssigneeId
        )
      : {})
  });

  writeDb(db);
  res.json(task);
});

tasksRouter.delete("/:id", requirePermission("tasks", "view"), (req, res) => {
  const db = readDb();
  const canDel = can(db, req.user, "tasks", "delete", { companyId: req.user?.companyId });
  if (!canDel.allowed && !hasTaskAssignPermission(db, req)) {
    return res.status(403).json({ message: "Only admins, managers, or staff with task-assignment access can delete tasks." });
  }
  const task = db.tasks.find((entry) => entry.id === Number(req.params.id));

  if (!task) {
    return res.status(404).json({ message: "Task not found." });
  }

  task.isDeleted = true;
  task.deletedAt = new Date().toISOString();
  task.deletedBy = req.user?.email || "system";
  writeDb(db);
  res.status(204).send();
});
