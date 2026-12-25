import crypto from "node:crypto";
import { nextId } from "../data/store.js";
import { syncAttendanceStatuses } from "./attendanceStatus.js";
import {
  formatWorkedDuration,
  getIndiaDateKey,
  getIndiaHourMinute,
  getIndiaTimeLabel,
  parseIndiaTimeLabel
} from "./indiaTime.js";

export const DEFAULT_RFID_SETTINGS = {
  enabled: true,
  cooldownMinutes: 15,
  graceHour: 9,
  graceMinute: 30,
  allowLaterCheckoutUpdate: true,
  devices: [],
  lastUnmappedScan: null
};

export function normalizeRfidUid(uid) {
  return String(uid || "")
    .trim()
    .replace(/[\s:-]+/g, "")
    .toUpperCase();
}

export function hashDeviceKey(rawKey) {
  return crypto.createHash("sha256").update(String(rawKey || "")).digest("hex");
}

export function generateDeviceSecret() {
  return `rfid_${crypto.randomBytes(18).toString("base64url")}`;
}

export function verifyDeviceKey(devices = [], candidateKey = "") {
  const raw = String(candidateKey || "").trim();
  if (!raw) return null;
  const candidateBuf = Buffer.from(hashDeviceKey(raw), "hex");

  for (const device of devices) {
    if (!device || device.isActive === false || !device.keyHash) continue;
    const storedBuf = Buffer.from(String(device.keyHash), "hex");
    if (storedBuf.length === candidateBuf.length && crypto.timingSafeEqual(storedBuf, candidateBuf)) {
      return device;
    }
  }
  return null;
}

export function sanitizeRfidDevice(device) {
  return {
    id: device.id,
    name: device.name,
    companyId: device.companyId ?? null,
    companyName: device.companyName || "All Companies",
    keyPreview: device.keyPreview || "",
    isActive: device.isActive !== false,
    createdAt: device.createdAt || "",
    lastSeenAt: device.lastSeenAt || "",
    lastScanUid: device.lastScanUid || ""
  };
}

export function normalizeRfidSettings(raw = {}) {
  const cooldownRaw = raw?.cooldownMinutes;
  const cooldownMinutes =
    cooldownRaw === undefined || cooldownRaw === null || cooldownRaw === ""
      ? DEFAULT_RFID_SETTINGS.cooldownMinutes
      : Math.max(0, Math.min(240, Math.round(Number(cooldownRaw) || 0)));

  const graceHourRaw = raw?.graceHour;
  const graceHour =
    graceHourRaw === undefined || graceHourRaw === null || graceHourRaw === ""
      ? DEFAULT_RFID_SETTINGS.graceHour
      : Math.max(0, Math.min(23, Math.round(Number(graceHourRaw) || 0)));

  const graceMinuteRaw = raw?.graceMinute;
  const graceMinute =
    graceMinuteRaw === undefined || graceMinuteRaw === null || graceMinuteRaw === ""
      ? DEFAULT_RFID_SETTINGS.graceMinute
      : Math.max(0, Math.min(59, Math.round(Number(graceMinuteRaw) || 0)));

  const devices = Array.isArray(raw?.devices)
    ? raw.devices.map((d, idx) => ({
        id: Number(d?.id || idx + 1),
        name: String(d?.name || "Office Scanner").trim(),
        companyId: d?.companyId ? Number(d.companyId) : null,
        companyName: String(d?.companyName || (d?.companyId ? "" : "All Companies")),
        keyHash: String(d?.keyHash || ""),
        keyPreview: String(d?.keyPreview || ""),
        isActive: d?.isActive !== false,
        createdAt: d?.createdAt || "",
        lastSeenAt: d?.lastSeenAt || "",
        lastScanUid: String(d?.lastScanUid || "")
      }))
    : [];

  return {
    enabled: raw?.enabled !== false,
    cooldownMinutes,
    graceHour,
    graceMinute,
    allowLaterCheckoutUpdate: raw?.allowLaterCheckoutUpdate !== false,
    devices,
    lastUnmappedScan: raw?.lastUnmappedScan
      ? {
          cardUid: normalizeRfidUid(raw.lastUnmappedScan.cardUid),
          deviceId: raw.lastUnmappedScan.deviceId || null,
          deviceName: String(raw.lastUnmappedScan.deviceName || ""),
          scannedAt: String(raw.lastUnmappedScan.scannedAt || "")
        }
      : null
  };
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

export function applyWorkSummaryToRecord(record) {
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

function minutesBetweenEvents(isoStart, fallbackLabel, nowDate) {
  if (isoStart) {
    const startMs = Date.parse(isoStart);
    if (Number.isFinite(startMs)) {
      return (nowDate.getTime() - startMs) / 60000;
    }
  }
  const labelMins = parseIndiaTimeLabel(fallbackLabel);
  if (labelMins !== null) {
    return getIndiaHourMinute(nowDate).totalMinutes - labelMins;
  }
  return Infinity;
}

/**
 * Unified RFID Check-in / Anti-bounce Cooldown / Check-out processor.
 */
export function processRfidAttendanceScan({
  db,
  cardUid,
  device = null,
  nowDate = new Date(),
  source = "rfid"
}) {
  if (!db.systemSettings) db.systemSettings = {};
  const settings = normalizeRfidSettings(db.systemSettings.rfidAttendance || {});
  db.systemSettings.rfidAttendance = settings;

  const normalizedUid = normalizeRfidUid(cardUid);
  if (!normalizedUid) {
    return { statusCode: 400, payload: { ok: false, action: "invalid_uid", message: "Card UID is required." } };
  }

  if (!settings.enabled) {
    return {
      statusCode: 503,
      payload: {
        ok: false,
        action: "disabled",
        displayTitle: "Scanner Paused",
        displaySubtitle: "RFID Disabled",
        message: "RFID attendance scanning is currently disabled by admin."
      }
    };
  }

  const nowIso = nowDate.toISOString();
  if (device) {
    device.lastSeenAt = nowIso;
    device.lastScanUid = normalizedUid;
  }

  // Match active staff by normalized RFID UID (respecting device company scope if set)
  const staffMember = (db.staff || []).find((entry) => {
    if (entry.isDeleted === true) return false;
    if (normalizeRfidUid(entry.rfidUid) !== normalizedUid) return false;
    if (device?.companyId) {
      const targetCompany = Number(device.companyId);
      return (
        Number(entry.companyId) === targetCompany ||
        Number(entry.secondaryCompanyId || 0) === targetCompany
      );
    }
    return true;
  });

  if (!staffMember) {
    settings.lastUnmappedScan = {
      cardUid: normalizedUid,
      deviceId: device?.id || null,
      deviceName: device?.name || "Manual / Web",
      scannedAt: nowIso
    };
    return {
      statusCode: 404,
      dirty: true,
      payload: {
        ok: false,
        action: "unregistered",
        cardUid: normalizedUid,
        displayTitle: "Unknown Card",
        displaySubtitle: normalizedUid,
        message: `Unregistered RFID card (${normalizedUid}). Assign this card in ERP Team / RFID Setup.`
      }
    };
  }

  const todayKey = getIndiaDateKey(nowDate);
  const timeLabel = getIndiaTimeLabel(nowDate);
  const existingRecord = (db.attendanceLogs || []).find(
    (entry) =>
      entry.isDeleted !== true &&
      Number(entry.staffId) === Number(staffMember.id) &&
      entry.date === todayKey
  );

  // 1. First scan today -> Check-In
  if (!existingRecord) {
    const hm = getIndiaHourMinute(nowDate);
    const graceTotal = settings.graceHour * 60 + settings.graceMinute;
    const attendanceStatus = hm.totalMinutes > graceTotal ? "Late" : "Present";
    const companyName = staffMember.companyName || "Unknown Company";

    const record = {
      id: nextId(db.attendanceLogs || []),
      companyId: staffMember.companyId,
      companyName,
      staffId: staffMember.id,
      staffName: staffMember.fullName,
      date: todayKey,
      status: attendanceStatus,
      checkIn: timeLabel,
      checkOut: "",
      checkInTimeIso: nowIso,
      checkOutTimeIso: "",
      workedMinutes: 0,
      workedDuration: "",
      dayApprovalStatus: "",
      source,
      rfidUid: normalizedUid,
      deviceId: device?.id || null,
      deviceName: device?.name || (source === "rfid" ? "RFID Scanner" : "Manual"),
      notes: device?.name ? `RFID Check-In (${device.name})` : "RFID Check-In"
    };

    applyWorkSummaryToRecord(record);
    db.attendanceLogs.unshift(record);
    syncAttendanceStatuses(db);

    return {
      statusCode: 201,
      dirty: true,
      payload: {
        ok: true,
        action: "check_in",
        staffId: staffMember.id,
        staffName: staffMember.fullName,
        status: attendanceStatus,
        time: timeLabel,
        displayTitle: `Welcome ${staffMember.fullName}`,
        displaySubtitle: `In ${timeLabel} (${attendanceStatus})`,
        message: `${staffMember.fullName} checked in at ${timeLabel} (${attendanceStatus}).`,
        record
      }
    };
  }

  // 2. Staff marked on Leave today
  if (String(existingRecord.status || "").toLowerCase() === "leave") {
    return {
      statusCode: 409,
      dirty: Boolean(device),
      payload: {
        ok: false,
        action: "on_leave",
        staffId: staffMember.id,
        staffName: staffMember.fullName,
        displayTitle: "On Leave Today",
        displaySubtitle: staffMember.fullName,
        message: `${staffMember.fullName} is marked on Leave today.`
      }
    };
  }

  // 3. Already checked in without check-out yet -> check cooldown anti-bounce
  if (!existingRecord.checkOut) {
    const minsSinceCheckIn = minutesBetweenEvents(
      existingRecord.checkInTimeIso,
      existingRecord.checkIn,
      nowDate
    );
    if (minsSinceCheckIn < settings.cooldownMinutes) {
      const waitMins = Math.max(1, Math.ceil(settings.cooldownMinutes - minsSinceCheckIn));
      return {
        statusCode: 200,
        dirty: Boolean(device),
        payload: {
          ok: true,
          action: "already_checked_in",
          staffId: staffMember.id,
          staffName: staffMember.fullName,
          time: existingRecord.checkIn,
          cooldownRemainingMinutes: waitMins,
          displayTitle: "Already Checked In",
          displaySubtitle: `${staffMember.fullName} (${existingRecord.checkIn})`,
          message: `${staffMember.fullName} already checked in at ${existingRecord.checkIn}. Try check-out after ${waitMins}m.`,
          record: existingRecord
        }
      };
    }

    // Cooldown passed -> Check-Out
    existingRecord.checkOut = timeLabel;
    existingRecord.checkOutTimeIso = nowIso;
    existingRecord.rfidUid = existingRecord.rfidUid || normalizedUid;
    if (device?.id) {
      existingRecord.deviceId = device.id;
      existingRecord.deviceName = device.name;
    }
    if (!existingRecord.source) {
      existingRecord.source = source;
    }
    applyWorkSummaryToRecord(existingRecord);
    syncAttendanceStatuses(db);

    return {
      statusCode: 200,
      dirty: true,
      payload: {
        ok: true,
        action: "check_out",
        staffId: staffMember.id,
        staffName: staffMember.fullName,
        checkIn: existingRecord.checkIn,
        checkOut: existingRecord.checkOut,
        workedDuration: existingRecord.workedDuration,
        displayTitle: `Goodbye ${staffMember.fullName}`,
        displaySubtitle: `Out ${existingRecord.checkOut} (${existingRecord.workedDuration || "Done"})`,
        message: `${staffMember.fullName} checked out at ${existingRecord.checkOut} (${existingRecord.workedDuration}).`,
        record: existingRecord
      }
    };
  }

  // 4. Already checked out earlier today -> check cooldown, optionally update latest checkout ("last scan wins")
  const minsSinceCheckOut = minutesBetweenEvents(
    existingRecord.checkOutTimeIso,
    existingRecord.checkOut,
    nowDate
  );
  if (!settings.allowLaterCheckoutUpdate || minsSinceCheckOut < settings.cooldownMinutes) {
    return {
      statusCode: 200,
      dirty: Boolean(device),
      payload: {
        ok: true,
        action: "already_checked_out",
        staffId: staffMember.id,
        staffName: staffMember.fullName,
        checkIn: existingRecord.checkIn,
        checkOut: existingRecord.checkOut,
        workedDuration: existingRecord.workedDuration,
        displayTitle: "Already Checked Out",
        displaySubtitle: `${staffMember.fullName} (${existingRecord.checkOut})`,
        message: `${staffMember.fullName} already checked out at ${existingRecord.checkOut}.`,
        record: existingRecord
      }
    };
  }

  existingRecord.checkOut = timeLabel;
  existingRecord.checkOutTimeIso = nowIso;
  applyWorkSummaryToRecord(existingRecord);
  syncAttendanceStatuses(db);

  return {
    statusCode: 200,
    dirty: true,
    payload: {
      ok: true,
      action: "check_out",
      staffId: staffMember.id,
      staffName: staffMember.fullName,
      checkIn: existingRecord.checkIn,
      checkOut: existingRecord.checkOut,
      workedDuration: existingRecord.workedDuration,
      displayTitle: `Updated Out: ${staffMember.fullName}`,
      displaySubtitle: `Out ${existingRecord.checkOut} (${existingRecord.workedDuration})`,
      message: `Updated check-out for ${staffMember.fullName} to ${existingRecord.checkOut} (${existingRecord.workedDuration}).`,
      record: existingRecord
    }
  };
}
