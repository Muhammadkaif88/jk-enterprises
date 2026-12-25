import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EventEmitter } from "node:events";
import { createClient } from "@supabase/supabase-js";
import { hashPassword, isHashed } from "../security/passwords.js";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

export const dbEventEmitter = new EventEmitter();

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(moduleDir, "../../..");
const dataDir = process.env.ERMS_DATA_DIR
  ? path.resolve(process.env.ERMS_DATA_DIR)
  : process.env.VERCEL
    ? "/tmp"
    : path.join(projectRoot, ".erms-data");
const dbPath = path.join(dataDir, "db.json");
const backupDbPath = path.join(dataDir, "db.backup.json");
const legacyDbPaths = [
  path.join(moduleDir, "db.json"),
  path.join(projectRoot, "src/data/db.json")
];

// The seed admin account is only created when the database is empty. Its password is taken from
// ADMIN_INITIAL_PASSWORD, or generated randomly and printed once in the server log.
const initialAdminPasswordFromEnv = Boolean(process.env.ADMIN_INITIAL_PASSWORD);
const initialAdminPassword = process.env.ADMIN_INITIAL_PASSWORD || crypto.randomBytes(9).toString("base64url");
function announceSeedAdmin() {
  if (!initialAdminPasswordFromEnv) {
    console.warn(
      `[seed] Created initial admin owner@jkcompy.local with temporary password: ${initialAdminPassword} (change it after first login)`
    );
  }
}

// One-time migration: accounts created before password hashing existed stored the password as plain
// text. On load they are converted to salted hashes, and index.js saves the result right away so no
// plain-text password stays in the database after the first request. Empty passwords are skipped
// (hashing "" would make an empty password valid).
let legacyPasswordsPending = false;

export function consumeLegacyPasswordMigration() {
  const pending = legacyPasswordsPending;
  legacyPasswordsPending = false;
  return pending;
}

// Initialize Supabase Client
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
let supabase = (supabaseUrl && supabaseServiceRoleKey)
  ? createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { persistSession: false }
    })
  : null;

// Initialize Cloudflare R2 Client (S3 compatible)
const r2Client = (process.env.CLOUDFLARE_R2_ENDPOINT && process.env.CLOUDFLARE_R2_ACCESS_KEY_ID && process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY)
  ? new S3Client({
      endpoint: process.env.CLOUDFLARE_R2_ENDPOINT,
      credentials: {
        accessKeyId: process.env.CLOUDFLARE_R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY,
      },
      region: "auto",
    })
  : null;

const seedData = {
  companies: [
    {
      id: 1,
      name: "Edukkit",
      code: "edukkit",
      address: "Malappuram, Kerala, India",
      phone: "",
      email: "edukkitofficial@gmail.com",
      bankName: "",
      accountNumber: "",
      ifsc: "",
      upiId: "",
      totalValuation: 10000000
    },
    {
      id: 2,
      name: "3D.Objex",
      code: "3d-objex",
      address: "Prototype Service Studio, Malappuram, Kerala",
      phone: "",
      email: "sales@3dobjex.local",
      bankName: "",
      accountNumber: "",
      ifsc: "",
      upiId: "",
      totalValuation: 5000000
    },
    {
      id: 4,
      name: "MalluTechneer",
      code: "mallutechneer",
      address: "Malappuram, Kerala",
      phone: "",
      email: "hello@mallutechneer.local",
      bankName: "",
      accountNumber: "",
      ifsc: "",
      upiId: "",
      totalValuation: 1000000
    }
  ],
  staff: [
    {
      id: 1,
      fullName: "Muhammed Kaif",
      email: "owner@jkcompy.local",
      role: "admin",
      staffCategory: "Owner",
      companyId: 1,
      companyName: "Edukkit",
      expertise: "Management",
      attendanceStatus: "Present",
      assignedTask: "Executive oversight",
      salary: 0
    }
  ],
  inventory: [],
  finance: [],
  projects: [],
  notes: [],
  attendanceLogs: [],
  doubtClearance: [],
  complaints: [],
  tasks: [],
  billing: [],
  investments: [],
  loans: [],
  loanRepayments: [],
  salaries: [],
  users: [
    {
      id: 1,
      email: "owner@jkcompy.local",
      password: hashPassword(initialAdminPassword),
      role: "admin",
      fullName: "Muhammed Kaif",
      companyId: 1,
      companyName: "Edukkit",
      approvalStatus: "approved",
      approvedAt: new Date().toISOString(),
      approvedBy: "System"
    }
  ],
  investorTransactions: [],
  masterData: {
    categories: [
      { id: "cat-1", name: "Microcontrollers & Dev Boards", desc: "Arduino, ESP32, Raspberry Pi boards", status: "Active" },
      { id: "cat-2", name: "Sensors & Actuators", desc: "Temperature, Motion, Ultrasonic, Motors", status: "Active" },
      { id: "cat-3", name: "Power Supply & Drivers", desc: "Buck converters, LiPo chargers, Adapters", status: "Active" },
      { id: "cat-4", name: "Passive Components", desc: "Resistors, Capacitors, Diodes, LEDs", status: "Active" },
      { id: "cat-5", name: "Display Modules", desc: "OLED, LCD 16x02, TFT Touchscreens", status: "Active" },
      { id: "cat-6", name: "3D Printing Supplies", desc: "PLA, PETG, TPU Filaments & Nozzles", status: "Active" }
    ],
    suppliers: [
      { id: "sup-1", name: "Robocraze", contact: "+91 9876543210", email: "support@robocraze.com", site: "robocraze.com", status: "Active" },
      { id: "sup-2", name: "Element14", contact: "+91 8001234567", email: "sales@element14.com", site: "element14.com", status: "Active" },
      { id: "sup-3", name: "Digikey India", contact: "+1 8003444539", email: "sales@digikey.com", site: "digikey.com", status: "Active" }
    ],
    units: [
      { id: "unit-1", code: "PCS", name: "Pieces", desc: "Standard unit count for items", status: "Active" },
      { id: "unit-2", code: "MTR", name: "Meters", desc: "Wire and ribbon cable length", status: "Active" },
      { id: "unit-3", code: "ROL", name: "Rolls", desc: "Solder wire & tape rolls", status: "Active" },
      { id: "unit-4", code: "SET", name: "Sets / Kits", desc: "Bundled component sets", status: "Active" },
      { id: "unit-5", code: "KG", name: "Kilograms", desc: "Filament spool weights", status: "Active" }
    ],
    brands: [
      { id: "brand-1", name: "Arduino Official", origin: "Italy", status: "Active" },
      { id: "brand-2", name: "Raspberry Pi Foundation", origin: "United Kingdom", status: "Active" },
      { id: "brand-3", name: "Texas Instruments", origin: "United States", status: "Active" },
      { id: "brand-4", name: "Espressif Systems", origin: "China", status: "Active" }
    ],
    locations: [
      { id: "loc-1", code: "LOC-A1", shelf: "Shelf A1", bin: "Bin 01", desc: "Microcontrollers & dev kits", status: "Active" },
      { id: "loc-2", code: "LOC-B2", shelf: "Shelf B2", bin: "Bin 04", desc: "Sensors & display modules", status: "Active" },
      { id: "loc-3", code: "LOC-FIL", shelf: "Cabinet 3D", bin: "Rack 01", desc: "PLA / PETG Filaments", status: "Active" }
    ],
    paymentMethods: [
      { id: "pm-1", name: "UPI (Google Pay / PhonePe / Paytm)", type: "Digital UPI", status: "Active" },
      { id: "pm-2", name: "Bank Transfer (NEFT / RTGS / IMPS)", type: "Bank Account", status: "Active" },
      { id: "pm-3", name: "Cash Payment", type: "Physical Cash", status: "Active" },
      { id: "pm-4", name: "Cheque Payment", type: "Bank Cheque", status: "Active" }
    ]
  }
};

let currentCompanies = seedData.companies;
let seededCompanyIdsOut = [];

function getCompanyMeta(companyId) {
  return currentCompanies.find((entry) => entry.id === Number(companyId)) || currentCompanies[0];
}

function normalizeCompany(company) {
  return {
    totalValuation: 10000000,
    ...company
  };
}

function withCompany(item, fallbackCompanyId = 1) {
  const company = getCompanyMeta(item.companyId ?? fallbackCompanyId);
  return {
    ...item,
    companyId: company.id,
    companyName: company.name
  };
}

function normalizeProject(project) {
  const normalizedProject = withCompany({
    documentationLink: "",
    firmwareLink: "",
    circuitDiagramLink: "",
    codeLink: "",
    componentNotes: "",
    projectDetails: "",
    projectCode: "",
    googleDriveUrl: "",
    driveFolderId: "",
    driveSyncedAt: "",
    driveSyncError: "",
    usedComponents: [],
    circuitAttachments: [],
    projectFiles: [],
    imageAttachments: [],
    bom: [],
    ...project
  });

  return {
    ...normalizedProject,
    usedComponents: Array.isArray(normalizedProject.usedComponents)
      ? normalizedProject.usedComponents.filter(Boolean)
      : String(normalizedProject.componentNotes || "")
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean),
    circuitAttachments: Array.isArray(normalizedProject.circuitAttachments) ? normalizedProject.circuitAttachments : [],
    projectFiles: Array.isArray(normalizedProject.projectFiles) ? normalizedProject.projectFiles : [],
    imageAttachments: Array.isArray(normalizedProject.imageAttachments) ? normalizedProject.imageAttachments : [],
    bom: Array.isArray(normalizedProject.bom) ? normalizedProject.bom : []
  };
}

function normalizeTask(task) {
  const normalizedTask = withCompany({
    projectName: "",
    startDate: "",
    dueDate: "",
    priority: "Low",
    status: "todo",
    secondaryAssigneeId: 0,
    secondaryAssigneeName: "",
    assigneeNames: "",
    assignedBy: "",
    checklist: [],
    ...task
  });

  const checklist = Array.isArray(normalizedTask.checklist)
    ? normalizedTask.checklist
        .map((item, idx) => {
          const text = String(item?.text ?? item ?? "").trim();
          if (!text) return null;
          return {
            id: String(item?.id || `step-${idx + 1}`),
            text,
            done: Boolean(item?.done)
          };
        })
        .filter(Boolean)
    : [];

  return {
    ...normalizedTask,
    secondaryAssigneeId: Number(normalizedTask.secondaryAssigneeId || 0),
    secondaryAssigneeName: normalizedTask.secondaryAssigneeName || "",
    assigneeNames:
      normalizedTask.assigneeNames ||
      [normalizedTask.assigneeName, normalizedTask.secondaryAssigneeName].filter(Boolean).join(", "),
    checklist
  };
}

function normalizeBillingEntry(entry) {
  const invoiceYear = String((entry.invoiceDate || new Date().toISOString().slice(0, 10)).slice(0, 4) || new Date().getFullYear());
  const numericInvoice = String(entry.invoiceNumber || "").replace(/\D/g, "");
  const normalizedInvoiceNumber =
    numericInvoice.length >= 8
      ? numericInvoice
      : `${invoiceYear}${String(entry.id || 1).padStart(4, "0")}`;
  const lineItems =
    entry.lineItems && entry.lineItems.length
      ? entry.lineItems
      : entry.description || entry.amount
        ? [
            {
              description: entry.description || entry.billType || "Billing item",
              qty: 1,
              price: Number(entry.amount || 0),
              total: Number(entry.amount || 0)
            }
          ]
        : [];
  const computedSubtotal = lineItems.reduce(
    (sum, item) => sum + Number(item.total ?? Number(item.qty || 0) * Number(item.price || 0)),
    0
  );
  const subtotal = entry.subtotal && Number(entry.subtotal) > 0 ? Number(entry.subtotal) : computedSubtotal;
  const discount = Number(entry.discount || 0);
  const paidAmount = Number(entry.paidAmount || 0);
  const amount = entry.amount ?? subtotal - discount;

  return withCompany({
    billType: "Invoice",
    customerName: "",
    customerAddress: "",
    customerPhone: "",
    description: "",
    status: "Draft",
    invoiceDate: "",
    dueDate: "",
    paymentMethod: "Bank / UPI",
    ...entry,
    invoiceNumber: normalizedInvoiceNumber,
    lineItems,
    inventoryAdjustments: entry.inventoryAdjustments || [],
    financeLogId: entry.financeLogId || null,
    subtotal,
    discount,
    paidAmount,
    amount,
    balanceDue: amount - paidAmount
  });
}

function normalizeStaff(entry) {
  return withCompany({
    staffCategory: "",
    phone: "",
    secondaryCompanyId: null,
    secondaryCompanyName: "",
    rfidUid: "",
    dailyWage: entry.dailyWage || Math.round((entry.salary || 0) / 22),
    ...entry,
    rfidUid: normalizeRfidUid(entry.rfidUid || "")
  });
}

function normalizeSalary(entry) {
  const baseAmount = Number(entry.baseAmount || (entry.workUnits || 0) * (entry.dailyWage || 0));
  const finalAmount = entry.finalAmount ?? (baseAmount + Number(entry.bonus || 0) - Number(entry.deduction || 0));
  
  return withCompany({
    month: new Date().getMonth() + 1,
    year: new Date().getFullYear(),
    workUnits: 0,
    dailyWage: 0,
    baseAmount,
    bonus: 0,
    deduction: 0,
    finalAmount,
    status: "pending",
    ...entry
  });
}

function normalizeUser(user) {
  const baseUser = {
    approvalStatus: "approved",
    staffCategory: "",
    phone: "",
    secondaryCompanyId: null,
    secondaryCompanyName: "",
    approvedAt: null,
    approvedBy: null,
    rejectedAt: null,
    rejectedBy: null,
    ...user
  };

  const normalizedUser =
    baseUser.companyId === null || baseUser.companyId === undefined || baseUser.companyId === ""
      ? {
          ...baseUser,
          companyId: null,
          companyName: baseUser.companyName || ""
        }
      : withCompany(baseUser, Number(baseUser.companyId));

  return {
    ...normalizedUser,
    secondaryCompanyId: baseUser.secondaryCompanyId ? Number(baseUser.secondaryCompanyId) : null,
    secondaryCompanyName:
      baseUser.secondaryCompanyId && currentCompanies.some((entry) => entry.id === Number(baseUser.secondaryCompanyId))
        ? getCompanyMeta(baseUser.secondaryCompanyId).name
        : baseUser.secondaryCompanyName || "",
    approvalStatus: normalizedUser.approvalStatus || "approved",
    canAssignTasks: Boolean(normalizedUser.canAssignTasks),
    hasExplicitRoles: Boolean(normalizedUser.hasExplicitRoles)
  };
}

function normalizeInvestment(entry) {
  return withCompany({
    contactNumber: "",
    investedFund: 0,
    returnedFund: 0,
    investedDate: "",
    returnDate: "",
    notes: "",
    equityPct: 0,
    ...entry
  });
}

function normalizeInvestorTransaction(entry) {
  return {
    investorId: null,
    type: "Investment In", // Investment In / Profit Payout Out
    amount: 0,
    method: "Cash", // Cash / UPI
    upiId: "",
    transactionId: "",
    receiptNumber: "",
    date: new Date().toISOString().slice(0, 10),
    ...entry
  };
}

function normalizeLoan(entry) {
  const base = withCompany({
    fundingType: "Personal Hand Loan (Kadam)",
    lenderName: "",
    principalAmount: 0,
    interestRate: 0,
    isInterestFree: false,
    startDate: new Date().toISOString().slice(0, 10),
    dueDate: "",
    repaymentMode: "Flexible",
    emiAmount: 0,
    emiDay: null,
    alertEnabled: true,
    alertDaysBefore: null,
    paymentAccount: "Bank",
    principalRepaid: 0,
    interestPaid: 0,
    status: "Active",
    notes: "",
    financeDisbursementLogId: null,
    ...entry
  });

  const derived = computeLoanState(base);

  return {
    ...base,
    ...derived,
    emiAmount: Math.max(0, Number(base.emiAmount || 0)),
    emiDay: base.emiDay ? Number(base.emiDay) : null,
    alertEnabled: base.alertEnabled !== false,
    alertDaysBefore:
      base.alertDaysBefore !== null && base.alertDaysBefore !== undefined && base.alertDaysBefore !== ""
        ? Math.max(0, Math.min(90, Number(base.alertDaysBefore)))
        : null
  };
}

function normalizeLoanRepayment(entry) {
  const principalPaid = Math.max(0, Number(entry.principalPaid || 0));
  const interestPaid = Math.max(0, Number(entry.interestPaid || 0));
  return withCompany({
    loanId: Number(entry.loanId || 0),
    principalPaid,
    interestPaid,
    totalPaid: Number((principalPaid + interestPaid).toFixed(2)),
    paymentMethod: entry.paymentMethod || "Bank",
    referenceNo: entry.referenceNo || "",
    paymentDate: entry.paymentDate || new Date().toISOString().slice(0, 10),
    notes: entry.notes || "",
    financePrincipalLogId: entry.financePrincipalLogId || null,
    financeInterestLogId: entry.financeInterestLogId || null,
    ...entry
  });
}

function normalizeNote(entry) {
  const note = withCompany(entry);
  if (!note.details && note.content) {
    note.details = note.content;
    if (note.tags && note.tags.length) {
      note.details += "\nTags: " + note.tags.join(", ");
    }
  }
  note.ideaFiles = note.ideaFiles || [];
  return note;
}

function normalizeAttendanceLog(entry) {
  return withCompany({
    checkIn: "",
    checkOut: "",
    checkInTimeIso: "",
    checkOutTimeIso: "",
    workedMinutes: 0,
    workedDuration: "",
    dayApprovalStatus: "",
    source: "manual",
    rfidUid: "",
    deviceId: null,
    deviceName: "",
    notes: "",
    ...entry
  });
}

function normalizeDb(data) {
  const storedCompanies = data.companies || seedData.companies;
  // Seed companies are merged in only ONCE per company id (tracked in seededCompanyIds),
  // so a company the admin deletes later never comes back after a restart.
  const alreadySeeded = new Set(data.seededCompanyIds || storedCompanies.map((c) => c.id));
  const merged = [...storedCompanies];
  const mergedIds = new Set(merged.map((c) => c.id));
  for (const seedCompany of seedData.companies) {
    if (!alreadySeeded.has(seedCompany.id) && !mergedIds.has(seedCompany.id)) {
      merged.push(seedCompany);
      mergedIds.add(seedCompany.id);
    }
  }
  seededCompanyIdsOut = [...new Set([...alreadySeeded, ...seedData.companies.map((c) => c.id)])];
  currentCompanies = merged;

  // Build initial staff list from stored data
  const staffList = (data.staff || seedData.staff).map(normalizeStaff);
  const staffEmails = new Set(staffList.map((s) => String(s.email || "").toLowerCase()));

  // Backfill: create staff profiles for approved users who have none
  const users = (data.users || seedData.users).map(normalizeUser);
  for (const user of users) {
    if (typeof user.password === "string" && user.password.length > 0 && !isHashed(user.password)) {
      user.password = hashPassword(user.password);
      legacyPasswordsPending = true;
    }
  }
  let maxStaffId = staffList.reduce((max, s) => Math.max(max, Number(s.id) || 0), 0);
  for (const user of users) {
    if (user.approvalStatus !== "approved") continue;
    const email = String(user.email || "").toLowerCase();
    if (staffEmails.has(email)) continue;
    staffEmails.add(email);
    maxStaffId += 1;
    staffList.push(
      normalizeStaff({
        id: maxStaffId,
        companyId: user.companyId || null,
        companyName: user.companyName || "",
        fullName: user.fullName || "",
        email: user.email || "",
        phone: user.phone || "",
        role: user.role || "technician",
        staffCategory: user.staffCategory || "",
        expertise: "",
        attendanceStatus: "Pending Assignment",
        assignedTask: "",
        salary: 0
      })
    );
  }

  const nextDb = {
    ...seedData,
    ...data,
    companies: currentCompanies.map(normalizeCompany),
    seededCompanyIds: seededCompanyIdsOut,
    lastCompanyId: Math.max(Number(data.lastCompanyId) || 0, ...currentCompanies.map((c) => Number(c.id) || 0)),
    staff: staffList,
    inventory: (data.inventory || seedData.inventory).map((entry) => withCompany(entry)),
    finance: (data.finance || seedData.finance).map((entry) => withCompany(entry)),
    projects: (data.projects || seedData.projects).map(normalizeProject),
    notes: (data.notes || seedData.notes).map(normalizeNote),
    attendanceLogs: (data.attendanceLogs || seedData.attendanceLogs).map(normalizeAttendanceLog),
    doubtClearance: (data.doubtClearance || seedData.doubtClearance).map((entry) => withCompany(entry)),
    complaints: (data.complaints || seedData.complaints).map((entry) => withCompany(entry)),
    tasks: (data.tasks || seedData.tasks).map(normalizeTask),
    billing: (data.billing || seedData.billing).map(normalizeBillingEntry),
    investments: (data.investments || seedData.investments).map(normalizeInvestment),
    investorTransactions: (data.investorTransactions || seedData.investorTransactions || []).map(normalizeInvestorTransaction),
    loans: (data.loans || seedData.loans || []).map(normalizeLoan),
    loanRepayments: (data.loanRepayments || seedData.loanRepayments || []).map(normalizeLoanRepayment),
    salaries: (data.salaries || seedData.salaries || []).map(normalizeSalary),
    users,
    masterData: data.masterData || seedData.masterData,
    customers: Array.isArray(data.customers) ? data.customers.map((c) => withCompany(c)) : [],
    payments: Array.isArray(data.payments) ? data.payments.map((p) => withCompany(p)) : [],
    stockMovements: Array.isArray(data.stockMovements) ? data.stockMovements.map((m) => withCompany(m)) : [],
    accountingLedger: Array.isArray(data.accountingLedger) ? data.accountingLedger.map((l) => withCompany(l)) : [],
    roles: Array.isArray(data.roles) ? data.roles : [],
    rolePermissions: Array.isArray(data.rolePermissions) ? data.rolePermissions : [],
    userRoles: Array.isArray(data.userRoles) ? data.userRoles : [],
    userPermissionOverrides: Array.isArray(data.userPermissionOverrides) ? data.userPermissionOverrides : [],
    companyModules: Array.isArray(data.companyModules) ? data.companyModules : [],
    auditLogs: Array.isArray(data.auditLogs) ? data.auditLogs : [],
    systemSettings: {
      recycleBinRetentionDays: 10,
      currency: "INR",
      dateFormat: "DD/MM/YYYY",
      invoicePrefix: "INV-",
      quotationPrefix: "QTN-",
      customerPrefix: "CUST-",
      productPrefix: "PRD-",
      timezone: "Asia/Kolkata",
      ...(data.systemSettings || {}),
      loanAlerts: normalizeLoanAlertSettings(data.systemSettings?.loanAlerts || {}),
      rfidAttendance: normalizeRfidSettings(data.systemSettings?.rfidAttendance || {})
    },
    backupHistory: Array.isArray(data.backupHistory) ? data.backupHistory : [],
    integrations: {
      googleDrive: data.integrations?.googleDrive
        ? { ...data.integrations.googleDrive }
        : null
    }
  };
  seedDefaultRbac(nextDb);
  return nextDb;
}

import { sanitizeDbForExport } from "../security/sanitizeExport.js";
import { seedDefaultRbac } from "../security/permissions.js";
import { computeLoanState, normalizeLoanAlertSettings } from "../services/loanCalculations.js";
import { normalizeRfidSettings, normalizeRfidUid } from "../services/rfidAttendance.js";
export { sanitizeDbForExport };

function pickLatestExistingPath(paths) {
  return paths
    .filter((candidate) => fs.existsSync(candidate))
    .map((candidate) => ({
      candidate,
      mtimeMs: fs.statSync(candidate).mtimeMs
    }))
    .sort((left, right) => right.mtimeMs - left.mtimeMs)[0]?.candidate || null;
}

function readRawDbFile(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf-8"));
}

function persistDbSnapshot(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(normalizeDb(data), null, 2));
}

function ensureDb() {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  if (!fs.existsSync(dbPath)) {
    const migrationSource = pickLatestExistingPath(legacyDbPaths);
    if (migrationSource) {
      const migratedData = readRawDbFile(migrationSource);
      persistDbSnapshot(dbPath, migratedData);
      fs.copyFileSync(dbPath, backupDbPath);
      return;
    }

    persistDbSnapshot(dbPath, seedData);
    fs.copyFileSync(dbPath, backupDbPath);
    if (!supabase) {
      announceSeedAdmin();
    }
  }
}

let cachedDb = null;
let dbLastRead = 0;
let activeInitPromise = null;
const CACHE_TTL_MS = 2000; // 2 seconds


// Recursive function to search and upload base64 image/file attachments to R2
async function processBase64Uploads(obj) {
  if (!obj || typeof obj !== "object") {
    return obj;
  }

  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      obj[i] = await processBase64Uploads(obj[i]);
    }
    return obj;
  }

  // If this object is an attachment with a base64 dataUrl
  if (obj.dataUrl && typeof obj.dataUrl === "string" && obj.dataUrl.startsWith("data:")) {
    try {
      obj.dataUrl = await uploadBase64ToR2(obj.dataUrl, obj.name);
    } catch (err) {
      console.error(`Failed to upload ${obj.name || "file"} to Cloudflare R2:`, err);
    }
  }

  // Recurse into other properties
  for (const key of Object.keys(obj)) {
    if (key !== "dataUrl") {
      if (typeof obj[key] === "string" && obj[key].startsWith("data:image/")) {
        try {
          obj[key] = await uploadBase64ToR2(obj[key], key);
        } catch (err) {
          console.error(`Failed to upload ${key} to Cloudflare R2:`, err);
        }
      } else {
        obj[key] = await processBase64Uploads(obj[key]);
      }
    }
  }

  return obj;
}

// Upload a single base64 data url file to R2
async function uploadBase64ToR2(base64Str, fileName) {
  if (!r2Client) {
    console.warn("Cloudflare R2 is not configured. Base64 file will be stored in database.");
    return base64Str;
  }

  const match = base64Str.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return base64Str;

  const contentType = match[1];
  const base64Data = match[2];
  const buffer = Buffer.from(base64Data, "base64");

  // Create unique key
  const cleanFileName = (fileName || "file").replace(/[^a-zA-Z0-9.-]/g, "_");
  const uniqueName = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}-${cleanFileName}`;

  const bucketName = process.env.CLOUDFLARE_R2_BUCKET_NAME;

  await r2Client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: uniqueName,
      Body: buffer,
      ContentType: contentType,
    })
  );

  let publicUrlBase = process.env.CLOUDFLARE_R2_PUBLIC_URL;
  if (!publicUrlBase) {
    publicUrlBase = `${process.env.CLOUDFLARE_R2_ENDPOINT}/${bucketName}`;
  }

  const separator = publicUrlBase.endsWith("/") ? "" : "/";
  return `${publicUrlBase}${separator}${uniqueName}`;
}

async function saveDbToSupabase(data) {
  if (!supabase) return;
  const { error } = await supabase
    .from("erms_db")
    .upsert({ id: 1, data });
  if (error) {
    throw error;
  }
}

// True only when the in-memory state was really loaded from (or seeded into) Supabase.
// Cloud writes are refused otherwise, so a failed read can never be "fixed" by overwriting
// the real data with seed/local data.
let loadedFromSupabase = false;

function databaseUnavailable(cause) {
  const error = new Error("Database temporarily unavailable");
  error.code = "DB_UNAVAILABLE";
  error.cause = cause;
  // A previously loaded real snapshot may still be used for read-only requests.
  error.stale = cachedDb && loadedFromSupabase ? cachedDb : null;
  return error;
}

// Test hook: lets automated tests supply a fake Supabase client. Not used in production.
export function __setSupabaseClientForTests(client) {
  supabase = client;
  cachedDb = null;
  dbLastRead = 0;
  loadedFromSupabase = false;
  activeInitPromise = null;
}

export async function initDb(force = false) {
  const now = Date.now();

  // If a fetch is already in progress and we are not forcing a refresh, await and return it
  if (activeInitPromise && !force) {
    return activeInitPromise;
  }

  // If cache is fresh and we are not forcing a refresh, return cached state
  if (cachedDb && !force && (now - dbLastRead < CACHE_TTL_MS)) {
    return cachedDb;
  }

  activeInitPromise = (async () => {
    try {
      if (!supabase) {
        console.log("Supabase is not configured. Using local JSON store.");
        ensureDb();
        const raw = fs.readFileSync(dbPath, "utf-8");
        cachedDb = normalizeDb(JSON.parse(raw));
        dbLastRead = Date.now();
        return cachedDb;
      }

      console.log("Fetching database state from Supabase...");
      const { data, error } = await supabase
        .from("erms_db")
        .select("data")
        .eq("id", 1)
        .single();

      if (error) {
        if (error.code === "PGRST116") {
          // The row genuinely does not exist yet (first run): seed it.
          console.log("No existing database row found in Supabase. Seeding from local file...");
          ensureDb();
          const raw = fs.readFileSync(dbPath, "utf-8");
          const localData = normalizeDb(JSON.parse(raw));

          console.log("Uploading seed database to Supabase...");
          const { error: insertError } = await supabase
            .from("erms_db")
            .upsert({ id: 1, data: localData });

          if (insertError) throw insertError;
          announceSeedAdmin();
          cachedDb = localData;
          loadedFromSupabase = true;
          dbLastRead = Date.now();
        } else {
          throw error;
        }
      } else {
        console.log("Successfully loaded database state from Supabase!");
        cachedDb = normalizeDb(data.data);
        loadedFromSupabase = true;
        dbLastRead = Date.now();
      }
    } catch (err) {
      if (supabase) {
        // Do NOT fall back to the local/seed file here (that is what used to risk overwriting
        // the real data). Fail the request instead; read-only requests may use a stale snapshot.
        console.error("Failed to load database from Supabase:", err);
        dbLastRead = 0;
        throw databaseUnavailable(err);
      }
      ensureDb();
      const raw = fs.readFileSync(dbPath, "utf-8");
      cachedDb = normalizeDb(JSON.parse(raw));
      dbLastRead = Date.now();
    } finally {
      activeInitPromise = null;
    }
    return cachedDb;
  })();

  return activeInitPromise;
}

export function readDb() {
  if (!cachedDb) {
    if (supabase) {
      // Never invent state from a local file when the real database is Supabase.
      throw databaseUnavailable(new Error("Database state has not been loaded yet."));
    }
    ensureDb();
    const raw = fs.readFileSync(dbPath, "utf-8");
    cachedDb = normalizeDb(JSON.parse(raw));
    dbLastRead = Date.now();
  }
  return cachedDb;
}

export let pendingWrites = [];

export function writeDb(data) {
  try {
    if (supabase && !loadedFromSupabase) {
      throw databaseUnavailable(new Error("Refusing to write: state was not loaded from Supabase."));
    }

    const normalizedData = normalizeDb(data);
    legacyPasswordsPending = false; // this write saves the migrated passwords
    cachedDb = normalizedData;
    dbLastRead = Date.now();
    dbEventEmitter.emit("change");

    // Local file write backup
    try {
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      fs.writeFileSync(dbPath, JSON.stringify(normalizedData, null, 2));
    } catch (err) {
      console.error("Failed to write local backup:", err);
    }

    // Trigger async processing & cloud save
    const writePromise = (async () => {
      // 1. Process base64 files and upload to R2
      const processedData = await processBase64Uploads(normalizedData);
      cachedDb = processedData;

      // Local write updated backup
      try {
        fs.writeFileSync(dbPath, JSON.stringify(processedData, null, 2));
      } catch (err) {
        console.error("Failed to write local processed backup:", err);
      }

      // 2. Upload to Supabase database
      if (supabase) {
        await saveDbToSupabase(processedData);
        console.log("Database state synced with Supabase successfully.");
      }
    })();

    const settle = () => {
      const idx = pendingWrites.indexOf(writePromise);
      if (idx !== -1) {
        pendingWrites.splice(idx, 1);
      }
    };
    // Handle both outcomes here so a failed save can never become an unhandled rejection.
    // (Callers that care - the response wrapper in index.js - await writePromise themselves.)
    writePromise.then(settle, (error) => {
      settle();
      console.error("Database save failed:", error);
      if (supabase) {
        // The in-memory copy contains changes that were NOT saved: drop it and reload next time.
        cachedDb = null;
        dbLastRead = 0;
      }
    });
    pendingWrites.push(writePromise);

    return normalizedData;
  } catch (err) {
    console.error("Error writing database:", err);
    throw err;
  }
}

export async function flushDbWrites() {
  if (pendingWrites.length === 0) {
    return;
  }
  await Promise.allSettled([...pendingWrites]);
}

export function nextId(items) {
  return items.length ? Math.max(...items.map((item) => item.id)) + 1 : 1;
}
