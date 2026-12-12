import { Router } from "express";
import { authorize } from "../middleware/rbac.js";
import { nextId, readDb, writeDb } from "../data/store.js";
import { getRequestedCompanyId, resolveCompany, scopeRecords } from "../services/companyScope.js";
import { syncAttendanceStatuses } from "../services/attendanceStatus.js";
import { formatWorkedDuration, getIndiaDateKey, getIndiaTimeLabel, parseIndiaTimeLabel } from "../services/indiaTime.js";

function withStaffName(db, staffId) {
  const member = db.staff.find((entry) => entry.id === Number(staffId));
  return member?.fullName || "Unknown Staff";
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

function computeWorkedMinutes(record) {
  if (record.status === "Leave") return 0;
  const stored = Number(record.workedMinutes || 0);
  if (stored > 0) return stored;
  const checkInMinutes = parseIndiaTimeLabel(record.checkIn);
  const checkOutMinutes = parseIndiaTimeLabel(record.checkOut);
  if (checkInMinutes === null || checkOutMinutes === null) return 0;
  return Math.max(0, checkOutMinutes - checkInMinutes);
}

function classifyDayApproval(record, workedMinutes) {
  if (record.status === "Leave") return "Leave Approved";
  if (record.dayApprovalStatus) return record.dayApprovalStatus;
  if (!record.checkOut) return "Working Session Open";
  if (workedMinutes >= 540) return "Full Day Approved";
  if (workedMinutes >= 480) return "3/4 Day Approved";
  if (workedMinutes >= 420) return "Half Day Approved";
  return "Not Approved";
}

function applyAttendanceWorkSummary(record) {
  if (record.status === "Leave") {
    record.workedMinutes = 0;
    record.workedDuration = "0h 00m";
    record.dayApprovalStatus = "Leave Approved";
    return record;
  }

  const checkInMinutes = parseIndiaTimeLabel(record.checkIn);
  const checkOutMinutes = parseIndiaTimeLabel(record.checkOut);

  if (checkInMinutes === null || checkOutMinutes === null) {
    record.workedMinutes = 0;
    record.workedDuration = "";
    record.dayApprovalStatus = "Working Session Open";
    return record;
  }

  const workedMinutes = Math.max(0, checkOutMinutes - checkInMinutes);
  record.workedMinutes = workedMinutes;
  record.workedDuration = formatWorkedDuration(workedMinutes);
  record.dayApprovalStatus = classifyDayApproval({ ...record, dayApprovalStatus: "" }, workedMinutes);

  return record;
}

export const staffTrackingRouter = Router();

staffTrackingRouter.get("/summary", authorize("technician"), (req, res) => {
  const db = readDb();
  const companyId = getRequestedCompanyId(req);
  const today = getIndiaDateKey();
  const activeAttendance = db.attendanceLogs.filter((entry) => !entry.isDeleted);
  const activeDoubts = db.doubtClearance.filter((entry) => !entry.isDeleted);
  const activeComplaints = db.complaints.filter((entry) => !entry.isDeleted);
  const attendance = scopeRecords(activeAttendance, companyId);
  const doubts = scopeRecords(activeDoubts, companyId);
  const complaints = scopeRecords(activeComplaints, companyId);
  const todayAttendance = attendance.filter((entry) => entry.date === today);

  res.json({
    todayAttendanceCount: todayAttendance.length,
    presentToday: todayAttendance.filter((entry) => entry.status === "Present").length,
    lateToday: todayAttendance.filter((entry) => entry.status === "Late").length,
    openDoubts: doubts.filter((entry) => entry.status !== "Resolved").length,
    openComplaints: complaints.filter((entry) => entry.status !== "Closed").length
  });
});

staffTrackingRouter.get("/attendance", authorize("technician"), (req, res) => {
  const db = readDb();
  const active = db.attendanceLogs.filter((entry) => !entry.isDeleted);
  res.json(scopeRecords(active, getRequestedCompanyId(req)));
});

staffTrackingRouter.get("/monthly-report", authorize("technician"), (req, res) => {
  const db = readDb();
  const [curYear, curMonth] = getIndiaDateKey().split("-").map(Number);
  const month = Math.min(12, Math.max(1, Number(req.query.month) || curMonth));
  const year = Math.min(2100, Math.max(2020, Number(req.query.year) || curYear));
  const monthPrefix = `${year}-${String(month).padStart(2, "0")}-`;

  const scopedCompanyId = getRequestedCompanyId(req);
  const canViewAllStaff =
    req.user?.role === "admin" ||
    req.user?.role === "manager" ||
    req.user?.staffCategory === "Accountant" ||
    req.user?.staffCategory === "Account Staff";

  const selfStaff = resolveRequestStaff(db, req);
  const activeStaff = scopeRecords(
    (db.staff || []).filter((entry) => !entry.isDeleted),
    scopedCompanyId
  ).filter((entry) => canViewAllStaff || (selfStaff && Number(entry.id) === Number(selfStaff.id)));

  const activeLogs = scopeRecords(
    (db.attendanceLogs || []).filter((entry) => !entry.isDeleted && String(entry.date || "").startsWith(monthPrefix)),
    scopedCompanyId
  ).filter((entry) => canViewAllStaff || (selfStaff && Number(entry.staffId) === Number(selfStaff.id)));

  const rowMap = new Map();
  const initRow = (base) => ({
    staffId: Number(base.staffId || base.id),
    staffName: base.staffName || base.fullName || "Unknown Staff",
    companyId: base.companyId || null,
    companyName: base.companyName || "",
    role: base.role || "",
    staffCategory: base.staffCategory || "",
    daysPresent: 0,
    leaveDays: 0,
    fullDays: 0,
    threeQuarterDays: 0,
    halfDays: 0,
    notApprovedDays: 0,
    openSessions: 0,
    payableUnits: 0,
    totalWorkedMinutes: 0,
    totalWorkedDuration: "0h 00m",
    totalWorkedHours: 0,
    averageDailyHours: 0
  });

  for (const member of activeStaff) {
    rowMap.set(Number(member.id), initRow(member));
  }

  for (const log of activeLogs) {
    const sid = Number(log.staffId || 0);
    if (!sid) continue;
    if (!rowMap.has(sid)) {
      const staffMeta = (db.staff || []).find((s) => Number(s.id) === sid);
      rowMap.set(sid, initRow({ ...(staffMeta || {}), staffId: sid, staffName: log.staffName || staffMeta?.fullName, companyId: log.companyId, companyName: log.companyName }));
    }
    const row = rowMap.get(sid);
    if (log.status === "Leave") {
      row.leaveDays += 1;
      continue;
    }

    row.daysPresent += 1;
    const mins = computeWorkedMinutes(log);
    row.totalWorkedMinutes += mins;

    const approval = classifyDayApproval(log, mins);
    if (approval === "Full Day Approved") row.fullDays += 1;
    else if (approval === "3/4 Day Approved") row.threeQuarterDays += 1;
    else if (approval === "Half Day Approved") row.halfDays += 1;
    else if (approval === "Working Session Open") row.openSessions += 1;
    else row.notApprovedDays += 1;
  }

  const staffRows = Array.from(rowMap.values())
    .map((row) => {
      const payableUnits = Number((row.fullDays + row.threeQuarterDays * 0.75 + row.halfDays * 0.5).toFixed(2));
      const totalWorkedHours = Number((row.totalWorkedMinutes / 60).toFixed(2));
      const averageDailyHours = row.daysPresent > 0 ? Number((row.totalWorkedMinutes / 60 / row.daysPresent).toFixed(2)) : 0;
      return {
        ...row,
        payableUnits,
        totalWorkedDuration: formatWorkedDuration(row.totalWorkedMinutes),
        totalWorkedHours,
        averageDailyHours
      };
    })
    .sort((a, b) => b.totalWorkedMinutes - a.totalWorkedMinutes || b.daysPresent - a.daysPresent);

  const totalWorkedMinutes = staffRows.reduce((sum, r) => sum + r.totalWorkedMinutes, 0);
  const totals = {
    staffCount: staffRows.length,
    totalDaysPresent: staffRows.reduce((sum, r) => sum + r.daysPresent, 0),
    totalLeaveDays: staffRows.reduce((sum, r) => sum + r.leaveDays, 0),
    totalWorkedMinutes,
    totalWorkedDuration: formatWorkedDuration(totalWorkedMinutes),
    totalWorkedHours: Number((totalWorkedMinutes / 60).toFixed(2)),
    totalPayableUnits: Number(staffRows.reduce((sum, r) => sum + r.payableUnits, 0).toFixed(2))
  };

  res.json({
    month,
    year,
    monthPrefix,
    totals,
    staffRows
  });
});

staffTrackingRouter.post("/attendance", authorize("technician"), (req, res) => {
  const db = readDb();
  const requestStaff = resolveRequestStaff(db, req);
  const company = resolveCompany(db, req.body.companyId || requestStaff?.companyId);
  if (!company) {
    return res.status(400).json({ message: "Select a valid company before adding attendance." });
  }
  const targetStaffId = Number(req.body.staffId || requestStaff?.id || 0);
  if (!targetStaffId) {
    return res.status(400).json({ message: "No linked staff profile found for attendance." });
  }
  const todayKey = getIndiaDateKey();
  const existingTodayRecord = db.attendanceLogs.find(
    (entry) => Number(entry.staffId) === targetStaffId && entry.date === todayKey
  );
  if (existingTodayRecord) {
    return res.status(400).json({ message: "Attendance already checked in for today. Use check out when work is completed." });
  }
  const record = {
    id: nextId(db.attendanceLogs),
    companyId: company.id,
    companyName: company.name,
    staffId: targetStaffId,
    staffName: withStaffName(db, targetStaffId),
    date: todayKey,
    status: req.body.status === "Leave" ? "Leave" : "Present",
    checkIn: getIndiaTimeLabel(),
    checkOut: req.body.checkOut || "",
    workedMinutes: 0,
    workedDuration: "",
    dayApprovalStatus: "",
    notes: req.body.notes || ""
  };
  applyAttendanceWorkSummary(record);
  db.attendanceLogs.unshift(record);
  syncAttendanceStatuses(db);
  writeDb(db);
  res.status(201).json(record);
});

staffTrackingRouter.post("/attendance/check-out", authorize("technician"), (req, res) => {
  const db = readDb();
  const requestStaff = resolveRequestStaff(db, req);
  if (!requestStaff) {
    return res.status(400).json({ message: "No linked staff profile found for attendance." });
  }

  const todayKey = getIndiaDateKey();
  const record = db.attendanceLogs.find(
    (entry) => Number(entry.staffId) === Number(requestStaff.id) && entry.date === todayKey
  );

  if (!record) {
    return res.status(404).json({ message: "No check-in found for today. Complete check in first." });
  }

  record.checkOut = getIndiaTimeLabel();
  applyAttendanceWorkSummary(record);
  syncAttendanceStatuses(db);
  writeDb(db);
  res.json(record);
});

staffTrackingRouter.put("/attendance/:id", authorize("manager"), (req, res) => {
  const db = readDb();
  const record = db.attendanceLogs.find((entry) => entry.id === Number(req.params.id));
  if (!record) {
    return res.status(404).json({ message: "Attendance record not found." });
  }
  Object.assign(record, {
    staffId: req.body.staffId !== undefined ? Number(req.body.staffId) : record.staffId,
    staffName: req.body.staffId !== undefined ? withStaffName(db, req.body.staffId) : record.staffName,
    date: req.body.date ?? record.date,
    status: req.body.status ?? record.status,
    checkIn: req.body.checkIn ?? record.checkIn,
    checkOut: req.body.checkOut ?? record.checkOut,
    notes: req.body.notes ?? record.notes
  });
  applyAttendanceWorkSummary(record);
  syncAttendanceStatuses(db);
  writeDb(db);
  res.json(record);
});

staffTrackingRouter.delete("/attendance/:id", authorize("manager"), (req, res) => {
  const db = readDb();
  const record = db.attendanceLogs.find((entry) => entry.id === Number(req.params.id));
  if (!record) {
    return res.status(404).json({ message: "Attendance record not found." });
  }
  record.isDeleted = true;
  record.deletedAt = new Date().toISOString();
  record.deletedBy = req.body.email || "system";
  syncAttendanceStatuses(db);
  writeDb(db);
  res.status(204).send();
});

staffTrackingRouter.get("/doubts", authorize("technician"), (req, res) => {
  const db = readDb();
  const active = db.doubtClearance.filter((entry) => !entry.isDeleted);
  res.json(scopeRecords(active, getRequestedCompanyId(req)));
});

staffTrackingRouter.post("/doubts", authorize("technician"), (req, res) => {
  const db = readDb();
  const company = resolveCompany(db, req.body.companyId);
  if (!company) {
    return res.status(400).json({ message: "Select a valid company before adding a doubt." });
  }
  const item = {
    id: nextId(db.doubtClearance),
    companyId: company.id,
    companyName: company.name,
    staffId: Number(req.body.staffId),
    staffName: withStaffName(db, req.body.staffId),
    topic: req.body.topic,
    question: req.body.question,
    response: req.body.response || "",
    priority: req.body.priority || "Medium",
    status: req.body.status || "Open",
    createdAt: new Date().toISOString(),
    resolvedAt: req.body.status === "Resolved" ? new Date().toISOString() : null
  };
  db.doubtClearance.unshift(item);
  writeDb(db);
  res.status(201).json(item);
});

staffTrackingRouter.put("/doubts/:id", authorize("manager"), (req, res) => {
  const db = readDb();
  const item = db.doubtClearance.find((entry) => entry.id === Number(req.params.id));
  if (!item) {
    return res.status(404).json({ message: "Doubt entry not found." });
  }
  Object.assign(item, {
    staffId: req.body.staffId !== undefined ? Number(req.body.staffId) : item.staffId,
    staffName: req.body.staffId !== undefined ? withStaffName(db, req.body.staffId) : item.staffName,
    topic: req.body.topic ?? item.topic,
    question: req.body.question ?? item.question,
    response: req.body.response ?? item.response,
    priority: req.body.priority ?? item.priority,
    status: req.body.status ?? item.status,
    resolvedAt:
      (req.body.status ?? item.status) === "Resolved"
        ? item.resolvedAt || new Date().toISOString()
        : null
  });
  writeDb(db);
  res.json(item);
});

staffTrackingRouter.delete("/doubts/:id", authorize("manager"), (req, res) => {
  const db = readDb();
  const item = db.doubtClearance.find((entry) => entry.id === Number(req.params.id));
  if (!item) {
    return res.status(404).json({ message: "Doubt entry not found." });
  }
  item.isDeleted = true;
  item.deletedAt = new Date().toISOString();
  item.deletedBy = req.body.email || "system";
  writeDb(db);
  res.status(204).send();
});

staffTrackingRouter.get("/complaints", authorize("technician"), (req, res) => {
  const db = readDb();
  const active = db.complaints.filter((entry) => !entry.isDeleted);
  res.json(scopeRecords(active, getRequestedCompanyId(req)));
});

staffTrackingRouter.post("/complaints", authorize("technician"), (req, res) => {
  const db = readDb();
  const company = resolveCompany(db, req.body.companyId);
  if (!company) {
    return res.status(400).json({ message: "Select a valid company before adding a complaint." });
  }
  const item = {
    id: nextId(db.complaints),
    companyId: company.id,
    companyName: company.name,
    staffId: Number(req.body.staffId),
    staffName: withStaffName(db, req.body.staffId),
    complaintType: req.body.complaintType || "General",
    subject: req.body.subject,
    description: req.body.description,
    status: req.body.status || "Open",
    resolution: req.body.resolution || "",
    createdAt: new Date().toISOString()
  };
  db.complaints.unshift(item);
  writeDb(db);
  res.status(201).json(item);
});

staffTrackingRouter.put("/complaints/:id", authorize("manager"), (req, res) => {
  const db = readDb();
  const item = db.complaints.find((entry) => entry.id === Number(req.params.id));
  if (!item) {
    return res.status(404).json({ message: "Complaint not found." });
  }
  Object.assign(item, {
    staffId: req.body.staffId !== undefined ? Number(req.body.staffId) : item.staffId,
    staffName: req.body.staffId !== undefined ? withStaffName(db, req.body.staffId) : item.staffName,
    complaintType: req.body.complaintType ?? item.complaintType,
    subject: req.body.subject ?? item.subject,
    description: req.body.description ?? item.description,
    status: req.body.status ?? item.status,
    resolution: req.body.resolution ?? item.resolution
  });
  writeDb(db);
  res.json(item);
});

staffTrackingRouter.delete("/complaints/:id", authorize("manager"), (req, res) => {
  const db = readDb();
  const item = db.complaints.find((entry) => entry.id === Number(req.params.id));
  if (!item) {
    return res.status(404).json({ message: "Complaint not found." });
  }
  item.isDeleted = true;
  item.deletedAt = new Date().toISOString();
  item.deletedBy = req.body.email || "system";
  writeDb(db);
  res.status(204).send();
});
