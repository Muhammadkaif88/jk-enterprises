import { Router } from "express";
import { authorize } from "../middleware/rbac.js";
import { nextId, readDb, writeDb } from "../data/store.js";
import { getRequestedCompanyId, resolveCompany, scopeRecords } from "../services/companyScope.js";
import { syncAttendanceStatuses } from "../services/attendanceStatus.js";
import { formatWorkedDuration, getIndiaDateKey, getIndiaTimeLabel, parseIndiaTimeLabel } from "../services/indiaTime.js";
import { recordAudit } from "../services/auditLog.js";
import {
  applyWorkSummaryToRecord as applyAttendanceWorkSummary,
  generateDeviceSecret,
  hashDeviceKey,
  normalizeRfidSettings,
  normalizeRfidUid,
  processRfidAttendanceScan,
  sanitizeRfidDevice,
  verifyDeviceKey
} from "../services/rfidAttendance.js";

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
  const todayKey = getIndiaDateKey();
  const active = db.attendanceLogs
    .filter((entry) => !entry.isDeleted)
    .map((entry) => ({
      ...entry,
      source: entry.source || "manual",
      missingCheckout: Boolean(!entry.checkOut && entry.date && entry.date < todayKey && entry.status !== "Leave")
    }));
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
    checkInTimeIso: new Date().toISOString(),
    checkOutTimeIso: req.body.checkOut ? new Date().toISOString() : "",
    workedMinutes: 0,
    workedDuration: "",
    dayApprovalStatus: "",
    source: "manual",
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
  record.checkOutTimeIso = new Date().toISOString();
  record.source = record.source || "manual";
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

// ---------------------------------------------------------------------------
// RFID Attendance Scanner Endpoints (Hardware ESP32 + Admin Setup)
// ---------------------------------------------------------------------------

// Hardware webhook: authenticated via registered x-rfid-device-key (or body.deviceKey)
staffTrackingRouter.post("/rfid/scan", (req, res) => {
  const db = readDb();
  const rfidSettings = normalizeRfidSettings(db.systemSettings?.rfidAttendance || {});
  const suppliedKey = req.header("x-rfid-device-key") || req.body?.deviceKey || "";
  const device = verifyDeviceKey(rfidSettings.devices, suppliedKey);

  if (!device) {
    return res.status(401).json({
      ok: false,
      action: "unauthorized_device",
      displayTitle: "Auth Failed",
      displaySubtitle: "Invalid Device Key",
      message: "Invalid or revoked RFID scanner key."
    });
  }

  const cardUid = req.body?.cardUid ?? req.body?.card_uid ?? req.body?.uid ?? "";
  const nowDate = req.body?.timestampIso ? new Date(req.body.timestampIso) : new Date();
  const safeNow = Number.isNaN(nowDate.getTime()) ? new Date() : nowDate;

  const result = processRfidAttendanceScan({
    db,
    cardUid,
    device,
    nowDate: safeNow,
    source: "rfid"
  });

  if (result.dirty) {
    writeDb(db);
  }
  return res.status(result.statusCode).json(result.payload);
});

staffTrackingRouter.get("/rfid/config", authorize("manager"), (req, res) => {
  const db = readDb();
  const companyId = getRequestedCompanyId(req);
  const rfidSettings = normalizeRfidSettings(db.systemSettings?.rfidAttendance || {});
  const activeStaff = scopeRecords(
    (db.staff || []).filter((entry) => entry.isDeleted !== true),
    companyId
  ).map((s) => ({
    id: s.id,
    fullName: s.fullName,
    email: s.email,
    companyId: s.companyId,
    companyName: s.companyName,
    role: s.role,
    rfidUid: s.rfidUid || "",
    attendanceStatus: s.attendanceStatus || ""
  }));

  const recentRfidLogs = scopeRecords(
    (db.attendanceLogs || []).filter((entry) => entry.isDeleted !== true && entry.source === "rfid"),
    companyId
  ).slice(0, 20);

  res.json({
    settings: {
      enabled: rfidSettings.enabled,
      cooldownMinutes: rfidSettings.cooldownMinutes,
      graceHour: rfidSettings.graceHour,
      graceMinute: rfidSettings.graceMinute,
      allowLaterCheckoutUpdate: rfidSettings.allowLaterCheckoutUpdate,
      devices: rfidSettings.devices
        .filter((d) => companyId === "all" || !d.companyId || Number(d.companyId) === Number(companyId))
        .map(sanitizeRfidDevice),
      lastUnmappedScan: rfidSettings.lastUnmappedScan
    },
    staff: activeStaff,
    recentRfidLogs
  });
});

staffTrackingRouter.put("/rfid/config", authorize("admin"), (req, res) => {
  const db = readDb();
  if (!db.systemSettings) db.systemSettings = {};
  const current = normalizeRfidSettings(db.systemSettings.rfidAttendance || {});
  const updated = normalizeRfidSettings({
    ...current,
    enabled: req.body?.enabled !== undefined ? Boolean(req.body.enabled) : current.enabled,
    cooldownMinutes: req.body?.cooldownMinutes !== undefined ? Number(req.body.cooldownMinutes) : current.cooldownMinutes,
    graceHour: req.body?.graceHour !== undefined ? Number(req.body.graceHour) : current.graceHour,
    graceMinute: req.body?.graceMinute !== undefined ? Number(req.body.graceMinute) : current.graceMinute,
    allowLaterCheckoutUpdate:
      req.body?.allowLaterCheckoutUpdate !== undefined
        ? Boolean(req.body.allowLaterCheckoutUpdate)
        : current.allowLaterCheckoutUpdate
  });

  db.systemSettings.rfidAttendance = updated;
  recordAudit(db, {
    req,
    actor: req.user,
    moduleKey: "staffTracking",
    action: "manage_settings",
    recordType: "rfid_settings",
    recordId: "global",
    newValue: {
      enabled: updated.enabled,
      cooldownMinutes: updated.cooldownMinutes,
      graceTime: `${updated.graceHour}:${String(updated.graceMinute).padStart(2, "0")}`
    },
    summary: `Updated RFID scanner rules (${updated.cooldownMinutes}m cooldown, grace ${updated.graceHour}:${String(updated.graceMinute).padStart(2, "0")})`
  });

  writeDb(db);
  res.json({
    enabled: updated.enabled,
    cooldownMinutes: updated.cooldownMinutes,
    graceHour: updated.graceHour,
    graceMinute: updated.graceMinute,
    allowLaterCheckoutUpdate: updated.allowLaterCheckoutUpdate
  });
});

staffTrackingRouter.post("/rfid/devices", authorize("admin"), (req, res) => {
  const db = readDb();
  if (!db.systemSettings) db.systemSettings = {};
  const current = normalizeRfidSettings(db.systemSettings.rfidAttendance || {});
  const name = String(req.body?.name || "").trim();
  if (!name) {
    return res.status(400).json({ message: "Scanner device name is required (e.g. Office Reception ESP32)." });
  }

  const companyId = req.body?.companyId && req.body.companyId !== "all" ? Number(req.body.companyId) : null;
  const company = companyId ? resolveCompany(db, companyId) : null;
  if (companyId && !company) {
    return res.status(400).json({ message: "Selected company not found." });
  }

  const rawKey = generateDeviceSecret();
  const newDevice = {
    id: nextId(current.devices),
    name,
    companyId: company ? company.id : null,
    companyName: company ? company.name : "All Companies",
    keyHash: hashDeviceKey(rawKey),
    keyPreview: `${rawKey.slice(0, 9)}...${rawKey.slice(-4)}`,
    isActive: true,
    createdAt: new Date().toISOString(),
    lastSeenAt: "",
    lastScanUid: ""
  };

  current.devices.push(newDevice);
  db.systemSettings.rfidAttendance = current;

  recordAudit(db, {
    req,
    actor: req.user,
    companyId: newDevice.companyId,
    moduleKey: "staffTracking",
    action: "create",
    recordType: "rfid_device",
    recordId: newDevice.id,
    summary: `Registered RFID scanner "${name}" (${newDevice.companyName})`
  });

  writeDb(db);
  res.status(201).json({
    device: sanitizeRfidDevice(newDevice),
    deviceKey: rawKey
  });
});

staffTrackingRouter.delete("/rfid/devices/:id", authorize("admin"), (req, res) => {
  const db = readDb();
  if (!db.systemSettings) db.systemSettings = {};
  const current = normalizeRfidSettings(db.systemSettings.rfidAttendance || {});
  const id = Number(req.params.id);
  const idx = current.devices.findIndex((d) => Number(d.id) === id);
  if (idx === -1) {
    return res.status(404).json({ message: "RFID scanner device not found." });
  }

  const [removed] = current.devices.splice(idx, 1);
  db.systemSettings.rfidAttendance = current;

  recordAudit(db, {
    req,
    actor: req.user,
    companyId: removed.companyId,
    moduleKey: "staffTracking",
    action: "delete",
    recordType: "rfid_device",
    recordId: removed.id,
    summary: `Revoked RFID scanner "${removed.name}"`
  });

  writeDb(db);
  res.status(204).send();
});

staffTrackingRouter.put("/rfid/assign", authorize("admin"), (req, res) => {
  const db = readDb();
  const staffId = Number(req.body?.staffId);
  const member = (db.staff || []).find((s) => Number(s.id) === staffId && s.isDeleted !== true);
  if (!member) {
    return res.status(404).json({ message: "Staff member not found." });
  }

  const nextUid = normalizeRfidUid(req.body?.rfidUid || "");
  if (
    nextUid &&
    (db.staff || []).some(
      (s) => s.isDeleted !== true && Number(s.id) !== staffId && normalizeRfidUid(s.rfidUid) === nextUid
    )
  ) {
    return res.status(400).json({ message: `RFID card ${nextUid} is already assigned to another staff member.` });
  }

  member.rfidUid = nextUid;
  const current = normalizeRfidSettings(db.systemSettings?.rfidAttendance || {});
  if (current.lastUnmappedScan && normalizeRfidUid(current.lastUnmappedScan.cardUid) === nextUid) {
    current.lastUnmappedScan = null;
    if (!db.systemSettings) db.systemSettings = {};
    db.systemSettings.rfidAttendance = current;
  }

  recordAudit(db, {
    req,
    actor: req.user,
    companyId: member.companyId,
    moduleKey: "staffTracking",
    action: "edit",
    recordType: "staff_rfid_mapping",
    recordId: member.id,
    newValue: { rfidUid: nextUid },
    summary: nextUid
      ? `Assigned RFID card ${nextUid} to ${member.fullName}`
      : `Cleared RFID card from ${member.fullName}`
  });

  writeDb(db);
  res.json({
    id: member.id,
    fullName: member.fullName,
    rfidUid: member.rfidUid
  });
});

staffTrackingRouter.post("/rfid/simulate", authorize("manager"), (req, res) => {
  const db = readDb();
  const cardUid = req.body?.cardUid ?? req.body?.uid ?? "";
  const nowDate = req.body?.simulatedTimeIso ? new Date(req.body.simulatedTimeIso) : new Date();
  const safeNow = Number.isNaN(nowDate.getTime()) ? new Date() : nowDate;

  const result = processRfidAttendanceScan({
    db,
    cardUid,
    device: { id: 0, name: "Web Simulator", companyId: null },
    nowDate: safeNow,
    source: "rfid"
  });

  if (result.dirty) {
    writeDb(db);
  }
  return res.status(result.statusCode).json(result.payload);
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

// ---------------------------------------------------------------------------
// RFID Attendance Scanner Endpoints (Hardware ESP32 + Admin Setup)
// ---------------------------------------------------------------------------

// Hardware webhook: authenticated via registered x-rfid-device-key (or body.deviceKey)
staffTrackingRouter.post("/rfid/scan", (req, res) => {
  const db = readDb();
  const rfidSettings = normalizeRfidSettings(db.systemSettings?.rfidAttendance || {});
  const suppliedKey = req.header("x-rfid-device-key") || req.body?.deviceKey || "";
  const device = verifyDeviceKey(rfidSettings.devices, suppliedKey);

  if (!device) {
    return res.status(401).json({
      ok: false,
      action: "unauthorized_device",
      displayTitle: "Auth Failed",
      displaySubtitle: "Invalid Device Key",
      message: "Invalid or revoked RFID scanner key."
    });
  }

  const cardUid = req.body?.cardUid ?? req.body?.card_uid ?? req.body?.uid ?? "";
  const nowDate = req.body?.timestampIso ? new Date(req.body.timestampIso) : new Date();
  const safeNow = Number.isNaN(nowDate.getTime()) ? new Date() : nowDate;

  const result = processRfidAttendanceScan({
    db,
    cardUid,
    device,
    nowDate: safeNow,
    source: "rfid"
  });

  if (result.dirty) {
    writeDb(db);
  }
  return res.status(result.statusCode).json(result.payload);
});

staffTrackingRouter.get("/rfid/config", authorize("manager"), (req, res) => {
  const db = readDb();
  const companyId = getRequestedCompanyId(req);
  const rfidSettings = normalizeRfidSettings(db.systemSettings?.rfidAttendance || {});
  const activeStaff = scopeRecords(
    (db.staff || []).filter((entry) => entry.isDeleted !== true),
    companyId
  ).map((s) => ({
    id: s.id,
    fullName: s.fullName,
    email: s.email,
    companyId: s.companyId,
    companyName: s.companyName,
    role: s.role,
    rfidUid: s.rfidUid || "",
    attendanceStatus: s.attendanceStatus || ""
  }));

  const recentRfidLogs = scopeRecords(
    (db.attendanceLogs || []).filter((entry) => entry.isDeleted !== true && entry.source === "rfid"),
    companyId
  ).slice(0, 20);

  res.json({
    settings: {
      enabled: rfidSettings.enabled,
      cooldownMinutes: rfidSettings.cooldownMinutes,
      graceHour: rfidSettings.graceHour,
      graceMinute: rfidSettings.graceMinute,
      allowLaterCheckoutUpdate: rfidSettings.allowLaterCheckoutUpdate,
      devices: rfidSettings.devices
        .filter((d) => companyId === "all" || !d.companyId || Number(d.companyId) === Number(companyId))
        .map(sanitizeRfidDevice),
      lastUnmappedScan: rfidSettings.lastUnmappedScan
    },
    staff: activeStaff,
    recentRfidLogs
  });
});

staffTrackingRouter.put("/rfid/config", authorize("admin"), (req, res) => {
  const db = readDb();
  if (!db.systemSettings) db.systemSettings = {};
  const current = normalizeRfidSettings(db.systemSettings.rfidAttendance || {});
  const updated = normalizeRfidSettings({
    ...current,
    enabled: req.body?.enabled !== undefined ? Boolean(req.body.enabled) : current.enabled,
    cooldownMinutes: req.body?.cooldownMinutes !== undefined ? Number(req.body.cooldownMinutes) : current.cooldownMinutes,
    graceHour: req.body?.graceHour !== undefined ? Number(req.body.graceHour) : current.graceHour,
    graceMinute: req.body?.graceMinute !== undefined ? Number(req.body.graceMinute) : current.graceMinute,
    allowLaterCheckoutUpdate:
      req.body?.allowLaterCheckoutUpdate !== undefined
        ? Boolean(req.body.allowLaterCheckoutUpdate)
        : current.allowLaterCheckoutUpdate
  });

  db.systemSettings.rfidAttendance = updated;
  recordAudit(db, {
    req,
    actor: req.user,
    moduleKey: "staffTracking",
    action: "manage_settings",
    recordType: "rfid_settings",
    recordId: "global",
    newValue: {
      enabled: updated.enabled,
      cooldownMinutes: updated.cooldownMinutes,
      graceTime: `${updated.graceHour}:${String(updated.graceMinute).padStart(2, "0")}`
    },
    summary: `Updated RFID scanner rules (${updated.cooldownMinutes}m cooldown, grace ${updated.graceHour}:${String(updated.graceMinute).padStart(2, "0")})`
  });

  writeDb(db);
  res.json({
    enabled: updated.enabled,
    cooldownMinutes: updated.cooldownMinutes,
    graceHour: updated.graceHour,
    graceMinute: updated.graceMinute,
    allowLaterCheckoutUpdate: updated.allowLaterCheckoutUpdate
  });
});

staffTrackingRouter.post("/rfid/devices", authorize("admin"), (req, res) => {
  const db = readDb();
  if (!db.systemSettings) db.systemSettings = {};
  const current = normalizeRfidSettings(db.systemSettings.rfidAttendance || {});
  const name = String(req.body?.name || "").trim();
  if (!name) {
    return res.status(400).json({ message: "Scanner device name is required (e.g. Office Reception ESP32)." });
  }

  const companyId = req.body?.companyId && req.body.companyId !== "all" ? Number(req.body.companyId) : null;
  const company = companyId ? resolveCompany(db, companyId) : null;
  if (companyId && !company) {
    return res.status(400).json({ message: "Selected company not found." });
  }

  const rawKey = generateDeviceSecret();
  const newDevice = {
    id: nextId(current.devices),
    name,
    companyId: company ? company.id : null,
    companyName: company ? company.name : "All Companies",
    keyHash: hashDeviceKey(rawKey),
    keyPreview: `${rawKey.slice(0, 9)}...${rawKey.slice(-4)}`,
    isActive: true,
    createdAt: new Date().toISOString(),
    lastSeenAt: "",
    lastScanUid: ""
  };

  current.devices.push(newDevice);
  db.systemSettings.rfidAttendance = current;

  recordAudit(db, {
    req,
    actor: req.user,
    companyId: newDevice.companyId,
    moduleKey: "staffTracking",
    action: "create",
    recordType: "rfid_device",
    recordId: newDevice.id,
    summary: `Registered RFID scanner "${name}" (${newDevice.companyName})`
  });

  writeDb(db);
  res.status(201).json({
    device: sanitizeRfidDevice(newDevice),
    deviceKey: rawKey
  });
});

staffTrackingRouter.delete("/rfid/devices/:id", authorize("admin"), (req, res) => {
  const db = readDb();
  if (!db.systemSettings) db.systemSettings = {};
  const current = normalizeRfidSettings(db.systemSettings.rfidAttendance || {});
  const id = Number(req.params.id);
  const idx = current.devices.findIndex((d) => Number(d.id) === id);
  if (idx === -1) {
    return res.status(404).json({ message: "RFID scanner device not found." });
  }

  const [removed] = current.devices.splice(idx, 1);
  db.systemSettings.rfidAttendance = current;

  recordAudit(db, {
    req,
    actor: req.user,
    companyId: removed.companyId,
    moduleKey: "staffTracking",
    action: "delete",
    recordType: "rfid_device",
    recordId: removed.id,
    summary: `Revoked RFID scanner "${removed.name}"`
  });

  writeDb(db);
  res.status(204).send();
});

staffTrackingRouter.put("/rfid/assign", authorize("admin"), (req, res) => {
  const db = readDb();
  const staffId = Number(req.body?.staffId);
  const member = (db.staff || []).find((s) => Number(s.id) === staffId && s.isDeleted !== true);
  if (!member) {
    return res.status(404).json({ message: "Staff member not found." });
  }

  const nextUid = normalizeRfidUid(req.body?.rfidUid || "");
  if (
    nextUid &&
    (db.staff || []).some(
      (s) => s.isDeleted !== true && Number(s.id) !== staffId && normalizeRfidUid(s.rfidUid) === nextUid
    )
  ) {
    return res.status(400).json({ message: `RFID card ${nextUid} is already assigned to another staff member.` });
  }

  member.rfidUid = nextUid;
  const current = normalizeRfidSettings(db.systemSettings?.rfidAttendance || {});
  if (current.lastUnmappedScan && normalizeRfidUid(current.lastUnmappedScan.cardUid) === nextUid) {
    current.lastUnmappedScan = null;
    if (!db.systemSettings) db.systemSettings = {};
    db.systemSettings.rfidAttendance = current;
  }

  recordAudit(db, {
    req,
    actor: req.user,
    companyId: member.companyId,
    moduleKey: "staffTracking",
    action: "edit",
    recordType: "staff_rfid_mapping",
    recordId: member.id,
    newValue: { rfidUid: nextUid },
    summary: nextUid
      ? `Assigned RFID card ${nextUid} to ${member.fullName}`
      : `Cleared RFID card from ${member.fullName}`
  });

  writeDb(db);
  res.json({
    id: member.id,
    fullName: member.fullName,
    rfidUid: member.rfidUid
  });
});

staffTrackingRouter.post("/rfid/simulate", authorize("manager"), (req, res) => {
  const db = readDb();
  const cardUid = req.body?.cardUid ?? req.body?.uid ?? "";
  const nowDate = req.body?.simulatedTimeIso ? new Date(req.body.simulatedTimeIso) : new Date();
  const safeNow = Number.isNaN(nowDate.getTime()) ? new Date() : nowDate;

  const result = processRfidAttendanceScan({
    db,
    cardUid,
    device: { id: 0, name: "Web Simulator", companyId: null },
    nowDate: safeNow,
    source: "rfid"
  });

  if (result.dirty) {
    writeDb(db);
  }
  return res.status(result.statusCode).json(result.payload);
});
