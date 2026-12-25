import { Router } from "express";
import { authorize, requireAuthenticated, requirePermission } from "../middleware/rbac.js";
import { nextId, readDb, writeDb } from "../data/store.js";
import { getRequestedCompanyId, resolveCompany, scopeRecords } from "../services/companyScope.js";
import { syncAttendanceStatuses } from "../services/attendanceStatus.js";
import { hashPassword, MIN_PASSWORD_LENGTH } from "../security/passwords.js";
import { normalizeRfidUid } from "../services/rfidAttendance.js";

export const teamRouter = Router();

function parseBool(value) {
  return value === true || value === "true" || value === "yes" || value === "1" || value === 1;
}

function buildUserAccount(member, password) {
  return {
    fullName: member.fullName,
    email: member.email,
    phone: member.phone || "",
    password: hashPassword(password),
    role: member.role,
    staffCategory: member.staffCategory,
    canAssignTasks: Boolean(member.canAssignTasks),
    companyId: member.companyId,
    companyName: member.companyName,
    secondaryCompanyId: member.secondaryCompanyId || null,
    secondaryCompanyName: member.secondaryCompanyName || "",
    approvalStatus: "approved",
    approvedAt: new Date().toISOString(),
    approvedBy: "Admin"
  };
}

teamRouter.get("/", requireAuthenticated, (req, res) => {
  const db = readDb();
  syncAttendanceStatuses(db);
  const activeStaff = db.staff.filter((entry) => entry.isDeleted !== true);
  res.json(scopeRecords(activeStaff, getRequestedCompanyId(req)));
});

teamRouter.post("/", authorize("admin"), (req, res) => {
  const db = readDb();
  const company = resolveCompany(db, req.body.companyId);
  const secondaryCompany = req.body.secondaryCompanyId ? resolveCompany(db, req.body.secondaryCompanyId) : null;
  if (!company) {
    return res.status(400).json({ message: "Select a valid company before adding staff." });
  }
  if (db.staff.some((entry) => String(entry.email).toLowerCase() === String(req.body.email).toLowerCase())) {
    return res.status(400).json({ message: "A staff profile already exists for this email." });
  }
  if (db.users.some((entry) => String(entry.email).toLowerCase() === String(req.body.email).toLowerCase())) {
    return res.status(400).json({ message: "A login account already exists for this email." });
  }
  if (!req.body.password) {
    return res.status(400).json({ message: "Add an employee password before creating the account." });
  }
  if (String(req.body.password).length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({ message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
  }
  const normalizedRfidUid = normalizeRfidUid(req.body.rfidUid || "");
  if (
    normalizedRfidUid &&
    db.staff.some(
      (entry) => entry.isDeleted !== true && normalizeRfidUid(entry.rfidUid) === normalizedRfidUid
    )
  ) {
    return res.status(400).json({ message: `RFID card (${normalizedRfidUid}) is already assigned to another staff member.` });
  }
  const member = {
    id: nextId(db.staff),
    companyId: company.id,
    companyName: company.name,
    fullName: req.body.fullName,
    email: req.body.email,
    phone: req.body.phone || "",
    role: req.body.role || "technician",
    staffCategory: req.body.staffCategory || "",
    canAssignTasks: parseBool(req.body.canAssignTasks),
    secondaryCompanyId: secondaryCompany && secondaryCompany.id !== company.id ? secondaryCompany.id : null,
    secondaryCompanyName: secondaryCompany && secondaryCompany.id !== company.id ? secondaryCompany.name : "",
    expertise: req.body.expertise || "",
    rfidUid: normalizedRfidUid,
    attendanceStatus: "Pending Assignment",
    assignedTask: req.body.assignedTask || "",
    dailyWage: Number(req.body.dailyWage || req.body.salary || 0),
    hourlyRate: req.body.hourlyRate ? Number(req.body.hourlyRate) : 0
  };
  db.staff.unshift(member);
  db.users.unshift({
    id: nextId(db.users),
    ...buildUserAccount(member, req.body.password)
  });
  writeDb(db);
  res.status(201).json(member);
});

teamRouter.put("/:id", requirePermission("team", "edit"), (req, res) => {
  const db = readDb();
  const member = db.staff.find((entry) => entry.id === Number(req.params.id));
  const secondaryCompany = req.body.secondaryCompanyId ? resolveCompany(db, req.body.secondaryCompanyId) : null;
  if (!member) {
    return res.status(404).json({ message: "Staff member not found." });
  }
  const previousEmail = member.email;

  // Privilege / identity / pay / access fields are admin-only. Managers may still submit them
  // unchanged (the UI sends whole rows), but cannot change them, and cannot touch admin accounts.
  if (req.role !== "admin") {
    const linked = db.users.find((entry) => String(entry.email || "").toLowerCase() === String(previousEmail || "").toLowerCase());
    if (linked?.role === "admin" || member.role === "admin") {
      return res.status(403).json({ message: "Only an admin can edit an admin account." });
    }
    const differs = (incoming, current) => incoming !== undefined && String(incoming ?? "") !== String(current ?? "");
    const restricted =
      differs(req.body.role, member.role) ||
      differs(req.body.staffCategory, member.staffCategory) ||
      differs(req.body.email, member.email) ||
      differs(req.body.secondaryCompanyId, member.secondaryCompanyId) ||
      (req.body.rfidUid !== undefined && normalizeRfidUid(req.body.rfidUid) !== normalizeRfidUid(member.rfidUid)) ||
      (req.body.canAssignTasks !== undefined && parseBool(req.body.canAssignTasks) !== Boolean(member.canAssignTasks)) ||
      (req.body.dailyWage !== undefined && Number(req.body.dailyWage) !== Number(member.dailyWage || 0)) ||
      (req.body.hourlyRate !== undefined && Number(req.body.hourlyRate) !== Number(member.hourlyRate || 0)) ||
      (req.body.salary !== undefined && Number(req.body.salary) !== Number(member.dailyWage || 0)) ||
      Boolean(req.body.password);
    if (restricted) {
      return res.status(403).json({
        message: "Only an admin can change role, category, email, password, wage or company access."
      });
    }
  }
  if (req.body.password && String(req.body.password).length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({ message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
  }
  if (req.body.role === "admin" && req.role !== "admin") {
    return res.status(403).json({ message: "Only an admin can grant the admin role." });
  }

  let nextRfidUid = member.rfidUid || "";
  if (req.body.rfidUid !== undefined) {
    nextRfidUid = normalizeRfidUid(req.body.rfidUid);
    if (
      nextRfidUid &&
      db.staff.some(
        (entry) =>
          entry.isDeleted !== true &&
          Number(entry.id) !== Number(member.id) &&
          normalizeRfidUid(entry.rfidUid) === nextRfidUid
      )
    ) {
      return res.status(400).json({ message: `RFID card (${nextRfidUid}) is already assigned to another staff member.` });
    }
  }

  Object.assign(member, {
    fullName: req.body.fullName ?? member.fullName,
    email: req.body.email ?? member.email,
    phone: req.body.phone ?? member.phone,
    role: req.body.role ?? member.role,
    staffCategory: req.body.staffCategory ?? member.staffCategory,
    rfidUid: nextRfidUid,
    canAssignTasks:
      req.body.canAssignTasks !== undefined ? parseBool(req.body.canAssignTasks) : Boolean(member.canAssignTasks),
    secondaryCompanyId:
      req.body.secondaryCompanyId !== undefined
        ? secondaryCompany && secondaryCompany.id !== Number(member.companyId)
          ? secondaryCompany.id
          : null
        : member.secondaryCompanyId || null,
    secondaryCompanyName:
      req.body.secondaryCompanyId !== undefined
        ? secondaryCompany && secondaryCompany.id !== Number(member.companyId)
          ? secondaryCompany.name
          : ""
        : member.secondaryCompanyName || "",
    expertise: req.body.expertise ?? member.expertise,
    assignedTask: req.body.assignedTask ?? member.assignedTask,
    dailyWage: req.body.dailyWage !== undefined ? Number(req.body.dailyWage) : (req.body.salary !== undefined ? Number(req.body.salary) : member.dailyWage),
    hourlyRate: req.body.hourlyRate !== undefined ? Number(req.body.hourlyRate) : Number(member.hourlyRate || 0)
  });

  const linkedUser = db.users.find(
    (entry) => entry.email === previousEmail || entry.email === member.email
  );
  if (linkedUser) {
    Object.assign(linkedUser, {
      fullName: member.fullName,
      email: member.email,
      phone: member.phone || linkedUser.phone || "",
      role: member.role,
      staffCategory: member.staffCategory,
      canAssignTasks: Boolean(member.canAssignTasks),
      companyId: member.companyId,
      companyName: member.companyName,
      secondaryCompanyId: member.secondaryCompanyId || null,
      secondaryCompanyName: member.secondaryCompanyName || "",
      ...(req.body.password ? { password: hashPassword(req.body.password) } : {})
    });
  }

  writeDb(db);
  res.json(member);
});

teamRouter.delete("/:id", authorize("admin"), (req, res) => {
  const db = readDb();
  const id = Number(req.params.id);
  const member = db.staff.find((entry) => entry.id === id);
  
  if (!member) {
    return res.status(404).json({ message: "Staff member not found." });
  }
  
  // Soft delete: mark as deleted instead of removing
  member.isDeleted = true;
  member.deletedAt = new Date().toISOString();
  member.deletedBy = req.user?.email || "admin";
  
  writeDb(db);
  res.status(200).json({ message: "Staff member moved to recycle bin" });
});
