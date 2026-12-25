import { getIndiaDateKey, parseIndiaTimeLabel } from "./indiaTime.js";

export function computeWorkedMinutes(record) {
  if (!record || record.status === "Leave" || record.status === "Absent") return 0;
  const stored = Number(record.workedMinutes || 0);
  if (stored > 0) return stored;
  const checkInMinutes = parseIndiaTimeLabel(record.checkIn);
  const checkOutMinutes = parseIndiaTimeLabel(record.checkOut);
  if (checkInMinutes === null || checkOutMinutes === null) return 0;
  return Math.max(0, checkOutMinutes - checkInMinutes);
}

export function classifyDayApproval(record, workedMinutes) {
  if (!record) return "Not Approved";
  if (record.status === "Leave") return "Leave Approved";
  if (record.dayApprovalStatus) return record.dayApprovalStatus;
  if (!record.checkOut) return "Working Session Open";
  if (workedMinutes >= 540) return "Full Day Approved";
  if (workedMinutes >= 480) return "3/4 Day Approved";
  if (workedMinutes >= 420) return "Half Day Approved";
  return "Not Approved";
}

export function resolveAttendanceStatus(db, staffId) {
  const todayKey = getIndiaDateKey();
  const todayRecords = (db.attendanceLogs || [])
    .filter((entry) => Number(entry.staffId) === Number(staffId) && entry.date === todayKey)
    .sort((left, right) => Number(right.id) - Number(left.id));

  if (!todayRecords.length) {
    return "Pending Assignment";
  }

  return todayRecords[0].status || "Pending Assignment";
}

export function syncAttendanceStatuses(db) {
  db.staff = (db.staff || []).map((member) => ({
    ...member,
    attendanceStatus: resolveAttendanceStatus(db, member.id)
  }));

  return db.staff;
}
